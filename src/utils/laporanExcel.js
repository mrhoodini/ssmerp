// ---------------------------------------------------------------------------
// Parser file "Laporan Produksi" (Excel bulanan) untuk fitur Import Laporan Excel.
//   - Sheet bulanan (mis. "DECEMBER"): tiap tanggal 8 kolom (Shift A: Crt, Pcs, M³, % | Shift B: idem),
//     baris 9 = shift, baris 10 = tanggal, baris 11 = satuan. Nilai yang dibaca hanya baris INPUT
//     (bukan total / rumus ringkasan) -> lihat PRODUKSI_ROWS.
//   - Sheet "WIP FB" & "WIP CORE": 2 kolom per tanggal (Pcs, M3).
//   - Sheet "WIP PLYWOOD": blok vertikal per tanggal ("Tanggal : ..., DD/MM/YYYY"), nilai di kolom C.
// Hasil parse = angka per field form (bukan menyimpan apa pun). Penggabungan ke data lama ada di laporanImport.js.
// ---------------------------------------------------------------------------
const { readWorkbook, colName, serialToIso } = require('./xlsxLite');
const { FB_SECTIONS, CORE_SECTIONS, PLYWOOD_WIP_SECTIONS, allRowsOf } = require('./wipCalc');

const SHIFTS = ['SHIFT A', 'SHIFT B'];

// ---------------- definisi baris sheet bulanan ----------------
// mode: 'set'   -> sel kosong = 0 (nilai lama dihapus bila berbeda)
//       'count' -> jumlah (cycle / meja): hanya diisi bila Excel berisi angka; kosong = data lama dibiarkan
const PRODUKSI_ROWS = [];
const S = {
  log: '1. Log & Rotary',
  rotary: '2. Output Rotary',
  dryer: '3–5. Press Dryer',
  cb: '6. Core Builder',
  repair: '7–8. Repair Back & Core',
  gradingFb: '9. Grading F/B',
  packingFb: '10. Packing F/B',
  stokFb: '11. Stok Barang Jadi F/B',
  lem: 'Plywood 1. Pemakaian Lem',
  gs: 'Plywood 2. Glue Spreader',
  stbj: 'Plywood 4. Packing STBJ',
  stokPly: 'Plywood 6. Stok Plywood',
  hp: 'Plywood 7. Hot Press',
  sizer: 'Plywood 8. Sizer',
  sander: 'Plywood 9. Sander',
  gradingPly: 'Plywood 10. Grading Plywood',
  dempul: 'Plywood 11. Dempul',
  rb: 'Plywood 12–18. Repair / Reject / Blister',
};
const add = (row, path, label, section, opts = {}) => PRODUKSI_ROWS.push({ row, path, label, section, unit: 1, mode: 'set', ...opts });
const addPcsM3 = (row, pcsKey, m3Key, label, section) => {
  add(row, [pcsKey], `${label} (Pcs)`, section);
  add(row, [m3Key], `${label} (M³)`, section, { unit: 2 });
};

addPcsM3(14, 'penerimaanLogPcs', 'penerimaanLogM3', 'Penerimaan Log', S.log);
addPcsM3(16, 'inputRotaryPcs', 'inputRotaryM3', 'Input Rotary', S.log);
addPcsM3(17, 'logDiameterBesarPcs', 'logDiameterBesarM3', 'Log Ø Besar', S.log);
addPcsM3(19, 'spindlessPcs', 'spindlessM3', 'Spindless', S.log);
add(27, ['logPecahPcs'], 'Log Pecah', S.log);
add(28, ['logTurunPcs'], 'Log Turun', S.log);
add(29, ['logBelumKupasPcs'], 'Log Belum Kupas', S.log);
['0.4', '0.5', '0.6'].forEach((t, i) => add(31 + i, ['wipFbGreen', t], `WIP F/B Green ${t}`, S.log));
addPcsM3(34, 'wipLogPcs', 'wipLogM3', 'WIP Log', S.log);
['0.4', '0.5', '0.6'].forEach((t, i) => add(38 + i, ['rotaryNonMahoni', t], `Output Rotary Non Mahoni ${t}`, S.rotary));
['0.4', '0.5', '0.6'].forEach((t, i) => add(42 + i, ['rotaryMahoni', t], `Output Rotary Mahoni ${t}`, S.rotary));
['0.4', '0.5', '0.6'].forEach((t, i) => add(47 + i, ['pressDryerFb', t], `Press Dryer F/B ${t}`, S.dryer));
add(51, ['totalCycle'], 'Total Cycle Press Dryer Core', S.dryer, { unit: 3, mode: 'count' });
[['core_18_4x8', '1.8 (4x8)'], ['core_18_4x4', '1.8 (4x4)'], ['core_18_4x8_pu', '1.8 (4x8) PU'], ['core_18_4x4_pu', '1.8 (4x4) PU'],
  ['core_27_4x8', '2.7 (4x8)'], ['core_27_4x4', '2.7 (4x4)'], ['core_27_4x8_pu', '2.7 (4x8) PU'], ['core_27_4x4_pu', '2.7 (4x4) PU']]
  .forEach(([k, l], i) => add(52 + i, ['pressDryerCore', k], `Press Dryer Core Input ${l}`, S.dryer, { dryerCore: k }));
