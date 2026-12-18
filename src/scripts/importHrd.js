// Impor awal HRD dari Excel "DESEMBER - Monitoring Kehadiran dan Upah 2026" (karyawan + kehadiran 1 - 12 Desember 2026;
// data sudah diekstrak ke src/seed/hrd.json).
// Jalankan:  npm run seed:hrd
//
// HANYA jalan kalau data karyawan HRD masih kosong, supaya data yang sudah diinput lewat website tidak dobel.
// Untuk mengulang dari nol pakai --force (SEMUA karyawan & kehadiran HRD dihapus dulu; pengaturan tidak diubah).
// Semuanya satu transaksi: kalau ada yang gagal, tidak ada yang berubah.
require('dotenv').config();
const pool = require('../config/db');
const { ensureHrdTables } = require('../config/migrate');
const seed = require('../seed/hrd.json');

(async () => {
  const force = process.argv.includes('--force');
  const client = await pool.connect();
  try {
    await ensureHrdTables();
    const have = (await client.query('SELECT COUNT(*)::int AS n FROM hrd_karyawan')).rows[0].n;
    if (have > 0 && !force) {
      console.log(`HRD sudah berisi ${have} karyawan — dilewati (pakai --force untuk mengganti dengan isi Excel).`);
      return;
    }
    await client.query('BEGIN');
    if (have > 0) {
      await client.query('DELETE FROM hrd_kehadiran');
      await client.query('DELETE FROM hrd_karyawan');
    }
    const col = (k) => seed.karyawan.map((x) => x[k]);
    const r = await client.query(
      `INSERT INTO hrd_karyawan (nik, nama, departemen, jabatan, tgl_masuk, tgl_keluar, jk, kelompok, created_by_name)
       SELECT v.*, 'Import Excel' FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::date[], $6::date[], $7::text[], $8::text[]) AS v RETURNING id, nik`,
      [col('nik'), col('nama'), col('dept'), col('jabatan'), col('masuk'), col('keluar'), col('jk'), col('kelompok')]
    );
    // Line borongan (upah per pcs) menurut jabatan; bagian lain tetap upah harian
    await client.query(`UPDATE hrd_karyawan SET borongan = CASE lower(trim(jabatan))
        WHEN 'boiler borongan' THEN 'boiler' WHEN 'press core' THEN 'press_core' WHEN 'repair f/b' THEN 'repair_fb' WHEN 'repair core' THEN 'repair_core' END
      WHERE lower(trim(jabatan)) IN ('boiler borongan', 'press core', 'repair f/b', 'repair core')`);
    const ids = new Map(r.rows.map((x) => [x.nik, x.id]));
    // kehadiran: [nik, departemen, jabatan, tanggal, status, masuk, pulang]
    const at = (i) => seed.kehadiran.map((x) => x[i]);
    await client.query(
      `INSERT INTO hrd_kehadiran (karyawan_id, departemen, jabatan, tanggal, status, masuk, pulang, created_by_name, updated_by_name)
       SELECT v.*, 'Import Excel', 'Import Excel' FROM unnest($1::int[], $2::text[], $3::text[], $4::date[], $5::text[], $6::time[], $7::time[]) AS v`,
      [at(0).map((nik) => ids.get(nik)), at(1), at(2), at(3), at(4), at(5), at(6)]
    );
    await client.query('COMMIT');
    console.log(`Selesai: ${seed.karyawan.length} karyawan, ${seed.kehadiran.length} catatan kehadiran.`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Impor gagal, tidak ada yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
