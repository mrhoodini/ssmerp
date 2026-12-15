// Ekspor SEMUA data Inventory SPBP (Master Barang, Transaksi Masuk/Keluar, Qty Awal bulanan, pengaturan, log) ke 1 file JSON.
// Hanya MEMBACA database — tidak mengubah apa pun.
// Jalankan:  node src/scripts/exportGudang.js [nama-file.json]     (default: gudang-data.json di folder project)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');

const TABLES = [
  ['master_barang_kode', 'kode'],
  ['master_barang', 'kode_barang'],
  ['gudang_setting', 'key'],
  ['stok_awal_periode', 'periode, kode_barang'],
  ['transaksi_masuk', 'id'],
  ['transaksi_keluar', 'id'],
  ['gudang_aktivitas', 'id'],
];

(async () => {
  try {
    const out = { app: 'SSMERP', jenis: 'inventory-spbp', dibuat: new Date().toISOString(), tabel: {} };
    for (const [t, order] of TABLES) {
      const r = await pool.query(`SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY ${order.split(',').map((c) => `x.${c.trim()}`).join(', ')}), '[]'::jsonb) AS d FROM ${t} x`);
      out.tabel[t] = r.rows[0].d;
      console.log(`${t}: ${out.tabel[t].length} baris`);
    }
    const file = path.resolve(process.argv[2] || 'gudang-data.json');
    fs.writeFileSync(file, JSON.stringify(out));
    console.log(`\nSelesai -> ${file}`);
  } catch (e) {
    console.error('Gagal ekspor:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
