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
      'SELECT id, username, password_hash, full_name, role, is_active FROM users WHERE username = $1',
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

    return res.json({
      message: 'Login berhasil',
      token: signToken(user),
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

module.exports = { login };
