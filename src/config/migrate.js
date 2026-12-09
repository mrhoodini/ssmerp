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

module.exports = { ensureAuditColumns };
