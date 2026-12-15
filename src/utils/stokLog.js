// ---------------------------------------------------------------------------
// Rumus Inventory Log — sama dengan Excel "SSM Stok Log 2026" (satu sheet per bulan):
//   Stock = saldo awal + Masuk - Keluar - Jual   (dihitung baris demi baris, urut tanggal)
//   Diameter rata-rata = SQRT(Total Volume Masuk / Total Pcs Masuk / (3,14 × Panjang / 4)) × 100
//     (Excel memakai panjang 2,6 m. Sekarang panjang per No Induk bisa beda, jadi dipakai Σ(Volume ÷ Panjang).)
//   Umur (aging) No Induk = Hari ini − Tgl Masuk (masih ada stok) atau Tgl keluar / jual terakhir − Tgl Masuk (sudah habis)
// Urutan dalam satu tanggal: Masuk, lalu Keluar, lalu Jual (stok akhir hari sama berapa pun urutannya).
// ---------------------------------------------------------------------------
const pool = require('../config/db');
const { hitung } = require('./rekapVolume');

const r3 = (v) => Math.round((Number(v) + Number.EPSILON) * 1000) / 1000;
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const todayYmd = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function getSaldo(db = pool) {
  const r = await db.query("SELECT kunci, nilai FROM log_setting WHERE kunci IN ('saldo_tgl', 'saldo_pcs', 'saldo_volume')");
  const m = Object.fromEntries(r.rows.map((x) => [x.kunci, x.nilai]));
  return { tgl: m.saldo_tgl || '2026-01-01', pcs: num(m.saldo_pcs), volume: num(m.saldo_volume) };
}

const EVENT_SQL = `
  SELECT 1 AS ord, 'masuk' AS t, m.id, to_char(m.tgl, 'YYYY-MM-DD') AS tgl, m.no_induk, m.pcs, m.volume::float8 AS volume,
         m.panjang::float8 AS panjang, m.jenis_kayu
    FROM log_masuk m WHERE m.tgl >= $1 AND m.tgl <= $2
  UNION ALL
  SELECT CASE k.tipe WHEN 'keluar' THEN 2 ELSE 3 END, k.tipe, k.id, to_char(k.tgl, 'YYYY-MM-DD'),
         COALESCE(k.no_induk, m.no_induk), k.pcs, k.volume::float8, m.panjang::float8, m.jenis_kayu
    FROM log_keluar k LEFT JOIN log_masuk m ON m.id = k.masuk_id WHERE k.tgl >= $1 AND k.tgl <= $2
  ORDER BY tgl, ord, id`;

// Stok sebelum tanggal `from` (saldo awal + semua pergerakan sejak tanggal saldo)
async function stokSebelum(db, from, saldo) {
  const r = await db.query(
    `SELECT
       COALESCE((SELECT SUM(pcs) FROM log_masuk WHERE tgl >= $1 AND tgl < $2), 0)
         - COALESCE((SELECT SUM(pcs) FROM log_keluar WHERE tgl >= $1 AND tgl < $2), 0) AS pcs,
       COALESCE((SELECT SUM(volume) FROM log_masuk WHERE tgl >= $1 AND tgl < $2), 0)
         - COALESCE((SELECT SUM(volume) FROM log_keluar WHERE tgl >= $1 AND tgl < $2), 0) AS volume`,
    [saldo.tgl, from]
  );
  return { pcs: r.rows[0].pcs === null ? saldo.pcs : saldo.pcs + num(r.rows[0].pcs), volume: r3(saldo.volume + num(r.rows[0].volume)) };
}

// Stock log pada akhir tanggal `ymd` (saldo awal + semua pergerakan sampai tanggal itu)
async function stokPer(db, ymd) {
  const saldo = await getSaldo(db);
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const next = d.toISOString().slice(0, 10);
  const s = next > saldo.tgl ? await stokSebelum(db, next, saldo) : { pcs: saldo.pcs, volume: saldo.volume };
  return { pcs: Math.round(s.pcs * 100) / 100, volume: r3(s.volume) };
}