add(62, ['cb18InputPcs'], 'Core Builder 1.8 Input', S.cb);
add(63, ['cb18OutputPcs'], 'Core Builder 1.8 Output', S.cb);
add(67, ['cb27InputPcs'], 'Core Builder 2.7 Input', S.cb);
add(68, ['cb27OutputPcs'], 'Core Builder 2.7 Output', S.cb);
add(79, ['jumlahMejaRepairBack'], 'Jumlah Meja Repair Back', S.repair, { unit: 3, mode: 'count' });
['0.4', '0.5', '0.6'].forEach((t, i) => add(80 + i, ['repairBackPabrik', t], `Repair Back Pabrik ${t}`, S.repair));
[['core_18_cb', '1.8 Dari CB'], ['core_18_supplier', '1.8 Dari Supplier'], ['core_27_cb', '2.7 Dari CB'], ['core_27_supplier', '2.7 Dari Supplier']]
  .forEach(([k, l], i) => add(85 + i, ['inputRepairCore', k], `Input Repair Core ${l}`, S.repair));
add(89, ['jumlahMejaRepairCore'], 'Jumlah Meja Repair Core', S.repair, { unit: 3, mode: 'count' });
[['core_18_langsung', 90, '1.8 Langsung'], ['core_18_local', 91, '1.8 Local'], ['core_18_export', 92, '1.8 Export'],
  ['core_27_langsung', 94, '2.7 Langsung'], ['core_27_local', 95, '2.7 Local'], ['core_27_export', 96, '2.7 Export']]
  .forEach(([k, r, l]) => add(r, ['outputRepairCore', k], `Output Repair Core ${l}`, S.repair));
['0.4', '0.5'].forEach((t, j) => [['uty', 'Uty'], ['uty_export', 'Uty Export'], ['uty1', 'Uty1'], ['back_export', 'Back Export'], ['back', 'Back']]
  .forEach(([k, l], i) => add(100 + j * 6 + i, ['gradingFb', `${t}_${k}`], `Grading F/B ${t} ${l}`, S.gradingFb)));
[[114, '0.4_uty_export', '0.4 Uty Export'], [115, '0.4_uty_better', '0.4 Uty Better'], [116, '0.4_uty_jual', '0.4 Uty Jual'],
  [117, '0.4_uty_e_jual', '0.4 Uty e jual'], [118, '0.4_uty1', '0.4 Uty1'], [119, '0.4_uty1_pakai', '0.4 Uty1 pakai'],
  [120, '0.4_uty1_jual', '0.4 Uty1 Jual'], [121, '0.4_back_export', '0.4 Back Export'], [122, '0.4_back_jual', '0.4 Back Jual'],
  [123, '0.4_back_pakai', '0.4 Back Pakai'], [124, '0.4_back', '0.4 Back'], [125, '0.4_all_grade', '0.4 All Grade'],
  [126, '0.6_uty_e', '0.6 Uty E'], [127, '0.6_uty1', '0.6 Uty1'], [128, '0.4_back_e_jual', '0.4 Back e jual'],
  [130, '0.6_back', '0.6 Back'], [131, '0.6_long_core', '0.6 Long Core']]
  .forEach(([r, k, l]) => add(r, ['packingFb', k], `Packing F/B ${l}`, S.packingFb));
[[135, '0.4_uty_export', '0.4 Uty Export'], [136, '0.4_uty1', '0.4 Uty1'], [137, '0.4_back_export', '0.4 Back Export'],
  [138, '0.4_back', '0.4 Back'], [139, '0.4_all_grade', '0.4 All Grade'], [140, '0.6_long_core', '0.6 Long Core'], [141, '0.6_back', '0.6 Back']]
  .forEach(([r, k, l]) => add(r, ['stokJadiFb', k], `Stok Jadi F/B ${l}`, S.stokFb));
