// ---------------------------------------------------------------------------
// SALINAN (CommonJS) rumus otomatis dari client/src/pages/InputProduksiPage.jsx — dipakai fitur
// Import Laporan Excel supaya data hasil import tersimpan PERSIS seperti kalau diinput & disimpan lewat
// halaman Input Produksi (field otomatis di form_data + seluruh calculated_data).
// PENTING: kalau rumus / field di InputProduksiPage.jsx berubah, ubah juga file ini.
// (Pola yang sama dengan utils/detailData.js & utils/kampungLokasiServer.js)
// ---------------------------------------------------------------------------
const { LOKASI_KAMPUNG } = require('./kampungLokasiServer');

function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

function calcM3(pcs, tebalMm, lebarMm = 1220, panjangMm = 2440) {
  const q = parseDec(pcs);
  const t = parseDec(tebalMm);
  const w = parseDec(lebarMm);
  const l = parseDec(panjangMm);
  if (q <= 0 || t <= 0 || w <= 0 || l <= 0) return 0;
  return (q * t * w * l) / 1_000_000_000;
}

const PLYWOOD_BOARD_SPECS = [
  { key: '2.5_reg', t: 2.5 }, { key: '2.5_kru', t: 2.5 }, { key: '2.7_reg', t: 2.7 }, { key: '2.7_mah', t: 2.7 },
  { key: '3.6_reg', t: 3.6 }, { key: '4.6_reg', t: 4.6 }, { key: '4.6_kru', t: 4.6 }, { key: '10_alas', t: 10 },
  { key: '12_alas', t: 12 }, { key: '20_alas', t: 20 }, { key: '25_alas', t: 25 },
];

const PACKING_STBJ_GROUPS = [
  { groupKey: '2.5_reg', t: 2.5, grades: [{ key: 'uty_sp' }, { key: 'uty_l' }, { key: 'uty' }, { key: 'reject_e' }] },
  { groupKey: '2.5_kru', t: 2.5, grades: [{ key: 'uty' }, { key: 'uty_1' }, { key: 'reject' }] },
  { groupKey: '2.7_reg', t: 2.7, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'reject' }, { key: 'afkir' }] },
  { groupKey: '2.7_mah', t: 2.7, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'reject' }, { key: 'afkir' }] },
  { groupKey: '3.6_reg', t: 3.6, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'reject' }, { key: 'afkir' }] },
  { groupKey: '4.6_reg', t: 4.6, grades: [{ key: 'uty_e' }, { key: 'uty_l' }, { key: 'uty' }, { key: 'reject' }] },
  { groupKey: '4.6_kru', t: 4.6, grades: [{ key: 'uty_e' }, { key: 'uty' }, { key: 'uty_1' }, { key: 'reject' }] },
  {
    groupKey: 'alas',
    grades: [
      { key: '10_alas', t: 10, fieldKey: '10_alas' }, { key: '12_alas', t: 12, fieldKey: '12_alas' },
      { key: '20_alas', t: 20, fieldKey: '20_alas' }, { key: '25_alas', t: 25, fieldKey: '25_alas' },
    ],
  },
];

function getPackingField(grp, g) {
  return { fieldKey: g.fieldKey || `${grp.groupKey}__${g.key}`, t: g.t || grp.t };
}

function summarizeGroups(groups, mapObj) {
  const byGroup = {};
  let pcs = 0;
  let m3 = 0;
  groups.forEach((grp) => {
    let gPcs = 0;
    let gM3 = 0;
    grp.grades.forEach((g) => {
      const { fieldKey, t } = getPackingField(grp, g);
      const q = parseDec(mapObj?.[fieldKey]);
      gPcs += q;
      gM3 += calcM3(q, t);
    });
    byGroup[grp.groupKey] = { pcs: gPcs, m3: gM3 };
    pcs += gPcs;
    m3 += gM3;
  });
  return { byGroup, pcs, m3 };
}

const STOK_PLYWOOD_GROUPS = PACKING_STBJ_GROUPS.filter((g) => g.groupKey !== 'alas');

