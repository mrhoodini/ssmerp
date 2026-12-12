// Impor awal Master Gudang dari Excel "Sistem Manajemen Inventory & Gudang" (sheet Master Barang).
// Data sudah diekstrak ke src/seed/master_barang.json. Jalankan:  npm run seed:master
//
// Aman dijalankan berulang kali: kode/barang yang SUDAH ada dilewati (data yang sudah diedit
// lewat website tidak akan tertimpa).
require('dotenv').config();
const pool = require('../config/db');
const { ensureGudangTables } = require('../config/migrate');
const seed = require('../seed/master_barang.json');

(async () => {
  const client = await pool.connect();
  try {
    await ensureGudangTables();
    await client.query('BEGIN');

    let kodeBaru = 0;
    for (const k of seed.kode) {
      const r = await client.query(
        'INSERT INTO master_barang_kode (kode, detail) VALUES ($1, $2) ON CONFLICT (kode) DO NOTHING',
        [k.kode, k.detail]
      );
      kodeBaru += r.rowCount;
    }

    let barangBaru = 0;
    for (const it of seed.items) {
      const r = await client.query(
        `INSERT INTO master_barang
           (kode_barang, nama_barang, satuan, qty_awal, kategori, harga_barang, minimum_stok, created_by_name, updated_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Import Excel', 'Import Excel')
         ON CONFLICT (kode_barang) DO NOTHING`,
        [it.kode_barang, it.nama_barang, it.satuan, it.qty_awal, it.kategori, it.harga_barang, it.minimum_stok]
      );
      barangBaru += r.rowCount;
    }
    await client.query('COMMIT');

    console.log(`Kode & detail baru : ${kodeBaru} (dari ${seed.kode.length})`);
    console.log(`Barang baru        : ${barangBaru} (dari ${seed.items.length}; sisanya sudah ada)`);
    if (seed.dilewati?.length) {
      console.log('\nBaris Excel dengan kode ganda yang DILEWATI (kode sama sudah dipakai baris sebelumnya):');
      seed.dilewati.forEach((d) =>
        console.log(`  baris ${d.baris_excel}: ${d.kode_barang} — ${d.nama_barang} (sama dengan baris ${d.sama_dengan_baris})`)
      );
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Impor gagal:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
