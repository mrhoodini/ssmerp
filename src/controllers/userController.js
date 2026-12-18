const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const { ALL_ROLES: ALLOWED_ROLES, ROLE_LABEL, rolesOf, canAssignRoles, changesAdminGrant } = require('../config/roles');
const { buildProfile, PRESENCE_SQL, LIVE_COLS, attachLiveRefs } = require('../utils/profileData');
const BCRYPT_COST = 12;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,50}$/;

// Admin boleh mengelola semua user. Owner & role Manajemen User boleh mengelola user yang TIDAK punya role
// admin / owner (tidak bisa membuat / mengubah / menghapus admin atau owner).
// Satu user bisa punya banyak role -> semua role target harus boleh dikelola.
function canManageRoles(actor, targetRoles) {
  return canAssignRoles(actor, targetRoles);
}

// Baca daftar role dari body: { roles: [...] } atau (kompatibilitas lama) { role: '...' }
function parseRoles(body) {
  const raw = Array.isArray(body?.roles) ? body.roles : body?.role ? [body.role] : [];
  return [...new Set(raw.map((r) => String(r).trim().toLowerCase()).filter(Boolean))];
}
function validateRoles(roles) {
  if (roles.length === 0) return 'Pilih minimal satu role.';
  if (roles.some((r) => !ALLOWED_ROLES.includes(r))) return 'Role tidak valid.';
  return null;
}
// Urutkan sesuai urutan baku & role pertama jadi role utama (kolom `role`)
const sortRoles = (roles) => ALLOWED_ROLES.filter((r) => roles.includes(r));

const FORBIDDEN = { message: 'Anda tidak memiliki izin untuk mengelola user dengan role tersebut.' };
const ADMIN_GRANT = { message: `Role ${ROLE_LABEL.stok_awal} hanya bisa diberikan atau dicabut oleh Admin.` };

const getUsers = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, username, role, roles, is_active, created_at, last_login_at, avatar,
              last_seen_at, last_active_at, ${LIVE_COLS},
              -- Online  : website terbuka & dipakai (detak terakhir < 2 menit, ada aktivitas)
              -- Idle    : website terbuka tapi tidak dipakai (tab disembunyikan / diam ±5 menit)
              -- Offline : tidak ada detak > 2 menit, atau sudah klik Keluar
              ${PRESENCE_SQL} AS presence
       FROM users ORDER BY id ASC`
    );
    await attachLiveRefs(result.rows);
    return res.json({ users: result.rows.map((u) => ({ ...u, roles: rolesOf(u), role: rolesOf(u)[0] })) });
  } catch (err) {
    console.error('Error fetching users:', err);
    return res.status(500).json({ message: 'Gagal mengambil daftar user dari database.' });
  }
};

// Profil lengkap satu user (hanya dibaca) — admin & owner boleh membuka profil SEMUA user, termasuk admin / owner
const getUserProfile = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'ID user tidak valid.' });
  try {
    const data = await buildProfile(id);
    if (!data) return res.status(404).json({ message: 'User tidak ditemukan.' });
    return res.json(data);
  } catch (err) {
    console.error('getUserProfile error:', err);
    return res.status(500).json({ message: 'Gagal memuat profil user.' });
  }
};

const createUser = async (req, res) => {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const parsedRoles = parseRoles(req.body);
    const roles = sortRoles(parsedRoles);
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
    const roleErr = validateRoles(parsedRoles);
    if (roleErr) return res.status(400).json({ message: roleErr });
    if (!canManageRoles(req.user, roles)) {
      return res.status(403).json(FORBIDDEN);
    }
    if (changesAdminGrant(req.user, [], roles)) return res.status(403).json(ADMIN_GRANT);

    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Username sudah digunakan.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const inserted = await pool.query(
      `INSERT INTO users (full_name, username, password_hash, role, roles, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, full_name, username, role, roles, is_active`,
      [fullName, username, passwordHash, roles[0], roles, isActive]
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

    const target = await pool.query('SELECT id, role, roles FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan.' });
    }
    if (!canManageRoles(req.user, rolesOf(target.rows[0]))) {
      return res.status(403).json(FORBIDDEN);
    }

    const updated = await pool.query(
      `UPDATE users
       SET is_active = $1
       WHERE id = $2
       RETURNING id, full_name, username, role, roles, is_active`,
      [isActive, userId]
    );

    return res.json({ user: updated.rows[0] });
  } catch (err) {
    console.error('Error updating user:', err);
    return res.status(500).json({ message: 'Gagal mengubah status user.' });
  }
};

// Ubah role user (boleh banyak role sekaligus). Berlaku langsung: role selalu dibaca dari database.
const updateUserRoles = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: 'ID user tidak valid.' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Anda tidak dapat mengubah role akun Anda sendiri.' });
    }
    const parsedRoles = parseRoles(req.body);
    const roleErr = validateRoles(parsedRoles); // validasi dulu, baru diurutkan (urutan membuang role tak dikenal)
    const roles = sortRoles(parsedRoles);
    if (roleErr) return res.status(400).json({ message: roleErr });

    const target = await pool.query('SELECT id, role, roles FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) return res.status(404).json({ message: 'User tidak ditemukan.' });
    if (!canManageRoles(req.user, rolesOf(target.rows[0])) || !canManageRoles(req.user, roles)) {
      return res.status(403).json(FORBIDDEN);
    }
    if (changesAdminGrant(req.user, rolesOf(target.rows[0]), roles)) return res.status(403).json(ADMIN_GRANT);

    const updated = await pool.query(
      `UPDATE users SET role = $1, roles = $2 WHERE id = $3
       RETURNING id, full_name, username, role, roles, is_active`,
      [roles[0], roles, userId]
    );
    return res.json({ user: updated.rows[0] });
  } catch (err) {
    console.error('Error updating user roles:', err);
    return res.status(500).json({ message: 'Gagal mengubah role user.' });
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

    const target = await pool.query('SELECT id, role, roles FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan.' });
    }
    if (!canManageRoles(req.user, rolesOf(target.rows[0]))) {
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

    const target = await pool.query('SELECT id, role, roles, username FROM users WHERE id = $1', [userId]);
    if (target.rows.length === 0) return res.status(404).json({ message: 'User tidak ditemukan.' });
    if (!canManageRoles(req.user, rolesOf(target.rows[0]))) return res.status(403).json(FORBIDDEN);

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
  getUserProfile,
  createUser,
  updateUserStatus,
  updateUserRoles,
  deleteUser,
};
