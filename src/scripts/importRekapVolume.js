// Isi rincian penerimaan (No Pol, Supplier, Alamat, rincian per diameter) ke No Induk yang sudah ada
// dari "SSM Rekap Volume 2026" (diekstrak ke src/seed/rekap_volume.json). Jalankan:  npm run seed:rekap
// Pcs / volume / tanggal masuk TIDAK diubah (stok tetap sama dengan SSM Stok Log); hanya kolom rincian yang diisi.
// Aman diulang. Kalau ada No Induk dobel, dipasangkan dengan tanggal yang paling dekat.
require('dotenv').config();
const pool = require('../config/db');
const { ensureLogTables } = require('../config/migrate');
const { normRincian } = require('../utils/rekapVolume');
const seed = require('../seed/rekap_volume.json');

const day = (s) => Math.round(new Date(`${s}T00:00:00Z`).getTime() / 86400000);

(async () => {
  const client = await pool.connect();
  try {
    await ensureLogTables();
    const cur = (await client.query("SELECT id, upper(no_induk) AS no, to_char(tgl, 'YYYY-MM-DD') AS tgl FROM log_masuk")).rows;
    const pool2 = new Map();
    cur.forEach((m) => { pool2.set(m.no, [...(pool2.get(m.no) || []), m]); });
    await client.query('BEGIN');
    let ok = 0; const miss = [];
    for (const x of seed.rows) {
      const list = pool2.get(String(x.no).toUpperCase()) || [];
      if (!list.length) { miss.push(`${x.no} (${x.tgl})`); continue; }
      list.sort((a, b) => Math.abs(day(a.tgl) - day(x.tgl)) - Math.abs(day(b.tgl) - day(x.tgl)));
      const m = list.shift();
      // nama diameter dari Excel (21 - 24, 20) otomatis dipindah ke 20 - 24 oleh normRincian
      const rincian = normRincian(Object.entries(x.rin).map(([b, v]) => ({ b, btg: v[0], qty: v[1], price: v[2] })));
      await client.query(
        `UPDATE log_masuk SET no_pol = $1, supplier = $2, alamat = $3, grouping = $4, rincian = $5::jsonb,
                bayar_tgl = $6, bayar_total = $7 WHERE id = $8`,
        [x.pol, x.sup, x.alamat, x.grp, JSON.stringify(rincian), x.pay ? x.pay[0] : null, x.pay ? x.pay[1] : 0, m.id]
      );
      ok += 1;
    }
    await client.query('COMMIT');
    console.log(`Selesai: ${ok} No Induk diisi rinciannya, ${miss.length} No Induk di Rekap Volume tidak ada di Stok Log${miss.length ? `: ${miss.join(', ')}` : ''}.`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Impor gagal, tidak ada yang berubah:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
