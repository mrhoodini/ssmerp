const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { rolesOf, hasAnyRole } = require('../config/roles');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET belum diatur atau kurang dari 32 karakter (lihat .env.example).');
  }
  return secret;
}

// Dipanggil saat server start supaya salah konfigurasi langsung ketahuan.
function assertAuthConfig() {
  getSecret();
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    getSecret(),
    { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
  );
}

// Wajib login. Role & status user selalu diambil dari database (bukan dari token),
// jadi user yang dinonaktifkan / diubah rolenya langsung berlaku tanpa menunggu token habis.
const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
    }

    let payload;
    try {
      payload = jwt.verify(token, getSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ message: 'Sesi tidak valid atau sudah berakhir. Silakan login ulang.' });
    }

    const result = await pool.query(
      'SELECT id, username, full_name, role, roles, is_active, password_changed_at FROM users WHERE id = $1',
      [payload.sub]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Akun tidak aktif atau tidak ditemukan.' });
    }
    // Password diganti / direset setelah token ini dibuat -> sesi lama tidak berlaku lagi
    if (user.password_changed_at && payload.iat < Math.floor(new Date(user.password_changed_at).getTime() / 1000)) {
      return res.status(401).json({ message: 'Password akun ini sudah diganti. Silakan login ulang.' });
    }
    delete user.password_changed_at;
    user.roles = rolesOf(user);

    req.user = user;
    return next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

// Batasi berdasarkan role (user boleh punya banyak role; cukup punya salah satu. Admin selalu lolos).
// Pakai SETELAH authenticate.
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !hasAnyRole(req.user, ...roles)) {
    return res.status(403).json({ message: 'Anda tidak memiliki izin untuk aksi ini.' });
  }
  return next();
};

module.exports = { authenticate, requireRole, signToken, assertAuthConfig };
