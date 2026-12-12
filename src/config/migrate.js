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
// current_path / current_doing / current_dirty / current_since = aktivitas saat ini (halaman yang dibuka,
// sedang mengisi / mengedit apa, ada isian belum disimpan, sejak kapan) — tampil di Manajemen User.
async function ensureUserColumns() {
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS avatar TEXT,
      ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS logged_out_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS roles TEXT[],
      ADD COLUMN IF NOT EXISTS current_path TEXT,
      ADD COLUMN IF NOT EXISTS current_doing TEXT,
      ADD COLUMN IF NOT EXISTS current_dirty BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS current_since TIMESTAMPTZ
  `);

  // Satu user bisa punya banyak role. Kolom `role` lama tetap dipertahankan sebagai role utama
  // (= role pertama) supaya kode lama tetap jalan. Role "operator" sudah dihapus -> menjadi "produksi".
  await pool.query(`
    UPDATE users
    SET roles = ARRAY[CASE WHEN lower(role) = 'operator' THEN 'produksi' ELSE lower(role) END]
    WHERE roles IS NULL OR cardinality(roles) = 0
  `);
  await pool.query(`
    UPDATE users
    SET roles = array_replace(roles, 'operator', 'produksi')
    WHERE 'operator' = ANY(roles)
  `);
  await pool.query(`UPDATE users SET role = roles[1] WHERE role IS DISTINCT FROM roles[1]`);
  await pool.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'produksi'`);
}

// Inventory Spare Part — Master Gudang (sheet "Master Barang" di Excel).
//  master_barang_kode : tabel bantu Kode (3 huruf awal kode barang) -> Detail
//  master_barang      : daftar barang (kode, nama, satuan, qty awal, kategori, harga, minimum stok)
async function ensureGudangTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master_barang_kode (
      kode        VARCHAR(3) PRIMARY KEY,
      detail      TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master_barang (
      kode_barang     VARCHAR(20) PRIMARY KEY,
      nama_barang     TEXT NOT NULL,
      satuan          TEXT NOT NULL DEFAULT '',
      qty_awal        NUMERIC(18,4) NOT NULL DEFAULT 0,
      kategori        TEXT NOT NULL DEFAULT '',
      harga_barang    NUMERIC(18,2) NOT NULL DEFAULT 0,
      minimum_stok    NUMERIC(18,4) NOT NULL DEFAULT 0,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by_name TEXT,
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
}

// Transaksi Masuk & Keluar (sheet "Transaksi Masuk" + "Transaksi Masuk Harga" + "Transaksi Keluar").
// Barang di transaksi harus ada di master_barang; barang yang sudah punya transaksi tidak bisa dihapus (RESTRICT).
// Harga satuan disimpan di baris transaksi masuk (sheet "Transaksi Masuk Harga"); total harga = qty x harga satuan.
// Consumption (transaksi keluar) tidak disimpan: selalu dihitung otomatis saat laporan dibuka.
async function ensureTransaksiTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transaksi_masuk (
      id              SERIAL PRIMARY KEY,
      tanggal         DATE NOT NULL,
      no_sj           TEXT,
      kode_barang     VARCHAR(20) NOT NULL REFERENCES master_barang(kode_barang) ON UPDATE CASCADE ON DELETE RESTRICT,
      qty             NUMERIC(18,4) NOT NULL DEFAULT 0,
      nama_supplier   TEXT,
      nama_pic        TEXT,
      catatan         TEXT,
      harga_satuan    NUMERIC(18,2),
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_trx_masuk_tgl ON transaksi_masuk (tanggal)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_trx_masuk_kode ON transaksi_masuk (kode_barang)');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transaksi_keluar (
      id              SERIAL PRIMARY KEY,
      tanggal         DATE NOT NULL,
      no_pb           TEXT,
      kode_barang     VARCHAR(20) NOT NULL REFERENCES master_barang(kode_barang) ON UPDATE CASCADE ON DELETE RESTRICT,
      qty             NUMERIC(18,4) NOT NULL DEFAULT 0,
      departemen      TEXT,
      area            TEXT,
      shift           TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_trx_keluar_tgl ON transaksi_keluar (tanggal)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_trx_keluar_kode ON transaksi_keluar (kode_barang)');
}

// Saldo awal bulanan (lihat utils/stokPeriode.js) + harga satuan transaksi masuk dengan 6 desimal
// (harga sering dihitung dari total nota / qty, mis. 15.000 / 36 = 416,666667).
async function ensurePeriodeTables() {
  const scale = await pool.query(
    `SELECT numeric_scale FROM information_schema.columns WHERE table_name = 'transaksi_masuk' AND column_name = 'harga_satuan'`
  );
  if (scale.rows[0] && Number(scale.rows[0].numeric_scale) !== 6) {
    await pool.query('ALTER TABLE transaksi_masuk ALTER COLUMN harga_satuan TYPE NUMERIC(18,6)');
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS gudang_setting (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stok_awal_periode (
      periode     DATE NOT NULL,
      kode_barang VARCHAR(20) NOT NULL REFERENCES master_barang(kode_barang) ON UPDATE CASCADE ON DELETE CASCADE,
      qty         NUMERIC(18,4) NOT NULL DEFAULT 0,
      harga       NUMERIC(18,6) NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (periode, kode_barang)
    )
  `);
  // Periode aktif awal = bulan transaksi paling awal (qty awal Master Gudang = stok awal bulan itu),
  // atau bulan ini kalau belum ada transaksi.
  await pool.query(`
    INSERT INTO gudang_setting (key, value)
    SELECT 'periode_aktif', to_char(date_trunc('month', COALESCE(
      (SELECT MIN(tanggal) FROM (SELECT tanggal FROM transaksi_masuk UNION ALL SELECT tanggal FROM transaksi_keluar) x),
      CURRENT_DATE)), 'YYYY-MM-DD')
    ON CONFLICT (key) DO NOTHING
  `);
}

// Catatan aktivitas halaman gudang (untuk lonceng "Aktivitas Terbaru"): siapa menginput / mengubah /
// mengisi harga / menghapus apa. Satu baris per dokumen (No SJ / No PB) atau per rangkaian edit beruntun.
async function ensureAktivitasTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS gudang_aktivitas (
      id         BIGSERIAL PRIMARY KEY,
      jenis      TEXT NOT NULL,              -- masuk | keluar | master | kode
      aksi       TEXT NOT NULL,              -- input | edit | harga | hapus
      tanggal    DATE,                       -- tanggal transaksi (untuk membuka laporan di tanggal itu)
      ref        TEXT,                       -- No SJ / No PB / kode barang / kode prefix
      keterangan TEXT,                       -- nama barang / detail kode / "s/d tanggal"
      jumlah     INTEGER NOT NULL DEFAULT 1, -- jumlah baris / barang
      user_id    INTEGER,
      user_name  TEXT,
      waktu      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS gudang_aktivitas_waktu_idx ON gudang_aktivitas (waktu DESC)');
}

module.exports = {
  ensureAuditColumns, ensureUserColumns, ensureGudangTables, ensureTransaksiTables, ensurePeriodeTables, ensureAktivitasTable,
};