const GRADING_PLYWOOD_GROUPS = [
  { groupKey: '2.5_reg', t: 2.5, grades: [{ key: 'uty_sp' }, { key: 'uty_l' }, { key: 'blister' }, { key: 'reject_e' }] },
  { groupKey: '2.5_kru', t: 2.5, grades: [{ key: 'uty' }, { key: 'uty_1' }, { key: 'uty_repair' }, { key: 'reject' }] },
  { groupKey: '2.7_reg', t: 2.7, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'repair' }, { key: 'reject' }, { key: 'afkir' }] },
  { groupKey: '2.7_mah', t: 2.7, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'repair' }, { key: 'reject' }] },
  { groupKey: '3.6_reg', t: 3.6, grades: [{ key: 'uty_1' }, { key: 'uty_1b' }, { key: 'reject' }, { key: 'blister' }] },
  { groupKey: '4.6_reg', t: 4.6, grades: [{ key: 'uty_e' }, { key: 'uty_l' }, { key: 'uty' }, { key: 'repair' }, { key: 'reject' }] },
  { groupKey: '4.6_kru', t: 4.6, grades: [{ key: 'uty' }, { key: 'uty_1' }, { key: 'repair' }, { key: 'reject' }] },
];

const BOARD_GROUPS = [
  { groupKey: '2.5', grades: [{ key: 'reg', t: 2.5, fieldKey: '2.5_reg' }, { key: 'kru', t: 2.5, fieldKey: '2.5_kru' }] },
  { groupKey: '2.7', grades: [{ key: 'reg', t: 2.7, fieldKey: '2.7_reg' }, { key: 'mah', t: 2.7, fieldKey: '2.7_mah' }] },
  { groupKey: '3.6', grades: [{ key: 'reg', t: 3.6, fieldKey: '3.6_reg' }] },
  { groupKey: '4.6', grades: [{ key: 'reg', t: 4.6, fieldKey: '4.6_reg' }, { key: 'kru', t: 4.6, fieldKey: '4.6_kru' }] },
  {
    groupKey: 'alas',
    grades: [
      { key: '10', t: 10, fieldKey: '10_alas' }, { key: '12', t: 12, fieldKey: '12_alas' },
      { key: '20', t: 20, fieldKey: '20_alas' }, { key: '25', t: 25, fieldKey: '25_alas' },
    ],
  },
];

const PASSING_RATIO_RULES = [
  {
    key: 'export',
    good: [['2.5_reg', 'uty_sp'], ['2.5_reg', 'uty_l'], ['2.5_reg', 'uty'], ['2.5_kru', 'uty'], ['2.5_kru', 'uty_1'],
      ['4.6_reg', 'uty_e'], ['4.6_reg', 'uty_l'], ['4.6_reg', 'uty'], ['4.6_kru', 'uty_e'], ['4.6_kru', 'uty'], ['4.6_kru', 'uty_1']],
    base: ['2.5_reg', '2.5_kru', '4.6_reg', '4.6_kru'],
  },
  {
    key: 'local',
    good: [['2.7_reg', 'uty_1'], ['2.7_reg', 'uty_1b'], ['2.7_mah', 'uty_1'], ['2.7_mah', 'uty_1b'], ['3.6_reg', 'uty_1'], ['3.6_reg', 'uty_1b']],
    base: ['2.7_reg', '2.7_mah', '3.6_reg'],
  },
  {
    key: 'reject',
    good: [['2.5_reg', 'reject_e'], ['2.5_kru', 'reject'], ['2.7_reg', 'reject'], ['2.7_reg', 'afkir'], ['2.7_mah', 'reject'],
      ['2.7_mah', 'afkir'], ['3.6_reg', 'reject'], ['3.6_reg', 'afkir'], ['4.6_reg', 'reject'], ['4.6_kru', 'reject']],
    base: ['2.5_reg', '2.5_kru', '2.7_reg', '2.7_mah', '3.6_reg', '4.6_reg', '4.6_kru', 'alas'],
  },
];

const CORE_MULTIPLIER = { '2.5_reg': 1, '2.5_kru': 1, '2.7_reg': 1, '2.7_mah': 1, '3.6_reg': 1, '4.6_reg': 2, '4.6_kru': 2, '10_alas': 5, '12_alas': 5, '20_alas': 9, '25_alas': 11 };
const LUAS_CORE_SFT = 34.45;
const PLATEN_PER_CYCLE = 18;

