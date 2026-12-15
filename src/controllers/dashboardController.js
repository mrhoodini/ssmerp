const pool = require('../config/db');
const { computeStokShare, fbRendemen } = require('../utils/detailData');

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LUAS_CORE_SFT = 34.45;

function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

function calcM3(pcs, tebalMm) {
  const q = parseDec(pcs);
  if (q <= 0 || !tebalMm) return 0;
  return (q * tebalMm * 1220 * 2440) / 1_000_000_000;
}

function toYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fromYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

const pct = (good, base) => (base > 0 ? (good / base) * 100 : 0);

// ---------------------------------------------------------------------------
// Aturan Passing Ratio (HARUS sama dengan InputProduksiPage.jsx & LaporanDetail.jsx)
// Dihitung ulang dari form_data.packingStbj, jadi data lama ikut benar
// tanpa perlu disimpan ulang.
// ---------------------------------------------------------------------------
const GROUP_T = {
  '2.5_reg': 2.5,
  '2.5_kru': 2.5,
  '2.7_reg': 2.7,
  '2.7_mah': 2.7,
  '3.6_reg': 3.6,
  '4.6_reg': 4.6,
  '4.6_kru': 4.6,
};

// Pengali core per ketebalan (Jumlah Core = Σ Pcs glue spreader × pengali). Sama dengan InputProduksiPage.jsx
const CORE_MULTIPLIER = { '2.5_reg': 1, '2.5_kru': 1, '2.7_reg': 1, '2.7_mah': 1, '3.6_reg': 1, '4.6_reg': 2, '4.6_kru': 2, '10_alas': 5, '12_alas': 5, '20_alas': 9, '25_alas': 11 };
const coreFromGlueSpreader = (gs) =>
  Object.entries(CORE_MULTIPLIER).reduce((s, [k, m]) => s + parseDec(gs?.[k]) * m, 0);

// ALAS: field datar (bukan `group__grade`) — ikut dihitung sebagai base Ratio Reject
const ALAS_T = { '10_alas': 10, '12_alas': 12, '20_alas': 20, '25_alas': 25 };
const alasM3 = (stbjMap) => Object.entries(ALAS_T).reduce((s, [k, t]) => s + calcM3(stbjMap?.[k], t), 0);

// Semua grade per group di #4 (dipakai untuk menghitung total group / base)
const GROUP_GRADES = {
  '2.5_reg': ['uty_sp', 'uty_l', 'uty', 'reject_e'],
  '2.5_kru': ['uty', 'uty_1', 'reject'],
  '2.7_reg': ['uty_1', 'uty_1b', 'reject', 'afkir'],
  '2.7_mah': ['uty_1', 'uty_1b', 'reject', 'afkir'],
  '3.6_reg': ['uty_1', 'uty_1b', 'reject', 'afkir'],
  '4.6_reg': ['uty_e', 'uty_l', 'uty', 'reject'],
  '4.6_kru': ['uty_e', 'uty', 'uty_1', 'reject'],
};

const RATIO_RULES = {
  export: {
    good: [
      ['2.5_reg', 'uty_sp'], ['2.5_reg', 'uty_l'], ['2.5_reg', 'uty'],
      ['2.5_kru', 'uty'], ['2.5_kru', 'uty_1'],
      ['4.6_reg', 'uty_e'], ['4.6_reg', 'uty_l'], ['4.6_reg', 'uty'],
      ['4.6_kru', 'uty_e'], ['4.6_kru', 'uty'], ['4.6_kru', 'uty_1'],
    ],
    base: ['2.5_reg', '2.5_kru', '4.6_reg', '4.6_kru'],
  },
  local: {
    good: [
      ['2.7_reg', 'uty_1'], ['2.7_reg', 'uty_1b'],
      ['2.7_mah', 'uty_1'], ['2.7_mah', 'uty_1b'],
      ['3.6_reg', 'uty_1'], ['3.6_reg', 'uty_1b'],
    ],
    base: ['2.7_reg', '2.7_mah', '3.6_reg'],
  },
  reject: {
    good: [
      ['2.5_reg', 'reject_e'], ['2.5_kru', 'reject'],
      ['2.7_reg', 'reject'], ['2.7_reg', 'afkir'],
      ['2.7_mah', 'reject'], ['2.7_mah', 'afkir'],
      ['3.6_reg', 'reject'], ['3.6_reg', 'afkir'],
      ['4.6_reg', 'reject'], ['4.6_kru', 'reject'],
    ],
    base: ['2.5_reg', '2.5_kru', '2.7_reg', '2.7_mah', '3.6_reg', '4.6_reg', '4.6_kru', 'alas'],
  },
};