add(147, ['pemakaianLem', 'hardener'], 'Lem Hardener (kg)', S.lem);
add(148, ['pemakaianLem', 'air'], 'Lem Air (kg)', S.lem);

const BOARD = [['2.5_reg', '2.5 Reguler'], ['2.5_kru', '2.5 Kruing'], ['2.7_reg', '2.7 Reguler'], ['2.7_mah', '2.7 Mahoni'], ['3.6_reg', '3.6 Reguler'],
  ['4.6_reg', '4.6 Reguler'], ['4.6_kru', '4.6 Kruing'], ['12_alas', '12 mm ALAS'], ['20_alas', '20 mm ALAS'], ['25_alas', '25 mm ALAS']];
[['glueSpreader', 151, 'Glue Spreader', S.gs], ['hotPress', 245, 'Hot Press', S.hp], ['sizer', 257, 'Sizer', S.sizer],
  ['sander', 269, 'Sander', S.sander], ['dempul', 320, 'Dempul', S.dempul]]
  .forEach(([obj, r0, title, sec]) => BOARD.forEach(([k, l], i) => add(r0 + i, [obj, k], `${title} ${l}`, sec)));

const G = { uty_sp: 'UTY SP', uty_l: 'UTY-L', uty: 'UTY', reject_e: 'REJECT-E', uty_1: 'UTY-1', uty_1b: 'UTY-1B', reject: 'REJECT', afkir: 'AFKIR', uty_e: 'UTY-E', blister: 'Blister', uty_repair: 'UTY REPAIR', repair: 'Repair' };
const T = { '2.5_reg': '2.5 Reguler', '2.5_kru': '2.5 Kruing', '2.7_reg': '2.7 Reguler', '2.7_mah': '2.7 Mahoni', '3.6_reg': '3.6 Reguler', '4.6_reg': '4.6 Reguler', '4.6_kru': '4.6 Kruing' };
const gradeLabel = (k) => {
  if (/_alas$/.test(k)) return `${k.split('_')[0]} mm ALAS`;
  const [grp, g] = k.split('__');
  return `${T[grp]} ${grp === '2.5_kru' && g === 'uty_1' ? 'UTY 1' : G[g] || g}`;
};
[[167, '2.5_reg__uty_sp'], [168, '2.5_reg__uty_l'], [169, '2.5_reg__uty'], [170, '2.5_reg__reject_e'],
  [172, '2.5_kru__uty'], [173, '2.5_kru__uty_1'], [174, '2.5_kru__reject'],
  [176, '2.7_reg__uty_1'], [177, '2.7_reg__uty_1b'], [178, '2.7_reg__reject'], [179, '2.7_reg__afkir'],
  [181, '2.7_mah__uty_1'], [182, '2.7_mah__uty_1b'], [183, '2.7_mah__reject'], [184, '2.7_mah__afkir'],
  [186, '3.6_reg__uty_1'], [187, '3.6_reg__uty_1b'], [188, '3.6_reg__reject'], [189, '3.6_reg__afkir'],
  [191, '4.6_reg__uty_e'], [192, '4.6_reg__uty_l'], [193, '4.6_reg__uty'], [194, '4.6_reg__reject'],
  [196, '4.6_kru__uty_e'], [197, '4.6_kru__uty'], [198, '4.6_kru__uty_1'], [199, '4.6_kru__reject'],
  [201, '10_alas'], [202, '12_alas'], [203, '20_alas'], [204, '25_alas']]
  .forEach(([r, k]) => add(r, ['packingStbj', k], `Packing STBJ ${gradeLabel(k)}`, S.stbj));
// Stok Plywood: baris 226 (UTY-1B dobel di Excel) tidak dipakai; 227-230 = 2.7 Mahoni
[[215, '2.5_reg__uty_sp'], [216, '2.5_reg__uty_l'], [217, '2.5_reg__uty'], [218, '2.5_reg__reject_e'],
  [219, '2.5_kru__uty'], [220, '2.5_kru__uty_1'], [221, '2.5_kru__reject'],
  [222, '2.7_reg__uty_1'], [223, '2.7_reg__uty_1b'], [224, '2.7_reg__reject'], [225, '2.7_reg__afkir'],
  [227, '2.7_mah__uty_1'], [228, '2.7_mah__uty_1b'], [229, '2.7_mah__reject'], [230, '2.7_mah__afkir'],
  [231, '3.6_reg__uty_1'], [232, '3.6_reg__uty_1b'], [233, '3.6_reg__reject'], [234, '3.6_reg__afkir'],
  [235, '4.6_reg__uty_e'], [236, '4.6_reg__uty_l'], [237, '4.6_reg__uty'], [238, '4.6_reg__reject'],
  [239, '4.6_kru__uty_e'], [240, '4.6_kru__uty'], [241, '4.6_kru__uty_1'], [242, '4.6_kru__reject']]
  .forEach(([r, k]) => add(r, ['stokPlywood', k], `Stok Plywood ${gradeLabel(k)}`, S.stokPly));
