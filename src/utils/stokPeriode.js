const pool = require('../config/db');

// ---------------------------------------------------------------------------
// Periode stok bulanan (seperti Excel: tiap bulan, Qty Awal = Stok Akhir bulan sebelumnya)
//
//  gudang_setting.periode_aktif : tanggal 1 bulan yang sedang berjalan (mis. 2026-12-01)
//  master_barang.qty_awal       : stok awal bulan AKTIF (boleh dikoreksi Master Gudang)
//  stok_awal_periode            : arsip stok awal (qty + harga master saat itu) bulan-bulan yang SUDAH lewat
//
// Tutup bulan otomatis (rollover): begitu tanggal masuk bulan baru, untuk tiap barang
//   1. stok awal bulan lama disimpan ke stok_awal_periode
//   2. qty_awal = stok awal + total masuk - total keluar bulan lama  (= stok akhir hari terakhir bulan lalu)
//   3. periode_aktif maju satu bulan
// Kalau ada transaksi bertanggal bulan yang sudah ditutup (input susulan / edit / hapus), selisih qty-nya
// langsung diteruskan ke stok awal bulan-bulan sesudahnya (applyBackdated), jadi stok tetap nyambung.
// ---------------------------------------------------------------------------

const LOCK_KEY = 7302611; // kunci advisory supaya rollover tidak jalan dobel bersamaan

const pad = (n) => String(n).padStart(2, '0');
// Tanggal 1 bulan ini menurut jam server (komputer kantor)
function currentMonthStart(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}
function addMonth(ymd) {
  const [y, m] = ymd.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
}
const monthStartOf = (ymd) => `${ymd.slice(0, 7)}-01`;

async function getPeriodeAktif(db = pool) {
  const r = await db.query("SELECT value FROM gudang_setting WHERE key = 'periode_aktif'");
  return r.rows[0]?.value || currentMonthStart();
}

// Tutup bulan sampai periode aktif = target (default bulan ini). Dipakai di dalam transaksi `client`.
async function rolloverTo(client, target = currentMonthStart()) {
  await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
  let aktif = await getPeriodeAktif(client);
  const closed = [];
  while (aktif < target) {
    const next = addMonth(aktif);
    await client.query(
      `INSERT INTO stok_awal_periode (periode, kode_barang, qty, harga)
       SELECT $1::date, kode_barang, qty_awal, harga_barang FROM master_barang
       ON CONFLICT (periode, kode_barang) DO UPDATE SET qty = EXCLUDED.qty, harga = EXCLUDED.harga`,
      [aktif]
    );
    await client.query(
      `UPDATE master_barang b
       SET qty_awal = b.qty_awal
         + COALESCE((SELECT SUM(qty) FROM transaksi_masuk  t WHERE t.kode_barang = b.kode_barang AND t.tanggal >= $1::date AND t.tanggal < $2::date), 0)
         - COALESCE((SELECT SUM(qty) FROM transaksi_keluar t WHERE t.kode_barang = b.kode_barang AND t.tanggal >= $1::date AND t.tanggal < $2::date), 0)`,
      [aktif, next]
    );
    closed.push(aktif);
    aktif = next;
  }
  if (closed.length) {
    await client.query(
      `INSERT INTO gudang_setting (key, value, updated_at) VALUES ('periode_aktif', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [aktif]
    );
  }
  return { aktif, closed };
}

// Dipanggil sebelum membaca / mengubah data gudang & oleh timer server. Murah: hanya kerja saat ganti bulan.
let checkedMonth = null;
async function ensurePeriodeCurrent() {
  const target = currentMonthStart();
  if (checkedMonth === target) return;
  const aktif = await getPeriodeAktif();
  if (aktif < target) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await rolloverTo(client, target);
      await client.query('COMMIT');
      if (res.closed.length) console.log(`[Gudang] Tutup bulan otomatis: ${res.closed.join(', ')} -> periode aktif ${res.aktif}`);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  checkedMonth = target;
}

// Transaksi bertanggal di bulan yang sudah ditutup: teruskan perubahan qty (delta) ke stok awal
// semua bulan sesudahnya + qty awal bulan aktif. Masuk = +qty, keluar = -qty (hapus = kebalikannya).
async function applyBackdated(client, aktif, kode, tanggal, delta) {
  if (!delta || tanggal >= aktif) return;
  await client.query(
    `INSERT INTO stok_awal_periode (periode, kode_barang, qty, harga)
     SELECT DISTINCT s.periode, $1, 0, (SELECT harga_barang FROM master_barang WHERE kode_barang = $1)
     FROM stok_awal_periode s WHERE s.periode > $2::date
     ON CONFLICT (periode, kode_barang) DO NOTHING`,
    [kode, tanggal]
  );
  await client.query('UPDATE stok_awal_periode SET qty = qty + $3 WHERE kode_barang = $1 AND periode > $2::date', [kode, tanggal, delta]);
  await client.query('UPDATE master_barang SET qty_awal = qty_awal + $2 WHERE kode_barang = $1', [kode, delta]);
}

// Titik acuan stok untuk menghitung stok awal pada tanggal `from`:
// bulan aktif (qty awal master) atau arsip bulan yang sudah lewat. Diambil yang terakhir <= from;
// kalau `from` lebih awal dari semua data, pakai acuan paling awal.
async function basisFor(from, db = pool) {
  const aktif = await getPeriodeAktif(db);
  const r = await db.query('SELECT DISTINCT periode::text AS p FROM stok_awal_periode ORDER BY 1');
  const known = [...r.rows.map((x) => x.p), aktif].sort();
  const le = known.filter((p) => p <= from);
  const date = le.length ? le[le.length - 1] : known[0];
  return { date, isAktif: date === aktif, aktif };
}

module.exports = { currentMonthStart, addMonth, monthStartOf, getPeriodeAktif, rolloverTo, ensurePeriodeCurrent, applyBackdated, basisFor };
