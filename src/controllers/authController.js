const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { signToken } = require('../middlewear/auth');

const BCRYPT_COST = 12;
// Hash palsu untuk menyamakan waktu respon saat username tidak ada (cegah user enumeration)
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

// Password teks polos hanya diterima kalau ALLOW_PLAINTEXT_PASSWORDS=true (migrasi sementara).
const ALLOW_PLAINTEXT = process.env.ALLOW_PLAINTEXT_PASSWORDS === 'true';

async function verifyPassword(plain, stored) {
  if (typeof stored !== 'string' || !stored) return { ok: false, legacy: false };

  // bcrypt (format saat ini)
  if (stored.startsWith('$2')) {
    return { ok: await bcrypt.compare(plain, stored), legacy: false };
  }

  // scrypt lama dari userController versi sebelumnya: "<saltHex>:<derivedHex>"
  if (stored.includes(':')) {
    const [salt, keyHex] = stored.split(':');
    if (!salt || !keyHex) return { ok: false, legacy: true };
    const derived = crypto.scryptSync(plain, salt, 64);
    const key = Buffer.from(keyHex, 'hex');
    const ok = derived.length === key.length && crypto.timingSafeEqual(derived, key);
    return { ok, legacy: true };
  }

  // Teks polos (baris uji manual) — ditolak kecuali dinyalakan lewat env
  if (ALLOW_PLAINTEXT) {
    const a = Buffer.from(plain);
    const b = Buffer.from(stored);
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
    return { ok, legacy: true };
  }
  return { ok: false, legacy: true };
}