// Grading Plywood: blok 307-310 = 4.6 Kruing, 312-316 = 4.6 Reguler (di Excel keduanya berlabel REGULER)
[[281, '2.5_reg__uty_sp'], [282, '2.5_reg__uty_l'], [283, '2.5_reg__blister'], [284, '2.5_reg__reject_e'],
  [286, '2.5_kru__uty'], [287, '2.5_kru__uty_1'], [288, '2.5_kru__uty_repair'], [289, '2.5_kru__reject'],
  [291, '2.7_reg__uty_1'], [292, '2.7_reg__uty_1b'], [293, '2.7_reg__repair'], [294, '2.7_reg__reject'], [295, '2.7_reg__afkir'],
  [297, '2.7_mah__uty_1'], [298, '2.7_mah__uty_1b'], [299, '2.7_mah__repair'], [300, '2.7_mah__reject'],
  [302, '3.6_reg__uty_1'], [303, '3.6_reg__uty_1b'], [304, '3.6_reg__reject'], [305, '3.6_reg__blister'],
  [307, '4.6_kru__uty'], [308, '4.6_kru__uty_1'], [309, '4.6_kru__repair'], [310, '4.6_kru__reject'],
  [312, '4.6_reg__uty_e'], [313, '4.6_reg__uty_l'], [314, '4.6_reg__uty'], [315, '4.6_reg__repair'], [316, '4.6_reg__reject']]
  .forEach(([r, k]) => add(r, ['gradingPlywood', k], `Grading Plywood ${gradeLabel(k)}`, S.gradingPly));
const RB_FIELDS = [['stokAwal', 'Stok Awal'], ['blisterGrading', 'Blister Grading'], ['hasilRepair', 'Hasil Repair'], ['stokAkhir', 'Stok Akhir'],
  ['sudahRepairBelumGrade', 'Sudah Repair Belum Grade'], ['wipReject', 'WIP Reject']];
[['2.5_reg', 332], ['2.5_kru', 339], ['2.7_reg', 346], ['2.7_mah', 353], ['3.6_reg', 360], ['4.6_kru', 367], ['4.6_reg', 374]]
  .forEach(([k, r0]) => RB_FIELDS.forEach(([fk, l], i) => add(r0 + i, ['repairBlister', k, fk], `Repair/Blister ${T[k]} — ${l}`, S.rb)));

const LEM_ROWS = { resin: 145, tepung: 146 }; // nilai Excel = SETELAH koreksi gudang
const LEM_GUDANG = { resin: { off: 2, row: 3 }, tepung: { off: 4, row: 3 } }; // Z3 / AB3: total ambil gudang per hari

// Baris "jangkar" untuk memastikan file memakai template yang sama (kalau baris bergeser, import ditolak)
const ANCHORS = [
  [14, /penerimaan log/i], [16, /input rotary/i], [19, /spindless/i], [34, /wip log/i], [37, /output rotary/i],
  [46, /press dryer\s*-\s*f\/b/i], [51, /press dryer\s*-\s*core/i], [61, /core builder/i], [79, /repair back pabrik/i],
  [84, /input repair core/i], [89, /output repair core/i], [99, /grading f\/b/i], [113, /packing f\/b/i],
  [134, /stok barang jadi f\/b/i], [145, /resin/i], [146, /tepung/i], [147, /hardener/i], [148, /air/i],
  [150, /glue spreader/i], [166, /packing\s*-\s*stbj/i], [214, /stok plywood/i], [244, /hot press/i],
  [256, /sizer/i], [268, /sander/i], [280, /hasil grading/i], [319, /dempul/i], [331, /2\.5 reguler/i],
  [338, /2\.5 kruing/i], [345, /blister 2\.7 reguler/i], [352, /2\.7 mahoni/i], [359, /3\.6 reguler/i],
  [366, /4\.6 kruing/i], [373, /4\.6 reguler/i],
];

