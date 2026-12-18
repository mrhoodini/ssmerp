// Mengisi total pcs borongan Desember 2026 (Boiler Borongan, Press Core, Repair F/B, Repair Core) dari sheet "BORONGAN DESEMBER"
// di Excel Absensi Harian (sudah diekstrak ke src/seed/borongan.json: jumlah hasil semua orang per bagian per tanggal).
// Tanggal + bagian yang SUDAH punya angka tidak ditimpa. Aman dijalankan berulang.
// Jalankan:  npm run seed:borongan
require('dotenv').config();
const pool = require('../config/db');
const { ensureHrdTables } = require('../config/migrate');
const seed = require('../seed/borongan.json');

(async () => {
  try {
    await ensureHrdTables();
    const r = await pool.query(
      `INSERT INTO hrd_borongan_pcs (tanggal, line, pcs, updated_by_name)
       SELECT v.tanggal::date, v.line, v.pcs, 'Import Excel'
         FROM unnest($1::text[], $2::text[], $3::numeric[]) AS v(tanggal, line, pcs)
       ON CONFLICT (tanggal, line) DO NOTHING`,
      [seed.map((x) => x.tanggal), seed.map((x) => x.line), seed.map((x) => x.pcs)]
    );
    console.log(`Selesai: ${r.rowCount} dari ${seed.length} angka pcs borongan ditambahkan.`);
  } catch (e) {
    console.error('Gagal:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
