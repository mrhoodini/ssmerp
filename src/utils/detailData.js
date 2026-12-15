// ============================================================================
// SALINAN (CommonJS) dari bagian logika murni di client/src/pages/LaporanDetail.jsx
// Dipakai export Excel DETAIL agar angkanya SAMA PERSIS dengan layar Detail Laporan.
// PENTING: jika kamu menambah/mengubah grade, ketebalan atau rumus di LaporanDetail.jsx
// (bagian sebelum "Tampilan"), ubah juga file ini.
// ============================================================================

const dec = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(String(val).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const calcM3 = (pcs, t, w = 1220, l = 2440) => {
  const q = dec(pcs), tt = dec(t);
  if (q <= 0 || tt <= 0) return 0;
  return (q * tt * w * l) / 1_000_000_000;
};
const fmtPcs = (v) => dec(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const fmtM3 = (v) =>
  dec(v).toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const fmt2 = (v) =>
  dec(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------------------------------------------------------------------------
// Definisi (salinan dari halaman input)
// ---------------------------------------------------------------------------
const BOARD_SPECS = [
  ['2.5_reg', 2.5, '2.5 mm Reguler'], ['2.5_kru', 2.5, '2.5 mm Kruing'],
  ['2.7_reg', 2.7, '2.7 mm Reguler'], ['2.7_mah', 2.7, '2.7 mm Mahoni'],
  ['3.6_reg', 3.6, '3.6 mm Reguler'], ['4.6_reg', 4.6, '4.6 mm Reguler'],
  ['4.6_kru', 4.6, '4.6 mm Kruing'], ['10_alas', 10, '10 mm ALAS'],
  ['12_alas', 12, '12 mm ALAS'], ['20_alas', 20, '20 mm ALAS'], ['25_alas', 25, '25 mm ALAS'],
];

const mk = (groupKey, title, t, grades) => ({
  groupKey, title, t, grades: grades.map(([key, label]) => ({ key, label })),
});
const ALAS = {
  groupKey: 'alas', title: 'ALAS',
  grades: [10, 12, 20, 25].map((t) => ({ key: `${t}_alas`, label: `${t} mm`, t, fieldKey: `${t}_alas` })),
};

const STBJ_GROUPS = [
  mk('2.5_reg', '2.5 Reguler', 2.5, [['uty_sp', 'UTY SP'], ['uty_l', 'UTY-L'], ['uty', 'UTY'], ['reject_e', 'REJECT-E']]),
  mk('2.5_kru', '2.5 Kruing', 2.5, [['uty', 'UTY'], ['uty_1', 'UTY 1'], ['reject', 'REJECT']]),
  mk('2.7_reg', '2.7 Reguler', 2.7, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['reject', 'REJECT'], ['afkir', 'AFKIR']]),
  mk('2.7_mah', '2.7 Mahoni', 2.7, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['reject', 'REJECT'], ['afkir', 'AFKIR']]),
  mk('3.6_reg', '3.6 Reguler', 3.6, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['reject', 'REJECT'], ['afkir', 'AFKIR']]),
  mk('4.6_reg', '4.6 Reguler', 4.6, [['uty_e', 'UTY-E'], ['uty_l', 'UTY-L'], ['uty', 'UTY'], ['reject', 'REJECT']]),
  mk('4.6_kru', '4.6 Kruing', 4.6, [['uty_e', 'UTY-E'], ['uty', 'UTY'], ['uty_1', 'UTY 1'], ['reject', 'REJECT']]),
  ALAS,
];
const STOK_GROUPS = STBJ_GROUPS.filter((g) => g.groupKey !== 'alas');

const GRADING_GROUPS = [
  mk('2.5_reg', '2.5 Reguler', 2.5, [['uty_sp', 'UTY SP'], ['uty_l', 'UTY-L'], ['blister', 'Blister'], ['reject_e', 'REJECT-E']]),
  mk('2.5_kru', '2.5 Kruing', 2.5, [['uty', 'UTY'], ['uty_1', 'UTY 1'], ['uty_repair', 'UTY REPAIR'], ['reject', 'REJECT']]),
  mk('2.7_reg', '2.7 Reguler', 2.7, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['repair', 'Repair'], ['reject', 'REJECT'], ['afkir', 'AFKIR']]),
  mk('2.7_mah', '2.7 Mahoni', 2.7, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['repair', 'Repair'], ['reject', 'REJECT']]),
  mk('3.6_reg', '3.6 Reguler', 3.6, [['uty_1', 'UTY-1'], ['uty_1b', 'UTY-1B'], ['reject', 'REJECT'], ['blister', 'Blister']]),
  mk('4.6_reg', '4.6 Reguler', 4.6, [['uty_e', 'UTY-E'], ['uty_l', 'UTY-L'], ['uty', 'UTY'], ['repair', 'Repair'], ['reject', 'REJECT']]),
  mk('4.6_kru', '4.6 Kruing', 4.6, [['uty', 'UTY'], ['uty_1', 'UTY-1'], ['repair', 'Repair'], ['reject', 'REJECT']]),
];

const fb = (t, items) => ({
  title: `${t} mm`, t,
  grades: items.map(([k, label]) => ({ key: k, label, fieldKey: k })),
});
const PACKING_FB_GROUPS = [
  { ...fb(0.4, [['0.4_uty_export', 'Uty Export'], ['0.4_uty_better', 'Uty Better'], ['0.4_uty_jual', 'Uty Jual'], ['0.4_uty_e_jual', 'Uty e jual']]), title: '0.4 mm — Uty' },
  { ...fb(0.4, [['0.4_uty1', 'Uty1'], ['0.4_uty1_pakai', 'Uty1 pakai'], ['0.4_uty1_jual', 'Uty1 Jual']]), title: '0.4 mm — Uty1' },
  { ...fb(0.4, [['0.4_back_export', 'Back Export'], ['0.4_back_jual', 'Back Jual'], ['0.4_back_pakai', 'Back Pakai'], ['0.4_back', 'Back'], ['0.4_back_e_jual', 'Back e jual'], ['0.4_all_grade', 'All Grade']]), title: '0.4 mm — Back & All' },
  fb(0.6, [['0.6_uty_e', 'Uty E'], ['0.6_uty1', 'Uty1'], ['0.6_back', 'Back'], ['0.6_long_core', 'Long Core']]),
];