// ---------------- helper sel ----------------
// -> { state: 'blank' | 'num' | 'invalid', value, raw, f }
function readNum(cell) {
  if (!cell || cell.v === null || cell.v === undefined) return { state: 'blank', value: null, f: cell?.f || null };
  if (typeof cell.v === 'number') return { state: 'num', value: cell.v, f: cell.f };
  const s = String(cell.v).trim();
  if (s === '' || s === '-') return { state: 'blank', value: null, f: cell.f };
  if (/^-?\d+([.,]\d+)?$/.test(s)) return { state: 'num', value: Number(s.replace(',', '.')), f: cell.f };
  return { state: 'invalid', value: null, raw: s, f: cell.f };
}

const textAt = (cells, row, cols = ['B', 'C', 'D', 'E', 'F']) =>
  cols.map((c) => cells[c + row]?.v).filter((v) => v !== null && v !== undefined && v !== '').join(' ');

function findMonthlySheet(wb) {
  for (const sh of wb.sheets) {
    const cells = wb.readSheet(sh.name);
    if (!cells) continue;
    if (String(cells.X9?.v || '').trim().toUpperCase() === 'SHIFT A' && serialToIso(cells.X10?.v) && /crt/i.test(String(cells.X11?.v || ''))) {
      return { name: sh.name, cells };
    }
  }
  return null;
}

function monthlyDays(cells) {
  const days = [];
  for (let c = 24; c < 24 + 8 * 40; c += 8) {
    const iso = serialToIso(cells[colName(c) + 10]?.v);
    if (!iso) break;
    if (String(cells[colName(c) + 9]?.v || '').trim().toUpperCase() !== 'SHIFT A') break;
    days.push({ tanggal: iso, col: c });
  }
  return days;
}

// Nilai "mentah" dari rumus lem: suku-suku awal sebelum pengurangan koreksi, mis. "=6780+3616.72-262.3" -> 10396.72
function lemRawFromFormula(f) {
  if (!f) return null;
  const s = String(f).replace(/\s+/g, '');
  if (!/^[\d.+-]+$/.test(s)) return null;
  const terms = s.match(/[+-]?[\d.]+/g);
  if (!terms || terms.length < 2) return null;
  let total = 0;
  for (const t of terms) {
    if (t.startsWith('-')) break;
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    total += n;
  }
  return total;
}

function parseMonthly(cells, sheetName, days) {
  const bad = ANCHORS.filter(([r, re]) => !re.test(textAt(cells, r)));
  if (bad.length) {
    const list = bad.slice(0, 5).map(([r]) => `baris ${r} ("${textAt(cells, r).slice(0, 40)}")`).join(', ');
    throw new Error(`Format sheet "${sheetName}" berbeda dari template Laporan Produksi (${list}). Import dibatalkan supaya tidak salah baris.`);
  }
  const out = {};
  for (const d of days) {
    const ref = (off, row) => `${colName(d.col + off)}${row}`;
    const day = { tanggal: d.tanggal, shifts: {}, lem: {}, warnings: [] };
    SHIFTS.forEach((shift, si) => {
      const base = si * 4;
      const values = [];
      let hasData = false;
      for (const def of PRODUKSI_ROWS) {
        let cellRef = ref(base + def.unit, def.row);
        let info = readNum(cells[cellRef]);
        // Kekhususan file: jumlah Shift A kadang terketik 1 kolom ke kanan (di kolom "Crt" Shift B)
        if (def.unit === 3 && si === 0 && info.state === 'blank') {
          const altRef = ref(4, def.row);
          const alt = readNum(cells[altRef]);
          if (alt.state === 'num' && alt.value !== 0) { info = alt; cellRef = altRef; }
        }
        if (info.state === 'num' && info.value !== 0) hasData = true;
        values.push({ def, cell: cellRef, ...info });
      }
      const lem = {};
      for (const [key, row] of Object.entries(LEM_ROWS)) {
        const cellRef = ref(base + 1, row);
        const info = readNum(cells[cellRef]);
        if (info.state === 'num' && info.value !== 0) hasData = true;
        lem[key] = { cell: cellRef, ...info, rawFromFormula: lemRawFromFormula(info.f) };
      }
      day.shifts[shift] = { values, lem, hasData };
    });
    for (const [key, g] of Object.entries(LEM_GUDANG)) {
      const cellRef = ref(g.off, g.row);
      day.lem[key] = { cell: cellRef, ...readNum(cells[cellRef]) };
    }
    out[d.tanggal] = day;
  }
  return out;
}

