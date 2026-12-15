// Impor data Inventory SPBP dari file JSON hasil exportGudang.js (dibuat di laptop lain) ke database di komputer ini.
// Jalankan di PC server:  node src/scripts/importGudangData.js gudang-data.json [--replace]
//
// - Tanpa --replace : HANYA jalan kalau semua tabel inventory di server masih KOSONG (aman, tidak menimpa apa pun).
// - Dengan --replace: tabel inventory di server dikosongkan dulu lalu diisi dari file (data inventory lama di server HILANG).
// Semuanya 1 transaksi: kalau ada yang gagal, tidak ada yang berubah. Tabel user / produksi / WIP tidak disentuh.
// ID user (created_by / updated_by) dikosongkan karena ID user di tiap komputer beda; nama pembuat tetap tersimpan.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const { ensureGudangTables, ensureTransaksiTables, ensurePeriodeTables, ensureAktivitasTable } = require('../config/migrate');

const ORDER = ['master_barang_kode', 'master_barang', 'gudang_setting', 'stok_awal_periode', 'transaksi_masuk', 'transaksi_keluar', 'gudang_aktivitas'];
const USER_COLS = ['created_by', 'updated_by', 'user_id'];

(async () => {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const replace = process.argv.includes('--replace');
  if (!file || !fs.existsSync(file)) {
    console.log('Pakai: node src/scripts/importGudangData.js <file.json> [--replace]');
    process.exitCode = 1;
    return pool.end();
  }
  const data = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  if (data.app !== 'SSMERP' || data.jenis !== 'inventory-spbp' || !data.tabel) {
    console.log('File ini bukan hasil ekspor Inventory SPBP.');
    process.exitCode = 1;
    return pool.end();
  }
  const client = await pool.connect();
  try {
    await ensureGudangTables(); await ensureTransaksiTables(); await ensurePeriodeTables(); await ensureAktivitasTable();

    const have = {};
    for (const t of ORDER) have[t] = (await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`)).rows[0].n;
    console.log('Isi database server sekarang :', ORDER.map((t) => `${t}=${have[t]}`).join(', '));
    console.log('Isi file                     :', ORDER.map((t) => `${t}=${(data.tabel[t] || []).length}`).join(', '));
    const nonEmpty = ORDER.filter((t) => have[t] > 0 && t !== 'gudang_setting');
    if (nonEmpty.length && !replace) {
      console.log(`\nDIBATALKAN: tabel di server sudah ada isinya (${nonEmpty.join(', ')}). Tidak ada yang diubah.`);
      console.log('Kalau memang mau menimpa dengan data dari file, jalankan lagi dengan --replace.');
      process.exitCode = 1;
      return;
    }

    await client.query('BEGIN');
    if (replace) for (const t of [...ORDER].reverse()) await client.query(`DELETE FROM ${t}`);
    for (const t of ORDER) {
      let rows = data.tabel[t] || [];
      if (!rows.length) continue;
      rows = rows.map((r) => { const x = { ...r }; USER_COLS.forEach((c) => { if (c in x) x[c] = null; }); return x; });
      const cols = (await client.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [t]
      )).rows.map((r) => r.column_name).filter((c) => c in rows[0]);
      const list = cols.map((c) => `"${c}"`).join(', ');
      const conflict = t === 'gudang_setting' ? ' ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at' : '';
      await client.query(
        `INSERT INTO ${t} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::${t}, $1::jsonb)${conflict}`,
        [JSON.stringify(rows)]
      );
    }
    for (const t of ['transaksi_masuk', 'transaksi_keluar', 'gudang_aktivitas']) {
      await client.query(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${t}), 1))`);
    }
    await client.query('COMMIT');
    console.log('\nSELESAI. Data Inventory SPBP berhasil dimasukkan:');
    for (const t of ORDER) console.log(`  ${t}: ${(await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`)).rows[0].n} baris`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('GAGAL — tidak ada data yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
