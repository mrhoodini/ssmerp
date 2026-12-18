const pool = require('./db');
const { normRincian, HARGA_AWAL } = require('../utils/rekapVolume');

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
      ADD COLUMN IF NOT EXISTS current_since TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS theme JSONB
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
  // Role "Stok Veneer Core" digabung ke "Stok Veneer" (satu role untuk Veneer F/B dan Veneer Core)
  await pool.query(`
    UPDATE users
    SET roles = CASE WHEN 'stok_veneer' = ANY(roles) THEN array_remove(roles, 'stok_core') ELSE array_replace(roles, 'stok_core', 'stok_veneer') END
    WHERE 'stok_core' = ANY(roles)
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

// Inventory Ply & Veneer: stok per crate (sheet "Data Stok" di Excel Monitoring Aging & Jumlah Stok Warehouse
// Plywood / Veneer) + daftar grade per jenis (sheet "Master Grade"). Kubikasi, status, aging & kategori aging
// TIDAK disimpan — selalu dihitung dari tebal, isi, tanggal produksi & tanggal keluar (lihat utils/plyVeneer.js).
// Grade bawaan = isi sheet Master Grade kedua Excel; hanya diisi kalau jenis itu belum punya grade sama sekali.
const DEFAULT_GRADES = {
  plywood: ['UTY L', 'UTY', 'REJECT', 'UTY 1-A', 'UTY 1-B', 'UTY E', 'UTY 1', 'AFKIR'],
  veneer: ['Uty Export', 'Uty Better', 'Uty Jual', 'Uty-E jual', 'Uty', 'Uty Pakai', 'Uty1', 'Uty1 pakai', 'Uty1 Jual',
    'Back Export', 'Back Jual', 'Back Pakai', 'Back', 'Back E Jual', 'Long Core', 'All Grade', 'Face Kruing', 'Back Kruing'],
};
async function ensurePlyVeneerTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ply_veneer_grade (
      id         SERIAL PRIMARY KEY,
      jenis      TEXT NOT NULL CHECK (jenis IN ('plywood', 'veneer')),
      nama       TEXT NOT NULL,
      urutan     INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS ply_veneer_grade_nama_uq ON ply_veneer_grade (jenis, lower(nama))');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ply_veneer_crate (
      id              SERIAL PRIMARY KEY,
      jenis           TEXT NOT NULL CHECK (jenis IN ('plywood', 'veneer')),
      no_crate        TEXT NOT NULL,
      tgl_produksi    DATE,
      tebal           NUMERIC(8,2) NOT NULL,
      grade           TEXT NOT NULL,
      isi             NUMERIC(14,2) NOT NULL,
      tgl_keluar      DATE,
      keterangan      TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ,
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  // Jenis kayu (hanya Plywood): daftar dikelola di Input Stok Plywood; awalnya Sengon / Kruing / Mahoni.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ply_veneer_kayu (
      id         SERIAL PRIMARY KEY,
      jenis      TEXT NOT NULL DEFAULT 'plywood' CHECK (jenis = 'plywood'),
      nama       TEXT NOT NULL,
      urutan     INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS ply_veneer_kayu_nama_uq ON ply_veneer_kayu (jenis, lower(nama))');
  if (!(await pool.query('SELECT 1 FROM ply_veneer_kayu LIMIT 1')).rowCount) {
    await pool.query("INSERT INTO ply_veneer_kayu (nama, urutan) VALUES ('Sengon', 1), ('Kruing', 2), ('Mahoni', 3) ON CONFLICT DO NOTHING");
  }
  // Crate Plywood lama dianggap Sengon (sekali, saat kolom dibuat).
  const adaKayu = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'ply_veneer_crate' AND column_name = 'jenis_kayu'");
  if (!adaKayu.rowCount) {
    await pool.query('ALTER TABLE ply_veneer_crate ADD COLUMN jenis_kayu TEXT');
    await pool.query("UPDATE ply_veneer_crate SET jenis_kayu = 'Sengon' WHERE jenis = 'plywood'");
  }
  // Asal crate (produksi / rework / retur) dan tujuan keluar. Data lama dibiarkan kosong.
  await pool.query('ALTER TABLE ply_veneer_crate ADD COLUMN IF NOT EXISTS asal TEXT');
  await pool.query('ALTER TABLE ply_veneer_crate ADD COLUMN IF NOT EXISTS tujuan_keluar TEXT');
  // Diisi hanya untuk crate dari tombol "Stok Awal": tanggal 1 bulan itu (dihitung stok awal, bukan penerimaan).
  await pool.query('ALTER TABLE ply_veneer_crate ADD COLUMN IF NOT EXISTS stok_awal DATE');
  await pool.query('CREATE INDEX IF NOT EXISTS ply_veneer_crate_jenis_keluar_idx ON ply_veneer_crate (jenis, tgl_keluar)');
  await pool.query('CREATE INDEX IF NOT EXISTS ply_veneer_crate_no_idx ON ply_veneer_crate (jenis, upper(no_crate))');
  for (const [jenis, list] of Object.entries(DEFAULT_GRADES)) {
    const has = await pool.query('SELECT 1 FROM ply_veneer_grade WHERE jenis = $1 LIMIT 1', [jenis]);
    if (has.rowCount) continue;
    for (let i = 0; i < list.length; i += 1) {
      await pool.query(
        'INSERT INTO ply_veneer_grade (jenis, nama, urutan) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [jenis, list[i], i + 1]
      );
    }
  }
}

// Veneer Core (basah, kering, jadi): stok per crate seperti sheet "AGING STOK", dan daftar supplier seperti sheet "Setup" di Excel
// Laporan Mutasi Veneer SSM. Kubikasi, status & umur stok tidak disimpan (lihat utils/veneerCore.js).
//  - kode supplier = satu supplier + jenis + ukuran (B4X4002 = Makmur Santosa, basah, 4X4), jadi satu supplier bisa punya beberapa kode
//  - crate basah & kering wajib punya supplier; core jadi boleh kosong (produksi sendiri) dan punya grade
//  - isi = jumlah aktual (dipakai menghitung stok), isi_invoice = jumlah di surat jalan supplier (boleh kosong)
const CORE_SUPPLIER_AWAL = {
  K4X8: ['ALBASIA KARUNIA ABADI, CV', 'MITRA PASIR DATAR LESTARI, PT', 'MITRA PERSADA 2, PK', 'MITRA JAYA LESTARI SALOPA, CV', 'KARYA BHAKTI MANUNGGAL', 'ALAM SENGON ABADI'],
  K4X4: ['MITRA PASIR DATAR LESTARI, PT', 'MITRA PERSADA 2, PK', 'KARYA BHAKTI MANUNGGAL', 'MITRA JAYA LESTARI SALOPA, CV', 'SAMSIADI', 'ALBASIA KARUNIA ABADI, CV', 'ALAM SENGON ABADI', 'IPKS',
    'PRIMA DAYA SENTOSA, CV', 'KARUNIA ABADI', 'CAHAYA ABADI, CV', 'BERKAH ANUGERAH, CV'],
  B4X8: ['MAKMUR SANTOSA, UD', 'GUNUNG KAYU MAS, CV', 'DUA DELAPAN LESTARI, CV', 'MITRA JAYA LESTARI SALOPA, CV', 'SUMBER KAYU MAS, UD'],
  B4X4: ['DUA DELAPAN LESTARI, CV', 'MAKMUR SANTOSA, UD', 'GUNUNG KAYU MAS, CV', 'PUTRA ALBA MANDIRI, CV', 'BOCAH GUNUNG', 'LUGAS, PK', 'MANDIRI DANASRI, TB', 'ALAM SENGON ABADI', 'PUTRA JAYA MANDIRI, UD',
    'SAMJAYA, UD', 'SUMBER KAYU MAS, UD', 'DEDE MUHAEMIN, PK', 'MAKMUR JAYA ABADI, CV', 'SEMESTA PERMANA SEJAHTERA, CV', 'AURA SETIA KAWAN LESTARI, PT', 'SURYAMAS JAYA ABADI, PT', 'MITRA ALBA WONOSOBO, UD',
    'GENERASI TERUS DJAYA, UD', 'KARYA ABADI MULYA, CV', 'SENGON BALAP, UD'],
  J4X8: ['SUMBER GRAHA SEJAHTERA, PT'],
};
async function ensureVeneerCoreTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS veneer_core_supplier (
      id              SERIAL PRIMARY KEY,
      jenis           TEXT NOT NULL CHECK (jenis IN ('basah', 'kering', 'jadi')),
      ukuran          TEXT NOT NULL CHECK (ukuran IN ('4X4', '4X8')),
      kode            TEXT NOT NULL,
      nama            TEXT NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by_name TEXT,
      CHECK (jenis <> 'jadi' OR ukuran = '4X8')
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS veneer_core_supplier_kode_uq ON veneer_core_supplier (upper(kode))');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS veneer_core_crate (
      id              SERIAL PRIMARY KEY,
      jenis           TEXT NOT NULL CHECK (jenis IN ('basah', 'kering', 'jadi')),
      no_crate        TEXT NOT NULL,
      tgl_masuk       DATE NOT NULL,
      supplier_id     INTEGER REFERENCES veneer_core_supplier (id) ON DELETE RESTRICT,
      ukuran          TEXT NOT NULL CHECK (ukuran IN ('4X4', '4X8')),
      tebal           NUMERIC(8,2) NOT NULL,
      grade           TEXT,
      isi_invoice     INTEGER,
      isi             INTEGER NOT NULL CHECK (isi > 0),
      tgl_keluar      DATE,
      keterangan      TEXT,
      stok_awal       DATE,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ,
      updated_by      INTEGER,
      updated_by_name TEXT,
      CHECK (jenis = 'jadi' OR supplier_id IS NOT NULL),
      CHECK (jenis <> 'jadi' OR (ukuran = '4X8' AND grade IS NOT NULL))
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS veneer_core_crate_jenis_idx ON veneer_core_crate (jenis, tgl_keluar)');
  await pool.query('CREATE INDEX IF NOT EXISTS veneer_core_crate_no_idx ON veneer_core_crate (jenis, upper(no_crate))');
  // Isi awal dari sheet "Setup", hanya selama daftarnya masih kosong
  if (!(await pool.query('SELECT 1 FROM veneer_core_supplier LIMIT 1')).rowCount) {
    const HURUF = { B: 'basah', K: 'kering', J: 'jadi' };
    const rows = Object.entries(CORE_SUPPLIER_AWAL).flatMap(([awalan, list]) => list.map((nama, i) => ({
      jenis: HURUF[awalan[0]], ukuran: awalan.slice(1), kode: `${awalan}${String(i + 1).padStart(3, '0')}`, nama,
    })));
    await pool.query(
      `INSERT INTO veneer_core_supplier (jenis, ukuran, kode, nama, created_by_name)
       SELECT jenis, ukuran, kode, nama, 'Excel Setup' FROM jsonb_to_recordset($1::jsonb) AS x(jenis text, ukuran text, kode text, nama text)
       ON CONFLICT DO NOTHING`,
      [JSON.stringify(rows)]
    );
  }
}

// Inventory Log: masuk per No Induk (sheet masuk di SSM Stok Log / SSM Rekap Volume) + pergerakan keluar / jual.
// Stok TIDAK disimpan: selalu dihitung = saldo awal + masuk - keluar - jual (lihat utils/stokLog.js).
// log_keluar.masuk_id boleh kosong (keluar dari stok awal / No Induk tahun lalu yang tidak ada data masuknya).
const LOG_ALAMAT_AWAL = [
  'BANJARNEGARA', 'BANYUMAS', 'BEDAGAS', 'BOBOTSARI', 'BUKATEJA', 'CIAMIS', 'CILACAP', 'CILONGOK', 'DADAN HERDIANA', 'KARANG ANYAR', 'KEBUMEN',
  'LARANGAN', 'MAJENANG', 'PACITAN', 'PANGANDARAN', 'PURBALINGGA', 'PURWOREJO', 'SERANG', 'SUMATRA', 'SUMEDANG', 'TASIKMALAYA', 'WONOSOBO',
];
async function ensureLogTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS log_masuk (
      id              SERIAL PRIMARY KEY,
      tgl             DATE NOT NULL,
      no_induk        TEXT,
      pcs             NUMERIC(12,2) NOT NULL CHECK (pcs >= 0),
      volume          NUMERIC(12,3) NOT NULL,
      keterangan      TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ,
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  // Rincian penerimaan (SSM Rekap Volume): pemasok, kendaraan, nota, dan rincian per diameter [{ b, btg, qty, price }]
  await pool.query(`
    ALTER TABLE log_masuk
      ADD COLUMN IF NOT EXISTS no_pol      TEXT,
      ADD COLUMN IF NOT EXISTS no_nota     TEXT,
      ADD COLUMN IF NOT EXISTS supplier    TEXT,
      ADD COLUMN IF NOT EXISTS alamat      TEXT,
      ADD COLUMN IF NOT EXISTS grouping    TEXT,
      ADD COLUMN IF NOT EXISTS rincian     JSONB,
      ADD COLUMN IF NOT EXISTS bayar_tgl   DATE,
      ADD COLUMN IF NOT EXISTS bayar_total NUMERIC(14,0) NOT NULL DEFAULT 0
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS log_masuk_tgl_idx ON log_masuk (tgl)');
  await pool.query('CREATE INDEX IF NOT EXISTS log_masuk_no_idx ON log_masuk (upper(no_induk))');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS log_keluar (
      id              SERIAL PRIMARY KEY,
      masuk_id        INTEGER REFERENCES log_masuk(id) ON DELETE CASCADE,
      tipe            TEXT NOT NULL CHECK (tipe IN ('keluar', 'jual')),
      tgl             DATE NOT NULL,
      no_induk        TEXT,
      pcs             NUMERIC(12,2) NOT NULL CHECK (pcs >= 0),
      volume          NUMERIC(12,3) NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS log_keluar_tgl_idx ON log_keluar (tgl)');
  await pool.query('CREATE INDEX IF NOT EXISTS log_keluar_masuk_idx ON log_keluar (masuk_id)');
  await pool.query('CREATE TABLE IF NOT EXISTS log_setting (kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL)');
  // Saldo awal = stok log di awal pencatatan (Excel SSM Stok Log, saldo awal Januari 2026)
  await pool.query(
    `INSERT INTO log_setting (kunci, nilai) VALUES ('saldo_tgl', '2026-01-01'), ('saldo_pcs', '1184.98'), ('saldo_volume', '182.692')
     ON CONFLICT (kunci) DO NOTHING`
  );
  // Desember 2026: Jenis kayu dan panjang log (cm) per No Induk. Data lama dianggap panjang 260 cm (semua log P.260).
  // Kolom no_nota tidak dipakai lagi di website / export, tapi isinya dibiarkan (tidak dihapus).
  await pool.query(`
    ALTER TABLE log_masuk
      ADD COLUMN IF NOT EXISTS jenis_kayu TEXT,
      ADD COLUMN IF NOT EXISTS panjang    NUMERIC(6,1) NOT NULL DEFAULT 260
  `);
  // Daftar jenis kayu: di Input Stok Log jenis kayu dipilih dari daftar ini (bisa ditambah lewat website)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS log_jenis_kayu (
      id              SERIAL PRIMARY KEY,
      nama            TEXT NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by_name TEXT
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS log_jenis_kayu_nama_uq ON log_jenis_kayu (upper(nama))');
  const nJenis = (await pool.query('SELECT COUNT(*)::int AS n FROM log_jenis_kayu')).rows[0].n;
  if (nJenis === 0) {
    await pool.query(
      "INSERT INTO log_jenis_kayu (nama, created_by_name) SELECT unnest($1::text[]), 'Awal' ON CONFLICT DO NOTHING",
      [['Albazia', 'Jabon', 'Jenitri', 'Sengon', 'Mahoni']]
    );
  }
  // Daftar harga log terbaru (pembanding di Tambah Masuk). Diisi sekali; sesudah itu diubah lewat website.
  await pool.query("INSERT INTO log_setting (kunci, nilai) VALUES ('harga_log', $1) ON CONFLICT (kunci) DO NOTHING", [JSON.stringify(HARGA_AWAL)]);
  // Desember 2026: diameter 20 dan 21 - 24 digabung jadi 20 - 24. Rincian lama dipindah sekali (aman diulang:
  // sesudah dipindah tidak ada lagi nama diameter lama, jadi tidak ada yang berubah).
  const lama = await pool.query(
    `SELECT id, rincian FROM log_masuk
      WHERE rincian @> '[{"b":"21 - 24"}]'::jsonb OR rincian @> '[{"b":"20"}]'::jsonb`
  );
  if (lama.rowCount) {
    const ids = lama.rows.map((r) => r.id);
    const baru = lama.rows.map((r) => JSON.stringify(normRincian(r.rincian)));
    await pool.query(
      `UPDATE log_masuk m SET rincian = v.r::jsonb
         FROM (SELECT unnest($1::int[]) AS id, unnest($2::text[]) AS r) v
        WHERE m.id = v.id`,
      [ids, baru]
    );
    console.log(`Inventory Log: ${lama.rowCount} No Induk dipindah ke diameter 20 - 24.`);
  }
  // Daftar alamat pemasok: di Input Stok Log alamat hanya bisa dipilih dari daftar ini (tambah lewat tombol "Tambah Alamat").
  // Isi awal = semua alamat di Excel SSM Rekap Volume 2026 + alamat yang sudah tercatat di log_masuk (hanya sekali, saat tabel masih kosong).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS log_alamat (
      id              SERIAL PRIMARY KEY,
      nama            TEXT NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by_name TEXT
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS log_alamat_nama_uq ON log_alamat (upper(nama))');
  const nAlamat = (await pool.query('SELECT COUNT(*)::int AS n FROM log_alamat')).rows[0].n;
  if (nAlamat === 0) {
    await pool.query(
      `INSERT INTO log_alamat (nama, created_by_name)
       SELECT DISTINCT x, 'Excel Rekap Volume' FROM (
         SELECT unnest($1::text[]) AS x
         UNION SELECT upper(btrim(regexp_replace(alamat, '\\s+', ' ', 'g'))) FROM log_masuk WHERE btrim(COALESCE(alamat, '')) <> ''
       ) a
       ON CONFLICT DO NOTHING`,
      [LOG_ALAMAT_AWAL]
    );
  }
}

// HRD: karyawan, kehadiran harian, dan pengaturan upah (Excel "Monitoring Kehadiran dan Upah"). Jam kerja, lembur, dan upah
// TIDAK disimpan — dihitung dari pengaturan yang berlaku di bulan itu (lihat utils/hrd.js).
//  hrd_kehadiran.departemen / jabatan = departemen saat hari itu, jadi karyawan yang pindah departemen tetap terhitung benar.
const UMK_AWAL = [
  ['Kab. Purbalingga', 2474721], ['Kab. Banyumas', 2260000], ['Kab. Cilacap', 2479106], ['Kab. Banjarnegara', 2038005],
  ['Kab. Kebumen', 2121947], ['Kota Semarang', 3243969], ['Kab. Kendal / Demak', 2760000],
].map(([nama, umk]) => ({ nama, umk }));
async function ensureHrdTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_karyawan (
      id              SERIAL PRIMARY KEY,
      nik             TEXT NOT NULL,
      nama            TEXT NOT NULL,
      departemen      TEXT NOT NULL CHECK (departemen IN ('veneer_fb', 'veneer_core', 'plywood', 'supporting')),
      jabatan         TEXT NOT NULL DEFAULT '',
      tgl_masuk       DATE,
      tgl_keluar      DATE,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ,
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  // jk = jenis kelamin (L / P), kelompok = kelompok kerja / shift (A, B, NS). Keduanya boleh kosong.
  await pool.query("ALTER TABLE hrd_karyawan ADD COLUMN IF NOT EXISTS jk TEXT CHECK (jk IN ('L', 'P'))");
  await pool.query("ALTER TABLE hrd_karyawan ADD COLUMN IF NOT EXISTS kelompok TEXT CHECK (kelompok IN ('A', 'B', 'NS'))");
  // borongan = bagian yang upahnya per pcs (bukan per hari): boiler, press_core, repair_fb, repair_core. Kosong = upah harian.
  // masa = tetap / training (training memakai UMK acuan training).
  await pool.query("ALTER TABLE hrd_karyawan ADD COLUMN IF NOT EXISTS borongan TEXT CHECK (borongan IN ('boiler', 'press_core', 'repair_fb', 'repair_core'))");
  await pool.query("ALTER TABLE hrd_karyawan ADD COLUMN IF NOT EXISTS masa TEXT NOT NULL DEFAULT 'tetap' CHECK (masa IN ('tetap', 'training'))");
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS hrd_karyawan_nik_uq ON hrd_karyawan (upper(nik))');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_kehadiran (
      id              SERIAL PRIMARY KEY,
      tanggal         DATE NOT NULL,
      karyawan_id     INTEGER NOT NULL REFERENCES hrd_karyawan(id) ON DELETE RESTRICT,
      departemen      TEXT NOT NULL CHECK (departemen IN ('veneer_fb', 'veneer_core', 'plywood', 'supporting')),
      jabatan         TEXT NOT NULL DEFAULT '',
      status          TEXT NOT NULL CHECK (status IN ('H', 'S', 'I', 'C', 'A', 'L', 'K')),
      masuk           TIME,
      pulang          TIME,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by      INTEGER,
      created_by_name TEXT,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT,
      UNIQUE (karyawan_id, tanggal),
      CHECK (status <> 'H' OR (masuk IS NOT NULL AND pulang IS NOT NULL))
    )
  `);
  // Status K (Kecelakaan Kerja) ditambahkan belakangan: tabel lama perlu aturan status yang baru
  await pool.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'hrd_kehadiran'::regclass AND contype = 'c'
                        AND pg_get_constraintdef(oid) LIKE '%''K''%') THEN
        ALTER TABLE hrd_kehadiran DROP CONSTRAINT IF EXISTS hrd_kehadiran_status_check;
        ALTER TABLE hrd_kehadiran ADD CONSTRAINT hrd_kehadiran_status_check CHECK (status IN ('H', 'S', 'I', 'C', 'A', 'L', 'K'));
      END IF;
    END $$`);
  // masa = status karyawan (tetap / training) PADA HARI ITU, supaya naik status di tengah bulan tidak mengubah hari sebelumnya
  await pool.query("ALTER TABLE hrd_kehadiran ADD COLUMN IF NOT EXISTS masa TEXT NOT NULL DEFAULT 'tetap' CHECK (masa IN ('tetap', 'training'))");
  await pool.query('CREATE INDEX IF NOT EXISTS hrd_kehadiran_tgl_idx ON hrd_kehadiran (tanggal, departemen)');
  // Upah borongan (Boiler Borongan, Press Core, Repair Face Back, Repair Core). Yang dihitung hanya karyawan berstatus Hadir.
  //  - boiler / press_core: total pcs per tanggal : jumlah karyawan Hadir di bagian itu x harga per pcs
  //  - repair_fb / repair_core: total pcs per meja : jumlah karyawan yang ditempatkan di meja itu x harga per pcs
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_borongan_pcs (
      tanggal         DATE NOT NULL,
      line            TEXT NOT NULL CHECK (line IN ('boiler', 'press_core')),
      pcs             NUMERIC(14,2) NOT NULL CHECK (pcs >= 0),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT,
      PRIMARY KEY (tanggal, line)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_borongan_meja (
      tanggal         DATE NOT NULL,
      line            TEXT NOT NULL CHECK (line IN ('repair_fb', 'repair_core')),
      meja            INTEGER NOT NULL CHECK (meja > 0),
      pcs             NUMERIC(14,2) NOT NULL CHECK (pcs >= 0),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT,
      PRIMARY KEY (tanggal, line, meja)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_borongan_tugas (
      tanggal         DATE NOT NULL,
      karyawan_id     INTEGER NOT NULL REFERENCES hrd_karyawan (id) ON DELETE CASCADE,
      line            TEXT NOT NULL CHECK (line IN ('repair_fb', 'repair_core')),
      meja            INTEGER NOT NULL CHECK (meja > 0),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT,
      PRIMARY KEY (tanggal, karyawan_id)
    )
  `);
  // Buku gaji: masa bayar yang dibuka & ditutup sendiri (lihat utils/hrdBuku.js). selesai kosong = sedang dibuka, hanya boleh satu.
  // hasil = angka laporan saat buku ditutup, supaya gaji yang sudah dibayar tidak ikut berubah.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_buku (
      id              SERIAL PRIMARY KEY,
      mulai           DATE NOT NULL UNIQUE,
      selesai         DATE CHECK (selesai >= mulai),
      dibuka_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      dibuka_oleh     TEXT,
      ditutup_at      TIMESTAMPTZ,
      ditutup_oleh    TEXT,
      karyawan        INTEGER,
      total           NUMERIC(16,0),
      hasil           JSONB,
      CHECK (ditutup_at IS NULL OR (selesai IS NOT NULL AND hasil IS NOT NULL))
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS hrd_buku_terbuka_uq ON hrd_buku ((selesai IS NULL)) WHERE selesai IS NULL');
  // berlaku = tanggal 1 bulan mulai berlaku. Nilai awal = sheet "Pengaturan" di Excel.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hrd_pengaturan (
      berlaku         DATE PRIMARY KEY,
      umk             NUMERIC(14,0) NOT NULL,
      hari_pembagi    NUMERIC(5,1) NOT NULL CHECK (hari_pembagi > 0),
      jam_masuk       TIME NOT NULL,
      jam_pulang      TIME NOT NULL,
      tarif_lembur    NUMERIC(14,2) NOT NULL,
      potongan_alpa   NUMERIC(14,2) NOT NULL DEFAULT 0,
      lembur_malam    BOOLEAN NOT NULL DEFAULT TRUE,
      maks_umk        BOOLEAN NOT NULL DEFAULT FALSE,
      dibayar         TEXT[] NOT NULL DEFAULT ARRAY['S', 'I', 'C', 'K'],
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by      INTEGER,
      updated_by_name TEXT
    )
  `);
  await pool.query(`
    INSERT INTO hrd_pengaturan (berlaku, umk, hari_pembagi, jam_masuk, jam_pulang, tarif_lembur, updated_by_name)
    SELECT '2026-12-01', 2474721, 25, '07:30', '15:30', 15000, 'Excel Pengaturan'
     WHERE NOT EXISTS (SELECT 1 FROM hrd_pengaturan)
  `);
  await pool.query("ALTER TABLE hrd_pengaturan ALTER COLUMN dibayar SET DEFAULT ARRAY['S', 'I', 'C', 'K']");
  // UMK acuan training (kosong = sama dengan UMK acuan) dan harga borongan per pcs (dibagi jumlah orang yang kerja hari itu)
  await pool.query('ALTER TABLE hrd_pengaturan ADD COLUMN IF NOT EXISTS umk_training NUMERIC(14,0)');
  await pool.query('ALTER TABLE hrd_pengaturan ADD COLUMN IF NOT EXISTS h_boiler NUMERIC(14,2) NOT NULL DEFAULT 280');
  await pool.query('ALTER TABLE hrd_pengaturan ADD COLUMN IF NOT EXISTS h_press_core NUMERIC(14,2) NOT NULL DEFAULT 280');
  await pool.query('ALTER TABLE hrd_pengaturan ADD COLUMN IF NOT EXISTS h_repair_fb NUMERIC(14,2) NOT NULL DEFAULT 550');
  await pool.query('ALTER TABLE hrd_pengaturan ADD COLUMN IF NOT EXISTS h_repair_core NUMERIC(14,2) NOT NULL DEFAULT 600');
  await pool.query('CREATE TABLE IF NOT EXISTS hrd_setting (kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL)');
  // Sekali saja: pengaturan yang sudah ada ikut membayar Kecelakaan Kerja (setelah itu bisa diubah di Pengaturan HRD)
  const sudahK = await pool.query("INSERT INTO hrd_setting (kunci, nilai) VALUES ('migrasi_status_k', '1') ON CONFLICT (kunci) DO NOTHING RETURNING kunci");
  // Sekali saja: karyawan di bagian Boiler Borongan / Press Core / Repair F/B / Repair Core dijadikan karyawan borongan
  const sudahB = await pool.query("INSERT INTO hrd_setting (kunci, nilai) VALUES ('migrasi_borongan', '1') ON CONFLICT (kunci) DO NOTHING RETURNING kunci");
  if (sudahB.rowCount) {
    await pool.query(`UPDATE hrd_karyawan SET borongan = CASE lower(trim(jabatan))
        WHEN 'boiler borongan' THEN 'boiler' WHEN 'press core' THEN 'press_core' WHEN 'repair f/b' THEN 'repair_fb' WHEN 'repair core' THEN 'repair_core' END
      WHERE lower(trim(jabatan)) IN ('boiler borongan', 'press core', 'repair f/b', 'repair core')`);
  }
  if (sudahK.rowCount) await pool.query("UPDATE hrd_pengaturan SET dibayar = array_append(dibayar, 'K') WHERE NOT ('K' = ANY(dibayar))");
  await pool.query("INSERT INTO hrd_setting (kunci, nilai) VALUES ('umk_daerah', $1) ON CONFLICT (kunci) DO NOTHING", [JSON.stringify(UMK_AWAL)]);
}

module.exports = {
  ensureHrdTables, ensureLogTables, ensureAuditColumns, ensureUserColumns, ensureGudangTables, ensureTransaksiTables, ensurePeriodeTables, ensureAktivitasTable,
  ensurePlyVeneerTables, ensureVeneerCoreTables, DEFAULT_GRADES,
};