const REPAIR_BLISTER_KEYS = ['2.5_reg', '2.5_kru', '2.7_reg', '2.7_mah', '3.6_reg', '4.6_reg', '4.6_kru'];

const PACKING_FB_GROUPS = [
  { groupKey: '0.4_uty', t: 0.4, grades: ['0.4_uty_export', '0.4_uty_better', '0.4_uty_jual', '0.4_uty_e_jual'].map((k) => ({ key: k, fieldKey: k })) },
  { groupKey: '0.4_uty1', t: 0.4, grades: ['0.4_uty1', '0.4_uty1_pakai', '0.4_uty1_jual'].map((k) => ({ key: k, fieldKey: k })) },
  {
    groupKey: '0.4_back',
    t: 0.4,
    grades: ['0.4_back_export', '0.4_back_jual', '0.4_back_pakai', '0.4_back', '0.4_back_e_jual', '0.4_all_grade'].map((k) => ({ key: k, fieldKey: k })),
  },
  { groupKey: '0.6', t: 0.6, grades: ['0.6_uty_e', '0.6_uty1', '0.6_back', '0.6_long_core'].map((k) => ({ key: k, fieldKey: k })) },
];

const DRYER_CORE_ITEMS = [
  { key: 'core_18_4x8', t: 1.8, w: 1220, l: 2440 },
  { key: 'core_18_4x4', t: 1.8, w: 1220, l: 1220 },
  { key: 'core_18_4x8_pu', t: 1.8, w: 1220, l: 2440 },
  { key: 'core_18_4x4_pu', t: 1.8, w: 1220, l: 1220 },
  { key: 'core_27_4x8', t: 2.7, w: 1220, l: 2440 },
  { key: 'core_27_4x4', t: 2.7, w: 1220, l: 1220 },
  { key: 'core_27_4x8_pu', t: 2.7, w: 1220, l: 2440 },
  { key: 'core_27_4x4_pu', t: 2.7, w: 1220, l: 1220 },
];

const emptyMap = (keys) => Object.fromEntries(keys.map((k) => [k, '']));
const groupKeys = (groups) => groups.flatMap((grp) => grp.grades.map((g) => getPackingField(grp, g).fieldKey));
const THREE = ['0.4', '0.5', '0.6'];

// Sama dengan createInitialState() di InputProduksiPage (tanpa tanggal / shift / catatan)
function createInitialForm() {
  return {
    stokAwalLogPcs: '', stokAwalLogM3: '', penerimaanLogPcs: '', penerimaanLogM3: '', rataDiameterMasukCm: '',
    inputRotaryPcs: '', inputRotaryM3: '', logDiameterBesarPcs: '', logDiameterBesarM3: '', rataDiameterDikupasCm: '',
    spindlessPcs: '', spindlessM3: '', reelingPcs: '', reelingM3: '', logPecahPcs: '', logTurunPcs: '',
    logBelumKupasPcs: '', wipLogPcs: '', wipLogM3: '',
    wipFbGreen: emptyMap(THREE),
    rotaryNonMahoni: emptyMap(THREE),
    rotaryMahoni: emptyMap(THREE),
    pressDryerFb: emptyMap(THREE),
    pressDryerCore: emptyMap(DRYER_CORE_ITEMS.map((i) => i.key)),
    pressDryerCoreOutput: emptyMap(DRYER_CORE_ITEMS.map((i) => i.key)),
    totalCycle: '',
    cb18InputPcs: '', cb18OutputPcs: '', cb27InputPcs: '', cb27OutputPcs: '',
    repairKampung: {
      awalSudahRpr: '', awalBelumRpr: '', supplyKeluar: '', masukPabrik: '', hasilRepair: '', akhirBelumRpr: '',
      akhirBelumRprLokasi: emptyMap(LOKASI_KAMPUNG.map((l) => l.key)),
    },
    repairBackPabrik: emptyMap(THREE),
    jumlahMejaRepairBack: '',
    inputRepairCore: emptyMap(['core_18_cb', 'core_18_supplier', 'core_27_cb', 'core_27_supplier']),
    outputRepairCore: emptyMap(['core_18_langsung', 'core_18_local', 'core_18_export', 'core_27_langsung', 'core_27_local', 'core_27_export']),
    jumlahMejaRepairCore: '',
    gradingFb: emptyMap(THREE.flatMap((t) => ['uty', 'uty_export', 'uty1', 'back_export', 'back'].map((g) => `${t}_${g}`))),
    packingFb: emptyMap(groupKeys(PACKING_FB_GROUPS)),
    stokJadiFb: emptyMap(['0.4_uty_export', '0.4_uty1', '0.4_back_export', '0.4_back', '0.4_all_grade', '0.6_long_core', '0.6_back']),
    pemakaianLem: emptyMap(['resin', 'tepung', 'hardener', 'air', 'gudangResin', 'gudangTepung']),
    glueSpreader: emptyMap(PLYWOOD_BOARD_SPECS.map((s) => s.key)),
    packingStbj: emptyMap(groupKeys(PACKING_STBJ_GROUPS)),
    stokPlywood: emptyMap(groupKeys(STOK_PLYWOOD_GROUPS)),
    hotPress: emptyMap(PLYWOOD_BOARD_SPECS.map((s) => s.key)),
    sizer: emptyMap(PLYWOOD_BOARD_SPECS.map((s) => s.key)),
    sander: emptyMap(PLYWOOD_BOARD_SPECS.map((s) => s.key)),
    gradingPlywood: emptyMap(groupKeys(GRADING_PLYWOOD_GROUPS)),
    dempul: emptyMap(PLYWOOD_BOARD_SPECS.map((s) => s.key)),
    repairBlister: Object.fromEntries(REPAIR_BLISTER_KEYS.map((k) => [k, emptyMap(['stokAwal', 'blisterGrading', 'hasilRepair', 'stokAkhir', 'sudahRepairBelumGrade', 'wipReject'])])),
  };
}