function groupM3(stbjMap, groupKey) {
  if (groupKey === 'alas') return alasM3(stbjMap);
  const t = GROUP_T[groupKey];
  return GROUP_GRADES[groupKey].reduce(
    (s, g) => s + calcM3(stbjMap?.[`${groupKey}__${g}`], t),
    0
  );
}

// Return { export:{good,base}, local:{good,base}, reject:{good,base} } dalam M³
function ratioParts(stbjMap) {
  const out = {};
  Object.entries(RATIO_RULES).forEach(([key, rule]) => {
    const good = rule.good.reduce(
      (s, [gk, grade]) => s + calcM3(stbjMap?.[`${gk}__${grade}`], GROUP_T[gk]),
      0
    );
    const base = rule.base.reduce((s, gk) => s + groupM3(stbjMap, gk), 0);
    out[key] = { good, base };
  });
  return out;
}

// ---------------------------------------------------------------------------
// Agregasi sekumpulan record (hanya versi terbaru per tanggal+shift)
// Rasio periode = Σ good M³ ÷ Σ base M³ (bukan rata-rata persen harian)
// ---------------------------------------------------------------------------
function emptyAgg() {
  return {
    stbjM3: 0,
    stbjPcs: 0,
    gsM3: 0,
    lemKg: 0,
    core: 0,
    ratio: {
      export: { good: 0, base: 0 },
      local: { good: 0, base: 0 },
      reject: { good: 0, base: 0 },
    },
  };
}

function addRow(agg, row) {
  const p = row.calculated_data?.plywood || {};
  agg.stbjM3 += parseDec(p.totalStbjM3);
  agg.stbjPcs += parseDec(p.totalStbjPcs);
  agg.gsM3 += parseDec(p.gsM3);
  agg.lemKg += parseDec(p.totalLemKg);
  // Dihitung ulang dari Glue Spreader (bukan nilai tersimpan) supaya data lama ikut aturan pengali terbaru
  agg.core += coreFromGlueSpreader(row.form_data?.glueSpreader);

  const parts = ratioParts(row.form_data?.packingStbj);
  Object.keys(parts).forEach((k) => {
    agg.ratio[k].good += parts[k].good;
    agg.ratio[k].base += parts[k].base;
  });
}

function finalizeAgg(agg) {
  return {
    stbjM3: agg.stbjM3,
    stbjPcs: agg.stbjPcs,
    gsM3: agg.gsM3,
    rendemenPct: pct(agg.stbjM3, agg.gsM3), // Excel baris 207: Grand Total STBJ ÷ Hasil Glue Spreader
    beratLaburGrSft: agg.core > 0 ? ((agg.lemKg / agg.core) * 1000) / LUAS_CORE_SFT : 0,
    ratios: {
      export: { pct: pct(agg.ratio.export.good, agg.ratio.export.base), goodM3: agg.ratio.export.good, baseM3: agg.ratio.export.base },
      local: { pct: pct(agg.ratio.local.good, agg.ratio.local.base), goodM3: agg.ratio.local.good, baseM3: agg.ratio.local.base },
      reject: { pct: pct(agg.ratio.reject.good, agg.ratio.reject.base), goodM3: agg.ratio.reject.good, baseM3: agg.ratio.reject.base },
    },
  };
}


// ---------------------------------------------------------------------------
// ALUR PROSES (mengikuti sheet "Control Produksi"): Kupas Log -> Press Dryer -> Core Builder
// -> Repair Core -> Veneer F/B -> Plywood. Semua dalam M³, dihitung ulang dari form_data
// (data lama ikut benar). Aliran dijumlahkan; stok (WIP log, stok F/B) diambil data TERAKHIR.
// ---------------------------------------------------------------------------
const DRYER_CORE_SPECS = [
  ['core_18_4x8', 1.8, 2440], ['core_18_4x4', 1.8, 1220], ['core_18_4x8_pu', 1.8, 2440], ['core_18_4x4_pu', 1.8, 1220],
  ['core_27_4x8', 2.7, 2440], ['core_27_4x4', 2.7, 1220], ['core_27_4x8_pu', 2.7, 2440], ['core_27_4x4_pu', 2.7, 1220],
];
const m3Of = (pcs, t, w, l) => {
  const q = parseDec(pcs);
  return q > 0 ? (q * t * w * l) / 1_000_000_000 : 0;
};