// ---------------- WIP FB & WIP CORE (2 kolom per tanggal) ----------------
const thick2 = (label) => {
  const m = /(\d)[.,](\d)0?\s*mm/i.exec(label);
  return m ? Number(`${m[1]}.${m[2]}`) : null;
};

function findSheet(wb, re) {
  const sh = wb.sheets.find((s) => re.test(s.name.trim()));
  return sh ? { name: sh.name, cells: wb.readSheet(sh.name) } : null;
}

function dateColumns(cells, headerRow = 2) {
  const map = {};
  for (let c = 3; c < 3 + 2 * 40; c += 2) {
    const iso = serialToIso(cells[colName(c) + headerRow]?.v);
    if (iso) map[iso] = { pcs: colName(c), m3: colName(c + 1) };
  }
  return map;
}

// Ukuran (1220 x 1220 / 1220 x 2440) dari rumus M3 (C5*1.8*1.22*1.22/1000) atau rasio M3 ÷ Pcs
function sizeFromCells(pcsInfo, m3Cell, t) {
  const f = m3Cell?.f ? String(m3Cell.f).replace(/\s+/g, '') : '';
  const m = /\*([\d.]+)\*([\d.]+)\/1000$/.exec(f);
  if (m) return Number(m[1]) * Number(m[2]) > 2 ? 2440 : 1220;
  const m3 = typeof m3Cell?.v === 'number' ? m3Cell.v : null;
  if (pcsInfo.state === 'num' && pcsInfo.value > 0 && m3 > 0 && t > 0) {
    const area = (m3 * 1000) / (pcsInfo.value * t); // 1.4884 (4x4) atau 2.9768 (4x8)
    if (Math.abs(area - 1.4884) < 0.05) return 1220;
    if (Math.abs(area - 2.9768) < 0.05) return 2440;
  }
  return null;
}

function parseWipFb(sheet) {
  const { cells } = sheet;
  const cols = dateColumns(cells);
  const res = {};
  for (const [tanggal, col] of Object.entries(cols)) {
    const values = {};
    const warnings = [];
    let section = null;
    let logHeader = null;
    for (let r = 3; r <= 60; r++) {
      const a = cells[`A${r}`]?.v;
      const b = String(cells[`B${r}`]?.v ?? '').trim();
      if (typeof a === 'number' && b) {
        section = FB_SECTIONS.find((s) => s.no === String(a)) || null;
        if (section?.no === '1') logHeader = { pcs: readNum(cells[col.pcs + r]), m3: readNum(cells[col.m3 + r]), cell: col.pcs + r, m3cell: col.m3 + r };
        continue;
      }
      if (!b) { if (section) section = null; continue; }
      if (!section) continue;
      const pcs = readNum(cells[col.pcs + r]);
      const m3 = readNum(cells[col.m3 + r]);
      let key = null;
      if (section.no === '1') {
        if (/belum\s*barker/i.test(b)) key = 'belum_barker';
        else if (/sdh\s*barker|sudah\s*barker/i.test(b)) key = 'sdh_barker_blm_kupas';
        else if (/afkir/i.test(b)) key = 'afkir_log';
      } else {
        const t = thick2(b);
        const prefix = { 2: 'basah', 3: 'back_blm_rpr', 4: 'fb_blm_setting' }[section.no];
        if (t && prefix) key = `${prefix}_0${Math.round(t * 10)}0${section.no === '3' && /pendek/i.test(b) ? '_pendekan' : ''}`;
      }
      if (!key || !section.rows.some((x) => x.key === key)) {
        if (pcs.state === 'num' && pcs.value) warnings.push(`WIP FB baris ${r} "${b}" berisi ${pcs.value} tetapi tidak ada kolomnya di aplikasi — tidak diimport.`);
        continue;
      }
      values[key] = { pcs, m3, cell: col.pcs + r, m3cell: col.m3 + r, manualM3: section.no === '1' };
    }
    // WIP Log: di beberapa hari total diketik di baris judul (sub-baris kosong) -> dianggap "Belum barker"
    const subFilled = ['belum_barker', 'sdh_barker_blm_kupas', 'afkir_log'].some((k) => values[k]?.pcs.state === 'num' && values[k].pcs.value);
    if (logHeader && logHeader.pcs.state === 'num' && logHeader.pcs.value && !logHeader.pcs.f) {
      if (!subFilled) values.belum_barker = { pcs: logHeader.pcs, m3: logHeader.m3, cell: logHeader.cell, m3cell: logHeader.m3cell, manualM3: true, note: 'Di Excel diketik di baris judul "WIP Log" -> dianggap Belum barker.' };
      else warnings.push(`WIP FB ${logHeader.cell}: baris judul "WIP Log" berisi ${logHeader.pcs.value} padahal rinciannya juga terisi — yang dipakai rinciannya.`);
    }
    res[tanggal] = { values, warnings };
  }
  return res;
}