// Buku stok untuk rentang tanggal: saldo awal rentang, baris per pergerakan (dengan stok berjalan), total, stok akhir
async function ledger(db, from, to) {
  const saldo = await getSaldo(db);
  const start = from < saldo.tgl ? saldo.tgl : from;
  const awal = start > saldo.tgl ? await stokSebelum(db, start, saldo) : { pcs: saldo.pcs, volume: saldo.volume };
  const ev = await db.query(EVENT_SQL, [start, to]);
  let sp = awal.pcs;
  let sv = awal.volume;
  const total = { masukPcs: 0, masukVol: 0, keluarPcs: 0, keluarVol: 0, jualPcs: 0, jualVol: 0, masukRows: 0, keluarRows: 0, jualRows: 0 };
  let volPerM = 0; // Σ volume ÷ panjang (m) untuk diameter rata-rata
  const rows = ev.rows.map((e) => {
    const pcs = num(e.pcs);
    const vol = num(e.volume);
    if (e.t === 'masuk') {
      sp += pcs; sv += vol; total.masukPcs += pcs; total.masukVol += vol; total.masukRows += 1;
      volPerM += vol / ((num(e.panjang) || 260) / 100);
    } else if (e.t === 'keluar') {
      sp -= pcs; sv -= vol; total.keluarPcs += pcs; total.keluarVol += vol; total.keluarRows += 1;
    } else {
      sp -= pcs; sv -= vol; total.jualPcs += pcs; total.jualVol += vol; total.jualRows += 1;
    }
    sv = r3(sv);
    sp = Math.round(sp * 100) / 100;
    return { t: e.t, id: e.id, tgl: e.tgl, no: e.no_induk, jenis: e.jenis_kayu || '', panjang: num(e.panjang) || null, pcs, volume: r3(vol), stokPcs: sp, stokVol: sv };
  });
  Object.keys(total).forEach((k) => { if (k.endsWith('Vol')) total[k] = r3(total[k]); });
  return {
    from: start, to, saldo, awal: { pcs: r3(awal.pcs), volume: r3(awal.volume) }, rows, total,
    akhir: { pcs: r3(sp), volume: r3(sv) }, diameter: diameterRata(total.masukPcs, volPerM),
  };
}

// Diameter rata-rata (cm) dari log masuk: rumus sheet Excel. volPerM = Σ(volume ÷ panjang dalam meter);
// kalau semua panjang 2,6 m hasilnya sama persis dengan rumus Excel SQRT(V / Pcs / (3,14 × 2,6 / 4)) × 100.
function diameterRata(pcs, volPerM) {
  if (!pcs || !volPerM) return null;
  return Math.sqrt(volPerM / pcs / (3.14 / 4)) * 100;
}

