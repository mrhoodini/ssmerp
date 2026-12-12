// Impor awal Transaksi Masuk (+ harga satuan) & Transaksi Keluar dari Excel
// "Sistem Manajemen Inventory & Gudang" (data sudah diekstrak ke src/seed/transaksi_gudang.json).
// Jalankan:  npm run seed:transaksi
//
// Hanya mau jalan bila tabel transaksi masih KOSONG (supaya data yang sudah diinput lewat website
// tidak dobel). Untuk mengulang dari nol: kosongkan dulu tabelnya, atau pakai --force.
require('dotenv').config();
const pool = require('../config/db');
const { ensureGudangTables, ensureTransaksiTables } = require('../config/migrate');
const seed = require('../seed/transaksi_gudang.json');

(async () => {
  const client = await pool.connect();
  try {
    await ensureGudangTables();
    await ensureTransaksiTables();
    const force = process.argv.includes('--force');
    const have = await client.query('SELECT (SELECT COUNT(*) FROM transaksi_masuk)::int AS m, (SELECT COUNT(*) FROM transaksi_keluar)::int AS k');
    if (!force && (have.rows[0].m > 0 || have.rows[0].k > 0)) {
      console.log(`Tabel transaksi sudah berisi data (masuk ${have.rows[0].m}, keluar ${have.rows[0].k}) — impor dibatalkan. Pakai --force untuk memaksa.`);
      return;
    }
    await client.query('BEGIN');
    for (const r of seed.masuk) {
      await client.query(
        `INSERT INTO transaksi_masuk (tanggal, no_sj, kode_barang, qty, nama_supplier, nama_pic, catatan, harga_satuan, created_by_name, updated_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Import Excel','Import Excel')`,
        [r.tanggal, r.no_sj, r.kode_barang, r.qty, r.nama_supplier, r.nama_pic, r.catatan, r.harga_satuan]
      );
    }
    for (const r of seed.keluar) {
      await client.query(
        `INSERT INTO transaksi_keluar (tanggal, no_pb, kode_barang, qty, departemen, area, shift, created_by_name, updated_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Import Excel','Import Excel')`,
        [r.tanggal, r.no_pb, r.kode_barang, r.qty, r.departemen, r.area, r.shift]
      );
    }
    await client.query('COMMIT');
    console.log(`Transaksi masuk : ${seed.masuk.length} baris`);
    console.log(`Transaksi keluar: ${seed.keluar.length} baris`);
    if (seed.dilewati.length) { console.log('\nDilewati:'); seed.dilewati.forEach((x) => console.log('  - ' + x)); }

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Impor gagal:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
