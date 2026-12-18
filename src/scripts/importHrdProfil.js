// Mengisi Jenis Kelamin (JK) dan Kelompok (A / B / NS) karyawan HRD yang SUDAH ada, dari Excel "ABSENSI HARIAN DESEMBER 2026"
// (data sudah diekstrak ke src/seed/hrd.json). Dicocokkan lewat NIK. Hanya mengisi JK / Kelompok — nama, jabatan, dan departemen
// tidak diubah. Semuanya satu transaksi. Aman dijalankan berulang.
// Jalankan:  npm run seed:hrd-profil
// (Untuk database yang masih kosong cukup `npm run seed:hrd`, JK dan Kelompok sudah ikut terisi.)
require('dotenv').config();
const pool = require('../config/db');
const { ensureHrdTables } = require('../config/migrate');
const seed = require('../seed/hrd.json');

(async () => {
  const client = await pool.connect();
  try {
    await ensureHrdTables();
    await client.query('BEGIN');
    const col = (k) => seed.karyawan.map((x) => x[k] ?? null);
    const r = await client.query(
      `UPDATE hrd_karyawan k SET jk = v.jk, kelompok = v.kelompok
         FROM unnest($1::text[], $2::text[], $3::text[]) AS v(nik, jk, kelompok)
        WHERE upper(k.nik) = upper(v.nik)`,
      [col('nik'), col('jk'), col('kelompok')]
    );
    await client.query('COMMIT');
    console.log(`Selesai: JK dan kelompok ${r.rowCount} dari ${seed.karyawan.length} karyawan diperbarui.`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Gagal, tidak ada yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