const STOK_JADI_ITEMS = [
  ['0.4_uty_export', '0.4 Uty Export', 0.4], ['0.4_uty1', '0.4 Uty1', 0.4],
  ['0.4_back_export', '0.4 Back Export', 0.4], ['0.4_back', '0.4 Back', 0.4],
  ['0.4_all_grade', '0.4 All Grade', 0.4], ['0.6_long_core', '0.6 Long Core', 0.6],
  ['0.6_back', '0.6 Back', 0.6],
];

const DRYER_CORE_ITEMS = [
  ['core_18_4x8', '1.8 mm (4x8)', 1.8, 2440], ['core_18_4x4', '1.8 mm (4x4)', 1.8, 1220],
  ['core_18_4x8_pu', '1.8 mm (4x8) PU', 1.8, 2440], ['core_18_4x4_pu', '1.8 mm (4x4) PU', 1.8, 1220],
  ['core_27_4x8', '2.7 mm (4x8)', 2.7, 2440], ['core_27_4x4', '2.7 mm (4x4)', 2.7, 1220],
  ['core_27_4x8_pu', '2.7 mm (4x8) PU', 2.7, 2440], ['core_27_4x4_pu', '2.7 mm (4x4) PU', 2.7, 1220],
];

const REPAIR_BLISTER = [
  [12, '2.5_reg', 'Repair / Reject — 2.5 Reguler', 2.5], [13, '2.5_kru', 'Repair / Reject — 2.5 Kruing', 2.5],
  [14, '2.7_reg', 'Blister — 2.7 Reguler', 2.7], [15, '2.7_mah', 'Blister — 2.7 Mahoni', 2.7],
  [16, '3.6_reg', 'Repair / Reject — 3.6 Reguler', 3.6], [17, '4.6_reg', 'Repair / Reject — 4.6 Reguler', 4.6],
  [18, '4.6_kru', 'Repair / Reject — 4.6 Kruing', 4.6],
];

// Pengali core: 2.5/2.7/3.6 x1 | 4.6 x2 | 10 & 12 ALAS x5 | 20 ALAS x9 | 25 ALAS x11
const CORE_MULTIPLIER = { '2.5_reg': 1, '2.5_kru': 1, '2.7_reg': 1, '2.7_mah': 1, '3.6_reg': 1, '4.6_reg': 2, '4.6_kru': 2, '10_alas': 5, '12_alas': 5, '20_alas': 9, '25_alas': 11 };
const LUAS_CORE_SFT = 34.45;

const RATIO_RULES = [
  {
    key: 'export', label: 'Ratio Plywood Export',
    desc: 'Semua grade selain reject pada 2.5 & 4.6 (Reguler + Kruing) ÷ total 2.5 & 4.6',
    good: [['2.5_reg', 'uty_sp'], ['2.5_reg', 'uty_l'], ['2.5_reg', 'uty'], ['2.5_kru', 'uty'], ['2.5_kru', 'uty_1'],
      ['4.6_reg', 'uty_e'], ['4.6_reg', 'uty_l'], ['4.6_reg', 'uty'], ['4.6_kru', 'uty_e'], ['4.6_kru', 'uty'], ['4.6_kru', 'uty_1']],
    base: ['2.5_reg', '2.5_kru', '4.6_reg', '4.6_kru'],
  },
  {
    key: 'local', label: 'Ratio Plywood Local',
    desc: 'UTY-1 & UTY-1B pada 2.7 & 3.6 ÷ total 2.7 Reguler + 2.7 Mahoni + 3.6 Reguler',
    good: [['2.7_reg', 'uty_1'], ['2.7_reg', 'uty_1b'], ['2.7_mah', 'uty_1'], ['2.7_mah', 'uty_1b'], ['3.6_reg', 'uty_1'], ['3.6_reg', 'uty_1b']],
    base: ['2.7_reg', '2.7_mah', '3.6_reg'],
  },
  {
    key: 'reject', label: 'Ratio Reject',
    desc: 'REJECT, REJECT-E & AFKIR ÷ total semua group (termasuk ALAS)',
    good: [['2.5_reg', 'reject_e'], ['2.5_kru', 'reject'], ['2.7_reg', 'reject'], ['2.7_reg', 'afkir'], ['2.7_mah', 'reject'],
      ['2.7_mah', 'afkir'], ['3.6_reg', 'reject'], ['3.6_reg', 'afkir'], ['4.6_reg', 'reject'], ['4.6_kru', 'reject']],
    base: ['2.5_reg', '2.5_kru', '2.7_reg', '2.7_mah', '3.6_reg', '4.6_reg', '4.6_kru', 'alas'],
  },
];

