const pool = require('./db');

// Menambah kolom audit (siapa & kapan input / ubah) ke tabel produksi_harian dan wip_harian.
// Aman dijalankan berulang kali (IF NOT EXISTS). Data lama tidak diubah:
// created_by / updated_by baris lama dibiarkan kosong karena memang tidak pernah tercatat.
const TABLES = ['produksi_harian', 'wip_harian'];

async function ensureAuditColumns() {
  for (const t of TABLES) {
    await pool.query(`
      ALTER TABLE ${t}
        ADD COLUMN IF NOT EXISTS created_by INTEGER,
        ADD COLUMN IF NOT EXISTS created_by_name TEXT,
        ADD COLUMN IF NOT EXISTS updated_by INTEGER,
        ADD COLUMN IF NOT EXISTS updated_by_name TEXT,
        ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ
    `);
    // Baris lama: waktu dibuat tidak diketahui -> pakai updated_at sebagai perkiraan terbaik
    await pool.query(`UPDATE ${t} SET created_at = COALESCE(updated_at, NOW()) WHERE created_at IS NULL`);
    await pool.query(`ALTER TABLE ${t} ALTER COLUMN created_at SET DEFAULT NOW()`);
  }
}

// Kolom tambahan akun: waktu login terakhir, waktu password terakhir diganti, dan foto profil
// (avatar = gambar kecil JPEG ±20–60 KB dalam bentuk data URL, sudah dikecilkan di browser).
// password_changed_at dipakai untuk mengeluarkan sesi lama setelah password diganti / direset.
// last_seen_at / last_active_at / logged_out_at = status Online / Idle / Offline di Manajemen User
// (diisi oleh "detak" kecil dari browser tiap ±45 detik selama website terbuka).
async function ensureUserColumns() {
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS avatar TEXT,
      ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS logged_out_at TIMESTAMPTZ
  `);
}

module.exports = { ensureAuditColumns, ensureUserColumns };