// Sama dengan deepMerge() di InputProduksiPage
function deepMerge(base, override) {
  if (!override || typeof override !== 'object' || Array.isArray(override)) return base;
  const out = { ...base };
  Object.keys(override).forEach((k) => {
    const b = base?.[k];
    const o = override[k];
    if (b && typeof b === 'object' && !Array.isArray(b) && o && typeof o === 'object' && !Array.isArray(o)) {
      out[k] = deepMerge(b, o);
    } else if (o !== undefined && o !== null) {
      out[k] = o;
    }
  });
  return out;
}

function countFilled(value) {
  if (value && typeof value === 'object') return Object.values(value).reduce((sum, v) => sum + countFilled(v), 0);
  return value !== undefined && value !== null && String(value).trim() !== '' ? 1 : 0;
}

function calcDiameterCm(m3, pcs) {
  const v = parseDec(m3);
  const n = parseDec(pcs);
  if (!(v > 0) || !(n > 0)) return 0;
  const d = Math.sqrt(v / 0.7854 / n / 2.6) * 100;
  return Number.isFinite(d) ? d : 0;
}

const lokasiHasData = (map) => LOKASI_KAMPUNG.some((l) => String(map?.[l.key] ?? '').trim() !== '');
const sumLokasi = (map) => LOKASI_KAMPUNG.reduce((s, l) => s + parseDec(map?.[l.key]), 0);

const sum3 = (obj) => THREE.reduce((s, t) => s + parseDec(obj?.[t]), 0);
const m33 = (obj) => THREE.reduce((s, t) => s + calcM3(obj?.[t], Number(t)), 0);