// ---------------------------------------------------------------------------
// Pembangun baris & section
// ---------------------------------------------------------------------------
const R = (label, pcs, t, w, l) => ({ label, pcs: dec(pcs), m3: calcM3(pcs, t, w, l) });
const isFilled = (r) => dec(r.pcs) !== 0 || dec(r.m3) !== 0 || !!r.text || !!r.ket;
// KEEP_ALL = true hanya dipakai export matrix: ambil SELURUH struktur item (termasuk yang kosong)
// supaya urutan baris sama di semua tanggal. Layar Detail tidak memakai mode ini.
let KEEP_ALL = false;
const keep = (r) => KEEP_ALL || isFilled(r);
// 5.1 Total Cycle: Platen = Jumlah cycle × 18 (sama dengan halaman Input Produksi)
const PLATEN_PER_CYCLE = 18;
const cm = (label, v) => ({ label, text: dec(v) ? `${fmt2(v)} cm` : '' });
// Rata-rata Ø = SQRT(M³ / 0.7854 / Pcs / 2.6) * 100 (sama dengan Excel); jika Pcs/M³ kosong pakai nilai tersimpan
const diaCm = (m3, pcs, stored) => {
  const v = dec(m3); const n = dec(pcs);
  const d = v > 0 && n > 0 ? Math.sqrt(v / 0.7854 / n / 2.6) * 100 : 0;
  return Number.isFinite(d) && d > 0 ? d : stored;
};

function mkSection(title, groups, { total = true } = {}) {
  const gs = groups
    .map((g) => {
      const rows = g.rows.filter(keep);
      return {
        ...g, rows,
        pcs: rows.reduce((s, r) => s + dec(r.pcs), 0),
        m3: rows.reduce((s, r) => s + dec(r.m3), 0),
      };
    })
    .filter((g) => g.rows.length);
  if (!gs.length) return null;
  return {
    title, groups: gs, showTotal: total,
    pcs: gs.reduce((s, g) => s + g.pcs, 0),
    m3: gs.reduce((s, g) => s + g.m3, 0),
  };
}

const fieldOf = (grp, g) => ({ fieldKey: g.fieldKey || `${grp.groupKey}__${g.key}`, t: g.t || grp.t });
const defGroups = (groups, map) =>
  groups.map((grp) => ({
    title: grp.title,
    rows: grp.grades.map((g) => {
      const { fieldKey, t } = fieldOf(grp, g);
      return R(g.label, map?.[fieldKey], t);
    }),
  }));
const boardGroup = (map) => [{ rows: BOARD_SPECS.map(([k, t, label]) => R(label, map?.[k], t)) }];
const thick3 = (obj) => [{ rows: ['0.4', '0.5', '0.6'].map((t) => R(`${t} mm`, obj?.[t], Number(t))) }];

function groupM3(groups, map, groupKey) {
  const grp = groups.find((g) => g.groupKey === groupKey);
  if (!grp) return 0;
  return grp.grades.reduce((s, g) => {
    const { fieldKey, t } = fieldOf(grp, g);
    return s + calcM3(map?.[fieldKey], t);
  }, 0);
}

function computeRatios(stbjMap) {
  return RATIO_RULES.map((rule) => {
    const goodM3 = rule.good.reduce((s, [gk, grade]) => {
      const grp = STBJ_GROUPS.find((x) => x.groupKey === gk);
      return s + calcM3(stbjMap?.[`${gk}__${grade}`], grp.t);
    }, 0);
    const baseM3 = rule.base.reduce((s, gk) => s + groupM3(STBJ_GROUPS, stbjMap, gk), 0);
    return { ...rule, goodM3, baseM3, pct: baseM3 > 0 ? (goodM3 / baseM3) * 100 : 0 };
  });
}

// ---------------------------------------------------------------------------
// Persentase (permintaan Production Manager) — salinan dari LaporanDetail.jsx
//  - No. 4 Packing STBJ : % grade = M³ grade ÷ M³ total group-nya
//  - No. 6 Stok Plywood : % ketebalan = M³ ketebalan (Reguler + Kruing/Mahoni) ÷ M³ total stok
// Mode KEEP_ALL (export matriks) mengembalikan SEMUA group/ketebalan agar urutan baris tetap.
// ---------------------------------------------------------------------------
function computeGradeShare(stbjMap, all = false) {
  return STBJ_GROUPS.map((grp) => {
    const rows = grp.grades.map((g) => {
      const { fieldKey, t } = fieldOf(grp, g);
      const pcs = dec(stbjMap?.[fieldKey]);
      return { label: g.label, pcs, m3: calcM3(pcs, t) };
    });
    const pcs = rows.reduce((s, r) => s + r.pcs, 0);
    const m3 = rows.reduce((s, r) => s + r.m3, 0);
    return {
      groupKey: grp.groupKey, title: grp.title, pcs, m3,
      rows: rows.map((r) => ({ ...r, pct: m3 > 0 ? (r.m3 / m3) * 100 : 0 })),
    };
  }).filter((g) => all || g.m3 > 0);
}

const STOK_THICKNESSES = [2.5, 2.7, 3.6, 4.6];
function computeStokShare(stokMap) {
  const acc = {};
  STOK_THICKNESSES.forEach((t) => { acc[t] = { pcs: 0, m3: 0 }; });
  STOK_GROUPS.forEach((grp) => {
    grp.grades.forEach((g) => {
      const { fieldKey, t } = fieldOf(grp, g);
      const pcs = dec(stokMap?.[fieldKey]);
      if (!acc[t]) acc[t] = { pcs: 0, m3: 0 };
      acc[t].pcs += pcs;
      acc[t].m3 += calcM3(pcs, t);
    });
  });
  const m3 = Object.values(acc).reduce((s, x) => s + x.m3, 0);
  const pcs = Object.values(acc).reduce((s, x) => s + x.pcs, 0);
  const items = Object.keys(acc).sort((a, b) => a - b).map((t) => ({
    key: String(t), label: `${t} mm`, pcs: acc[t].pcs, m3: acc[t].m3,
    pct: m3 > 0 ? (acc[t].m3 / m3) * 100 : 0,
  }));
  return { items, pcs, m3 };
}

// Baris rendemen: 'text' untuk tampilan layar, 'rend' (pembilang & penyebut dalam M³) supaya export Excel
// bisa menghitung rendemen gabungan per periode/shift (Σ pembilang ÷ Σ penyebut), bukan rata-rata persen.
const rr = (label, num, den) => ({
  label, text: den > 0 ? `${fmt2((num / den) * 100)} %` : '', rend: { num, den },
});