function parseWipCore(sheet) {
  const { cells } = sheet;
  const cols = dateColumns(cells);
  const res = {};
  for (const [tanggal, col] of Object.entries(cols)) {
    const values = {};
    const warnings = [];
    let section = null;
    for (let r = 3; r <= 60; r++) {
      const a = cells[`A${r}`]?.v;
      const b = String(cells[`B${r}`]?.v ?? '').trim();
      if (typeof a === 'number' && b) { section = CORE_SECTIONS.find((s) => s.no === String(a)) || null; continue; }
      if (!b) { section = null; continue; }
      if (!section) continue;
      const t = thick2(b);
      const pcs = readNum(cells[col.pcs + r]);
      if (!t) {
        if (pcs.state === 'num' && pcs.value) warnings.push(`WIP CORE baris ${r} "${b}" berisi ${pcs.value} tetapi tidak dikenali — tidak diimport.`);
        continue;
      }
      const mc = /\bmc\b/i.test(b);
      const rows = allRowsOf(section).filter((x) => x.t === t && /_mc(_|$)/.test(x.key) === mc);
      if (!rows.length) continue;
      const size = sizeFromCells(pcs, cells[col.m3 + r], t);
      const def = section.rows.find((x) => x.t === t && /_mc(_|$)/.test(x.key) === mc) || rows[0];
      const target = (size && rows.find((x) => x.l === size)) || def;
      values[target.key] = { pcs, cell: col.pcs + r, group: rows.map((x) => x.key), sizeKnown: !!size };
    }
    res[tanggal] = { values, warnings };
  }
  return res;
}