// form_data tersimpan (atau hasil gabung import) -> { formData, calculated } persis seperti handleSubmit
// di InputProduksiPage: form lengkap (deepMerge ke state awal) + field otomatis + calculated_data.
function buildProduksiRecord(storedForm) {
  const form = deepMerge(createInitialForm(), storedForm || {});

  const wipFbGreenPcs = sum3(form.wipFbGreen);
  const wipFbGreenM3 = m33(form.wipFbGreen);
  const nonMahoniPcs = sum3(form.rotaryNonMahoni);
  const nonMahoniM3 = m33(form.rotaryNonMahoni);
  const mahoniPcs = sum3(form.rotaryMahoni);
  const mahoniM3 = m33(form.rotaryMahoni);
  const pressDryerFbPcs = sum3(form.pressDryerFb);
  const pressDryerFbM3 = m33(form.pressDryerFb);

  const pressDryerCorePcs = DRYER_CORE_ITEMS.reduce((a, i) => a + parseDec(form.pressDryerCore[i.key]), 0);
  const pressDryerCoreM3 = DRYER_CORE_ITEMS.reduce((a, i) => a + calcM3(form.pressDryerCore[i.key], i.t, i.w, i.l), 0);
  const pressDryerCoreOutPcs = DRYER_CORE_ITEMS.reduce((a, i) => a + parseDec(form.pressDryerCoreOutput[i.key]), 0);
  const pressDryerCoreOutM3 = DRYER_CORE_ITEMS.reduce((a, i) => a + calcM3(form.pressDryerCoreOutput[i.key], i.t, i.w, i.l), 0);

  const avgDiameterMasuk = calcDiameterCm(form.penerimaanLogM3, form.penerimaanLogPcs);
  const avgDiameterDikupas = calcDiameterCm(form.inputRotaryM3, form.inputRotaryPcs);

  const cb18InM3 = calcM3(form.cb18InputPcs, 1.8, 1220, 1220);
  const cb18OutM3 = calcM3(form.cb18OutputPcs, 1.8, 1220, 2440);
  const cb18Rend = cb18InM3 > 0 ? (cb18OutM3 / cb18InM3) * 100 : 0;
  const cb27InM3 = calcM3(form.cb27InputPcs, 2.7, 1220, 1220);
  const cb27OutM3 = calcM3(form.cb27OutputPcs, 2.7, 1220, 2440);
  const cb27Rend = cb27InM3 > 0 ? (cb27OutM3 / cb27InM3) * 100 : 0;

  const pressDryerCoreRend = pressDryerCoreM3 > 0 ? (pressDryerCoreOutM3 / pressDryerCoreM3) * 100 : 0;
  const totalPlaten = parseDec(form.totalCycle) * PLATEN_PER_CYCLE;
  const cbTotalInM3 = cb18InM3 + cb27InM3;
  const cbTotalOutM3 = cb18OutM3 + cb27OutM3;
  const cbTotalRend = cbTotalInM3 > 0 ? (cbTotalOutM3 / cbTotalInM3) * 100 : 0;

  const repairPabrikPcs = sum3(form.repairBackPabrik);
  const repairPabrikM3 = m33(form.repairBackPabrik);

  const inRepairCore18Pcs = parseDec(form.inputRepairCore.core_18_cb) + parseDec(form.inputRepairCore.core_18_supplier);
  const inRepairCore27Pcs = parseDec(form.inputRepairCore.core_27_cb) + parseDec(form.inputRepairCore.core_27_supplier);
  const inRepairCorePcs = inRepairCore18Pcs + inRepairCore27Pcs;
  const inRepairCoreM3 = calcM3(inRepairCore18Pcs, 1.8, 1220, 2440) + calcM3(inRepairCore27Pcs, 2.7, 1220, 2440);

  const outCore18Pcs = parseDec(form.outputRepairCore.core_18_langsung) + parseDec(form.outputRepairCore.core_18_local) + parseDec(form.outputRepairCore.core_18_export);
  const outCore18M3 = calcM3(outCore18Pcs, 1.8, 1220, 2440);
  const outCore27Pcs = parseDec(form.outputRepairCore.core_27_langsung) + parseDec(form.outputRepairCore.core_27_local) + parseDec(form.outputRepairCore.core_27_export);
  const outCore27M3 = calcM3(outCore27Pcs, 2.7, 1220, 2440);

  const totalGradingFbPcs = Object.values(form.gradingFb).reduce((s, v) => s + parseDec(v), 0);
  const totalGradingFbM3 = THREE.reduce((acc, t) => {
    const pcsT = ['uty', 'uty_export', 'uty1', 'back_export', 'back'].reduce((s, g) => s + parseDec(form.gradingFb[`${t}_${g}`]), 0);
    return acc + calcM3(pcsT, Number(t));
  }, 0);

  const packingFbSummary = summarizeGroups(PACKING_FB_GROUPS, form.packingFb);
  const totalPackingFbPcs = packingFbSummary.pcs;
  const totalPackingFbM3 = packingFbSummary.m3;

  const vnRotaryM3 = parseDec(form.inputRotaryM3);
  const reelingAutoPcs = nonMahoniPcs + mahoniPcs;
  const reelingAutoM3 = nonMahoniM3 + mahoniM3;
  const vnReelingM3 = reelingAutoM3;
  const vnSpindlessM3 = parseDec(form.spindlessM3);
  const vnWipLogM3 = parseDec(form.wipLogM3);
  const vnRendReeling = vnRotaryM3 > 0 ? (vnReelingM3 / vnRotaryM3) * 100 : 0;
  const vnRendRoundUp = vnRotaryM3 > 0 ? (vnSpindlessM3 / vnRotaryM3) * 100 : 0;
  const vnRendGVeneer = vnRendReeling;
  const vnRendDepan = vnReelingM3 > 0 ? (totalPackingFbM3 / vnReelingM3) * 100 : 0;
  const vnRendJadi = vnRotaryM3 - vnWipLogM3 > 0 ? (totalPackingFbM3 / (vnRotaryM3 - vnWipLogM3)) * 100 : 0;

  const sj = form.stokJadiFb;
  const stokJadi04Pcs = ['0.4_uty_export', '0.4_uty1', '0.4_back_export', '0.4_back', '0.4_all_grade'].reduce((s, k) => s + parseDec(sj[k]), 0);
  const stokJadi06Pcs = parseDec(sj['0.6_long_core']) + parseDec(sj['0.6_back']);
  const totalStokJadiFbPcs = stokJadi04Pcs + stokJadi06Pcs;
  const totalStokJadiFbM3 = calcM3(stokJadi04Pcs, 0.4) + calcM3(stokJadi06Pcs, 0.6);

  const lem = form.pemakaianLem;
  const totalLemKg = parseDec(lem.resin) + parseDec(lem.tepung) + parseDec(lem.hardener) + parseDec(lem.air);

  const summarizeBoardMap = (mapObj) => {
    let pcs = 0;
    let m3 = 0;
    PLYWOOD_BOARD_SPECS.forEach((spec) => {
      const q = parseDec(mapObj[spec.key]);
      pcs += q;
      m3 += calcM3(q, spec.t);
    });
    return { pcs, m3 };
  };
  const gsSummary = summarizeBoardMap(form.glueSpreader);
  const jumlahCoreGs = PLYWOOD_BOARD_SPECS.reduce((s, spec) => s + parseDec(form.glueSpreader[spec.key]) * (CORE_MULTIPLIER[spec.key] ?? 1), 0);
  const beratLaburGrSft = jumlahCoreGs > 0 ? ((totalLemKg / jumlahCoreGs) * 1000) / LUAS_CORE_SFT : 0;

  const stbjSummary = summarizeGroups(PACKING_STBJ_GROUPS, form.packingStbj);
  const hotPressSummary = summarizeGroups(BOARD_GROUPS, form.hotPress);
  const sizerSummary = summarizeGroups(BOARD_GROUPS, form.sizer);
  const sanderSummary = summarizeGroups(BOARD_GROUPS, form.sander);
  const dempulSummary = summarizeGroups(BOARD_GROUPS, form.dempul);
  const stokPlySummary = summarizeGroups(STOK_PLYWOOD_GROUPS, form.stokPlywood);
  const gradingPlySummary = summarizeGroups(GRADING_PLYWOOD_GROUPS, form.gradingPlywood);
  const totalStbjPcs = stbjSummary.pcs;
  const totalStbjM3 = stbjSummary.m3;
  const rendVeneerPlywood = gsSummary.m3 > 0 ? (totalStbjM3 / gsSummary.m3) * 100 : 0;

  const passingRatios = PASSING_RATIO_RULES.reduce((acc, rule) => {
    const goodM3 = rule.good.reduce((s, [grpKey, grade]) => {
      const grp = PACKING_STBJ_GROUPS.find((x) => x.groupKey === grpKey);
      return s + calcM3(form.packingStbj[`${grpKey}__${grade}`], grp.t);
    }, 0);
    const baseM3 = rule.base.reduce((s, grpKey) => s + (stbjSummary.byGroup[grpKey]?.m3 || 0), 0);
    acc[rule.key] = { goodM3, baseM3, pct: baseM3 > 0 ? (goodM3 / baseM3) * 100 : 0 };
    return acc;
  }, {});

  const rk = form.repairKampung;
  const rkAkhirSudah = parseDec(rk.awalSudahRpr) + parseDec(rk.hasilRepair) - parseDec(rk.masukPabrik);
  const rkLokasiAda = lokasiHasData(rk.akhirBelumRprLokasi);
  const rkLokasiTotal = sumLokasi(rk.akhirBelumRprLokasi);
  const rkAkhirBelum = rkLokasiAda ? rkLokasiTotal : parseDec(rk.akhirBelumRpr);
  const rkBahanDiproses = parseDec(rk.awalBelumRpr) + parseDec(rk.supplyKeluar) - rkAkhirBelum;
  const rkRendemen = rkBahanDiproses > 0 ? (parseDec(rk.hasilRepair) / rkBahanDiproses) * 100 : 0;
  const rkHasData = countFilled(rk) > 0;

  const formData = {
    ...form,
    repairKampung: { ...form.repairKampung, akhirBelumRpr: rkLokasiAda ? String(rkLokasiTotal) : form.repairKampung.akhirBelumRpr },
    rataDiameterMasukCm: avgDiameterMasuk > 0 ? String(Number(avgDiameterMasuk.toFixed(2))) : '',
    rataDiameterDikupasCm: avgDiameterDikupas > 0 ? String(Number(avgDiameterDikupas.toFixed(2))) : '',
    reelingPcs: reelingAutoPcs > 0 ? String(Number(reelingAutoPcs.toFixed(4))) : '',
    reelingM3: reelingAutoM3 > 0 ? String(Number(reelingAutoM3.toFixed(6))) : '',
  };
  delete formData.jumlahCoreManual; // field lama, di halaman input juga dibuang saat simpan
  delete formData.tanggal;
  delete formData.shift;
  delete formData.catatan;
  delete formData.recordId;
  delete formData.calculated;

  const calculated = {
    veneer: {
      repairKampungAkhirSudahRpr: rkHasData ? rkAkhirSudah : 0,
      repairKampungRendemen: rkRendemen,
      wipFbGreenPcs, wipFbGreenM3, nonMahoniPcs, nonMahoniM3, mahoniPcs, mahoniM3, pressDryerFbPcs, pressDryerFbM3,
      pressDryerCorePcs, pressDryerCoreM3, pressDryerCoreOutPcs, pressDryerCoreOutM3, pressDryerCoreRend,
      totalCycle: parseDec(form.totalCycle),
      totalPlaten,
      rendReeling: vnRendReeling, rendRoundUp: vnRendRoundUp, rendGVeneer: vnRendGVeneer, rendDepan: vnRendDepan, rendJadi: vnRendJadi,
      cb18InM3, cb18OutM3, cb18Rend, cb27InM3, cb27OutM3, cb27Rend, cbTotalInM3, cbTotalOutM3, cbTotalRend,
      repairPabrikPcs, repairPabrikM3, inRepairCorePcs, inRepairCoreM3, outCore18Pcs, outCore18M3, outCore27Pcs, outCore27M3,
      totalGradingFbPcs, totalGradingFbM3, totalPackingFbPcs, totalPackingFbM3, totalStokJadiFbPcs, totalStokJadiFbM3,
    },
    plywood: {
      totalLemKg,
      gsPcs: gsSummary.pcs,
      gsM3: gsSummary.m3,
      jumlahCoreGs,
      beratLaburGrSft,
      totalStbjPcs,
      totalStbjM3,
      rendVeneerPlywoodPct: rendVeneerPlywood,
      ratioExportPct: passingRatios.export.pct,
      ratioLocalPct: passingRatios.local.pct,
      ratioRejectPct: passingRatios.reject.pct,
      stokPlyPcs: stokPlySummary.pcs, stokPlyM3: stokPlySummary.m3,
      hotPressPcs: hotPressSummary.pcs, hotPressM3: hotPressSummary.m3,
      sizerPcs: sizerSummary.pcs, sizerM3: sizerSummary.m3,
      sanderPcs: sanderSummary.pcs, sanderM3: sanderSummary.m3,
      gradingPlyPcs: gradingPlySummary.pcs, gradingPlyM3: gradingPlySummary.m3,
      dempulPcs: dempulSummary.pcs, dempulM3: dempulSummary.m3,
    },
  };
  return { formData, calculated };
}

module.exports = { buildProduksiRecord, createInitialForm, deepMerge, parseDec, calcM3, DRYER_CORE_ITEMS };