// Rendemen F/B — Excel baris 132 (semua dalam M³):
//   Packing F/B ÷ ((Input Rotary − Log Ø Besar) + (WIP Log × Rend. Reeling × Rend. Depan × Rend. Jadi)
//                  + (WIP F/B Green × Rend. Depan))
// Untuk gabungan beberapa shift/hari: jumlahkan dulu tiap komponen, baru dihitung.
function fbRendemen({ packing, rotary, logBesar, wipLog, reeling, green }) {
  const base = rotary - logBesar;
  if (!(base > 0)) return { num: packing, den: 0 };
  const rReeling = rotary > 0 ? reeling / rotary : 0;
  const rDepan = reeling > 0 ? packing / reeling : 0;
  const rJadi = rotary - wipLog > 0 ? packing / (rotary - wipLog) : 0;
  return { num: packing, den: base + wipLog * rReeling * rDepan * rJadi + green * rDepan };
}

const rfb = (label, parts) => {
  const { num, den } = fbRendemen(parts);
  const text = den > 0 ? `${fmt2((num / den) * 100)} %` : num > 0 ? '- (Input Rotary kosong)' : '';
  return { label, text, rend: { num, den }, fb: parts };
};

function buildProduksi(f) {
  f = f || {};
  const veneer = [];
  const plywood = [];
  const push = (arr, s) => s && arr.push(s);

  // ---- VENEER ----
  push(veneer, mkSection('1. Penerimaan Log, Rotary, Spindless, Reeling & WIP', [
    {
      noSub: true,
      rows: [
        { label: 'Penerimaan Log', pcs: dec(f.penerimaanLogPcs), m3: dec(f.penerimaanLogM3) },
        cm('Rata-rata Ø Masuk', diaCm(f.penerimaanLogM3, f.penerimaanLogPcs, f.rataDiameterMasukCm)),
        { label: 'Input Rotary', pcs: dec(f.inputRotaryPcs), m3: dec(f.inputRotaryM3) },
        { label: 'Log Ø Besar', pcs: dec(f.logDiameterBesarPcs), m3: dec(f.logDiameterBesarM3) },
        cm('Rata-rata Ø Dikupas', diaCm(f.inputRotaryM3, f.inputRotaryPcs, f.rataDiameterDikupasCm)),
        { label: 'Spindless', pcs: dec(f.spindlessPcs), m3: dec(f.spindlessM3) },
        { label: 'Reeling', pcs: dec(f.reelingPcs), m3: dec(f.reelingM3) },
        { label: 'Log Pecah', pcs: dec(f.logPecahPcs) },
        { label: 'Log Turun', pcs: dec(f.logTurunPcs) },
        { label: 'Log Belum Kupas', pcs: dec(f.logBelumKupasPcs) },
        { label: 'WIP Log', pcs: dec(f.wipLogPcs), m3: dec(f.wipLogM3) },
      ],
    },
    { title: 'WIP F/B Green (1220 x 2440)', rows: thick3(f.wipFbGreen)[0].rows },
  ], { total: false }));
  push(veneer, mkSection('2.1 Output Rotary — Non Mahoni', thick3(f.rotaryNonMahoni)));
  push(veneer, mkSection('2.2 Output Rotary — Mahoni', thick3(f.rotaryMahoni)));
  push(veneer, mkSection('3. Press Dryer F/B', thick3(f.pressDryerFb)));
  push(veneer, mkSection('4. Press Dryer Core Input', [{
    rows: DRYER_CORE_ITEMS.map(([k, label, t, l]) => R(label, f.pressDryerCore?.[k], t, 1220, l)),
  }]));
  // Rendemen Press Dryer Core = total M³ output ÷ total M³ input (permintaan Production Manager)
  const dryerInM3 = DRYER_CORE_ITEMS.reduce((s, [k, , t, l]) => s + calcM3(f.pressDryerCore?.[k], t, 1220, l), 0);
  const dryerOutM3 = DRYER_CORE_ITEMS.reduce((s, [k, , t, l]) => s + calcM3(f.pressDryerCoreOutput?.[k], t, 1220, l), 0);
  push(veneer, mkSection('5. Press Dryer Core Output', [
    { rows: DRYER_CORE_ITEMS.map(([k, label, t, l]) => R(label, f.pressDryerCoreOutput?.[k], t, 1220, l)) },
    { title: 'Rendemen', noSub: true, rows: [
      rr('Rendemen Press Dryer Core (Output ÷ Input)', dryerOutM3, dryerInM3),
    ] },
  ]));
  // 5.1 Total Cycle: Jumlah cycle (input) & Platen = Jumlah × 18 (otomatis)
  const cnt = (label, v, unit) => ({ label, text: dec(v) ? `${fmtPcs(v)} ${unit}` : '', sum: { v: dec(v), unit } });
  push(veneer, mkSection('5.1 Total Cycle', [{
    noSub: true,
    rows: [
      cnt('Jumlah', f.totalCycle, 'Cycle'),
      cnt(`Platen (Jumlah × ${PLATEN_PER_CYCLE})`, dec(f.totalCycle) * PLATEN_PER_CYCLE, 'Platen'),
    ],
  }], { total: false }));

  [['cb18', '6.1 Core Builder (1.8 mm)', 1.8], ['cb27', '6.2 Core Builder (2.7 mm)', 2.7]].forEach(([p, title, t]) => {
    const inM3 = calcM3(f[`${p}InputPcs`], t, 1220, 1220);
    const outM3 = calcM3(f[`${p}OutputPcs`], t, 1220, 2440);
    push(veneer, mkSection(title, [{
      noSub: true,
      rows: [
        { label: 'Input 4x4 (1220x1220)', pcs: dec(f[`${p}InputPcs`]), m3: inM3 },
        { label: 'Output 4x8 (1220x2440)', pcs: dec(f[`${p}OutputPcs`]), m3: outM3 },
        rr('Rendemen CB', outM3, inM3),
      ],
    }], { total: false }));
  });

  // Rendemen TOTAL Core Builder = (output 6.1 + 6.2) ÷ (input 6.1 + 6.2), dalam M³
  const cbTotIn = calcM3(f.cb18InputPcs, 1.8, 1220, 1220) + calcM3(f.cb27InputPcs, 2.7, 1220, 1220);
  const cbTotOut = calcM3(f.cb18OutputPcs, 1.8, 1220, 2440) + calcM3(f.cb27OutputPcs, 2.7, 1220, 2440);
  push(veneer, mkSection('6.3 Rendemen Total Core Builder (6.1 + 6.2)', [{
    noSub: true,
    rows: [
      { label: 'Total Input (6.1 + 6.2)', m3: cbTotIn },
      { label: 'Total Output (6.1 + 6.2)', m3: cbTotOut },
      rr('Rendemen Total CB', cbTotOut, cbTotIn),
    ],
  }], { total: false }));

  const rk = f.repairKampung || {};
  if (rk.stokAwalPcs !== undefined || rk.supplyKeluarPcs !== undefined) {
    // Data lama (format sebelum revisi Excel Desember 2026) — tetap tampil apa adanya
    push(veneer, mkSection('7.1 Repair Back Kampung', [{
      noSub: true,
      rows: [
        ['stokAwal', 'Stok Awal di Kampung'], ['sdhRprBlmMasuk', 'Sdh Rpr Blm Masuk'], ['belumRpr', 'Belum Rpr'],
        ['supplyKeluar', 'Supply Keluar'], ['supplyMasuk', 'Supply Masuk'], ['stokAkhir', 'Stok Akhir di Kampung'],
      ].map(([k, label]) => ({ label, pcs: dec(rk[`${k}Pcs`]), m3: dec(rk[`${k}M3`]) })),
    }], { total: false }));
  } else {
    const rkAkhirSudah = dec(rk.awalSudahRpr) + dec(rk.hasilRepair) - dec(rk.masukPabrik);
    const rkDiproses = dec(rk.awalBelumRpr) + dec(rk.supplyKeluar) - dec(rk.akhirBelumRpr);
    const rkAda = ['awalSudahRpr', 'awalBelumRpr', 'supplyKeluar', 'masukPabrik', 'hasilRepair', 'akhirBelumRpr']
      .some((k) => dec(rk[k]) !== 0);
    push(veneer, mkSection('7.1 Repair Back Kampung', [
      { title: 'Wip Awal di Kampung', noSub: true, rows: [
        { label: 'Sudah Repair', pcs: dec(rk.awalSudahRpr) }, { label: 'Belum Repair', pcs: dec(rk.awalBelumRpr) },
      ] },
      { title: 'Supply', noSub: true, rows: [
        { label: 'Ke Masyarakat — Real (Out)', pcs: dec(rk.supplyKeluar) }, { label: 'Masuk Pabrik (In)', pcs: dec(rk.masukPabrik) },
      ] },
      { title: 'Hasil Repair', noSub: true, rows: [{ label: 'Hasil Repair', pcs: dec(rk.hasilRepair) }] },
      { title: 'Wip Akhir di Kampung', noSub: true, rows: [
        { label: 'Sudah Repair (otomatis)', pcs: rkAda ? rkAkhirSudah : 0, text: rkAda ? `${fmtPcs(rkAkhirSudah)} Pcs` : '' },
        { label: 'Belum Repair', pcs: dec(rk.akhirBelumRpr) },
      ] },
      { title: 'Rendemen', noSub: true, rows: [
        rr('Rendemen Repair', dec(rk.hasilRepair), rkDiproses),
      ] },
    ], { total: false }));
  }

  push(veneer, mkSection('7.2 Repair Back Pabrik', thick3(f.repairBackPabrik)));
  // Pcs per Meja = Total Pcs ÷ Jumlah meja (otomatis)
  const perMeja = (label, pcs, meja) => ({ label, text: dec(meja) > 0 && pcs > 0 ? `${fmt2(pcs / dec(meja))} Pcs/Meja` : '', per: { num: pcs, den: dec(meja), unit: 'Pcs/Meja' } });
  push(veneer, mkSection('7.3 Jumlah Meja Repair Back', [{ noSub: true, rows: [cnt('Jumlah', f.jumlahMejaRepairBack, 'Meja'), perMeja('Pcs per Meja (Total Pcs 7.2 ÷ Jumlah)', ['0.4','0.5','0.6'].reduce((s, t) => s + dec(f.repairBackPabrik?.[t]), 0), f.jumlahMejaRepairBack)] }], { total: false }));
  push(veneer, mkSection('9. Input Repair Core', [{
    rows: [
      R('1.8 mm — Dari CB', f.inputRepairCore?.core_18_cb, 1.8),
      R('1.8 mm — Dari Supplier', f.inputRepairCore?.core_18_supplier, 1.8),
      R('2.7 mm — Dari CB', f.inputRepairCore?.core_27_cb, 2.7),
      R('2.7 mm — Dari Supplier', f.inputRepairCore?.core_27_supplier, 2.7),
    ],
  }]));
  push(veneer, mkSection('9.1 Output Repair Core', [{
    rows: [
      ['core_18_langsung', '1.8 mm — Langsung', 1.8], ['core_18_local', '1.8 mm — Local', 1.8],
      ['core_18_export', '1.8 mm — Export', 1.8], ['core_27_langsung', '2.7 mm — Langsung', 2.7],
      ['core_27_local', '2.7 mm — Local', 2.7], ['core_27_export', '2.7 mm — Export', 2.7],
    ].map(([k, label, t]) => R(label, f.outputRepairCore?.[k], t)),
  }]));
  push(veneer, mkSection('9.2 Jumlah Meja Repair Core', [{ noSub: true, rows: [cnt('Jumlah', f.jumlahMejaRepairCore, 'Meja'), perMeja('Pcs per Meja (Total Pcs 9.1 ÷ Jumlah)', ['core_18_langsung','core_18_local','core_18_export','core_27_langsung','core_27_local','core_27_export'].reduce((s, k) => s + dec(f.outputRepairCore?.[k]), 0), f.jumlahMejaRepairCore)] }], { total: false }));
  push(veneer, mkSection('10. Grading F/B-LC', ['0.4', '0.5', '0.6'].map((t) => ({
    title: `F/B ${t} mm`,
    rows: [['uty', 'Uty'], ['uty_export', 'Uty Export'], ['uty1', 'Uty1'], ['back_export', 'Back Export'], ['back', 'Back']]
      .map(([k, label]) => R(`${t} ${label}`, f.gradingFb?.[`${t}_${k}`], Number(t))),
  }))));
  push(veneer, mkSection('11. Packing F/B', defGroups(PACKING_FB_GROUPS, f.packingFb)));
  push(veneer, mkSection('12. Stok Barang Jadi F/B', [{
    rows: STOK_JADI_ITEMS.map(([k, label, t]) => R(label, f.stokJadiFb?.[k], t)),
  }]));

  // 13. Rendemen Veneer (otomatis) — rumus sama dengan baris 22–26 Excel Production Manager:
  //   Reeling = Reeling ÷ Input Rotary | Round Up = Spindless ÷ Input Rotary | G. Veneer = Reeling ÷ Input Rotary
  //   Depan = Packing F/B ÷ Reeling | Jadi = Packing F/B ÷ (Input Rotary − WIP Log)   (semua dalam M³)
  const vnRotary = dec(f.inputRotaryM3);
  const vnReeling = dec(f.reelingM3);
  const vnSpindless = dec(f.spindlessM3);
  const vnWipLog = dec(f.wipLogM3);
  const vnPacking = PACKING_FB_GROUPS.reduce(
    (s, grp) => s + grp.grades.reduce((a, g) => a + calcM3(f.packingFb?.[g.fieldKey], grp.t), 0), 0);
  push(veneer, mkSection('13. Rendemen Veneer (Otomatis)', [{
    noSub: true,
    rows: [
      rr('Rend. Reeling (Reeling ÷ Input Rotary)', vnReeling, vnRotary),
      rr('Rend. Round Up (Spindless ÷ Input Rotary)', vnSpindless, vnRotary),
      rr('Rend. G. Veneer (Reeling ÷ Input Rotary)', vnReeling, vnRotary),
      rr('Rend. Depan (Packing F/B ÷ Reeling)', vnPacking, vnReeling),
      rr('Rend. Jadi (Packing F/B ÷ (Input Rotary − WIP Log))', vnPacking, vnRotary - vnWipLog),
      rfb('Rendemen F/B (Total A + B)', {
        packing: vnPacking,
        rotary: vnRotary,
        logBesar: dec(f.logDiameterBesarM3),
        wipLog: vnWipLog,
        reeling: vnReeling,
        green: ['0.4', '0.5', '0.6'].reduce((s, t) => s + calcM3(f.wipFbGreen?.[t], Number(t)), 0),
      }),
    ],
  }], { total: false }));

  // ---- PLYWOOD ----
  const lem = f.pemakaianLem || {};
  const totalLem = dec(lem.resin) + dec(lem.tepung) + dec(lem.hardener) + dec(lem.air);
  const kg = (label, v) => ({ label, text: dec(v) ? `${fmt2(v)} Kg` : '', sum: { v: dec(v), unit: 'Kg' } });
  push(plywood, mkSection('1. Pemakaian Lem', [{
    noSub: true,
    rows: [kg('Resin', lem.resin), kg('Tepung', lem.tepung), kg('Hardener', lem.hardener), kg('Air', lem.air),
      { label: 'Total Pemakaian Lem', text: totalLem ? `${fmt2(totalLem)} Kg` : '', sum: { v: totalLem, unit: 'Kg' } }],
  }], { total: false }));
  push(plywood, mkSection('2. Hasil Glue Spreader', boardGroup(f.glueSpreader)));

  const coreAuto = BOARD_SPECS.reduce((a, [k]) => a + dec(f.glueSpreader?.[k]) * (CORE_MULTIPLIER[k] ?? 1), 0);
  const coreGs = coreAuto; // selalu otomatis (input manual sudah dihapus)
  const labur = coreGs > 0 ? ((totalLem / coreGs) * 1000) / LUAS_CORE_SFT : 0;
  push(plywood, mkSection('3. Berat Labur', [{
    noSub: true,
    rows: [
      { label: 'Total Lem', text: totalLem ? `${fmt2(totalLem)} Kg` : '', sum: { v: totalLem, unit: 'Kg' } },
      { label: 'Jumlah Core (otomatis)', text: coreGs ? `${fmtPcs(coreGs)} Pcs` : '', sum: { v: coreGs, unit: 'Pcs' } },
      { label: 'Berat Labur', text: labur ? `${fmt2(labur)} Gr/Sft` : '', per: { num: (totalLem * 1000) / LUAS_CORE_SFT, den: coreGs, unit: 'Gr/Sft' } },
    ],
  }], { total: false }));

  push(plywood, mkSection('4. Hasil Packing - STBJ', defGroups(STBJ_GROUPS, f.packingStbj)));
  // 4B. Rendemen Veneer - Plywood (Excel baris 207) = Grand Total STBJ (M³) ÷ Hasil Glue Spreader (M³)
  const gsTotalM3 = BOARD_SPECS.reduce((s, [k, t]) => s + calcM3(f.glueSpreader?.[k], t), 0);
  const stbjTotalM3 = STBJ_GROUPS.reduce(
    (s, grp) => s + grp.grades.reduce((a, g) => { const { fieldKey, t } = fieldOf(grp, g); return a + calcM3(f.packingStbj?.[fieldKey], t); }, 0), 0);
  push(plywood, mkSection('4B. Rendemen Veneer - Plywood', [{
    noSub: true,
    rows: [rr('Rendemen Veneer - Plywood (Grand Total STBJ ÷ Hasil Glue Spreader)', stbjTotalM3, gsTotalM3)],
  }], { total: false }));
  const ratios = computeRatios(f.packingStbj);
  push(plywood, mkSection('6. Stok Plywood', defGroups(STOK_GROUPS, f.stokPlywood)));
  push(plywood, mkSection('7. Hot Press', boardGroup(f.hotPress)));
  push(plywood, mkSection('8. Sizer', boardGroup(f.sizer)));
  push(plywood, mkSection('9. Sander', boardGroup(f.sander)));
  push(plywood, mkSection('10. Hasil Grading Plywood', defGroups(GRADING_GROUPS, f.gradingPlywood)));
  push(plywood, mkSection('11. Dempul', boardGroup(f.dempul)));
  push(plywood, mkSection('12–18. Repair / Reject / Blister', REPAIR_BLISTER.map(([no, key, name, t]) => {
    const o = f.repairBlister?.[key] || {};
    return {
      title: `${no}. ${name}`,
      rows: [['stokAwal', 'Stok Awal'], ['blisterGrading', 'Blister Grading'], ['hasilRepair', 'Hasil Repair'],
        ['stokAkhir', 'Stok Akhir'], ['sudahRepairBelumGrade', 'Sudah Repair Belum Grade'], ['wipReject', 'WIP Reject']]
        .map(([k, label]) => R(label, o[k], t)),
    };
  })));

  // Sisipkan Passing Ratio tepat setelah STBJ
  const hasStbj = ratios.some((r) => r.baseM3 > 0);
  const gradeShare = computeGradeShare(f.packingStbj, KEEP_ALL);
  const stokShare = computeStokShare(f.stokPlywood);
  return {
    veneer, plywood, ratios: hasStbj || KEEP_ALL ? ratios : [],
    gradeShare, stokShare: KEEP_ALL || stokShare.m3 > 0 ? stokShare : null,
  };
}

