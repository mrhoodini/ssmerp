// Impor awal Inventory Ply & Veneer dari Excel "Monitoring Aging & Jumlah Stok Warehouse Plywood" dan
// "... Veneer" (sheet Data Stok + Master Grade; data sudah diekstrak ke src/seed/stok_ply_veneer.json).
// Jalankan:  npm run seed:ply-veneer
//
// Per jenis (Plywood / Veneer) HANYA jalan bila belum ada crate sama sekali untuk jenis itu, supaya data
// yang sudah diinput lewat website tidak dobel. Untuk mengulang dari nol pakai --force
// (crate jenis itu dihapus dulu lalu diisi ulang dari file). Grade dari Excel ditambahkan bila belum ada.
// Semuanya satu transaksi: kalau ada yang gagal, tidak ada yang berubah.
require('dotenv').config();
const pool = require('../config/db');
const { ensurePlyVeneerTables } = require('../config/migrate');
const seed = require('../seed/stok_ply_veneer.json');

(async () => {
  const force = process.argv.includes('--force');
  const client = await pool.connect();
  try {
    await ensurePlyVeneerTables();
    await client.query('BEGIN');
    for (const jenis of ['plywood', 'veneer']) {
      const data = seed[jenis];
      const have = (await client.query('SELECT COUNT(*)::int AS n FROM ply_veneer_crate WHERE jenis = $1', [jenis])).rows[0].n;
      if (have > 0 && !force) {
        console.log(`${jenis}: sudah ada ${have} crate — dilewati (pakai --force untuk mengganti dengan isi Excel).`);
        continue;
      }
      if (have > 0) await client.query('DELETE FROM ply_veneer_crate WHERE jenis = $1', [jenis]);

      // Grade: urutan mengikuti sheet Master Grade; grade lain yang sudah dibuat di website tetap ada (di belakang)
      for (let i = 0; i < data.grades.length; i += 1) {
        await client.query(
          `INSERT INTO ply_veneer_grade (jenis, nama, urutan) VALUES ($1, $2, $3)
           ON CONFLICT (jenis, lower(nama)) DO UPDATE SET urutan = EXCLUDED.urutan`,
          [jenis, data.grades[i], i + 1]
        );
      }
      await client.query(
        `UPDATE ply_veneer_grade SET urutan = urutan + 1000
          WHERE jenis = $1 AND NOT (lower(nama) = ANY($2::text[]))`,
        [jenis, data.grades.map((g) => g.toLowerCase())]
      );

      const rows = data.rows;
      await client.query(
        `INSERT INTO ply_veneer_crate (jenis, no_crate, tgl_produksi, tebal, grade, isi, tgl_keluar, keterangan, created_by_name, updated_by_name)
         SELECT $1, x.no_crate, x.tgl_produksi, x.tebal, x.grade, x.isi, x.tgl_keluar, x.keterangan, 'Import Excel', 'Import Excel'
           FROM jsonb_to_recordset($2::jsonb) AS x(excel_row int, no_crate text, tgl_produksi date, tebal numeric, grade text,
                                                   isi numeric, tgl_keluar date, keterangan text)
          ORDER BY x.excel_row`,
        [jenis, JSON.stringify(rows)]
      );
      const stok = rows.filter((r) => !r.tgl_keluar);
      console.log(`${jenis}: ${rows.length} crate diimpor (${stok.length} masih stok, ${rows.length - stok.length} sudah keluar), ${data.grades.length} grade.`);
    }
    await client.query('COMMIT');
    console.log('Selesai.');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('GAGAL — tidak ada data yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