// ---------------- WIP PLYWOOD (blok vertikal per tanggal) ----------------
const PLY_SECTION_RES = [
  [/WIP FB diinput GS/i, 'wip_fb_gs_'],
  [/^wip\s*2\s*ply/i, 'ply2_'],
  [/WIP Core diinput GS/i, 'wip_core_gs_'],
  [/coldpres/i, 'cp_'],
  [/hot\s*pres/i, 'hp_'],
  [/output\s*sizer/i, 'sizer_'],
  [/output\s*sander/i, 'sander_'],
  [/area\s*grading/i, 'grading_'],
  [/repair plywood\s*\(\s*b/i, 'rpr_belakang_'],
  [/repair plywood\s*\(\s*d/i, 'rpr_depan_'],
  [/sudah\s*STD/i, 'std_blm_serah_'],
];
const sectionByPrefix = (prefix) => PLYWOOD_WIP_SECTIONS.find((s) => s.prefix === prefix);

function plyKey(prefix, label, dCell) {
  if (prefix === 'ply2_') {
    if (/long\s*core/i.test(label)) return 'ply2_long_core';
    if (/back/i.test(label)) return 'ply2_back';
    if (/kru/i.test(label)) return 'ply2_kruing';
    return null;
  }
  let t = thick2(label) ?? (() => { const m = /^\d*[.,]?\d+/.exec(label.trim()); return m ? Number(m[0].replace(',', '.')) : null; })();
  const fm = /\*([\d.]+)\*1\.22\*2\.44/.exec(String(dCell?.f || ''));
  if (!t && fm) t = Number(fm[1]);
  if (!t) return null;
  if (prefix === 'wip_fb_gs_') return [0.4, 0.5, 0.6].includes(t) ? `wip_fb_gs_0${Math.round(t * 10)}0` : null;
  if (prefix === 'wip_core_gs_') return t === 1.8 ? 'wip_core_gs_18' : t === 2.7 ? 'wip_core_gs_27' : null;
  const code = { 2.5: '25', 2.7: '27', 3.6: '36', 4.6: '46' }[t];
  if (!code) return null;
  const variant = /kru/i.test(label) ? 'kru_' : /mah|mhn/i.test(label) ? 'mhn_' : '';
  return `${prefix}${variant}${code}`;
}

function parseWipPlywood(sheet) {
  const { cells } = sheet;
  const maxRow = Math.max(0, ...Object.keys(cells).map((k) => Number(/\d+$/.exec(k)[0])));
  const blocks = {};
  let cur = null;
  let prefix = null;
  for (let r = 1; r <= maxRow; r++) {
    const a = String(cells[`A${r}`]?.v ?? '').trim();
    const b = String(cells[`B${r}`]?.v ?? '').trim();
    const dm = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(b);
    if ((/tanggal/i.test(a) || /tanggal/i.test(b)) && dm) {
      const iso = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
      cur = { tanggal: iso, values: {}, sections: new Set(), warnings: [], headerCell: `B${r}` };
      if (blocks[iso]) cur.warnings.push(`WIP PLYWOOD: tanggal ${iso} muncul lebih dari sekali — yang dipakai blok terakhir (baris ${r}).`);
      blocks[iso] = cur;
      prefix = null;
      continue;
    }
    if (!cur || !b) continue;
    const sec = PLY_SECTION_RES.find(([re]) => re.test(b));
    if (sec) { prefix = sec[1]; cur.sections.add(prefix); continue; }
    if (/^(total|jumlah|items|no)\b/i.test(b)) { if (/^total|^jumlah/i.test(b)) prefix = null; continue; }
    if (!prefix) continue;
    const pcs = readNum(cells[`C${r}`]);
    const key = plyKey(prefix, b, cells[`D${r}`]);
    const known = key && allRowsOf(sectionByPrefix(prefix)).some((x) => x.key === key);
    if (!known) {
      if (pcs.state === 'num' && pcs.value) cur.warnings.push(`WIP PLYWOOD baris ${r} "${b}" berisi ${pcs.value} tetapi tidak dikenali — tidak diimport.`);
      continue;
    }
    const prev = cur.values[key];
    if (prev && pcs.state === 'num') {
      // baris dengan ketebalan sama muncul 2x di satu section (mis. dua baris "0.60 mm") -> dijumlah
      const sum = (prev.pcs.state === 'num' ? prev.pcs.value : 0) + pcs.value;
      cur.values[key] = { pcs: { state: 'num', value: sum }, cell: `${prev.cell}+C${r}`, summed: true };
    } else if (!prev) {
      cur.values[key] = { pcs, cell: `C${r}` };
    }
  }
  return blocks;
}

// ---------------- API utama ----------------
function parseLaporanWorkbook(buffer) {
  const wb = readWorkbook(buffer);
  const monthly = findMonthlySheet(wb);
  if (!monthly) {
    throw new Error('Sheet laporan bulanan tidak ditemukan (dicari sheet dengan "SHIFT A" di X9, tanggal di X10, "Crt" di X11).');
  }
  const days = monthlyDays(monthly.cells);
  if (!days.length) throw new Error(`Tidak ada kolom tanggal di sheet "${monthly.name}".`);
  const produksi = parseMonthly(monthly.cells, monthly.name, days);

  const fbSheet = findSheet(wb, /^wip\s*fb$/i);
  const coreSheet = findSheet(wb, /^wip\s*core$/i);
  const plySheet = findSheet(wb, /^wip\s*plywood$/i);
  const wipFb = fbSheet ? parseWipFb(fbSheet) : {};
  const wipCore = coreSheet ? parseWipCore(coreSheet) : {};
  const wipPly = plySheet ? parseWipPlywood(plySheet) : {};

  const allDates = [...new Set([...Object.keys(produksi), ...Object.keys(wipFb), ...Object.keys(wipCore), ...Object.keys(wipPly)])].sort();
  const result = {};
  for (const tanggal of allDates) {
    const p = produksi[tanggal] || null;
    const fb = wipFb[tanggal] || null;
    const core = wipCore[tanggal] || null;
    const ply = wipPly[tanggal] || null;
    const wipHas = (x) => x && Object.values(x.values).some((v) => v.pcs?.state === 'num' && v.pcs.value);
    result[tanggal] = {
      tanggal,
      produksi: p,
      produksiHasData: !!p && SHIFTS.some((s) => p.shifts[s].hasData),
      wip: { fb, core, plywood: ply },
      wipHasData: !!(wipHas(fb) || wipHas(core) || wipHas(ply)),
    };
  }
  return {
    sheet: monthly.name,
    sheets: { monthly: monthly.name, fb: fbSheet?.name || null, core: coreSheet?.name || null, plywood: plySheet?.name || null },
    days: result,
  };
}

module.exports = { parseLaporanWorkbook, PRODUKSI_ROWS, SHIFTS, readNum };
