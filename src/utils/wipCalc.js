// ---------------------------------------------------------------------------
// SALINAN (CommonJS) definisi baris & ringkasan Stok WIP dari client/src/pages/WipStockPage.jsx —
// dipakai fitur Import Laporan Excel supaya wip_data + summary_data tersimpan persis seperti halaman Stok WIP.
// PENTING: kalau section / key / rumus M³ di WipStockPage.jsx berubah, ubah juga file ini.
// ---------------------------------------------------------------------------
function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

function calcSheetM3(pcs, tebalMm, lebarMm = 1220, panjangMm = 2440) {
  const q = parseDec(pcs);
  const t = parseDec(tebalMm);
  const w = parseDec(lebarMm);
  const l = parseDec(panjangMm);
  if (q <= 0 || t <= 0 || w <= 0 || l <= 0) return 0;
  return (q * t * w * l) / 1_000_000_000;
}

const row = (key, label, t, l = 2440, w = 1220) => ({ key, label, t, w, l });
const manualRow = (key, label) => ({ key, label, manualM3: true });
const pcsRow = (key, label) => ({ key, label, pcsOnly: true });
const three = (prefix) => [row(`${prefix}_040`, '0.40 mm', 0.4), row(`${prefix}_050`, '0.50 mm', 0.5), row(`${prefix}_060`, '0.60 mm', 0.6)];
const four = (prefix) => [row(`${prefix}25`, '2.5 mm', 2.5), row(`${prefix}27`, '2.7 mm', 2.7), row(`${prefix}36`, '3.6 mm', 3.6), row(`${prefix}46`, '4.6 mm', 4.6)];

const FB_SECTIONS = [
  { no: '1', title: 'WIP Log', rows: [manualRow('belum_barker', 'Belum barker'), manualRow('sdh_barker_blm_kupas', 'Sdh barker blm kupas'), manualRow('afkir_log', 'Afkir')] },
  { no: '2', title: 'WIP FB Basah', rows: three('basah') },
  { no: '3', title: 'Back belum Repair', rows: [...three('back_blm_rpr'), row('back_blm_rpr_060_pendekan', '0.60 mm pendekan (1220 x 1220)', 0.6, 1220)] },
  { no: '4', title: 'FB Belum Setting', rows: three('fb_blm_setting') },
];

