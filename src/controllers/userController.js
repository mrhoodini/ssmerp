const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const ALLOWED_ROLES = ['admin', 'owner', 'operator', 'viewer'];
const BCRYPT_COST = 12;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,50}$/;

// Admin boleh mengelola semua role. Owner hanya boleh mengelola operator & viewer
// (owner tidak bisa membuat / mengubah / menghapus admin atau owner lain).
function canManageRole(actorRole, targetRole) {
  if (actorRole === 'admin') return true;
  if (actorRole === 'owner') return ['operator', 'viewer'].includes(targetRole);
  return false;
}

const FORBIDDEN = { message: 'Anda tidak memiliki izin untuk mengelola user dengan role tersebut.' };

const getUsers = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, username, role, is_active, created_at, last_login_at, avatar,
              last_seen_at, last_active_at,
              -- Online  : website terbuka & dipakai (detak terakhir < 2 menit, ada aktivitas)
              -- Idle    : website terbuka tapi tidak dipakai (tab disembunyikan / diam ±5 menit)
              -- Offline : tidak ada detak > 2 menit, atau sudah klik Keluar
              CASE
                WHEN last_seen_at IS NULL
                  OR last_seen_at < NOW() - INTERVAL '2 minutes'
                  OR (logged_out_at IS NOT NULL AND logged_out_at >= last_seen_at) THEN 'offline'
                WHEN last_active_at IS NOT NULL AND last_active_at >= NOW() - INTERVAL '2 minutes' THEN 'online'
                ELSE 'idle'
              END AS presence
       FROM users ORDER BY id ASC`
    );
    return res.json({ users: result.rows });
  } catch (err) {
    console.error('Error fetching users:', err);
    return res.status(500).json({ message: 'Gagal mengambil daftar user dari database.' });
  }
};

const createUser = async (req, res) => {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const role = String(req.body.role || 'operator').trim();
    const isActive = req.body.is_active !== false;

    if (!fullName || !username || !password) {
      return res.status(400).json({ message: 'Nama lengkap, username, dan password wajib diisi.' });
    }
    if (fullName.length > 100) {
      return res.status(400).json({ message: 'Nama lengkap maksimal 100 karakter.' });
    }
    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({
        message: 'Username 3–50 karakter, hanya huruf, angka, titik, garis bawah, atau strip.',
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password minimal 8 karakter.' });
    }
    if (password.length > 72) {
      return res.status(400).json({ message: 'Password maksimal 72 karakter.' });
    }
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Role tidak valid.' });
    }
    if (!canManageRole(req.user.role, role)) {
      return res.status(403).json(FORBIDDEN);
    }

    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Username sudah digunakan.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const inserted = await pool.query(
      `INSERT INTO users (full_name, username, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, full_name, username, role, is_active`,
      [fullName, username, passwordHash, role, isActive]
    );

    return res.status(201).json({ user: inserted.rows[0] });
  } catch (err) {
    console.error('Error creating user:', err);
    return res.status(500).json({ message: 'Gagal menyimpan user ke database.' });
  }
};

const updateUserStatus = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: 'ID user tidak valid.' });
    }
    if (typeof req.body.is_active !== 'boolean') {
      return res.status(400).json({ message: 'Nilai is_active harus true atau false.' });
    }
    const isActive = req.body.is_active;

    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Anda tidak dapat mengubah status akun Anda sendiri.' });
    }

    const target = await pool.query('SELECT id, role FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan.' });
    }
    if (!canManageRole(req.user.role, target.rows[0].role)) {
      return res.status(403).json(FORBIDDEN);
    }

    const updated = await pool.query(
      `UPDATE users
       SET is_active = $1
       WHERE id = $2
       RETURNING id, full_name, username, role, is_active`,
      [isActive, userId]
    );

    return res.json({ user: updated.rows[0] });
  } catch (err) {
    console.error('Error updating user:', err);
    return res.status(500).json({ message: 'Gagal mengubah status user.' });
  }
};

const deleteUser = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: 'ID user tidak valid.' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Anda tidak dapat menghapus akun Anda sendiri.' });
    }

    const target = await pool.query('SELECT id, role FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan.' });
    }
    if (!canManageRole(req.user.role, target.rows[0].role)) {
      return res.status(403).json(FORBIDDEN);
    }

    const deleted = await pool.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, username',
      [userId]
    );

    return res.json({ message: 'User berhasil dihapus.', deleted: deleted.rows[0] });
  } catch (err) {
    console.error('Error deleting user:', err);
    return res.status(500).json({ message: 'Gagal menghapus user dari database.' });
  }
};

// Reset password user lain (mis. karyawan lupa password). Sesi lama user tsb otomatis keluar.
const resetUserPassword = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: 'ID user tidak valid.' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Untuk akun Anda sendiri, ganti password lewat halaman Profil.' });
    }
    const password = String(req.body.password || '');
    if (password.length < 8) return res.status(400).json({ message: 'Password minimal 8 karakter.' });
    if (password.length > 72) return res.status(400).json({ message: 'Password maksimal 72 karakter.' });

    const target = await pool.query('SELECT id, role, username FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) return res.status(404).json({ message: 'User tidak ditemukan.' });
    if (!canManageRole(req.user.role, target.rows[0].role)) return res.status(403).json(FORBIDDEN);

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const changedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    await pool.query('UPDATE users SET password_hash = $1, password_changed_at = $2 WHERE id = $3', [passwordHash, changedAt, userId]);
    return res.json({ message: `Password user "${target.rows[0].username}" berhasil direset.` });
  } catch (err) {
    console.error('Error resetting password:', err);
    return res.status(500).json({ message: 'Gagal mereset password.' });
  }
};

module.exports = {
  resetUserPassword,
  getUsers,
  createUser,
  updateUserStatus,
  deleteUser,
};