// ---------------------------------------------------------------------------
// WIP
// ---------------------------------------------------------------------------
const sz = (prefix, items) => items.map(([suffix, label, t, l = 2440, w = 1220, manual]) => ({
  key: `${prefix}${suffix}`, label, t, w, l, manual,
}));
const four = (prefix) => sz(prefix, [['25', '2.5 mm', 2.5], ['27', '2.7 mm', 2.7], ['36', '3.6 mm', 3.6], ['46', '4.6 mm', 4.6]]);
const three = (prefix) => sz(prefix, [['_040', '0.40 mm', 0.4], ['_050', '0.50 mm', 0.5], ['_060', '0.60 mm', 0.6]]);

// Section ketebalan Plywood: Reguler + Kruing + Mahoni (urutan sama dengan form input WIP)
const thick = (prefix) => [
  ...four(prefix),
  ...sz(`${prefix}kru_`, [['25', '2.5 mm Kruing', 2.5], ['27', '2.7 mm Kruing', 2.7], ['36', '3.6 mm Kruing', 3.6], ['46', '4.6 mm Kruing', 4.6]]),
  ...sz(`${prefix}mhn_`, [['25', '2.5 mm Mahoni', 2.5], ['27', '2.7 mm Mahoni', 2.7], ['36', '3.6 mm Mahoni', 3.6], ['46', '4.6 mm Mahoni', 4.6]]),
];