const login = async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi.' });
  }
  // Batasi panjang input supaya tidak bisa dipakai membebani server
  if (username.length > 100 || password.length > 200) {
    return res.status(401).json({ message: 'Username atau password salah.' });
  }

  try {
    const result = await pool.query(
      'SELECT id, username, password_hash, full_name, role, is_active, avatar FROM users WHERE username = $1',
      [username]
    );
    const user = result.rows[0];

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ message: 'Username atau password salah.' });
    }

    const { ok, legacy } = await verifyPassword(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: 'Username atau password salah.' });
    }

    // Status akun baru dicek SETELAH password benar, supaya orang luar
    // tidak bisa menebak username mana yang ada / nonaktif.
    if (!user.is_active) {
      return res.status(403).json({ message: 'Akun Anda dinonaktifkan. Hubungi admin.' });
    }

    // Upgrade otomatis hash lama (scrypt / teks polos) ke bcrypt
    if (legacy) {
      try {
        const upgraded = await bcrypt.hash(password, BCRYPT_COST);
        await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [upgraded, user.id]);
      } catch (e) {
        console.error('Gagal upgrade hash password:', e);
      }
    }

    // Catat waktu login terakhir (gagal mencatat tidak boleh menggagalkan login)
    pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id])
      .catch((e) => console.error('Gagal mencatat last_login_at:', e.message));

    return res.json({
      message: 'Login berhasil',
      token: signToken(user),
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        avatar: user.avatar || null,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

// ---------------------------------------------------------------------------
// PROFIL SAYA (semua role yang sudah login)
// ---------------------------------------------------------------------------
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

// Waktu sekarang dibulatkan ke detik: token baru (iat dalam detik) tetap berlaku,
// token lama yang dibuat sebelum detik ini otomatis ditolak oleh middleware.
const nowToSecond = () => new Date(Math.floor(Date.now() / 1000) * 1000);

const getMe = async (req, res) => {
  try {
    const u = await pool.query(
      `SELECT id, username, full_name, role, is_active, created_at, last_login_at, password_changed_at, avatar
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!u.rows[0]) return res.status(404).json({ message: 'Akun tidak ditemukan.' });

    // Riwayat input milik user ini (dibuat atau terakhir diubah olehnya)
    const recent = await pool.query(
      `SELECT * FROM (
         SELECT 'produksi' AS jenis, id, tanggal::text AS tanggal, shift,
                created_at, updated_at, (created_by = $1) AS dibuat
         FROM (SELECT p.*, ROW_NUMBER() OVER (PARTITION BY tanggal, shift ORDER BY id DESC) AS rn
               FROM produksi_harian p) p
         WHERE rn = 1 AND (created_by = $1 OR updated_by = $1)
         UNION ALL
         SELECT 'wip' AS jenis, id, tanggal::text AS tanggal, shift,
                created_at, updated_at, (created_by = $1) AS dibuat
         FROM (SELECT w.*, ROW_NUMBER() OVER (PARTITION BY tanggal ORDER BY id DESC) AS rn
               FROM wip_harian w) w
         WHERE rn = 1 AND (created_by = $1 OR updated_by = $1)
       ) x
       ORDER BY COALESCE(updated_at, created_at) DESC NULLS LAST
       LIMIT 8`,
      [req.user.id]
    );
    const stats = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM produksi_harian WHERE (created_by = $1 OR updated_by = $1)
            AND COALESCE(updated_at, created_at) >= date_trunc('month', NOW()))::int AS produksi_bulan_ini,
         (SELECT COUNT(*) FROM wip_harian WHERE (created_by = $1 OR updated_by = $1)
            AND COALESCE(updated_at, created_at) >= date_trunc('month', NOW()))::int AS wip_bulan_ini`,
      [req.user.id]
    );

    return res.json({ user: u.rows[0], recent: recent.rows, stats: stats.rows[0] });
  } catch (error) {
    console.error('getMe error:', error);
    return res.status(500).json({ message: 'Gagal memuat profil.' });
  }
};

const updateMe = async (req, res) => {
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
  if (!fullName) return res.status(400).json({ message: 'Nama lengkap wajib diisi.' });
  if (fullName.length > 100) return res.status(400).json({ message: 'Nama lengkap maksimal 100 karakter.' });
  try {
    const r = await pool.query(
      'UPDATE users SET full_name = $1 WHERE id = $2 RETURNING id, username, full_name, role',
      [fullName, req.user.id]
    );
    return res.json({ message: 'Profil diperbarui.', user: r.rows[0] });
  } catch (error) {
    console.error('updateMe error:', error);
    return res.status(500).json({ message: 'Gagal menyimpan profil.' });
  }
};

const changePassword = async (req, res) => {
  const current = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const next = typeof req.body?.new_password === 'string' ? req.body.new_password : '';
  if (!current || !next) {
    return res.status(400).json({ message: 'Password lama dan password baru wajib diisi.' });
  }
  if (next.length < PASSWORD_MIN) {
    return res.status(400).json({ message: `Password baru minimal ${PASSWORD_MIN} karakter.` });
  }
  if (next.length > PASSWORD_MAX) {
    return res.status(400).json({ message: `Password baru maksimal ${PASSWORD_MAX} karakter.` });
  }
  if (current.length > 200) return res.status(400).json({ message: 'Password lama salah.' });
  if (next === current) {
    return res.status(400).json({ message: 'Password baru harus berbeda dari password lama.' });
  }
  try {
    const r = await pool.query('SELECT id, role, password_hash FROM users WHERE id = $1', [req.user.id]);
    const user = r.rows[0];
    if (!user) return res.status(404).json({ message: 'Akun tidak ditemukan.' });
    const { ok } = await verifyPassword(current, user.password_hash);
    if (!ok) return res.status(400).json({ message: 'Password lama salah.', field: 'current_password' });

    const hash = await bcrypt.hash(next, BCRYPT_COST);
    await pool.query(
      'UPDATE users SET password_hash = $1, password_changed_at = $2 WHERE id = $3',
      [hash, nowToSecond(), user.id]
    );
    // Sesi lain otomatis keluar; sesi ini dapat token baru supaya tetap masuk
    return res.json({ message: 'Password berhasil diganti.', token: signToken(user) });
  } catch (error) {
    console.error('changePassword error:', error);
    return res.status(500).json({ message: 'Gagal mengganti password.' });
  }
};

// Foto profil: browser sudah memotong & mengecilkan gambar (±320 px). Server hanya menerima
// data URL JPEG/PNG/WEBP yang kecil, supaya database tidak membengkak.
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const AVATAR_MAX = 400 * 1024; // panjang teks maksimal (±300 KB gambar)

const updateAvatar = async (req, res) => {
  const image = typeof req.body?.image === 'string' ? req.body.image : '';
  if (!image || !AVATAR_RE.test(image)) {
    return res.status(400).json({ message: 'Format foto tidak didukung. Gunakan JPG atau PNG.' });
  }
  if (image.length > AVATAR_MAX) {
    return res.status(413).json({ message: 'Ukuran foto terlalu besar.' });
  }
  try {
    await pool.query('UPDATE users SET avatar = $1 WHERE id = $2', [image, req.user.id]);
    return res.json({ message: 'Foto profil diperbarui.', avatar: image });
  } catch (error) {
    console.error('updateAvatar error:', error);
    return res.status(500).json({ message: 'Gagal menyimpan foto profil.' });
  }
};

const deleteAvatar = async (req, res) => {
  try {
    await pool.query('UPDATE users SET avatar = NULL WHERE id = $1', [req.user.id]);
    return res.json({ message: 'Foto profil dihapus.', avatar: null });
  } catch (error) {
    console.error('deleteAvatar error:', error);
    return res.status(500).json({ message: 'Gagal menghapus foto profil.' });
  }
};

// ---------------------------------------------------------------------------
// Status online: browser mengirim "detak" tiap ±45 detik selama website terbuka.
// active=false -> tab terbuka tapi tidak dipakai (disembunyikan / tidak ada gerakan ±5 menit).
// ---------------------------------------------------------------------------
const heartbeat = async (req, res) => {
  const active = req.body?.active !== false;
  try {
    await pool.query(
      active
        ? 'UPDATE users SET last_seen_at = NOW(), last_active_at = NOW() WHERE id = $1'
        : 'UPDATE users SET last_seen_at = NOW() WHERE id = $1',
      [req.user.id]
    );
    return res.status(204).end();
  } catch (error) {
    console.error('heartbeat error:', error);
    return res.status(500).json({ message: 'Gagal memperbarui status online.' });
  }
};

// Keluar -> langsung tampil Offline (tanpa menunggu detak berhenti)
const logout = async (req, res) => {
  try {
    await pool.query('UPDATE users SET logged_out_at = NOW() WHERE id = $1', [req.user.id]);
  } catch (error) {
    console.error('logout error:', error);
  }
  return res.status(204).end();
};

module.exports = { login, getMe, updateMe, changePassword, updateAvatar, deleteAvatar, heartbeat, logout, nowToSecond };
