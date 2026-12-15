const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { signToken } = require('../middlewear/auth');
const { rolesOf } = require('../config/roles');
const { buildProfile } = require('../utils/profileData');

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
      'SELECT id, username, password_hash, full_name, role, roles, is_active, avatar FROM users WHERE username = $1',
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
        role: rolesOf(user)[0],
        roles: rolesOf(user),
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
    const data = await buildProfile(req.user.id);
    if (!data) return res.status(404).json({ message: 'Akun tidak ditemukan.' });
    return res.json(data);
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
      'UPDATE users SET full_name = $1 WHERE id = $2 RETURNING id, username, full_name, role, roles',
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
    const r = await pool.query('SELECT id, role, roles, password_hash FROM users WHERE id = $1', [req.user.id]);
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
const AVATAR_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
const AVATAR_MAX = 400 * 1024; // panjang teks maksimal (±300 KB gambar) — JPG/PNG hasil potong di browser
// GIF bergerak disimpan apa adanya (tidak bisa dikecilkan tanpa menghilangkan animasi): maksimal ±1 MB
const AVATAR_GIF_MAX = Math.ceil((1024 * 1024 * 4) / 3) + 64;
const isRealGif = (image) => {
  const head = Buffer.from(image.slice(image.indexOf(',') + 1, image.indexOf(',') + 13), 'base64').toString('latin1');
  return head.startsWith('GIF87a') || head.startsWith('GIF89a');
};

const updateAvatar = async (req, res) => {
  const image = typeof req.body?.image === 'string' ? req.body.image : '';
  if (!image || !AVATAR_RE.test(image)) {
    return res.status(400).json({ message: 'Format foto tidak didukung. Gunakan JPG, PNG, atau GIF.' });
  }
  const gif = image.startsWith('data:image/gif;');
  if (gif && !isRealGif(image)) {
    return res.status(400).json({ message: 'File ini bukan GIF yang valid.' });
  }
  if (image.length > (gif ? AVATAR_GIF_MAX : AVATAR_MAX)) {
    return res.status(413).json({ message: gif ? 'Ukuran GIF terlalu besar (maksimal 1 MB).' : 'Ukuran foto terlalu besar.' });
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
// page  = halaman yang sedang dibuka (mis. "/input-produksi?edit=12"); hanya dikirim tab yang terlihat,
//         tab tersembunyi tidak menimpa halaman dari tab yang sedang dipakai.
// doing = sedang mengerjakan apa (mis. "Mengedit barang SPR001"), dirty = ada isian belum disimpan.
const heartbeat = async (req, res) => {
  const body = req.body || {};
  const active = body.active !== false;
  const page = typeof body.page === 'string' && body.page.startsWith('/') ? body.page.slice(0, 200) : null;
  const doing = typeof body.doing === 'string' && body.doing.trim() ? body.doing.trim().slice(0, 160) : null;
  const dirty = body.dirty === true;
  try {
    const seen = active ? 'last_seen_at = NOW(), last_active_at = NOW()' : 'last_seen_at = NOW()';
    if (page) {
      await pool.query(
        `UPDATE users SET ${seen},
                current_since = CASE WHEN current_path IS DISTINCT FROM $2 OR current_doing IS DISTINCT FROM $3
                                       OR current_dirty IS DISTINCT FROM $4 OR current_since IS NULL
                                     THEN NOW() ELSE current_since END,
                current_path = $2, current_doing = $3, current_dirty = $4
          WHERE id = $1`,
        [req.user.id, page, doing, dirty]
      );
    } else {
      await pool.query(`UPDATE users SET ${seen} WHERE id = $1`, [req.user.id]);
    }
    return res.status(204).end();
  } catch (error) {
    console.error('heartbeat error:', error);
    return res.status(500).json({ message: 'Gagal memperbarui status online.' });
  }
};

// Keluar -> langsung tampil Offline (tanpa menunggu detak berhenti)
const logout = async (req, res) => {
  try {
    await pool.query(
      'UPDATE users SET logged_out_at = NOW(), current_path = NULL, current_doing = NULL, current_dirty = FALSE, current_since = NULL WHERE id = $1',
      [req.user.id]
    );
  } catch (error) {
    console.error('logout error:', error);
  }
  return res.status(204).end();
};

// Tema tampilan milik user (dipakai bersama di HP & PC). Bentuknya sama dengan cleanTheme() di client/src/lib/theme.js.
// null = tampilan bawaan. Hanya isi yang dikenal yang disimpan.
const THEME_HEX = /^#[0-9a-f]{6}$/i;
function parseTheme(raw) {
  if (raw === null) return { theme: null };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Data tema tidak valid.' };
  const { mode, palette, satu, custom } = raw;
  if (!['light', 'dark', 'auto'].includes(mode)) return { error: 'Mode tema tidak dikenal.' };
  if (typeof palette !== 'string' || !/^[a-z]{2,16}$/.test(palette)) return { error: 'Warna tema tidak dikenal.' };
  const theme = { mode, palette, satu: satu === true, custom: null };
  if (custom !== null && custom !== undefined) {
    const warna = [custom.accent, custom.sidebar, custom.bg];
    if (!warna.every((v) => typeof v === 'string' && THEME_HEX.test(v))) return { error: 'Kode warna tidak valid.' };
    const [accent, sidebar, bg] = warna.map((v) => v.toLowerCase());
    theme.custom = { accent, sidebar, bg };
  }
  if (palette === 'custom' && !theme.custom) return { error: 'Warna buatan sendiri belum diisi.' };
  return { theme };
}

const getTheme = async (req, res) => {
  try {
    const r = await pool.query('SELECT theme FROM users WHERE id = $1', [req.user.id]);
    return res.json({ theme: r.rows[0]?.theme || null });
  } catch (error) {
    console.error('getTheme error:', error);
    return res.status(500).json({ message: 'Gagal mengambil tema.' });
  }
};

const updateTheme = async (req, res) => {
  const { theme, error } = parseTheme(req.body?.theme);
  if (error) return res.status(400).json({ message: error });
  try {
    await pool.query('UPDATE users SET theme = $2 WHERE id = $1', [req.user.id, theme && JSON.stringify(theme)]);
    return res.json({ theme });
  } catch (err) {
    console.error('updateTheme error:', err);
    return res.status(500).json({ message: 'Gagal menyimpan tema.' });
  }
};

module.exports = { login, getMe, updateMe, changePassword, updateAvatar, deleteAvatar, heartbeat, logout, nowToSecond, getTheme, updateTheme };
