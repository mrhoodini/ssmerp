// Impor awal Inventory Log dari Excel "SSM Stok Log 2026" (masuk / keluar / jual per No Induk, Januari–Desember 2026)
// dan "SSM Rekap Volume 2026" (acuan tanggal / pcs / volume; data sudah diekstrak ke src/seed/stok_log.json).
// Jalankan:  npm run seed:log
//
// HANYA jalan kalau tabel masuk Inventory Log masih kosong, supaya data yang sudah diinput lewat website tidak dobel.
// Untuk mengulang dari nol pakai --force (semua data masuk / keluar / jual dihapus dulu, saldo awal diatur ulang).
// Semuanya satu transaksi: kalau ada yang gagal, tidak ada yang berubah.
require('dotenv').config();
const pool = require('../config/db');
const { ensureLogTables } = require('../config/migrate');
const seed = require('../seed/stok_log.json');

(async () => {
  const force = process.argv.includes('--force');
  const client = await pool.connect();
  try {
    await ensureLogTables();
    const have = (await client.query('SELECT COUNT(*)::int AS n FROM log_masuk')).rows[0].n;
    if (have > 0 && !force) {
      console.log(`Inventory Log sudah berisi ${have} No Induk — dilewati (pakai --force untuk mengganti dengan isi Excel).`);
      return;
    }
    await client.query('BEGIN');
    if (have > 0) {
      await client.query('DELETE FROM log_keluar');
      await client.query('DELETE FROM log_masuk');
    }
    for (const [k, v] of [['saldo_tgl', seed.saldo.tgl], ['saldo_pcs', seed.saldo.pcs], ['saldo_volume', seed.saldo.vol]]) {
      await client.query('INSERT INTO log_setting (kunci, nilai) VALUES ($1, $2) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai', [k, String(v)]);
    }
    const ids = [];
    for (const m of seed.masuk) {
      const r = await client.query(
        `INSERT INTO log_masuk (tgl, no_induk, pcs, volume, keterangan, created_by_name) VALUES ($1, $2, $3, $4, $5, 'Import Excel') RETURNING id`,
        [m.tgl, m.no, m.pcs, m.vol, m.ket]
      );
      ids.push(r.rows[0].id);
    }
    for (const e of seed.events) {
      await client.query(
        `INSERT INTO log_keluar (masuk_id, tipe, tgl, no_induk, pcs, volume, created_by_name) VALUES ($1, $2, $3, $4, $5, $6, 'Import Excel')`,
        [e.m === null || e.m === undefined ? null : ids[e.m], e.tipe, e.tgl, e.no, e.pcs, e.vol]
      );
    }
    await client.query('COMMIT');
    const j = seed.events.filter((e) => e.tipe === 'jual').length;
    console.log(`Selesai: ${seed.masuk.length} No Induk masuk, ${seed.events.length - j} keluar, ${j} jual (saldo awal ${seed.saldo.pcs} pcs / ${seed.saldo.vol} m³).`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Impor gagal, tidak ada yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