// ---- Aging (umur) stok log per No Induk, sama dengan kategori di Inventory Ply & Veneer ----
const AGING_CATS = [
  { key: '0 - 30 Hari', max: 30, desc: 'Baru masuk' },
  { key: '31 - 60 Hari', max: 60, desc: 'Normal' },
  { key: '61 - 90 Hari', max: 90, desc: 'Lama / perlu dipantau' },
  { key: '> 90 Hari', max: Infinity, desc: 'Sangat lama / prioritas dipakai' },
];
const dayNum = (ymd) => { const [y, m, d] = String(ymd).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const umurHari = (dari, sampai) => (dari && sampai ? Math.max(0, Math.round(dayNum(sampai) - dayNum(dari))) : null);
const kategoriOf = (umur) => (umur === null || umur === undefined ? '' : AGING_CATS.find((c) => umur <= c.max).key);

// Stok per No Induk pada akhir tanggal `asOf`: hanya No Induk yang masih ada sisa, dengan umur & kategori aging,
// lalu rekap per kategori aging dan per jenis kayu. (Saldo awal Januari tidak punya No Induk, jadi tidak ikut.)
async function agingStok(db, asOf) {
  const r = await db.query(
    `SELECT m.id, to_char(m.tgl, 'YYYY-MM-DD') AS tgl, m.no_induk, m.jenis_kayu, m.panjang::float8 AS panjang,
            m.supplier, m.alamat, m.pcs::float8 AS pcs, m.volume::float8 AS volume,
            COALESCE(SUM(k.pcs), 0)::float8 AS kp, COALESCE(SUM(k.volume), 0)::float8 AS kv
       FROM log_masuk m LEFT JOIN log_keluar k ON k.masuk_id = m.id AND k.tgl <= $1
      WHERE m.tgl <= $1
      GROUP BY m.id
     HAVING m.pcs - COALESCE(SUM(k.pcs), 0) > 0.005 OR m.volume - COALESCE(SUM(k.volume), 0) > 0.0005
      ORDER BY m.tgl, m.id`,
    [asOf]
  );
  const rows = r.rows.map((x) => {
    const umur = umurHari(x.tgl, asOf);
    return {
      id: x.id, tgl: x.tgl, no_induk: x.no_induk, jenis_kayu: x.jenis_kayu || '', panjang: num(x.panjang) || null,
      supplier: x.supplier || '', alamat: x.alamat || '',
      pcs: Math.round((num(x.pcs) - num(x.kp)) * 100) / 100, volume: r3(num(x.volume) - num(x.kv)), umur, kategori: kategoriOf(umur),
    };
  });
  const sum = (list) => ({ no: list.length, pcs: Math.round(list.reduce((a, x) => a + x.pcs, 0) * 100) / 100, volume: r3(list.reduce((a, x) => a + x.volume, 0)) });
  const perAging = AGING_CATS.map((c) => ({ kategori: c.key, desc: c.desc, ...sum(rows.filter((x) => x.kategori === c.key)) }));
  const jenisList = [...new Set(rows.map((x) => x.jenis_kayu || ''))].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
  const perJenis = jenisList.map((j) => ({ jenis: j || 'Belum diisi', ...sum(rows.filter((x) => (x.jenis_kayu || '') === j)) }));
  const umurs = rows.map((x) => x.umur).filter((x) => x !== null);
  return {
    asOf, rows, perAging, perJenis, total: sum(rows),
    rataUmur: umurs.length ? Math.round(umurs.reduce((a, x) => a + x, 0) / umurs.length) : null,
    umurMax: umurs.length ? Math.max(...umurs) : null,
    kritis: rows.filter((x) => x.umur > 60).length,
  };
}

// Status satu No Induk dari jumlah keluar / jual yang sudah tercatat
function enrichMasuk(r) {
  const pcs = num(r.pcs);
  const vol = num(r.volume);
  const kp = num(r.kp); const jp = num(r.jp); const kv = num(r.kv); const jv = num(r.jv);
  const sisaPcs = Math.round((pcs - kp - jp) * 100) / 100;
  const sisaVol = r3(vol - kv - jv);
  const habis = sisaPcs <= 0.005 && sisaVol <= 0.0005;
  let status = 'Stok';
  if (kp + jp + kv + jv > 0) {
    if (!habis) status = 'Sebagian';
    else if ((kp > 0 || kv > 0) && (jp > 0 || jv > 0)) status = 'Keluar + Jual';
    else status = jp > 0 || jv > 0 ? 'Jual' : 'Keluar';
  } else if (habis) status = 'Keluar';
  // Umur: masih ada stok -> sampai hari ini; sudah habis -> sampai tanggal keluar / jual terakhir
  const lastOut = [r.kt, r.jt].filter(Boolean).sort().pop() || null;
  const umur = umurHari(r.tgl, status === 'Stok' || status === 'Sebagian' || !lastOut ? todayYmd() : lastOut);
  return {
    id: r.id, tgl: r.tgl, no_induk: r.no_induk, pcs, volume: r3(vol), keterangan: r.keterangan,
    jenis_kayu: r.jenis_kayu || '', panjang: num(r.panjang) || 260, umur, kategori: kategoriOf(umur),
    no_pol: r.no_pol || '', supplier: r.supplier || '', alamat: r.alamat || '', grouping: r.grouping || '',
    rincian: hitung(r.rincian, r.bayar_total).rows, bayar_tgl: r.bayar_tgl || null, bayar_total: num(r.bayar_total),
    harga: hitung(r.rincian, r.bayar_total),
    keluar_pcs: kp, keluar_vol: r3(kv), jual_pcs: jp, jual_vol: r3(jv), tgl_keluar: r.kt || null, tgl_jual: r.jt || null,
    sisa_pcs: sisaPcs, sisa_vol: sisaVol, status,
    created_by_name: r.created_by_name, updated_by_name: r.updated_by_name, updated_at: r.updated_at,
  };
}

module.exports = { r3, num, todayYmd, getSaldo, stokPer, ledger, diameterRata, enrichMasuk, agingStok, AGING_CATS };