function flowOf(row) {
  const f = row.form_data || {};
  const v = row.calculated_data?.veneer || {};
  const sum = (arr, fn) => arr.reduce((a, x) => a + fn(x), 0);
  const rc = f.inputRepairCore || {};
  const oc = f.outputRepairCore || {};
  return {
    logIn: parseDec(f.penerimaanLogM3),
    rotary: parseDec(f.inputRotaryM3),
    logBesar: parseDec(f.logDiameterBesarM3),
    reeling: parseDec(f.reelingM3),
    spindless: parseDec(f.spindlessM3),
    wipLog: parseDec(f.wipLogM3),
    green: sum(['0.4', '0.5', '0.6'], (t) => m3Of(f.wipFbGreen?.[t], Number(t), 1220, 2440)),
    dryerIn: sum(DRYER_CORE_SPECS, ([k, t, l]) => m3Of(f.pressDryerCore?.[k], t, 1220, l)),
    dryerOut: sum(DRYER_CORE_SPECS, ([k, t, l]) => m3Of(f.pressDryerCoreOutput?.[k], t, 1220, l)),
    cbIn: m3Of(f.cb18InputPcs, 1.8, 1220, 1220) + m3Of(f.cb27InputPcs, 2.7, 1220, 1220),
    cbOut: m3Of(f.cb18OutputPcs, 1.8, 1220, 2440) + m3Of(f.cb27OutputPcs, 2.7, 1220, 2440),
    repairInCb: m3Of(rc.core_18_cb, 1.8, 1220, 2440) + m3Of(rc.core_27_cb, 2.7, 1220, 2440),
    repairInSup: m3Of(rc.core_18_supplier, 1.8, 1220, 2440) + m3Of(rc.core_27_supplier, 2.7, 1220, 2440),
    repairOut:
      sum(['core_18_langsung', 'core_18_local', 'core_18_export'], (k) => m3Of(oc[k], 1.8, 1220, 2440)) +
      sum(['core_27_langsung', 'core_27_local', 'core_27_export'], (k) => m3Of(oc[k], 2.7, 1220, 2440)),
    packingFb: parseDec(v.totalPackingFbM3),
    stokFb: parseDec(v.totalStokJadiFbM3),
  };
}

const FLOW_SUM_KEYS = ['logIn', 'rotary', 'logBesar', 'reeling', 'spindless', 'green', 'dryerIn', 'dryerOut', 'cbIn', 'cbOut',
  'repairInCb', 'repairInSup', 'repairOut', 'packingFb'];
const FLOW_SNAP_KEYS = ['wipLog', 'stokFb'];

// rows harus terurut tanggal ASC, shift ASC. Stok = nilai terisi terakhir.
function flowAggregate(rows) {
  const a = Object.fromEntries([...FLOW_SUM_KEYS, ...FLOW_SNAP_KEYS].map((k) => [k, 0]));
  const snapSet = {};
  rows.forEach((r) => {
    const m = flowOf(r);
    FLOW_SUM_KEYS.forEach((k) => { a[k] += m[k]; });
    FLOW_SNAP_KEYS.forEach((k) => { if (m[k] > 0) { a[k] = m[k]; snapSet[k] = true; } });
  });
  return a;
}

function flowFinalize(a, stbjM3, gsM3) {
  const repairIn = a.repairInCb + a.repairInSup;
  const fb = fbRendemen({ packing: a.packingFb, rotary: a.rotary, logBesar: a.logBesar, wipLog: a.wipLog, reeling: a.reeling, green: a.green });
  return {
    kupas: { logIn: a.logIn, rotary: a.rotary, wipLog: a.wipLog, reeling: a.reeling, spindless: a.spindless },
    dryer: { in: a.dryerIn, out: a.dryerOut, rendPct: pct(a.dryerOut, a.dryerIn) },
    cb: { in: a.cbIn, out: a.cbOut, rendPct: pct(a.cbOut, a.cbIn) },
    repair: { inCb: a.repairInCb, inSup: a.repairInSup, in: repairIn, out: a.repairOut, rendPct: pct(a.repairOut, repairIn) },
    fb: { packing: a.packingFb, stok: a.stokFb, rendPct: fb.den > 0 ? (fb.num / fb.den) * 100 : 0 },
    plywood: { stbjM3, gsM3, rendPct: pct(stbjM3, gsM3) },
  };
}