const CORE_SECTIONS = [
  {
    no: '1',
    title: 'WIP Core Basah',
    rows: [row('basah_18_4x8', '1.8 mm (1220 x 2440)', 1.8), row('basah_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220)],
    optRows: [row('basah_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220), row('basah_27_4x8', '2.7 mm (1220 x 2440)', 2.7)],
  },
  {
    no: '2',
    title: 'WIP Core Kering belum CB',
    rows: [
      row('kering_blm_cb_18_4x8', '1.8 mm (1220 x 2440)', 1.8), row('kering_blm_cb_18_mc_4x8', '1.8 mm mc (1220 x 2440)', 1.8),
      row('kering_blm_cb_27', '2.7 mm (1220 x 1220)', 2.7, 1220), row('kering_blm_cb_27_mc', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
    optRows: [
      row('kering_blm_cb_18', '1.8 mm (1220 x 1220)', 1.8, 1220), row('kering_blm_cb_18_mc', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_blm_cb_27_4x8', '2.7 mm (1220 x 2440)', 2.7), row('kering_blm_cb_27_mc_4x8', '2.7 mm mc (1220 x 2440)', 2.7),
    ],
  },
  {
    no: '3',
    title: 'WIP Core Kering sudah CB, blm repair',
    rows: [row('kering_sdh_cb_18', '1.8 mm (1220 x 2440)', 1.8), row('kering_sdh_cb_27', '2.7 mm (1220 x 2440)', 2.7)],
    optRows: [
      row('kering_sdh_cb_18_mc', '1.8 mm mc (1220 x 2440)', 1.8), row('kering_sdh_cb_27_mc', '2.7 mm mc (1220 x 2440)', 2.7),
      row('kering_sdh_cb_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220), row('kering_sdh_cb_18_mc_4x4', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_cb_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220), row('kering_sdh_cb_27_mc_4x4', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
  },
  {
    no: '4',
    title: 'WIP Core kering sudah repair, belum STD/ STBJ',
    rows: [row('kering_sdh_rpr_18', '1.8 mm (1220 x 2440)', 1.8), row('kering_sdh_rpr_27', '2.7 mm (1220 x 2440)', 2.7)],
    optRows: [
      row('kering_sdh_rpr_18_mc', '1.8 mm mc (1220 x 2440)', 1.8), row('kering_sdh_rpr_27_mc', '2.7 mm mc (1220 x 2440)', 2.7),
      row('kering_sdh_rpr_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220), row('kering_sdh_rpr_18_mc_4x4', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_rpr_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220), row('kering_sdh_rpr_27_mc_4x4', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
  },
];

const SIZES = [['25', '2.5 mm', 2.5], ['27', '2.7 mm', 2.7], ['36', '3.6 mm', 3.6], ['46', '4.6 mm', 4.6]];
const thicknessSection = (no, title, prefix) => ({
  no,
  title,
  prefix,
  hasVariants: true,
  rows: SIZES.map(([c, l, t]) => row(`${prefix}${c}`, l, t)),
  kruRows: SIZES.map(([c, l, t]) => row(`${prefix}kru_${c}`, `${l} Kruing`, t)),
  mhnRows: SIZES.map(([c, l, t]) => row(`${prefix}mhn_${c}`, `${l} Mahoni`, t)),
});

const PLYWOOD_WIP_SECTIONS = [
  { no: '1', title: 'WIP FB diinput GS belum pakai (Sdh PB)', prefix: 'wip_fb_gs_', rows: three('wip_fb_gs') },
  { no: '2', title: 'WIP 2 Plywood', prefix: 'ply2_', pcsOnly: true, rows: [pcsRow('ply2_back', 'Back'), pcsRow('ply2_long_core', 'Long core'), pcsRow('ply2_kruing', 'Kruing')] },
  { no: '3', title: 'WIP Core diinput GS belum pakai (Sdh PB)', prefix: 'wip_core_gs_', rows: [row('wip_core_gs_18', '1.8 mm', 1.8), row('wip_core_gs_27', '2.7 mm', 2.7)] },
  thicknessSection('4', 'Output Coldpress', 'cp_'),
  thicknessSection('5', 'Output Hot Press', 'hp_'),
  thicknessSection('6', 'Output Sizer', 'sizer_'),
  thicknessSection('7', 'Output Sander', 'sander_'),
  thicknessSection('8', 'Area grading (blm grade, blm std)', 'grading_'),
  thicknessSection('9', 'Area repair plywood (blakang grading)', 'rpr_belakang_'),
  thicknessSection('10', 'Area repair plywood (depan pintu masuk)', 'rpr_depan_'),
  thicknessSection('11', 'Sudah STD, belum diserahkan', 'std_blm_serah_'),
];

const LEGACY_PLYWOOD_SECTIONS = [
  { no: 'Lama', title: '(Data lama) area dekat rotary', rows: four('rotary_area_') },
  {
    no: 'Lama',
    title: '(Data lama) area sander exp',
    rows: [
      row('sander_exp_25_kru_afkir', '2.5 mm KRU (Afkir)', 2.5), row('sander_exp_25_kru_rpr', '2.5 mm KRU (Sudah repair)', 2.5),
      row('sander_exp_27_reject', '2.7 mm (Reject)', 2.7), row('sander_exp_36_reject', '3.6 mm (Reject)', 3.6),
      row('sander_exp_46_reject', '4.6 mm (Reject)', 4.6),
    ],
  },
  { no: 'Lama', title: '(Data lama) sudah STD 2.5 mm', rows: [row('std_blm_serah_25_rpr', '2.5 mm (reject sudah repair area sander exp)', 2.5)] },
];

const allRowsOf = (sec) => [...sec.rows, ...(sec.kruRows || []), ...(sec.mhnRows || []), ...(sec.optRows || [])];

const TABS = {
  fb: FB_SECTIONS,
  core: CORE_SECTIONS,
  plywood: [...PLYWOOD_WIP_SECTIONS, ...LEGACY_PLYWOOD_SECTIONS],
};

function buildSectionRows(sections) {
  const obj = {};
  sections.forEach((sec) => allRowsOf(sec).forEach((r) => { obj[r.key] = { pcs: '', m3: '', keterangan: '' }; }));
  return obj;
}

function summarizeSections(tabData, sections) {
  let totalPcs = 0;
  let totalM3 = 0;
  sections.forEach((sec) => {
    allRowsOf(sec).forEach((r) => {
      const entry = tabData?.[r.key] || {};
      totalPcs += parseDec(entry.pcs);
      totalM3 += r.manualM3 ? parseDec(entry.m3) : calcSheetM3(entry.pcs, r.t, r.w, r.l);
    });
  });
  return { totalPcs, totalM3 };
}

// wip_data tersimpan (atau hasil gabung import) -> { wipData, summary } persis seperti handleSubmit di WipStockPage
function buildWipRecord(storedWip) {
  const wipData = {};
  Object.entries(TABS).forEach(([tab, sections]) => {
    wipData[tab] = { ...buildSectionRows(sections), ...(storedWip?.[tab] || {}) };
  });
  const fb = summarizeSections(wipData.fb, TABS.fb);
  const core = summarizeSections(wipData.core, TABS.core);
  const plywood = summarizeSections(wipData.plywood, TABS.plywood);
  return {
    wipData,
    summary: { fb, core, plywood, totalPcs: fb.totalPcs + core.totalPcs + plywood.totalPcs, totalM3: fb.totalM3 + core.totalM3 + plywood.totalM3 },
  };
}

const rowDef = (tab, key) => {
  for (const sec of TABS[tab] || []) {
    const r = allRowsOf(sec).find((x) => x.key === key);
    if (r) return { ...r, section: sec };
  }
  return null;
};

module.exports = { buildWipRecord, rowDef, allRowsOf, FB_SECTIONS, CORE_SECTIONS, PLYWOOD_WIP_SECTIONS, TABS, parseDec };