const WIP_DEFS = {
  fb: {
    title: 'WIP F/B (Akhir Hari)',
    sections: [
      ['1. WIP Log', [
        { key: 'belum_barker', label: 'Belum barker', manual: true },
        { key: 'sdh_barker_blm_kupas', label: 'Sdh barker blm kupas', manual: true },
        { key: 'afkir_log', label: 'Afkir', manual: true },
      ]],
      ['2. WIP FB Basah (1220 x 2440)', three('basah')],
      ['3. Back belum Repair (1220 x 2440)', [
        ...three('back_blm_rpr'),
        { key: 'back_blm_rpr_060_pendekan', label: '0.60 mm pendekan (1220 x 1220)', t: 0.6, w: 1220, l: 1220 },
      ]],
      ['4. FB Belum Setting (1220 x 2440)', three('fb_blm_setting')],
    ],
  },
  core: {
    title: 'WIP CORE (Akhir Hari)',
    sections: [
      ['1. WIP Core Basah (DDPN IN MESIN PREES CORE)', [
        { key: 'basah_18_4x8', label: '1.8 mm (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'basah_27_4x4', label: '2.7 mm (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
        { key: 'basah_18_4x4', label: '1.8 mm (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'basah_27_4x8', label: '2.7 mm (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
      ]],
      ['2. WIP Core Kering belum CB', [
        { key: 'kering_blm_cb_18_4x8', label: '1.8 mm (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_blm_cb_18_mc_4x8', label: '1.8 mm mc (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_blm_cb_27', label: '2.7 mm (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
        { key: 'kering_blm_cb_27_mc', label: '2.7 mm mc (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
        { key: 'kering_blm_cb_18', label: '1.8 mm (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_blm_cb_18_mc', label: '1.8 mm mc (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_blm_cb_27_4x8', label: '2.7 mm (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
        { key: 'kering_blm_cb_27_mc_4x8', label: '2.7 mm mc (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
      ]],
      ['3. WIP Core Kering sudah CB, blm repair (1220 x 2440)', [
        { key: 'kering_sdh_cb_18', label: '1.8 mm (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_sdh_cb_27', label: '2.7 mm (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
        { key: 'kering_sdh_cb_18_mc', label: '1.8 mm mc (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_sdh_cb_27_mc', label: '2.7 mm mc (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
        { key: 'kering_sdh_cb_18_4x4', label: '1.8 mm (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_sdh_cb_18_mc_4x4', label: '1.8 mm mc (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_sdh_cb_27_4x4', label: '2.7 mm (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
        { key: 'kering_sdh_cb_27_mc_4x4', label: '2.7 mm mc (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
      ]],
      ['4. WIP Core kering sudah repair, belum STD/ STBJ (1220 x 2440)', [
        { key: 'kering_sdh_rpr_18', label: '1.8 mm (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_sdh_rpr_27', label: '2.7 mm (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
        { key: 'kering_sdh_rpr_18_mc', label: '1.8 mm mc (1220 x 2440)', t: 1.8, w: 1220, l: 2440 },
        { key: 'kering_sdh_rpr_27_mc', label: '2.7 mm mc (1220 x 2440)', t: 2.7, w: 1220, l: 2440 },
        { key: 'kering_sdh_rpr_18_4x4', label: '1.8 mm (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_sdh_rpr_18_mc_4x4', label: '1.8 mm mc (1220 x 1220)', t: 1.8, w: 1220, l: 1220 },
        { key: 'kering_sdh_rpr_27_4x4', label: '2.7 mm (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
        { key: 'kering_sdh_rpr_27_mc_4x4', label: '2.7 mm mc (1220 x 1220)', t: 2.7, w: 1220, l: 1220 },
      ]],
    ],
  },
  plywood: {
    title: 'WIP PLYWOOD (Assembly - Finishing)',
    sections: [
      ['1. WIP FB diinput GS belum pakai (Sdh PB)', three('wip_fb_gs')],
      ['2. WIP 2 Plywood', [
        { key: 'ply2_back', label: 'Back' },
        { key: 'ply2_long_core', label: 'Long core' },
        { key: 'ply2_kruing', label: 'Kruing' },
      ]],
      ['3. WIP Core diinput GS belum pakai (Sdh PB)', [
        { key: 'wip_core_gs_18', label: '1.8 mm', t: 1.8, w: 1220, l: 2440 },
        { key: 'wip_core_gs_27', label: '2.7 mm', t: 2.7, w: 1220, l: 2440 },
      ]],
      ['4. WIP Plywood di input - Output Coldpress', thick('cp_')],
      ['5. WIP Plywood di input - Output Hot Press', thick('hp_')],
      ['6. WIP Plywood di input - Output Sizer', thick('sizer_')],
      ['7. WIP Plywood di input - Output Sander', thick('sander_')],
      ['8. WIP Plywood di area grading (blm grade, blm std)', thick('grading_')],
      ['9. WIP Plywood di area repair plywood (blakang grading)', thick('rpr_belakang_')],
      ['10. WIP Plywood di area repair plywood (depan pintu masuk)', thick('rpr_depan_')],
      ['11. WIP Plywood sudah STD, belum diserahkan', thick('std_blm_serah_')],
      // Data lama (format sebelum disamakan dengan Excel) — hanya tampil bila record lama berisi angka
      ['(Data lama) WIP Plywood di area dekat rotary', four('rotary_area_')],
      ['(Data lama) WIP Plywood di area sander exp', [
        { key: 'sander_exp_25_kru_afkir', label: '2.5 mm KRU (Afkir)', t: 2.5, w: 1220, l: 2440 },
        { key: 'sander_exp_25_kru_rpr', label: '2.5 mm KRU (Sudah repair)', t: 2.5, w: 1220, l: 2440 },
        { key: 'sander_exp_27_reject', label: '2.7 mm (Reject)', t: 2.7, w: 1220, l: 2440 },
        { key: 'sander_exp_36_reject', label: '3.6 mm (Reject)', t: 3.6, w: 1220, l: 2440 },
        { key: 'sander_exp_46_reject', label: '4.6 mm (Reject)', t: 4.6, w: 1220, l: 2440 },
      ]],
      ['(Data lama) WIP Plywood sudah STD — 2.5 mm (reject sudah repair area sander exp)', [
        { key: 'std_blm_serah_25_rpr', label: '2.5 mm (reject sudah repair area sander exp)', t: 2.5, w: 1220, l: 2440 },
      ]],
    ],
  },
};

function buildWip(wipData, tab) {
  const defs = WIP_DEFS[tab];
  const data = wipData?.[tab] || {};
  const sections = defs.sections
    .map(([title, rows]) =>
      mkSection(title, [{
        rows: rows.map((r) => {
          const e = data[r.key] || {};
          return {
            label: r.label,
            pcs: dec(e.pcs),
            m3: r.manual ? dec(e.m3) : calcM3(e.pcs, r.t, r.w, r.l),
            ket: (e.keterangan || '').trim(),
          };
        }),
      }])
    )
    .filter(Boolean);
  return {
    title: defs.title,
    sections,
    pcs: sections.reduce((s, x) => s + x.pcs, 0),
    m3: sections.reduce((s, x) => s + x.m3, 0),
  };
}


function withAll(fn) {
  KEEP_ALL = true;
  try {
    return fn();
  } finally {
    KEEP_ALL = false;
  }
}
const buildProduksiFull = (f) => withAll(() => buildProduksi(f));
const buildWipFull = (w, tab) => withAll(() => buildWip(w, tab));

module.exports = {
  buildProduksi, buildWip, buildProduksiFull, buildWipFull, isFilled, dec, RATIO_RULES,
  computeGradeShare, computeStokShare, fbRendemen,
};