async function fetchLatestProduksi(from, to) {
  const result = await pool.query(
    `WITH ranked AS (
       SELECT id, tanggal::text AS tanggal, shift, form_data, calculated_data,
              ROW_NUMBER() OVER (PARTITION BY tanggal, shift ORDER BY id DESC) AS rn
       FROM produksi_harian
     )
     SELECT id, tanggal, shift, form_data, calculated_data
     FROM ranked
     WHERE rn = 1 AND tanggal >= $1 AND tanggal <= $2
     ORDER BY tanggal ASC, shift ASC`,
    [from, to]
  );
  return result.rows;
}

// Stok Plywood (No. 6) terakhir sampai tanggal `to` — snapshot, BUKAN jumlah periode.
// Komposisi per ketebalan (2.5 / 2.7 / 3.6 / 4.6) dalam M³ + persen dari total stok.
// Hanya versi terbaru tiap (tanggal, shift); shift/tanggal terbaru yang stok-nya terisi yang dipakai.
async function fetchLatestStokPlywood(to) {
  const result = await pool.query(
    `SELECT id, tanggal::text AS tanggal, shift, form_data
     FROM produksi_harian
     WHERE tanggal <= $1
     ORDER BY tanggal DESC, shift DESC, id DESC
     LIMIT 300`,
    [to]
  );
  const seen = new Set();
  for (const row of result.rows) {
    const key = `${row.tanggal}|${row.shift}`;
    if (seen.has(key)) continue; // versi lama dari (tanggal, shift) yang sama
    seen.add(key);
    const s = computeStokShare(row.form_data?.stokPlywood);
    if (s.m3 > 0) {
      return { tanggal: row.tanggal, shift: row.shift, pcs: s.pcs, m3: s.m3, items: s.items };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// GET /api/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD
// Default: tanggal 1 bulan ini s/d hari ini.
// ---------------------------------------------------------------------------
const getDashboard = async (req, res) => {
  try {
    const today = new Date();
    let from = String(req.query.from || '').trim();
    let to = String(req.query.to || '').trim();

    // Mode "Terakhir update": tanggal terbaru yang LENGKAP (Produksi Shift A + Shift B + Stok WIP semuanya sudah terisi).
    // Hari terbaru yang baru sebagian (hanya WIP / hanya satu shift) dilewati sampai lengkap.
    let latestDate = null;
    const latestMode = String(req.query.latest || '') === '1';
    if (latestMode) {
      const lr = await pool.query(
        `SELECT p.tanggal::text AS tanggal
         FROM produksi_harian p
         WHERE p.shift IN ('SHIFT A', 'SHIFT B')
           AND EXISTS (SELECT 1 FROM wip_harian w WHERE w.tanggal = p.tanggal)
         GROUP BY p.tanggal
         HAVING COUNT(DISTINCT p.shift) = 2
         ORDER BY p.tanggal DESC
         LIMIT 1`
      );
      latestDate = lr.rows[0]?.tanggal || null;
      from = latestDate || toYmd(today); to = from; // belum ada hari lengkap -> kosong, bukan bulan ini
    }

    if (!from) from = toYmd(new Date(today.getFullYear(), today.getMonth(), 1));
    if (!to) to = toYmd(today);
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return res.status(400).json({ message: 'Format tanggal tidak valid (YYYY-MM-DD).' });
    }
    if (from > to) [from, to] = [to, from];

    // Periode pembanding: panjang sama, tepat sebelum periode ini
    const days = Math.round((fromYmd(to) - fromYmd(from)) / 86400000) + 1;
    const prevTo = toYmd(addDays(fromYmd(from), -1));
    const prevFrom = toYmd(addDays(fromYmd(prevTo), -(days - 1)));

    const [rows, prevRows] = await Promise.all([
      fetchLatestProduksi(from, to),
      fetchLatestProduksi(prevFrom, prevTo),
    ]);

    // ---- total periode ----
    const aggNow = emptyAgg();
    const aggPrev = emptyAgg();
    const aggDay = {};
    const aggShift = { 'SHIFT A': emptyAgg(), 'SHIFT B': emptyAgg() };

    rows.forEach((r) => {
      addRow(aggNow, r);
      if (!aggDay[r.tanggal]) aggDay[r.tanggal] = emptyAgg();
      addRow(aggDay[r.tanggal], r);
      if (aggShift[r.shift]) addRow(aggShift[r.shift], r);
    });
    prevRows.forEach((r) => addRow(aggPrev, r));

    const rowsByDay = {};
    rows.forEach((r) => { (rowsByDay[r.tanggal] = rowsByDay[r.tanggal] || []).push(r); });
    const daily = Object.keys(aggDay)
      .sort()
      .map((tanggal) => {
        const f = finalizeAgg(aggDay[tanggal]);
        const fl = flowFinalize(flowAggregate(rowsByDay[tanggal] || []), f.stbjM3, f.gsM3);
        return {
          tanggal,
          stbjM3: f.stbjM3,
          gsM3: f.gsM3,
          rendemenPct: f.rendemenPct,
          exportPct: f.ratios.export.pct,
          localPct: f.ratios.local.pct,
          rejectPct: f.ratios.reject.pct,
          flow: fl,
        };
      });

    // Alur proses periode ini & periode sebelumnya (untuk panah naik/turun)
    const curFinal = finalizeAgg(aggNow);
    const prevFinal = finalizeAgg(aggPrev);
    const process = flowFinalize(flowAggregate(rows), curFinal.stbjM3, curFinal.gsM3);
    const processPrev = flowFinalize(flowAggregate(prevRows), prevFinal.stbjM3, prevFinal.gsM3);

    const shifts = {};
    Object.keys(aggShift).forEach((s) => {
      const f = finalizeAgg(aggShift[s]);
      shifts[s] = { stbjM3: f.stbjM3, rejectPct: f.ratios.reject.pct, rendemenPct: f.rendemenPct };
    });

    // ---- Stok Plywood terakhir + komposisi per ketebalan (untuk diagram lingkaran) ----
    const stokPlywood = await fetchLatestStokPlywood(to);

    // ---- Stok WIP terbaru (snapshot terakhir, bukan jumlah periode) ----
    // Stok WIP 1 data per tanggal (tanpa shift) -> ambil tanggal terbaru, versi terbaru.
    const wipRes = await pool.query(
      `SELECT tanggal::text AS tanggal, summary_data
       FROM wip_harian
       WHERE ($1::date IS NULL OR tanggal = $1::date)
       ORDER BY tanggal DESC, id DESC
       LIMIT 1`,
      [latestDate]
    );
    let wip = null;
    if (wipRes.rows.length > 0) {
      const w = wipRes.rows[0];
      const s = w.summary_data || {};
      const fbM3 = parseDec(s.fb?.totalM3 ?? s.fbM3);
      const coreM3 = parseDec(s.core?.totalM3 ?? s.coreM3);
      const plywoodM3 = parseDec(s.plywood?.totalM3 ?? s.plywoodM3);
      wip = {
        tanggal: w.tanggal,
        fbM3,
        coreM3,
        plywoodM3,
        totalM3: fbM3 + coreM3 + plywoodM3,
      };
    }

    // ---- Status input hari ini ----
    const todayStr = toYmd(today);
    const statusRes = await pool.query(
      `SELECT 'produksi' AS jenis, shift FROM produksi_harian WHERE tanggal = $1::date
       UNION ALL
       SELECT 'wip' AS jenis, shift FROM wip_harian WHERE tanggal = $1::date`,
      [todayStr]
    );
    // Produksi: per shift (A / B). Stok WIP: cukup 1x per hari -> satu status true/false.
    const todayStatus = {
      tanggal: todayStr,
      produksi: { 'SHIFT A': false, 'SHIFT B': false },
      wip: false,
    };
    statusRes.rows.forEach((r) => {
      if (r.jenis === 'wip') todayStatus.wip = true;
      else if (r.shift in todayStatus.produksi) todayStatus.produksi[r.shift] = true;
    });

    return res.json({
      period: { from, to, days, prevFrom, prevTo },
      current: finalizeAgg(aggNow),
      previous: finalizeAgg(aggPrev),
      process,
      processPrev,
      hasData: rows.length > 0,
      entryCount: rows.length,
      daily,
      shifts,
      wip,
      stokPlywood,
      todayStatus,
      latest: latestMode ? { tanggal: latestDate } : null,
    });
  } catch (error) {
    console.error('Error fetching dashboard:', error);
    return res.status(500).json({ message: 'Gagal memuat data dashboard.' });
  }
};

module.exports = { getDashboard };
