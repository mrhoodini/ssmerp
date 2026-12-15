import CalcInput from './CalcInput';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LOKASI_KAMPUNG, lokasiHasData, sumLokasi } from '../lib/kampungLokasiWeb';
import { confirmDialog } from '../lib/confirm';
import DateQuick from '../components/DateQuick';
import {
  Save,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Calculator,
} from 'lucide-react';

import {
  clearNewDraft,
  listDrafts,
  readEditDraft,
  removeEditDraft,
  saveNewDraft,
  useDraftTick,
  useRegisterUnsaved,
  writeEditDraft,
} from '../lib/unsavedGuard';

const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

const STEPS = [
  {
    id: 0,
    title: '1. Line Proses Veneer',
    desc: 'Identitas shift, Log & Rotary, Dryer, Core Builder, Repair, Grading, Packing & Stok F/B',
  },
  {
    id: 1,
    title: '2. Line Proses Plywood',
    desc: 'Pemakaian Lem, Glue Spreader, Berat Labur, Packing STBJ, Stok Plywood, Hot Press, Sizer, Sander, Grading, Dempul & Repair/Reject/Blister (No. 12–18)',
  },
];

function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const normalized = String(val).replace(',', '.');
  const num = Number(normalized);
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

function fmtNum(val, decimals = 2) {
  return parseDec(val).toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtInt(val) {
  return parseDec(val).toLocaleString('id-ID', {
    maximumFractionDigits: 0,
  });
}

const DRAFT_PREFIX = 'ssmerp_draft_produksi_';
function getDraftKey(tanggal, shift) {
  return `${DRAFT_PREFIX}${tanggal || 'no-date'}_${shift || 'SHIFT A'}`;
}

// Halaman selalu dibuka dengan tanggal hari ini + SHIFT A. Draft yang dimuat otomatis hanya milik
// tanggal + shift itu; draft tanggal lain ditawarkan lewat banner "Lanjutkan / Buang" (lihat otherDrafts).
function readInitialDraft(base) {
  try {
    const raw = localStorage.getItem(getDraftKey(base.tanggal, base.shift));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.form && formHasData(parsed.form)) return parsed;
    }
  } catch {
    // abaikan draft rusak
  }
  return null;
}

const PLYWOOD_BOARD_SPECS = [
  { key: '2.5_reg', t: 2.5, label: '2.5 mm Reguler' },
  { key: '2.5_kru', t: 2.5, label: '2.5 mm Kruing' },
  { key: '2.7_reg', t: 2.7, label: '2.7 mm Reguler' },
  { key: '2.7_mah', t: 2.7, label: '2.7 mm Mahoni' },
  { key: '3.6_reg', t: 3.6, label: '3.6 mm Reguler' },
  { key: '4.6_reg', t: 4.6, label: '4.6 mm Reguler' },
  { key: '4.6_kru', t: 4.6, label: '4.6 mm Kruing' },
  { key: '10_alas', t: 10, label: '10 mm ALAS' },
  { key: '12_alas', t: 12, label: '12 mm ALAS' },
  { key: '20_alas', t: 20, label: '20 mm ALAS' },
  { key: '25_alas', t: 25, label: '25 mm ALAS' },
];

// ---------------------------------------------------------------------------
// #4 HASIL PACKING - STBJ
// Grade list mengikuti Laporan Excel (baris 167-205) — hanya grade yang
// memang ada di laporan packing. Key field tetap `${groupKey}__${grade.key}`
// (ALAS memakai key datar '10_alas' dst.) supaya data lama & backend tetap cocok.
// ---------------------------------------------------------------------------
const PACKING_STBJ_GROUPS = [
  {
    groupKey: '2.5_reg',
    title: '2.5 Reguler',
    t: 2.5,
    grades: [
      { key: 'uty_sp', label: 'UTY SP' },
      { key: 'uty_l', label: 'UTY-L' },
      { key: 'uty', label: 'UTY' },
      { key: 'reject_e', label: 'REJECT-E' },
    ],
  },
  {
    groupKey: '2.5_kru',
    title: '2.5 Kruing',
    t: 2.5,
    grades: [
      { key: 'uty', label: 'UTY' },
      { key: 'uty_1', label: 'UTY 1' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: '2.7_reg',
    title: '2.7 Reguler',
    t: 2.7,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'reject', label: 'REJECT' },
      { key: 'afkir', label: 'AFKIR' },
    ],
  },
  {
    groupKey: '2.7_mah',
    title: '2.7 Mahoni',
    t: 2.7,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'reject', label: 'REJECT' },
      { key: 'afkir', label: 'AFKIR' },
    ],
  },
  {
    groupKey: '3.6_reg',
    title: '3.6 Reguler',
    t: 3.6,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'reject', label: 'REJECT' },
      { key: 'afkir', label: 'AFKIR' },
    ],
  },
  {
    groupKey: '4.6_reg',
    title: '4.6 Reguler',
    t: 4.6,
    grades: [
      { key: 'uty_e', label: 'UTY-E' },
      { key: 'uty_l', label: 'UTY-L' },
      { key: 'uty', label: 'UTY' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: '4.6_kru',
    title: '4.6 Kruing',
    t: 4.6,
    grades: [
      { key: 'uty_e', label: 'UTY-E' },
      { key: 'uty', label: 'UTY' },
      { key: 'uty_1', label: 'UTY 1' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: 'alas',
    title: 'ALAS',
    grades: [
      { key: '10_alas', label: '10 mm', t: 10, fieldKey: '10_alas' },
      { key: '12_alas', label: '12 mm', t: 12, fieldKey: '12_alas' },
      { key: '20_alas', label: '20 mm', t: 20, fieldKey: '20_alas' },
      { key: '25_alas', label: '25 mm', t: 25, fieldKey: '25_alas' },
    ],
  },
];

// Nama field di form + tebal untuk satu grade
function getPackingField(grp, g) {
  return {
    fieldKey: g.fieldKey || `${grp.groupKey}__${g.key}`,
    t: g.t || grp.t,
  };
}

// Ringkasan per group + total (dipakai chip, subtotal & Grand Total)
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

// #6 STOK PLYWOOD — grade list sama dengan Packing STBJ, tanpa ALAS (Excel baris 215-242)
const STOK_PLYWOOD_GROUPS = PACKING_STBJ_GROUPS.filter((g) => g.groupKey !== 'alas');

// #10 HASIL GRADING PLYWOOD — grade per group mengikuti Excel baris 281-317.
// (Di Excel dua blok 4.6 sama-sama berlabel "REGULER"; blok yang berisi UTY-E/UTY-L/UTY
// adalah 4.6 Reguler — itu yang dipakai produksi.)
const GRADING_PLYWOOD_GROUPS = [
  {
    groupKey: '2.5_reg',
    title: '2.5 Reguler',
    t: 2.5,
    grades: [
      { key: 'uty_sp', label: 'UTY SP' },
      { key: 'uty_l', label: 'UTY-L' },
      { key: 'blister', label: 'Blister' },
      { key: 'reject_e', label: 'REJECT-E' },
    ],
  },
  {
    groupKey: '2.5_kru',
    title: '2.5 Kruing',
    t: 2.5,
    grades: [
      { key: 'uty', label: 'UTY' },
      { key: 'uty_1', label: 'UTY 1' },
      { key: 'uty_repair', label: 'UTY REPAIR' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: '2.7_reg',
    title: '2.7 Reguler',
    t: 2.7,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'repair', label: 'Repair' },
      { key: 'reject', label: 'REJECT' },
      { key: 'afkir', label: 'AFKIR' },
    ],
  },
  {
    groupKey: '2.7_mah',
    title: '2.7 Mahoni',
    t: 2.7,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'repair', label: 'Repair' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: '3.6_reg',
    title: '3.6 Reguler',
    t: 3.6,
    grades: [
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'uty_1b', label: 'UTY-1B' },
      { key: 'reject', label: 'REJECT' },
      { key: 'blister', label: 'Blister' },
    ],
  },
  {
    groupKey: '4.6_reg',
    title: '4.6 Reguler',
    t: 4.6,
    grades: [
      { key: 'uty_e', label: 'UTY-E' },
      { key: 'uty_l', label: 'UTY-L' },
      { key: 'uty', label: 'UTY' },
      { key: 'repair', label: 'Repair' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
  {
    groupKey: '4.6_kru',
    title: '4.6 Kruing',
    t: 4.6,
    grades: [
      { key: 'uty', label: 'UTY' },
      { key: 'uty_1', label: 'UTY-1' },
      { key: 'repair', label: 'Repair' },
      { key: 'reject', label: 'REJECT' },
    ],
  },
];

// #7 Hot Press, #8 Sizer, #9 Sander, #11 Dempul — chip ketebalan, semua baris Excel
// tetap bisa diisi. Key field tetap datar ('2.5_reg', '10_alas', ...) seperti sebelumnya.
const BOARD_GROUPS = [
  {
    groupKey: '2.5',
    title: '2.5 mm',
    grades: [
      { key: 'reg', label: 'Reguler', t: 2.5, fieldKey: '2.5_reg' },
      { key: 'kru', label: 'Kruing', t: 2.5, fieldKey: '2.5_kru' },
    ],
  },
  {
    groupKey: '2.7',
    title: '2.7 mm',
    grades: [
      { key: 'reg', label: 'Reguler', t: 2.7, fieldKey: '2.7_reg' },
      { key: 'mah', label: 'Mahoni', t: 2.7, fieldKey: '2.7_mah' },
    ],
  },
  {
    groupKey: '3.6',
    title: '3.6 mm',
    grades: [{ key: 'reg', label: 'Reguler', t: 3.6, fieldKey: '3.6_reg' }],
  },
  {
    groupKey: '4.6',
    title: '4.6 mm',
    grades: [
      { key: 'reg', label: 'Reguler', t: 4.6, fieldKey: '4.6_reg' },
      { key: 'kru', label: 'Kruing', t: 4.6, fieldKey: '4.6_kru' },
    ],
  },
  {
    groupKey: 'alas',
    title: 'ALAS',
    grades: [
      { key: '10', label: '10 mm', t: 10, fieldKey: '10_alas' },
      { key: '12', label: '12 mm', t: 12, fieldKey: '12_alas' },
      { key: '20', label: '20 mm', t: 20, fieldKey: '20_alas' },
      { key: '25', label: '25 mm', t: 25, fieldKey: '25_alas' },
    ],
  },
];

const BOARD_HINT =
  'Pilih ketebalan, lalu isi jenis kayunya.';

// ---------------------------------------------------------------------------
// #5 PASSING RATIO PLYWOOD
//   ratio = Σ M³ grade "good" ÷ Σ M³ total group "base"  (berbasis volume, bukan pcs)
// Aturan: ketebalan menentukan tujuan — 2.5 & 4.6 = Export, 2.7 & 3.6 = Local.
// Huruf E / L pada grade hanya kualitas. REJECT / AFKIR masuk Ratio Reject.
// (Berbeda dari Excel lama: 4.6 Reguler & UTY 2.5 Reguler kini ikut Export.)
// Mau ubah aturan? Cukup edit `good` / `base` di bawah.
// ---------------------------------------------------------------------------
const PASSING_RATIO_RULES = [
  {
    key: 'export',
    label: 'Ratio Plywood Export',
    desc: 'Semua grade selain reject pada 2.5 & 4.6 (Reguler + Kruing) ÷ total 2.5 & 4.6',
    good: [
      ['2.5_reg', 'uty_sp'],
      ['2.5_reg', 'uty_l'],
      ['2.5_reg', 'uty'],
      ['2.5_kru', 'uty'],
      ['2.5_kru', 'uty_1'],
      ['4.6_reg', 'uty_e'],
      ['4.6_reg', 'uty_l'],
      ['4.6_reg', 'uty'],
      ['4.6_kru', 'uty_e'],
      ['4.6_kru', 'uty'],
      ['4.6_kru', 'uty_1'],
    ],
    base: ['2.5_reg', '2.5_kru', '4.6_reg', '4.6_kru'],
  },
  {
    key: 'local',
    label: 'Ratio Plywood Local',
    desc: 'UTY-1 & UTY-1B pada 2.7 & 3.6 ÷ total 2.7 Reguler + 2.7 Mahoni + 3.6 Reguler',
    good: [
      ['2.7_reg', 'uty_1'],
      ['2.7_reg', 'uty_1b'],
      ['2.7_mah', 'uty_1'],
      ['2.7_mah', 'uty_1b'],
      ['3.6_reg', 'uty_1'],
      ['3.6_reg', 'uty_1b'],
    ],
    base: ['2.7_reg', '2.7_mah', '3.6_reg'],
  },
  {
    key: 'reject',
    label: 'Ratio Reject',
    desc: 'REJECT, REJECT-E & AFKIR ÷ total semua group (termasuk ALAS)',
    good: [
      ['2.5_reg', 'reject_e'],
      ['2.5_kru', 'reject'],
      ['2.7_reg', 'reject'],
      ['2.7_reg', 'afkir'],
      ['2.7_mah', 'reject'],
      ['2.7_mah', 'afkir'],
      ['3.6_reg', 'reject'],
      ['3.6_reg', 'afkir'],
      ['4.6_reg', 'reject'],
      ['4.6_kru', 'reject'],
    ],
    base: ['2.5_reg', '2.5_kru', '2.7_reg', '2.7_mah', '3.6_reg', '4.6_reg', '4.6_kru', 'alas'],
  },
];

// ---------------------------------------------------------------------------
// #3 BERAT LABUR — Jumlah Core OTOMATIS dari No. 2 (Hasil Glue Spreader):
//   Jumlah Core = Σ (Pcs glue spreader × pengali core per ketebalan)
//   2.5 / 2.7 / 3.6 mm = x1 | 4.6 mm = x2 | 10 & 12 mm ALAS = x5 | 20 mm ALAS = x9 | 25 mm ALAS = x11
// (HARUS sama dengan LaporanDetail.jsx, utils/detailData.js & dashboardController.js)
// ---------------------------------------------------------------------------
const CORE_MULTIPLIER = { '2.5_reg': 1, '2.5_kru': 1, '2.7_reg': 1, '2.7_mah': 1, '3.6_reg': 1, '4.6_reg': 2, '4.6_kru': 2, '10_alas': 5, '12_alas': 5, '20_alas': 9, '25_alas': 11 };
const LUAS_CORE_SFT = 34.45;

// Nomor lanjutan setelah #11 Dempul: 12 s/d 18
const REPAIR_BLISTER_GROUPS = [
  { key: '2.5_reg', no: 12, name: 'Repair / Reject — 2.5 Reguler', t: 2.5 },
  { key: '2.5_kru', no: 13, name: 'Repair / Reject — 2.5 Kruing', t: 2.5 },
  { key: '2.7_reg', no: 14, name: 'Blister — 2.7 Reguler', t: 2.7 },
  { key: '2.7_mah', no: 15, name: 'Blister — 2.7 Mahoni', t: 2.7 },
  { key: '3.6_reg', no: 16, name: 'Repair / Reject — 3.6 Reguler', t: 3.6 },
  { key: '4.6_reg', no: 17, name: 'Repair / Reject — 4.6 Reguler', t: 4.6 },
  { key: '4.6_kru', no: 18, name: 'Repair / Reject — 4.6 Kruing', t: 4.6 },
];

// #10 PACKING F/B (Veneer) — dikelompokkan jadi 4 chip agar ringkas,
// fieldKey tetap sama dengan struktur lama supaya draft & backend cocok.
const PACKING_FB_GROUPS = [
  {
    groupKey: '0.4_uty',
    title: '0.4 mm — Uty',
    t: 0.4,
    grades: [
      { key: 'uty_export', label: 'Uty Export', fieldKey: '0.4_uty_export' },
      { key: 'uty_better', label: 'Uty Better', fieldKey: '0.4_uty_better' },
      { key: 'uty_jual', label: 'Uty Jual', fieldKey: '0.4_uty_jual' },
      { key: 'uty_e_jual', label: 'Uty e jual', fieldKey: '0.4_uty_e_jual' },
    ],
  },
  {
    groupKey: '0.4_uty1',
    title: '0.4 mm — Uty1',
    t: 0.4,
    grades: [
      { key: 'uty1', label: 'Uty1', fieldKey: '0.4_uty1' },
      { key: 'uty1_pakai', label: 'Uty1 pakai', fieldKey: '0.4_uty1_pakai' },
      { key: 'uty1_jual', label: 'Uty1 Jual', fieldKey: '0.4_uty1_jual' },
    ],
  },
  {
    groupKey: '0.4_back',
    title: '0.4 mm — Back & All',
    t: 0.4,
    grades: [
      { key: 'back_export', label: 'Back Export', fieldKey: '0.4_back_export' },
      { key: 'back_jual', label: 'Back Jual', fieldKey: '0.4_back_jual' },
      { key: 'back_pakai', label: 'Back Pakai', fieldKey: '0.4_back_pakai' },
      { key: 'back', label: 'Back', fieldKey: '0.4_back' },
      { key: 'back_e_jual', label: 'Back e jual', fieldKey: '0.4_back_e_jual' },
      { key: 'all_grade', label: 'All Grade', fieldKey: '0.4_all_grade' },
    ],
  },
  {
    groupKey: '0.6',
    title: '0.6 mm',
    t: 0.6,
    grades: [
      { key: 'uty_e', label: 'Uty E', fieldKey: '0.6_uty_e' },
      { key: 'uty1', label: 'Uty1', fieldKey: '0.6_uty1' },
      { key: 'back', label: 'Back', fieldKey: '0.6_back' },
      { key: 'long_core', label: 'Long Core', fieldKey: '0.6_long_core' },
    ],
  },
];

const STOK_JADI_FB_ITEMS = [
  { key: '0.4_uty_export', label: '0.4 Uty Export', t: 0.4 },
  { key: '0.4_uty1', label: '0.4 Uty1', t: 0.4 },
  { key: '0.4_back_export', label: '0.4 Back Export', t: 0.4 },
  { key: '0.4_back', label: '0.4 Back', t: 0.4 },
  { key: '0.4_all_grade', label: '0.4 All Grade', t: 0.4 },
  { key: '0.6_long_core', label: '0.6 Long Core', t: 0.6 },
  { key: '0.6_back', label: '0.6 Back', t: 0.6 },
];

function createEmptyBoardMap() {
  return PLYWOOD_BOARD_SPECS.reduce((acc, s) => {
    acc[s.key] = '';
    return acc;
  }, {});
}

function createEmptyGroupMap(groups) {
  const map = {};
  groups.forEach((grp) => {
    grp.grades.forEach((g) => {
      map[getPackingField(grp, g).fieldKey] = '';
    });
  });
  return map;
}

function createEmptyRepairBlisterMap() {
  const map = {};
  REPAIR_BLISTER_GROUPS.forEach((grp) => {
    map[grp.key] = {
      stokAwal: '',
      blisterGrading: '',
      hasilRepair: '',
      stokAkhir: '',
      sudahRepairBelumGrade: '',
      wipReject: '',
    };
  });
  return map;
}

// Gabungkan data tersimpan ke state default secara rekursif,
// sehingga field baru yang belum ada di data lama tetap terisi default ''.
function deepMerge(base, override) {
  if (!override || typeof override !== 'object' || Array.isArray(override)) return base;
  const out = { ...base };
  Object.keys(override).forEach((k) => {
    const b = base?.[k];
    const o = override[k];
    if (
      b && typeof b === 'object' && !Array.isArray(b) &&
      o && typeof o === 'object' && !Array.isArray(o)
    ) {
      out[k] = deepMerge(b, o);
    } else if (o !== undefined && o !== null) {
      out[k] = o;
    }
  });
  return out;
}

function createInitialState() {
  return {
    tanggal: new Date().toISOString().split('T')[0],
    shift: 'SHIFT A',
    catatan: '',

    // ================= LINE PROSES VENEER =================
    stokAwalLogPcs: '', // opsional: stok log awal (isi 1x per bulan, tgl 1) -> dasar hitung Stok Akhir Log di export
    stokAwalLogM3: '',
    penerimaanLogPcs: '',
    penerimaanLogM3: '',
    rataDiameterMasukCm: '',
    inputRotaryPcs: '',
    inputRotaryM3: '',
    logDiameterBesarPcs: '',
    logDiameterBesarM3: '',
    rataDiameterDikupasCm: '',
    spindlessPcs: '',
    spindlessM3: '',
    reelingPcs: '',
    reelingM3: '',
    logPecahPcs: '',
    logTurunPcs: '',
    logBelumKupasPcs: '',
    wipLogPcs: '',
    wipLogM3: '',

    wipFbGreen: {
      '0.4': '',
      '0.5': '',
      '0.6': '',
    },

    rotaryNonMahoni: {
      '0.4': '',
      '0.5': '',
      '0.6': '',
    },
    rotaryMahoni: {
      '0.4': '',
      '0.5': '',
      '0.6': '',
    },

    pressDryerFb: {
      '0.4': '',
      '0.5': '',
      '0.6': '',
    },

    // 4. Press Dryer Core — INPUT (key lama 'pressDryerCore' dipertahankan agar data lama tetap terbaca)
    pressDryerCore: {
      core_18_4x8: '',
      core_18_4x4: '',
      core_18_4x8_pu: '',
      core_18_4x4_pu: '',
      core_27_4x8: '',
      core_27_4x4: '',
      core_27_4x8_pu: '',
      core_27_4x4_pu: '',
    },

    // 5. Press Dryer Core — OUTPUT
    pressDryerCoreOutput: {
      core_18_4x8: '',
      core_18_4x4: '',
      core_18_4x8_pu: '',
      core_18_4x4_pu: '',
      core_27_4x8: '',
      core_27_4x4: '',
      core_27_4x8_pu: '',
      core_27_4x4_pu: '',
    },

    // 5.1 Total Cycle (jumlah cycle). Platen = Jumlah × 18 dihitung otomatis (tidak disimpan sebagai input).
    totalCycle: '',

    cb18InputPcs: '',
    cb18OutputPcs: '',
    cb27InputPcs: '',
    cb27OutputPcs: '',

    // 7.1 Repair Back Kampung (semua dalam Pcs, mengikuti Excel "Monitoring Repair Back Kampung").
    // Yang TIDAK disimpan karena dihitung otomatis: Wip Akhir Sudah Repair & Rendemen.
    // ("Ke Masyarakat (Label)" sengaja tidak diinput.)
    repairKampung: {
      awalSudahRpr: '',
      awalBelumRpr: '',
      supplyKeluar: '', // Ke Masyarakat (Real) = OUT
      masukPabrik: '', // Masuk Pabrik = IN
      hasilRepair: '',
      // Total Belum Repair di akhir hari. Kalau rincian per lokasi (di bawah) diisi, nilai ini OTOMATIS = jumlah 17 lokasi
      // saat disimpan, jadi semua rumus/laporan lama yang membaca akhirBelumRpr tetap jalan.
      akhirBelumRpr: '',
      // Rincian Belum Repair per lokasi (posisi stok) — 17 lokasi, lihat client/src/lib/kampungLokasiWeb.js
      akhirBelumRprLokasi: Object.fromEntries(LOKASI_KAMPUNG.map((l) => [l.key, ''])),
    },

    repairBackPabrik: {
      '0.4': '',
      '0.5': '',
      '0.6': '',
    },

    // 7.3 Jumlah Meja Repair Back
    jumlahMejaRepairBack: '',

    inputRepairCore: {
      core_18_cb: '',
      core_18_supplier: '',
      core_27_cb: '',
      core_27_supplier: '',
    },
    outputRepairCore: {
      core_18_langsung: '',
      core_18_local: '',
      core_18_export: '',
      core_27_langsung: '',
      core_27_local: '',
      core_27_export: '',
    },

    // 9.2 Jumlah Meja Repair Core
    jumlahMejaRepairCore: '',

    gradingFb: {
      '0.4_uty': '',
      '0.4_uty_export': '',
      '0.4_uty1': '',
      '0.4_back_export': '',
      '0.4_back': '',
      '0.5_uty': '',
      '0.5_uty_export': '',
      '0.5_uty1': '',
      '0.5_back_export': '',
      '0.5_back': '',
      '0.6_uty': '',
      '0.6_uty_export': '',
      '0.6_uty1': '',
      '0.6_back_export': '',
      '0.6_back': '',
    },

    packingFb: createEmptyGroupMap(PACKING_FB_GROUPS),

    stokJadiFb: {
      '0.4_uty_export': '',
      '0.4_uty1': '',
      '0.4_back_export': '',
      '0.4_back': '',
      '0.4_all_grade': '',
      '0.6_long_core': '',
      '0.6_back': '',
    },

    // ================= LINE PROSES PLYWOOD =================
    pemakaianLem: {
      resin: '',
      tepung: '',
      hardener: '',
      air: '',
      // Pengambilan dari gudang (total per HARI, diisi sekali untuk Shift A & B) — pembanding di Excel
      gudangResin: '',
      gudangTepung: '',
    },

    glueSpreader: createEmptyBoardMap(),

    // Kosong = Jumlah Core dihitung otomatis dari Glue Spreader

    packingStbj: createEmptyGroupMap(PACKING_STBJ_GROUPS),

    stokPlywood: createEmptyGroupMap(STOK_PLYWOOD_GROUPS),

    hotPress: createEmptyBoardMap(),

    sizer: createEmptyBoardMap(),

    sander: createEmptyBoardMap(),

    gradingPlywood: createEmptyGroupMap(GRADING_PLYWOOD_GROUPS),

    dempul: createEmptyBoardMap(),

    repairBlister: createEmptyRepairBlisterMap(),
  };
}

// Rata-rata Ø log (cm) — rumus sama dengan Excel:
// =IFERROR(SQRT(M³ / 0.7854 / Pcs / 2.6) * 100, 0)  (panjang log 2,6 m)
function calcDiameterCm(m3, pcs) {
  const v = parseDec(m3);
  const n = parseDec(pcs);
  if (!(v > 0) || !(n > 0)) return 0;
  const d = Math.sqrt(v / 0.7854 / n / 2.6) * 100;
  return Number.isFinite(d) ? d : 0;
}

// Kolom tambahan opsional di bagian 1 (jarang dipakai): tampil hanya bila ditambahkan
const LOG_EXTRA_FIELDS = [
  { key: 'logPecahPcs', short: 'Log Pecah', label: 'Log Pecah (Pcs)' },
  { key: 'logTurunPcs', short: 'Log Turun', label: 'Log Turun (Pcs)' },
  { key: 'logBelumKupasPcs', short: 'Log Belum Kupas', label: 'Log Belum Kupas (Pcs)' },
];
// Stok Awal Log: diisi 1x per bulan (tgl 1) -> tombol + / x seperti Log Pecah dkk. Dua kolom (Pcs & M³) satu tombol.
const STOK_AWAL_KEY = 'stokAwalLog';
const STOK_AWAL_FIELDS = ['stokAwalLogPcs', 'stokAwalLogM3'];
const LOG_TOGGLES = [{ key: STOK_AWAL_KEY, short: 'Stok Awal Log' }, ...LOG_EXTRA_FIELDS];
const deriveLogExtras = (f) => [
  ...(STOK_AWAL_FIELDS.some((k) => String(f?.[k] ?? '').trim() !== '') ? [STOK_AWAL_KEY] : []),
  ...LOG_EXTRA_FIELDS.filter((x) => String(f?.[x.key] ?? '').trim() !== '').map((x) => x.key),
];

// Hanya untuk tampilan: menghitung jumlah kolom yang sudah terisi per halaman
const VENEER_FORM_KEYS = [
  'stokAwalLogPcs', 'stokAwalLogM3', 'penerimaanLogPcs', 'penerimaanLogM3', 'inputRotaryPcs',
  'inputRotaryM3', 'logDiameterBesarPcs', 'logDiameterBesarM3',
  'spindlessPcs', 'spindlessM3', 'reelingPcs', 'reelingM3', 'logPecahPcs', 'logTurunPcs',
  'logBelumKupasPcs', 'wipLogPcs', 'wipLogM3', 'wipFbGreen', 'rotaryNonMahoni',
  'rotaryMahoni', 'pressDryerFb', 'pressDryerCore', 'pressDryerCoreOutput', 'totalCycle', 'cb18InputPcs', 'cb18OutputPcs',
  'cb27InputPcs', 'cb27OutputPcs', 'repairKampung', 'repairBackPabrik', 'jumlahMejaRepairBack', 'inputRepairCore',
  'outputRepairCore', 'jumlahMejaRepairCore', 'gradingFb', 'packingFb', 'stokJadiFb',
];

// 5.1 Total Cycle: Platen = Jumlah cycle × 18
const PLATEN_PER_CYCLE = 18;
const PLYWOOD_FORM_KEYS = [
  'pemakaianLem', 'glueSpreader', 'packingStbj', 'stokPlywood',
  'hotPress', 'sizer', 'sander', 'gradingPlywood', 'dempul', 'repairBlister',
];

function countFilled(value) {
  if (value && typeof value === 'object') {
    return Object.values(value).reduce((sum, v) => sum + countFilled(v), 0);
  }
  return value !== undefined && value !== null && String(value).trim() !== '' ? 1 : 0;
}

// Form dianggap "berisi" kalau ada minimal satu kolom Veneer / Plywood yang terisi
// (tanggal & shift tidak dihitung karena selalu terisi otomatis).
function formHasData(f) {
  return [...VENEER_FORM_KEYS, ...PLYWOOD_FORM_KEYS].some((k) => countFilled(f?.[k]) > 0);
}

// Gabungkan isian sekarang (cur) ke data tersimpan (old):
// kolom yang diisi menimpa, kolom yang kosong mempertahankan data lama.
function mergeKeepOld(old, cur) {
  if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
    const base = old && typeof old === 'object' && !Array.isArray(old) ? old : {};
    const out = { ...base };
    Object.keys(cur).forEach((k) => {
      out[k] = mergeKeepOld(base[k], cur[k]);
    });
    return out;
  }
  const empty = cur === undefined || cur === null || String(cur).trim() === '';
  return empty && old !== undefined && old !== null ? old : cur;
}

function deriveGradingThicknesses(f) {
  const act = ['0.4'];
  ['0.5', '0.6'].forEach((t) => {
    const has = ['uty', 'uty_export', 'uty1', 'back_export', 'back'].some(
      (k) => parseDec(f.gradingFb?.[`${t}_${k}`]) > 0
    );
    if (has) act.push(t);
  });
  return act;
}

export default function InputProduksiPage() {
  const navigate = useNavigate();
  const scrollContainerRef = useRef(null);
  // Mode edit dibawa di URL (?edit=ID) supaya aman saat pindah halaman / refresh
  const [searchParams, setSearchParams] = useSearchParams();
  const editParam = Number(searchParams.get('edit')) || null;
  const prevEditParamRef = useRef(editParam);

  const [form, setForm] = useState(() => {
    const base = createInitialState();

    // Mode edit: data dimuat dari server di effect di bawah, jangan pakai draft
    if (editParam) return base;

    const parsed = readInitialDraft(base);
    if (parsed?.form) return deepMerge(base, parsed.form);
    return base;
  });

  const [stepIndex, setStepIndex] = useState(0);
  const [lastAutoSave, setLastAutoSave] = useState(() => readInitialDraft(createInitialState())?.savedAt || null);

  // Chip kategori/ketebalan yang sedang dibuka di tiap bagian
  const [chipSel, setChipSel] = useState({
    packingFb: PACKING_FB_GROUPS[0].groupKey,
    stbj: PACKING_STBJ_GROUPS[0].groupKey,
    stok: STOK_PLYWOOD_GROUPS[0].groupKey,
    grading: GRADING_PLYWOOD_GROUPS[0].groupKey,
    hotPress: BOARD_GROUPS[0].groupKey,
    sizer: BOARD_GROUPS[0].groupKey,
    sander: BOARD_GROUPS[0].groupKey,
    dempul: BOARD_GROUPS[0].groupKey,
  });
  // Record tersimpan di server untuk tanggal + shift yang dipilih (versi terbaru)
  const [existing, setExisting] = useState(null);
  const skipEditLoadRef = useRef(false); // true = masuk mode edit dari hasil gabung (jangan muat ulang dari server)
  const [submitting, setSubmitting] = useState(false);
  const [editId, setEditId] = useState(editParam);
  const [editLoading, setEditLoading] = useState(!!editParam);
  const [statusMsg, setStatusMsg] = useState(null);
  // Snapshot form hasil muat dari server (mode edit) -> pembanding untuk mendeteksi perubahan belum disimpan.
  // null = belum dimuat; '' = form hasil gabung (selalu dianggap belum disimpan).
  const baselineRef = useRef(null);
  const [reloadTick, setReloadTick] = useState(0);
  const prevDraftKeyRef = useRef(null);
  const formJson = useMemo(() => (editId ? JSON.stringify(form) : ''), [form, editId]);
  const isDirty = !!editId && !editLoading && baselineRef.current !== null && baselineRef.current !== formJson;
  // Peringatan keluar halaman: mode edit (ada perubahan) ATAU input baru yang sudah terisi tapi belum disimpan
  useRegisterUnsaved(isDirty || (!editId && !editLoading && formHasData(form)));

  const stepFilled = [VENEER_FORM_KEYS, PLYWOOD_FORM_KEYS].map((keys) =>
    keys.reduce((sum, k) => sum + countFilled(form[k]), 0)
  );
  
  const [gradingThicknesses, setGradingThicknesses] = useState(() => {
    const active = ['0.4'];
    const has05 = ['0.5_uty', '0.5_uty_export', '0.5_uty1', '0.5_back_export', '0.5_back'].some(
      (k) => parseDec(form.gradingFb?.[k]) > 0
    );
    const has06 = ['0.6_uty', '0.6_uty_export', '0.6_uty1', '0.6_back_export', '0.6_back'].some(
      (k) => parseDec(form.gradingFb?.[k]) > 0
    );
    if (has05) active.push('0.5');
    if (has06) active.push('0.6');
    return active;
  });

  // Kolom tambahan opsional (Log Pecah / Log Turun / Log Belum Kupas) yang sedang ditampilkan
  const [logExtras, setLogExtras] = useState(() => deriveLogExtras(form));

  // Hal. 1 No. 2.2 Output Rotary Mahoni: jarang dipakai -> tersembunyi, tampil hanya bila ditambah (+), dihapus dengan (x)
  const mahoniFilled = ['0.4', '0.5', '0.6'].some((t) => String(form?.rotaryMahoni?.[t] ?? '').trim() !== '');
  const [showMahoni, setShowMahoni] = useState(mahoniFilled);
  useEffect(() => {
    // data tersimpan / hasil gabung yang sudah berisi Mahoni -> kartu otomatis tampil
    if (mahoniFilled) setShowMahoni(true);
  }, [mahoniFilled]);
  const handleRemoveMahoni = () => {
    setShowMahoni(false);
    ['0.4', '0.5', '0.6'].forEach((t) => setNested('rotaryMahoni', t, ''));
  };

  // Hal. 1 No. 4 & 5 Press Dryer Core: yang dipakai sehari-hari cuma 1.8 mm 4x4 & 2.7 mm 4x4 (non PU).
  // Ukuran lain (4x8 / PU) tersembunyi di tombol expand; otomatis terbuka bila sudah ada isinya.
  const DRYER_CORE_MAIN_KEYS = ['core_18_4x4', 'core_27_4x4'];
  const [dryerCoreOpen, setDryerCoreOpen] = useState(false);

  // 7.2 Repair Back Pabrik: kolom 0.5 mm jarang dipakai -> tampil hanya bila ditambah (+), dihapus dengan (x)
  const [rkLokasiOpen, setRkLokasiOpen] = useState(false);
  const [showRepair05, setShowRepair05] = useState(() => String(form?.repairBackPabrik?.['0.5'] ?? '').trim() !== '');
  const repair05Filled = String(form?.repairBackPabrik?.['0.5'] ?? '').trim() !== '';
  useEffect(() => {
    // data tersimpan / hasil gabung yang sudah berisi 0.5 mm -> kolom otomatis tampil
    if (repair05Filled) setShowRepair05(true);
  }, [repair05Filled]);
  const handleRemoveRepair05 = () => {
    setShowRepair05(false);
    setNested('repairBackPabrik', '0.5', '');
  };

  // No. 15 (Blister 2.7 Mahoni) & No. 18 (Repair / Reject 4.6 Kruing): jarang dipakai -> tersembunyi,
  // tampil hanya bila ditambah (+), dihapus dengan (x)
  const REPAIR_OPTIONAL_KEYS = ['2.7_mah', '4.6_kru'];
  const REPAIR_SUB_KEYS = ['stokAwal', 'blisterGrading', 'hasilRepair', 'stokAkhir', 'sudahRepairBelumGrade', 'wipReject'];
  const isRepairOptFilled = (key) =>
    REPAIR_SUB_KEYS.some((k) => String(form?.repairBlister?.[key]?.[k] ?? '').trim() !== '');
  const filledRepairOpt = REPAIR_OPTIONAL_KEYS.filter(isRepairOptFilled).join('|');
  const [shownRepairOpt, setShownRepairOpt] = useState(() => (filledRepairOpt ? filledRepairOpt.split('|') : []));
  useEffect(() => {
    // data tersimpan / hasil gabung yang sudah berisi No. 15 / No. 18 -> kartu otomatis tampil
    if (!filledRepairOpt) return;
    setShownRepairOpt((prev) => {
      const add = filledRepairOpt.split('|').filter((k) => !prev.includes(k));
      return add.length ? [...prev, ...add] : prev;
    });
  }, [filledRepairOpt]);
  const handleAddRepairOpt = (key) => setShownRepairOpt((prev) => (prev.includes(key) ? prev : [...prev, key]));
  const handleRemoveRepairOpt = (key) => {
    setShownRepairOpt((prev) => prev.filter((k) => k !== key));
    setForm((prev) => ({
      ...prev,
      repairBlister: {
        ...prev.repairBlister,
        [key]: Object.fromEntries(REPAIR_SUB_KEYS.map((k) => [k, ''])),
      },
    }));
  };

  const handleAddLogExtra = (key) => {
    setLogExtras((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };

  const handleRemoveLogExtra = (key) => {
    setLogExtras((prev) => prev.filter((k) => k !== key));
    if (key === STOK_AWAL_KEY) {
      setForm((prev) => ({ ...prev, stokAwalLogPcs: '', stokAwalLogM3: '' }));
    } else {
      setForm((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const handleGoToStep = (nextStep, scrollToTop = false) => {
    setStepIndex(nextStep);
    if (scrollToTop && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddGradingThickness = (t) => {
    setGradingThicknesses((prev) => (prev.includes(t) ? prev : [...prev, t]));
  };

  const handleRemoveGradingThickness = (t) => {
    if (t === '0.4') return;
    setGradingThicknesses((prev) => prev.filter((item) => item !== t));
    setForm((prev) => ({
      ...prev,
      gradingFb: {
        ...prev.gradingFb,
        [`${t}_uty`]: '',
        [`${t}_uty_export`]: '',
        [`${t}_uty1`]: '',
        [`${t}_back_export`]: '',
        [`${t}_back`]: '',
      },
    }));
  };

  // Mode edit: muat record dari server berdasarkan ?edit=ID
  useEffect(() => {
    const prev = prevEditParamRef.current;
    prevEditParamRef.current = editParam;

    if (!editParam) {
      setEditId(null);
      setEditLoading(false);
      if (prev) {
        // keluar dari mode edit lewat menu -> form kosong lagi
        setForm(createInitialState());
        setGradingThicknesses(['0.4']);
        setLogExtras([]);
        setShowMahoni(false);
        setDryerCoreOpen(false);
        setStepIndex(0);
      }
      return undefined;
    }

    if (skipEditLoadRef.current) {
      // Form sudah berisi hasil gabungan data lama + isian baru -> jangan ditimpa dari server
      skipEditLoadRef.current = false;
      setEditId(editParam);
      setEditLoading(false);
      return undefined;
    }

    let active = true;
    setEditId(editParam);
    setEditLoading(true);
    setStatusMsg(null);
    baselineRef.current = null;

    (async () => {
      try {
        const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
        const res = await fetch(`${API_BASE}/api/produksi/${editParam}`, {
          headers: savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {},
        });
        if (!res.ok) throw new Error('fail');
        const data = await res.json();
        if (!active) return;
        const rec = data.record;
        const merged = deepMerge(createInitialState(), {
          tanggal: rec.tanggal,
          shift: rec.shift,
          catatan: rec.catatan || '',
          ...(rec.form_data || {}),
        });
        baselineRef.current = JSON.stringify(merged);
        // Ada perubahan edit yang belum sempat disimpan (pindah halaman / refresh)? Pulihkan.
        const draft = readEditDraft('produksi', editParam);
        const restored = draft?.form
          ? deepMerge(createInitialState(), { ...draft.form, tanggal: merged.tanggal, shift: merged.shift })
          : null;
        const finalForm = restored || merged;
        setForm(finalForm);
        const act = ['0.4'];
        ['0.5', '0.6'].forEach((t) => {
          const has = ['uty', 'uty_export', 'uty1', 'back_export', 'back'].some(
            (k) => parseDec(finalForm.gradingFb?.[`${t}_${k}`]) > 0
          );
          if (has) act.push(t);
        });
        setGradingThicknesses(act);
        setLogExtras(deriveLogExtras(finalForm));
        setStepIndex(restored && typeof draft.stepIndex === 'number' ? draft.stepIndex : 0);
        if (restored && JSON.stringify(restored) !== baselineRef.current) {
          setStatusMsg({
            type: 'success',
            text: `Perubahan edit yang belum disimpan (tersimpan otomatis pukul ${draft.savedAt || '-'}) sudah dipulihkan. Tekan Simpan untuk menyimpan ke server, atau "Buang perubahan" untuk kembali ke data tersimpan.`,
          });
        } else if (draft) {
          removeEditDraft('produksi', editParam);
        }
      } catch {
        if (!active) return;
        setEditId(null);
        setStatusMsg({ type: 'error', text: 'Data yang akan diedit tidak ditemukan atau gagal dimuat dari server.' });
        setSearchParams({}, { replace: true });
      } finally {
        if (active) setEditLoading(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, reloadTick]);

  // Autosave isian edit ke browser selama ada perubahan belum disimpan (per record),
  // supaya tidak hilang kalau tidak sengaja pindah halaman / refresh.
  useEffect(() => {
    if (!editId || editLoading || baselineRef.current === null) return;
    if (isDirty) writeEditDraft('produksi', editId, { form, stepIndex });
    else removeEditDraft('produksi', editId);
  }, [form, stepIndex, editId, editLoading, isDirty]);

  // Form masih kosong (mis. setelah ganti tanggal / shift) tetapi ada draft tersimpan di browser
  // untuk tanggal + shift itu -> dimuat otomatis, tanpa tombol "Pulihkan Draft".
  useEffect(() => {
    if (editId || editLoading || formHasData(form)) return;
    try {
      const raw = localStorage.getItem(getDraftKey(form.tanggal, form.shift));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed?.form || !formHasData(parsed.form)) return;
      const restored = deepMerge(createInitialState(), {
        ...parsed.form,
        tanggal: form.tanggal,
        shift: form.shift,
      });
      setForm(restored);
      setGradingThicknesses(deriveGradingThicknesses(restored));
      setLogExtras(deriveLogExtras(restored));
      if (typeof parsed.stepIndex === 'number') setStepIndex(parsed.stepIndex);
      setLastAutoSave(parsed.savedAt || null);
      setStatusMsg({
        type: 'success',
        text: `Isian ${form.tanggal} (${form.shift}) yang tersimpan otomatis di browser sudah dimuat kembali.`,
      });
    } catch {
      // abaikan draft yang rusak
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.tanggal, form.shift, editId, editLoading]);

  useEffect(() => {
    // Saat mode edit, data sumbernya ada di server -> jangan timpa draft
    if (editId || editLoading) return;
    const key = getDraftKey(form.tanggal, form.shift);
    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    // Tanggal / shift diganti saat form berisi data -> isian pindah ke key baru, hapus draft key lama
    // supaya tidak ada draft "hantu" di tanggal sebelumnya.
    const prevKey = prevDraftKeyRef.current;
    prevDraftKeyRef.current = key;
    if (prevKey && prevKey !== key && formHasData(form)) clearNewDraft(prevKey);

    if (!formHasData(form)) {
      clearNewDraft(key);
      return;
    }
    saveNewDraft(key, { form, stepIndex, savedAt: nowTime });
    setLastAutoSave(nowTime);
  }, [form, stepIndex, editId, editLoading]);

  // Draft input baru milik tanggal / shift LAIN yang belum disimpan. Ditawarkan hanya saat form kosong,
  // supaya ada jalan kembali ke input yang tertunda sekaligus cara membuangnya (tanda kuning tidak nyangkut).
  const draftTick = useDraftTick();
  const formIsEmpty = !formHasData(form);
  const otherDrafts = useMemo(() => {
    if (editId || editLoading || !formIsEmpty) return [];
    const cur = getDraftKey(form.tanggal, form.shift);
    return listDrafts(DRAFT_PREFIX).filter((d) => d.key !== cur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftTick, formIsEmpty, editId, editLoading, form.tanggal, form.shift]);

  const handleResumeDraft = (d) => {
    const restored = deepMerge(createInitialState(), d.parsed.form);
    setForm(restored);
    setGradingThicknesses(deriveGradingThicknesses(restored));
    setLogExtras(deriveLogExtras(restored));
    if (typeof d.parsed.stepIndex === 'number') setStepIndex(d.parsed.stepIndex);
    setLastAutoSave(d.parsed.savedAt || null);
    setStatusMsg({
      type: 'success',
      text: `Draft ${restored.tanggal} (${restored.shift}) dilanjutkan. Tekan Simpan kalau sudah selesai.`,
    });
  };

  const handleDiscardDraft = async (d) => {
    if (!(await confirmDialog({ title: 'Buang draft?', message: `Draft ${d.parsed.form.tanggal} (${d.parsed.form.shift}) yang belum disimpan akan dihapus dari browser ini.`, confirmText: 'Buang draft', danger: true }))) return;
    clearNewDraft(d.key);
  };

  // Cek apakah sudah ada data produksi tersimpan untuk tanggal + shift ini
  useEffect(() => {
    if (editId || editLoading || !form.tanggal) {
      setExisting(null);
      return undefined;
    }
    let active = true;
    (async () => {
      try {
        const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
        const qs = new URLSearchParams({ type: 'produksi', shift: form.shift, from: form.tanggal, to: form.tanggal });
        const res = await fetch(`${API_BASE}/api/laporan?${qs.toString()}`, {
          headers: savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {},
        });
        if (!res.ok) throw new Error('fail');
        const data = await res.json();
        if (!active) return;
        const latest = (data.records || []).find((r) => r.isLatest);
        setExisting(latest ? { id: latest.id, tanggal: latest.tanggal, shift: latest.shift } : null);
      } catch {
        if (active) setExisting(null);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.tanggal, form.shift, editId, editLoading]);

  // Gabungkan isian sekarang dengan data tersimpan (kolom kosong tidak menghapus data lama),
  // lalu masuk mode edit record tersebut. Total/perhitungan ikut dihitung ulang dari hasil gabungan.
  const handleMergeExisting = async () => {
    if (!existing) return false;
    try {
      const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
      const res = await fetch(`${API_BASE}/api/produksi/${existing.id}`, {
        headers: savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {},
      });
      if (!res.ok) throw new Error('fail');
      const rec = (await res.json()).record;
      const oldForm = { catatan: rec.catatan || '', ...(rec.form_data || {}) };
      const merged = deepMerge(createInitialState(), mergeKeepOld(oldForm, form));
      merged.tanggal = form.tanggal;
      merged.shift = form.shift;
      setForm(merged);
      setGradingThicknesses(deriveGradingThicknesses(merged));
      setLogExtras(deriveLogExtras(merged));
      baselineRef.current = ''; // hasil gabung belum tersimpan
      skipEditLoadRef.current = true;
      setEditId(existing.id);
      setSearchParams({ edit: String(existing.id) }, { replace: true });
      return true;
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Data produksi untuk tanggal & shift ini sudah ada tetapi gagal dimuat untuk digabung. Simpan dibatalkan agar data lama tidak tertimpa — coba lagi.',
      });
      return false;
    }
  };

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setNested = (group, key, value) => {
    setForm((prev) => ({
      ...prev,
      [group]: {
        ...prev[group],
        [key]: value,
      },
    }));
  };

  // 7.1 — rincian Belum Repair per lokasi (17 lokasi)
  const updateLokasiBelumRepair = (updater) =>
    setForm((prev) => ({
      ...prev,
      repairKampung: {
        ...prev.repairKampung,
        akhirBelumRprLokasi: updater({ ...(prev.repairKampung?.akhirBelumRprLokasi || {}) }),
      },
    }));
  const setLokasiBelumRepair = (key, value) => updateLokasiBelumRepair((cur) => ({ ...cur, [key]: value }));
  const clearLokasiBelumRepair = async () => {
    if (!(await confirmDialog({ title: 'Kosongkan isian?', message: 'Semua isian Belum Repair per lokasi akan dikosongkan.', confirmText: 'Kosongkan', danger: true }))) return;
    updateLokasiBelumRepair(() => Object.fromEntries(LOKASI_KAMPUNG.map((l) => [l.key, ''])));
  };
  // Tempel satu kolom angka dari Excel: mengisi ke bawah mulai dari lokasi yang sedang difokus
  const pasteLokasiBelumRepair = (startIdx, e) => {
    const text = e.clipboardData?.getData('text') || '';
    const nums = text
      .trim()
      .split(/\r?\n|\t/)
      .map((x) => x.trim())
      .filter((x) => /^-?[\d.,]+$/.test(x));
    if (nums.length < 2) return; // satu angka saja: biarkan paste biasa
    e.preventDefault();
    updateLokasiBelumRepair((cur) => {
      nums.forEach((n, j) => {
        const lok = LOKASI_KAMPUNG[startIdx + j];
        if (lok) cur[lok.key] = n.replace(/[^\d-]/g, ''); // Pcs bulat: buang titik/koma ribuan
      });
      return cur;
    });
  };

  const setDeepNested = (group, subGroup, key, value) => {
    setForm((prev) => ({
      ...prev,
      [group]: {
        ...prev[group],
        [subGroup]: {
          ...prev[group][subGroup],
          [key]: value,
        },
      },
    }));
  };

  // ================= VENEER CALCULATIONS =================
  const wipFbGreenM3 =
    calcM3(form.wipFbGreen['0.4'], 0.4) +
    calcM3(form.wipFbGreen['0.5'], 0.5) +
    calcM3(form.wipFbGreen['0.6'], 0.6);
  const wipFbGreenPcs =
    parseDec(form.wipFbGreen['0.4']) +
    parseDec(form.wipFbGreen['0.5']) +
    parseDec(form.wipFbGreen['0.6']);

  const nonMahoniM3 =
    calcM3(form.rotaryNonMahoni['0.4'], 0.4) +
    calcM3(form.rotaryNonMahoni['0.5'], 0.5) +
    calcM3(form.rotaryNonMahoni['0.6'], 0.6);
  const nonMahoniPcs =
    parseDec(form.rotaryNonMahoni['0.4']) +
    parseDec(form.rotaryNonMahoni['0.5']) +
    parseDec(form.rotaryNonMahoni['0.6']);

  const mahoniM3 =
    calcM3(form.rotaryMahoni['0.4'], 0.4) +
    calcM3(form.rotaryMahoni['0.5'], 0.5) +
    calcM3(form.rotaryMahoni['0.6'], 0.6);
  const mahoniPcs =
    parseDec(form.rotaryMahoni['0.4']) +
    parseDec(form.rotaryMahoni['0.5']) +
    parseDec(form.rotaryMahoni['0.6']);

  const pressDryerFbM3 =
    calcM3(form.pressDryerFb['0.4'], 0.4) +
    calcM3(form.pressDryerFb['0.5'], 0.5) +
    calcM3(form.pressDryerFb['0.6'], 0.6);
  const pressDryerFbPcs =
    parseDec(form.pressDryerFb['0.4']) +
    parseDec(form.pressDryerFb['0.5']) +
    parseDec(form.pressDryerFb['0.6']);

  const dryerCoreItems = [
    { key: 'core_18_4x8', t: 1.8, w: 1220, l: 2440, label: '1.8 mm (4x8)' },
    { key: 'core_18_4x4', t: 1.8, w: 1220, l: 1220, label: '1.8 mm (4x4)' },
    { key: 'core_18_4x8_pu', t: 1.8, w: 1220, l: 2440, label: '1.8 mm (4x8) PU' },
    { key: 'core_18_4x4_pu', t: 1.8, w: 1220, l: 1220, label: '1.8 mm (4x4) PU' },
    { key: 'core_27_4x8', t: 2.7, w: 1220, l: 2440, label: '2.7 mm (4x8)' },
    { key: 'core_27_4x4', t: 2.7, w: 1220, l: 1220, label: '2.7 mm (4x4)' },
    { key: 'core_27_4x8_pu', t: 2.7, w: 1220, l: 2440, label: '2.7 mm (4x8) PU' },
    { key: 'core_27_4x4_pu', t: 2.7, w: 1220, l: 1220, label: '2.7 mm (4x4) PU' },
  ];

  const dryerCoreMain = dryerCoreItems.filter((i) => DRYER_CORE_MAIN_KEYS.includes(i.key));
  const dryerCoreMore = dryerCoreItems.filter((i) => !DRYER_CORE_MAIN_KEYS.includes(i.key));
  const dryerCoreMoreFilled = dryerCoreMore.some(
    (i) =>
      String(form.pressDryerCore?.[i.key] ?? '').trim() !== '' ||
      String(form.pressDryerCoreOutput?.[i.key] ?? '').trim() !== ''
  );
  const dryerCoreExpanded = dryerCoreOpen || dryerCoreMoreFilled;
  const dryerCoreVisible = dryerCoreExpanded ? [...dryerCoreMain, ...dryerCoreMore] : dryerCoreMain;
  const dryerCoreToggle = (
    <button
      type="button"
      onClick={() => setDryerCoreOpen(!dryerCoreExpanded)}
      disabled={dryerCoreMoreFilled}
      title={dryerCoreMoreFilled ? 'Ada isian di ukuran lain, jadi tetap tampil' : undefined}
      style={{
        marginTop: '10px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '5px 10px',
        borderRadius: '6px',
        border: '1px solid var(--bd-strong, #d1d5db)',
        background: 'var(--bg-soft, #f9fafb)',
        color: 'var(--tx-2, #374151)',
        fontSize: '12px',
        fontWeight: '600',
        cursor: dryerCoreMoreFilled ? 'default' : 'pointer',
        opacity: dryerCoreMoreFilled ? 0.55 : 1,
      }}
    >
      {dryerCoreExpanded ? '▾ Sembunyikan ukuran lain' : '▸ Ukuran lain (4x8 / PU)'}
    </button>
  );

  const pressDryerCorePcs = dryerCoreItems.reduce(
    (acc, item) => acc + parseDec(form.pressDryerCore[item.key]),
    0
  );
  const pressDryerCoreM3 = dryerCoreItems.reduce(
    (acc, item) =>
      acc + calcM3(form.pressDryerCore[item.key], item.t, item.w, item.l),
    0
  );

  const pressDryerCoreOutPcs = dryerCoreItems.reduce(
    (acc, item) => acc + parseDec(form.pressDryerCoreOutput[item.key]),
    0
  );
  const pressDryerCoreOutM3 = dryerCoreItems.reduce(
    (acc, item) =>
      acc + calcM3(form.pressDryerCoreOutput[item.key], item.t, item.w, item.l),
    0
  );

  // Rata-rata Ø otomatis (Excel: SQRT(M³/0.7854/Pcs/2.6)*100)
  const avgDiameterMasuk = calcDiameterCm(form.penerimaanLogM3, form.penerimaanLogPcs);
  const avgDiameterDikupas = calcDiameterCm(form.inputRotaryM3, form.inputRotaryPcs);

  const cb18InM3 = calcM3(form.cb18InputPcs, 1.8, 1220, 1220);
  const cb18OutM3 = calcM3(form.cb18OutputPcs, 1.8, 1220, 2440);
  const cb18Rend = cb18InM3 > 0 ? (cb18OutM3 / cb18InM3) * 100 : 0;

  const cb27InM3 = calcM3(form.cb27InputPcs, 2.7, 1220, 1220);
  const cb27OutM3 = calcM3(form.cb27OutputPcs, 2.7, 1220, 2440);
  const cb27Rend = cb27InM3 > 0 ? (cb27OutM3 / cb27InM3) * 100 : 0;

  // Rendemen Press Dryer Core = total M³ output ÷ total M³ input
  const pressDryerCoreRend = pressDryerCoreM3 > 0 ? (pressDryerCoreOutM3 / pressDryerCoreM3) * 100 : 0;
  const totalPlaten = parseDec(form.totalCycle) * PLATEN_PER_CYCLE; // 5.1 Total Cycle
  // Rendemen TOTAL Core Builder = (output 6.1 + 6.2) ÷ (input 6.1 + 6.2)
  const cbTotalInM3 = cb18InM3 + cb27InM3;
  const cbTotalOutM3 = cb18OutM3 + cb27OutM3;
  const cbTotalRend = cbTotalInM3 > 0 ? (cbTotalOutM3 / cbTotalInM3) * 100 : 0;

  const repairPabrikPcs =
    parseDec(form.repairBackPabrik['0.4']) +
    parseDec(form.repairBackPabrik['0.5']) +
    parseDec(form.repairBackPabrik['0.6']);
  const repairPabrikM3 =
    calcM3(form.repairBackPabrik['0.4'], 0.4) +
    calcM3(form.repairBackPabrik['0.5'], 0.5) +
    calcM3(form.repairBackPabrik['0.6'], 0.6);

  const inRepairCore18Pcs =
    parseDec(form.inputRepairCore.core_18_cb) +
    parseDec(form.inputRepairCore.core_18_supplier);
  const inRepairCore27Pcs =
    parseDec(form.inputRepairCore.core_27_cb) +
    parseDec(form.inputRepairCore.core_27_supplier);
  const inRepairCorePcs = inRepairCore18Pcs + inRepairCore27Pcs;
  const inRepairCoreM3 =
    calcM3(inRepairCore18Pcs, 1.8, 1220, 2440) +
    calcM3(inRepairCore27Pcs, 2.7, 1220, 2440);

  const outCore18Pcs =
    parseDec(form.outputRepairCore.core_18_langsung) +
    parseDec(form.outputRepairCore.core_18_local) +
    parseDec(form.outputRepairCore.core_18_export);
  const outCore18M3 = calcM3(outCore18Pcs, 1.8, 1220, 2440);

  const outCore27Pcs =
    parseDec(form.outputRepairCore.core_27_langsung) +
    parseDec(form.outputRepairCore.core_27_local) +
    parseDec(form.outputRepairCore.core_27_export);
  const outCore27M3 = calcM3(outCore27Pcs, 2.7, 1220, 2440);

  const totalGradingFbPcs = Object.values(form.gradingFb).reduce(
    (sum, v) => sum + parseDec(v),
    0
  );
  const totalGradingFbM3 = ['0.4', '0.5', '0.6'].reduce((acc, t) => {
    const pcsT =
      parseDec(form.gradingFb[`${t}_uty`]) +
      parseDec(form.gradingFb[`${t}_uty_export`]) +
      parseDec(form.gradingFb[`${t}_uty1`]) +
      parseDec(form.gradingFb[`${t}_back_export`]) +
      parseDec(form.gradingFb[`${t}_back`]);
    return acc + calcM3(pcsT, Number(t));
  }, 0);

  const packingFbSummary = summarizeGroups(PACKING_FB_GROUPS, form.packingFb);
  const totalPackingFbPcs = packingFbSummary.pcs;
  const totalPackingFbM3 = packingFbSummary.m3;

  // Rendemen Veneer (otomatis) — rumus sama dengan baris 22–26 Excel Production Manager (semua dalam M³)
  const vnRotaryM3 = parseDec(form.inputRotaryM3);
  // Reeling = Output Rotary (2.1 Non Mahoni + 2.2 Mahoni), otomatis — bukan input manual
  const reelingAutoPcs = nonMahoniPcs + mahoniPcs;
  const reelingAutoM3 = nonMahoniM3 + mahoniM3;
  const vnReelingM3 = reelingAutoM3;
  const vnSpindlessM3 = parseDec(form.spindlessM3);
  const vnWipLogM3 = parseDec(form.wipLogM3);
  const vnRendReeling = vnRotaryM3 > 0 ? (vnReelingM3 / vnRotaryM3) * 100 : 0;
  const vnRendRoundUp = vnRotaryM3 > 0 ? (vnSpindlessM3 / vnRotaryM3) * 100 : 0;
  const vnRendGVeneer = vnRendReeling; // Excel: sama dengan Reeling ÷ Input Rotary
  const vnRendDepan = vnReelingM3 > 0 ? (totalPackingFbM3 / vnReelingM3) * 100 : 0;
  const vnRendJadi = vnRotaryM3 - vnWipLogM3 > 0 ? (totalPackingFbM3 / (vnRotaryM3 - vnWipLogM3)) * 100 : 0;

  const stokJadi04Pcs =
    parseDec(form.stokJadiFb['0.4_uty_export']) +
    parseDec(form.stokJadiFb['0.4_uty1']) +
    parseDec(form.stokJadiFb['0.4_back_export']) +
    parseDec(form.stokJadiFb['0.4_back']) +
    parseDec(form.stokJadiFb['0.4_all_grade']);
  const stokJadi06Pcs =
    parseDec(form.stokJadiFb['0.6_long_core']) +
    parseDec(form.stokJadiFb['0.6_back']);
  const totalStokJadiFbPcs = stokJadi04Pcs + stokJadi06Pcs;
  const totalStokJadiFbM3 =
    calcM3(stokJadi04Pcs, 0.4) + calcM3(stokJadi06Pcs, 0.6);

  // ================= PLYWOOD CALCULATIONS =================
  const totalLemKg =
    parseDec(form.pemakaianLem.resin) +
    parseDec(form.pemakaianLem.tepung) +
    parseDec(form.pemakaianLem.hardener) +
    parseDec(form.pemakaianLem.air);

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

  // #3 Berat Labur — Jumlah Core selalu otomatis dari Glue Spreader (tidak ada input manual)
  const coreRows = PLYWOOD_BOARD_SPECS.map((spec) => {
    const pcs = parseDec(form.glueSpreader[spec.key]);
    const mult = CORE_MULTIPLIER[spec.key] ?? 1;
    return { ...spec, pcs, mult, core: pcs * mult };
  });
  const jumlahCoreGs = coreRows.reduce((sum, r) => sum + r.core, 0);
  const beratLaburGrSft =
    jumlahCoreGs > 0 ? ((totalLemKg / jumlahCoreGs) * 1000) / LUAS_CORE_SFT : 0;

  const stbjSummary = summarizeGroups(PACKING_STBJ_GROUPS, form.packingStbj);
  const hotPressSummary = summarizeGroups(BOARD_GROUPS, form.hotPress);
  const sizerSummary = summarizeGroups(BOARD_GROUPS, form.sizer);
  const sanderSummary = summarizeGroups(BOARD_GROUPS, form.sander);
  const dempulSummary = summarizeGroups(BOARD_GROUPS, form.dempul);
  const stokPlySummary = summarizeGroups(STOK_PLYWOOD_GROUPS, form.stokPlywood);
  const gradingPlySummary = summarizeGroups(GRADING_PLYWOOD_GROUPS, form.gradingPlywood);
  const stbjGroupSummary = stbjSummary.byGroup;
  const totalStbjPcs = stbjSummary.pcs;
  const totalStbjM3 = stbjSummary.m3;
  // Rendemen Veneer - Plywood (Excel baris 207) = Grand Total STBJ (M³) ÷ Hasil Glue Spreader (M³)
  const rendVeneerPlywood = gsSummary.m3 > 0 ? (totalStbjM3 / gsSummary.m3) * 100 : 0;

  // #5 Passing Ratio — tidak ditampilkan di form input, tapi tetap dihitung otomatis dari #4
  // dan ikut tersimpan (dipakai Laporan Detail, Dashboard & export xlsx).
  // Dihitung berdasarkan M³ (sama seperti Excel — kolom ringkasan baris 210-212 adalah M³)
  const passingRatios = PASSING_RATIO_RULES.reduce((acc, rule) => {
    const goodM3 = rule.good.reduce((s, [grpKey, grade]) => {
      const grp = PACKING_STBJ_GROUPS.find((x) => x.groupKey === grpKey);
      return s + calcM3(form.packingStbj[`${grpKey}__${grade}`], grp.t);
    }, 0);
    const baseM3 = rule.base.reduce(
      (s, grpKey) => s + (stbjGroupSummary[grpKey]?.m3 || 0),
      0
    );
    acc[rule.key] = {
      goodM3,
      baseM3,
      pct: baseM3 > 0 ? (goodM3 / baseM3) * 100 : 0,
    };
    return acc;
  }, {});

  // ---- 7.1 Repair Back Kampung: rumus sama dengan Excel ----
  const rk = form.repairKampung;
  // Wip Akhir (Sudah Repair) = Wip Awal (Sudah Repair) + Hasil Repair - Masuk Pabrik
  const rkAkhirSudah = parseDec(rk.awalSudahRpr) + parseDec(rk.hasilRepair) - parseDec(rk.masukPabrik);
  // Bahan yang diproses = Belum Repair awal + Ke Masyarakat (Real) - Belum Repair akhir
  // Belum Repair akhir: kalau ada rincian per lokasi -> otomatis jumlah lokasi, kalau tidak -> isian manual lama
  const rkLokasiAda = lokasiHasData(rk.akhirBelumRprLokasi);
  const rkLokasiTotal = sumLokasi(rk.akhirBelumRprLokasi);
  const rkLokasiTerisi = LOKASI_KAMPUNG.filter((l) => String(rk.akhirBelumRprLokasi?.[l.key] ?? '').trim() !== '').length;
  const rkAkhirBelum = rkLokasiAda ? rkLokasiTotal : parseDec(rk.akhirBelumRpr);
  const rkBahanDiproses = parseDec(rk.awalBelumRpr) + parseDec(rk.supplyKeluar) - rkAkhirBelum;
  // Rendemen = Hasil Repair / Bahan diproses (0 bila belum bisa dihitung)
  const rkRendemen = rkBahanDiproses > 0 ? (parseDec(rk.hasilRepair) / rkBahanDiproses) * 100 : 0;
  const rkHasData = countFilled(rk) > 0; // countFilled ikut membaca objek bersarang (rincian lokasi)

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);

    // Sudah ada data tersimpan untuk tanggal + shift ini (dan bukan mode edit)?
    // -> gabungkan dulu ke form (kolom kosong tidak menghapus data lama), lalu user cek & tekan Simpan lagi.
    if (!editId && existing) {
      const ok = await handleMergeExisting();
      setSubmitting(false);
      if (ok) {
        setStatusMsg({
          type: 'success',
          text: 'Data tanggal & shift ini sudah tersimpan — isian kamu sudah digabung dengan data lama (kolom kosong tidak menghapus data lama). Periksa, lalu tekan Simpan sekali lagi untuk memperbarui data yang sama.',
        });
      }
      if (scrollContainerRef.current) scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const payload = {
      ...form,
      // Total Belum Repair akhir = jumlah 17 lokasi bila rincian diisi (tersimpan di akhirBelumRpr seperti biasa)
      repairKampung: {
        ...form.repairKampung,
        akhirBelumRpr: rkLokasiAda ? String(rkLokasiTotal) : form.repairKampung.akhirBelumRpr,
      },
      // Rata-rata Ø dihitung otomatis dari Pcs & M³ (bukan input manual)
      rataDiameterMasukCm: avgDiameterMasuk > 0 ? String(Number(avgDiameterMasuk.toFixed(2))) : '',
      rataDiameterDikupasCm: avgDiameterDikupas > 0 ? String(Number(avgDiameterDikupas.toFixed(2))) : '',
      // Reeling selalu diambil dari Output Rotary (2.1 + 2.2)
      reelingPcs: reelingAutoPcs > 0 ? String(Number(reelingAutoPcs.toFixed(4))) : '',
      reelingM3: reelingAutoM3 > 0 ? String(Number(reelingAutoM3.toFixed(6))) : '',
      jumlahCoreManual: undefined, // field lama (input manual) sudah dihapus: Jumlah Core selalu otomatis
      recordId: editId || undefined,
      calculated: {
        veneer: {
          repairKampungAkhirSudahRpr: rkHasData ? rkAkhirSudah : 0,
          repairKampungRendemen: rkRendemen,
          wipFbGreenPcs,
          wipFbGreenM3,
          nonMahoniPcs,
          nonMahoniM3,
          mahoniPcs,
          mahoniM3,
          pressDryerFbPcs,
          pressDryerFbM3,
          pressDryerCorePcs,
          pressDryerCoreM3,
          pressDryerCoreOutPcs,
          pressDryerCoreOutM3,
          pressDryerCoreRend,
          totalCycle: parseDec(form.totalCycle),
          totalPlaten,
          rendReeling: vnRendReeling,
          rendRoundUp: vnRendRoundUp,
          rendGVeneer: vnRendGVeneer,
          rendDepan: vnRendDepan,
          rendJadi: vnRendJadi,
          cb18InM3,
          cb18OutM3,
          cb18Rend,
          cb27InM3,
          cb27OutM3,
          cb27Rend,
          cbTotalInM3,
          cbTotalOutM3,
          cbTotalRend,
          repairPabrikPcs,
          repairPabrikM3,
          inRepairCorePcs,
          inRepairCoreM3,
          outCore18Pcs,
          outCore18M3,
          outCore27Pcs,
          outCore27M3,
          totalGradingFbPcs,
          totalGradingFbM3,
          totalPackingFbPcs,
          totalPackingFbM3,
          totalStokJadiFbPcs,
          totalStokJadiFbM3,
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
          stokPlyPcs: stokPlySummary.pcs,
          stokPlyM3: stokPlySummary.m3,
          hotPressPcs: hotPressSummary.pcs,
          hotPressM3: hotPressSummary.m3,
          sizerPcs: sizerSummary.pcs,
          sizerM3: sizerSummary.m3,
          sanderPcs: sanderSummary.pcs,
          sanderM3: sanderSummary.m3,
          gradingPlyPcs: gradingPlySummary.pcs,
          gradingPlyM3: gradingPlySummary.m3,
          dempulPcs: dempulSummary.pcs,
          dempulM3: dempulSummary.m3,
        },
      },
    };

    try {
      const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
      const res = await fetch(`${API_BASE}/api/produksi`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatusMsg({
          type: 'error',
          text: data.message || `Gagal menyimpan data produksi (HTTP ${res.status}).`,
        });
      } else {
        clearNewDraft(getDraftKey(form.tanggal, form.shift));
        if (editId) removeEditDraft('produksi', editId);
        if (data.record?.id) removeEditDraft('produksi', data.record.id);
        baselineRef.current = formJson; // tidak lagi dianggap belum disimpan
        navigate('/laporan', {
          state: {
            saved: {
              type: 'produksi',
              id: data.record?.id,
              tanggal: form.tanggal,
              shift: form.shift,
              message: `Data Produksi Harian (${form.tanggal} — ${form.shift}) berhasil ${editId ? 'diperbarui' : 'disimpan sebagai data baru'}.`,
            },
          },
        });
        return;
      }
    } catch {
      const drafts = JSON.parse(localStorage.getItem('ssmerp_produksi_drafts') || '[]');
      drafts.unshift({ id: Date.now(), ...payload });
      localStorage.setItem('ssmerp_produksi_drafts', JSON.stringify(drafts.slice(0, 20)));
      setStatusMsg({
        type: 'error',
        text: 'Backend /api/produksi belum aktif — seluruh input Veneer & Plywood tetap tersimpan aman di browser (localStorage).',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const scrollContainerStyle = {
    maxHeight: 'calc(100vh - var(--page-chrome, 145px))',
    overflowY: 'auto',
    paddingRight: '8px',
    paddingBottom: '28px',
  };

  const cardStyle = { marginBottom: '18px' };
  const sectionTitleStyle = {
    fontSize: '15px',
    fontWeight: '700',
    marginBottom: '14px',
    paddingBottom: '10px',
    borderBottom: '1px solid var(--bd-soft, #edf1ee)',
    color: 'var(--tx-ink, #11251b)',
  };
  const grid3Style = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '12px',
  };
  const labelStyle = {
    display: 'block',
    fontSize: '12px',
    fontWeight: '600',
    marginBottom: '4px',
    color: 'var(--tx-2, #374151)',
  };
  const inputStyle = {
    width: '100%',
    padding: '8px 10px',
    border: '1px solid var(--bd-strong, #d3dcd6)',
    borderRadius: '8px',
    fontSize: '13px',
    background: 'var(--surface, white)',
  };
  const summaryPillStyle = {
    background: 'var(--bg-mute, #f3f4f6)',
    padding: '8px 12px',
    borderRadius: '6px',
    fontSize: '12px',
    marginTop: '10px',
    color: 'var(--tx-ink, #1f2937)',
  };

  // Style khusus 7.1 Repair Back Kampung
  const rkBlockStyle = (bg, border) => ({
    background: bg,
    border: `1px solid ${border}`,
    borderRadius: '10px',
    padding: '12px',
  });
  const rkBlockTitleStyle = (color) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '13px',
    fontWeight: '700',
    color,
    marginBottom: '10px',
  });
  const rkStepDotStyle = (bg) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '20px',
    height: '20px',
    borderRadius: '50%',
    background: bg,
    color: 'white',
    fontSize: '11px',
    fontWeight: '700',
  });
  const rkDirTagStyle = (color, bg) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    padding: '1px 7px',
    marginBottom: '4px',
    borderRadius: '999px',
    fontSize: '10px',
    fontWeight: '700',
    letterSpacing: '0.04em',
    color,
    background: bg,
  });
  const rkUnitStyle = {
    position: 'absolute',
    right: '10px',
    top: '50%',
    transform: 'translateY(-50%)',
    fontSize: '11px',
    color: 'var(--tx-faint, #9ca3af)',
    pointerEvents: 'none',
  };
  const rkHintStyle = { fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '3px' };
  const rkAutoChipStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    padding: '1px 6px',
    borderRadius: '999px',
    fontSize: '10px',
    fontWeight: '600',
    color: 'var(--tx-blue, #1e40af)',
    background: 'var(--bg-blue, #dbeafe)',
  };
  const rkAutoBoxStyle = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 10px',
    borderRadius: '6px',
    border: '1px dashed var(--bd-blue, #93c5fd)',
    background: 'var(--bg-blue-soft, #f8fbff)',
    fontSize: '14px',
    color: 'var(--tx-blue, #1e3a8a)',
  };

  const renderBoardGrid = (groupName, summary) => (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px' }}>
        {PLYWOOD_BOARD_SPECS.map((spec) => (
          <div key={spec.key}>
            <label style={labelStyle}>
              {spec.label} — {fmtNum(calcM3(form[groupName][spec.key], spec.t), 4)} M³
            </label>
            <input
              type="number"
              step="any"
              inputMode="decimal"
              value={form[groupName][spec.key]}
              onChange={(e) => setNested(groupName, spec.key, e.target.value)}
              style={inputStyle}
            />
          </div>
        ))}
      </div>
      <div style={summaryPillStyle}>
        Total: <strong>{fmtInt(summary.pcs)} Pcs</strong> | <strong>{fmtNum(summary.m3, 4)} M³</strong>
      </div>
    </>
  );

  // Layout chip ketebalan/kategori -> hanya grade group terpilih yang tampil
  const renderGradeChips = (
    sectionKey,
    groups,
    formKey,
    summary,
    totalLabel,
    hint = 'Pilih ketebalan, lalu isi grade-nya.'
  ) => {
    const sel = groups.find((g) => g.groupKey === chipSel[sectionKey]) || groups[0];
    const selSummary = summary.byGroup[sel.groupKey];
    return (
      <>
        <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)', marginBottom: '10px' }}>
          {hint}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          {groups.map((grp) => {
            const active = grp.groupKey === sel.groupKey;
            const gp = summary.byGroup[grp.groupKey].pcs;
            return (
              <button
                key={grp.groupKey}
                type="button"
                onClick={() => setChipSel((prev) => ({ ...prev, [sectionKey]: grp.groupKey }))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: active ? '1px solid var(--brand-600, #178a43)' : '1px solid var(--bd, #e5e7eb)',
                  background: active ? 'var(--brand-600, #178a43)' : 'var(--bg-soft, #f9fafb)',
                  color: active ? 'var(--on-brand, white)' : 'var(--tx-ink, #1f2937)',
                  fontSize: '12px',
                  fontWeight: active ? '700' : '600',
                  cursor: 'pointer',
                }}
              >
                {grp.title}
                {gp > 0 && (
                  <span
                    style={{
                      background: active ? 'rgba(255,255,255,0.25)' : 'var(--bg-green, #d1fae5)',
                      color: active ? 'var(--on-brand, white)' : 'var(--tx-green, #065f46)',
                      padding: '1px 7px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: '700',
                    }}
                  >
                    {fmtInt(gp)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div
          style={{
            background: 'var(--bg-soft, #fafafa)',
            padding: '12px',
            borderRadius: '8px',
            border: '1px solid var(--bd, #e5e7eb)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '6px',
              marginBottom: '8px',
              fontSize: '13px',
              fontWeight: '700',
              color: 'var(--tx-ink, #1f2937)',
            }}
          >
            <span>{sel.title}</span>
            <span style={{ fontWeight: '600', color: 'var(--tx-2, #4b5563)' }}>
              {fmtInt(selSummary.pcs)} Pcs | {fmtNum(selSummary.m3, 4)} M³
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
            {sel.grades.map((g) => {
              const { fieldKey, t } = getPackingField(sel, g);
              return (
                <div key={fieldKey}>
                  <label style={labelStyle}>
                    {g.label} — {fmtNum(calcM3(form[formKey][fieldKey], t), 4)} M³
                  </label>
                  {formKey === 'packingFb' || formKey === 'packingStbj' ? (
                    <CalcInput
                      ops="+-"
                      value={form[formKey][fieldKey] ?? ''}
                      onValue={(v) => setNested(formKey, fieldKey, v)}
                      style={inputStyle}
                    />
                  ) : (
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form[formKey][fieldKey] ?? ''}
                      onChange={(e) => setNested(formKey, fieldKey, e.target.value)}
                      style={inputStyle}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div style={summaryPillStyle}>
          {totalLabel}: <strong>{fmtInt(summary.pcs)} Pcs</strong> |{' '}
          <strong>{fmtNum(summary.m3, 4)} M³</strong>
        </div>
      </>
    );
  };

  return (
    <div ref={scrollContainerRef} style={scrollContainerStyle}>
      <form onSubmit={handleSubmit}>
      {editLoading && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px', background: 'var(--bg-amber-soft, #fffbeb)', border: '1px solid var(--bd-amber, #fde68a)', color: 'var(--tx-amber, #92400e)' }}>
          Memuat data yang akan diedit...
        </div>
      )}
      {editId && (
        <div
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap',
            padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px',
            background: 'var(--brand-50, #ecf7f0)', border: '1px solid var(--bd-brand, #b7e0c6)', color: 'var(--tx-brand-ink, #14532d)',
          }}
        >
          <span>
            <strong>Mode Edit</strong> — menyimpan akan memperbarui data yang sama (ID #{editId}), bukan membuat salinan.
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                removeEditDraft('produksi', editId);
                baselineRef.current = null;
                prevEditParamRef.current = null;
                setEditId(null);
                setSearchParams({}, { replace: true });
              }}
              style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--bd-brand, #86cfa0)', background: 'var(--surface, white)', fontSize: '12px', cursor: 'pointer' }}
            >
              Simpan sebagai data baru
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={async () => {
                  if (!(await confirmDialog({ title: 'Buang perubahan?', message: 'Semua perubahan edit yang belum disimpan dibuang, lalu data dimuat ulang dari server.', confirmText: 'Buang perubahan', danger: true }))) return;
                  removeEditDraft('produksi', editId);
                  baselineRef.current = null;
                  setReloadTick((n) => n + 1);
                }}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--bd-red, #fca5a5)', background: 'var(--surface, white)', color: 'var(--tx-red, #991b1b)', fontSize: '12px', cursor: 'pointer' }}
              >
                Buang perubahan
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (isDirty && !(await confirmDialog({ title: 'Batalkan edit?', message: 'Perubahan edit yang belum disimpan akan dibuang.', confirmText: 'Batalkan edit', cancelText: 'Lanjut mengedit', danger: true }))) return;
                removeEditDraft('produksi', editId);
                baselineRef.current = null;
                navigate('/laporan');
              }}
              style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--bd-strong, #d1d5db)', background: 'var(--surface, white)', fontSize: '12px', cursor: 'pointer' }}
            >
              Batal edit
            </button>
          </div>
        </div>
      )}
        <div className="welcome-section">
          {/* Teks judul boleh menyusut & turun baris; tombol di kanan tidak ikut turun saat sidebar dibuka */}
          <div style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, paddingRight: '16px' }}>
            <h1>Input Produksi Harian</h1>
            <p>Semua kolom bersifat opsional (kosongkan jika tidak ada item pada shift/hari tersebut). Mendukung angka desimal.</p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', flexShrink: 0, maxWidth: '100%' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: 'var(--tx-green, #065f46)',
                background: 'var(--bg-green, #d1fae5)',
                padding: '7px 11px',
                borderRadius: '8px',
                fontWeight: '600',
              }}
            >
              <Clock size={14} />
              Auto-save {lastAutoSave ? `(${lastAutoSave})` : 'aktif'}
            </span>

            <button
              type="submit"
              disabled={submitting || editLoading}
              className="primary-button"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Save size={15} />
              {submitting ? 'Menyimpan...' : 'Simpan Produksi'}
            </button>
          </div>
        </div>

                <div
          className="content-card"
          style={{
            ...cardStyle,
            padding: '10px 14px',
            marginBottom: '8px',
            position: 'sticky',
            top: 0,
            zIndex: 20,
            background: 'var(--surface, white)',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          }}
        >
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            {STEPS.map((st, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleGoToStep(idx, true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '9px 16px',
                    borderRadius: '8px',
                    border: active ? '1px solid var(--brand-600, #178a43)' : '1px solid var(--bd, #e5e7eb)',
                    background: active ? 'var(--brand-600, #178a43)' : 'var(--bg-soft, #f9fafb)',
                    color: active ? 'var(--on-brand, white)' : 'var(--tx-ink, #1f2937)',
                    fontWeight: active ? '700' : '600',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {st.title}
                  {stepFilled[idx] > 0 && (
                    <span
                      style={{
                        background: active ? 'rgba(255,255,255,0.25)' : 'var(--bg-green, #d1fae5)',
                        color: active ? 'var(--on-brand, white)' : 'var(--tx-green, #065f46)',
                        padding: '1px 7px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                      }}
                    >
                      {stepFilled[idx]} terisi
                    </span>
                  )}
                </button>
              );
            })}
            <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--tx-mute, #6b7280)' }}>
              Halaman {stepIndex + 1} dari {STEPS.length}
            </span>
          </div>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)', marginBottom: '16px' }}>
          {STEPS[stepIndex].desc}
        </div>

        {otherDrafts.length > 0 && (
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
              padding: '12px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px',
              background: 'var(--bg-amber-soft, #fffbeb)', color: 'var(--tx-amber, #92400e)', border: '1px solid var(--bd-amber, #fde68a)',
            }}
          >
            <span>
              Ada input yang belum disimpan untuk <strong>{otherDrafts[0].parsed.form.tanggal}</strong> (
              {otherDrafts[0].parsed.form.shift}), tersimpan otomatis pukul {otherDrafts[0].parsed.savedAt || '-'}
              {otherDrafts.length > 1 ? ` (+${otherDrafts.length - 1} draft lain)` : ''}.
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => handleResumeDraft(otherDrafts[0])}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #f59e0b', background: 'var(--surface, white)', fontSize: '12px', cursor: 'pointer' }}
              >
                Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => handleDiscardDraft(otherDrafts[0])}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--bd-red, #fca5a5)', background: 'var(--surface, white)', color: 'var(--tx-red, #991b1b)', fontSize: '12px', cursor: 'pointer' }}
              >
                Buang draft
              </button>
            </div>
          </div>
        )}

        {existing && !editId && formHasData(form) && (
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
              padding: '12px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px',
              background: 'var(--bg-amber-soft, #fffbeb)', color: 'var(--tx-amber, #92400e)', border: '1px solid var(--bd-amber, #fde68a)',
            }}
          >
            <span>
              Data produksi <strong>{form.tanggal}</strong> ({form.shift}) sudah tersimpan. Saat disimpan, isian kamu
              <strong> digabung</strong> ke data tersebut — kolom yang kosong tidak menghapus data lama.
            </span>
            <button
              type="button"
              onClick={() => setSearchParams({ edit: String(existing.id) }, { replace: true })}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #f59e0b', background: 'var(--surface, white)', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}
            >
              Ganti dengan data tersimpan
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 14px',
              borderRadius: '8px',
              marginBottom: '18px',
              fontSize: '13px',
              background: statusMsg.type === 'success' ? 'var(--bg-green, #dcfce7)' : 'var(--bg-red, #fee2e2)',
              color: statusMsg.type === 'success' ? 'var(--tx-green, #166534)' : 'var(--tx-red, #b91c1c)',
            }}
          >
            {statusMsg.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 0: LINE PROSES VENEER                                     */}
        {/* ============================================================== */}
        {stepIndex === 0 && (
          <>
            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>Identitas Shift & Tanggal</div>
              <div style={grid3Style}>
                <div>
                  <label style={labelStyle}>Tanggal Produksi *</label>
                  <input
                    type="date"
                    value={form.tanggal}
                    onChange={(e) => setField('tanggal', e.target.value)}
                    style={inputStyle}
                    required
                  />
                  <DateQuick value={form.tanggal} onPick={(v) => setField('tanggal', v)} />
                </div>
                <div>
                  <label style={labelStyle}>Shift</label>
                  <select
                    value={form.shift}
                    onChange={(e) => setField('shift', e.target.value)}
                    style={inputStyle}
                  >
                    <option value="SHIFT A">SHIFT A</option>
                    <option value="SHIFT B">SHIFT B</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Catatan Shift</label>
                  <input
                    type="text"
                    value={form.catatan}
                    onChange={(e) => setField('catatan', e.target.value)}
                    placeholder="Contoh: ganti pisau / kendala mesin"
                    style={inputStyle}
                  />
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '12px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid var(--bd, #e5e7eb)',
                }}
              >
                <div style={{ fontSize: '15px', fontWeight: '700', color: 'var(--tx-ink, #11251b)' }}>
                  1. Penerimaan Log, Rotary, Spindless, Reeling & WIP
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {LOG_TOGGLES.map((f) => {
                    const active = logExtras.includes(f.key);
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => (active ? handleRemoveLogExtra(f.key) : handleAddLogExtra(f.key))}
                        title={active ? `Hapus kolom ${f.short} (nilai dikosongkan)` : `Tambah kolom ${f.short}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: active ? '1px solid var(--bd-red, #f0b7b7)' : '1px solid var(--bd-brand, #b7e0c6)',
                          background: active ? 'var(--bg-red-soft, #fdeeee)' : 'var(--brand-50, #ecf7f0)',
                          color: active ? 'var(--tx-red, #b42318)' : 'var(--tx-brand, #178a43)',
                          fontSize: '12px',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        {active ? <X size={14} /> : <Plus size={14} />}
                        {f.short}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={grid3Style}>
                {logExtras.includes(STOK_AWAL_KEY) && (
                  <>
                    <div>
                      <label style={labelStyle}>Stok Awal Log (Batang/Pcs)</label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={form.stokAwalLogPcs}
                        onChange={(e) => setField('stokAwalLogPcs', e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Stok Awal Log (M³)</label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={form.stokAwalLogM3}
                        onChange={(e) => setField('stokAwalLogM3', e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                    <div />
                  </>
                )}
                <div>
                  <label style={labelStyle}>Penerimaan Log (Batang/Pcs)</label>
                  <CalcInput
                    ops="+-"
                    value={form.penerimaanLogPcs}
                    onValue={(v) => setField('penerimaanLogPcs', v)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Penerimaan Log (M³)</label>
                  <CalcInput
                    ops="+-"
                    value={form.penerimaanLogM3}
                    onValue={(v) => setField('penerimaanLogM3', v)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Rata-rata Ø Masuk (cm) — otomatis</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={avgDiameterMasuk > 0 ? fmtNum(avgDiameterMasuk, 2) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Input Rotary (Batang/Pcs)</label>
                  <CalcInput
                    ops="+-"
                    value={form.inputRotaryPcs}
                    onValue={(v) => setField('inputRotaryPcs', v)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Input Rotary (M³)</label>
                  <CalcInput
                    ops="+-"
                    value={form.inputRotaryM3}
                    onValue={(v) => setField('inputRotaryM3', v)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Rata-rata Ø Dikupas (cm) — otomatis</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={avgDiameterDikupas > 0 ? fmtNum(avgDiameterDikupas, 2) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Log Ø Besar (Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.logDiameterBesarPcs}
                    onChange={(e) => setField('logDiameterBesarPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Log Ø Besar (M³)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.logDiameterBesarM3}
                    onChange={(e) => setField('logDiameterBesarM3', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Spindless (Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.spindlessPcs}
                    onChange={(e) => setField('spindlessPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Spindless (M³)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.spindlessM3}
                    onChange={(e) => setField('spindlessM3', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Reeling (Pcs) — otomatis</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={reelingAutoPcs > 0 ? fmtInt(reelingAutoPcs) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--tx-mute, #868e96)', marginTop: 4 }}>Dari Output Rotary (2.1 + 2.2)</div>
                </div>
                <div>
                  <label style={labelStyle}>Reeling (M³) — otomatis</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={reelingAutoM3 > 0 ? fmtNum(reelingAutoM3, 4) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--tx-mute, #868e96)', marginTop: 4 }}>Dari Output Rotary (2.1 + 2.2)</div>
                </div>
                {LOG_EXTRA_FIELDS.filter((f) => logExtras.includes(f.key)).map((f) => (
                  <div key={f.key}>
                    <label style={labelStyle}>{f.label}</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form[f.key]}
                      onChange={(e) => setField(f.key, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
                <div>
                  <label style={labelStyle}>WIP Log (Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.wipLogPcs}
                    onChange={(e) => setField('wipLogPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>WIP Log (M³)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.wipLogM3}
                    onChange={(e) => setField('wipLogM3', e.target.value)}
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={{ marginTop: '14px' }}>
                <label style={labelStyle}>WIP F/B Green (1220 x 2440 mm — Pcs)</label>
                <div style={grid3Style}>
                  {['0.4', '0.5', '0.6'].map((t) => (
                    <div key={t}>
                      <label style={labelStyle}>
                        Tebal {t} mm (Pcs) — {fmtNum(calcM3(form.wipFbGreen[t], t), 4)} M³
                      </label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={form.wipFbGreen[t]}
                        onChange={(e) => setNested('wipFbGreen', t, e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  ))}
                </div>
                <div style={summaryPillStyle}>
                  Total WIP F/B Green: <strong>{fmtInt(wipFbGreenPcs)} Pcs</strong> |{' '}
                  <strong>{fmtNum(wipFbGreenM3, 4)} M³</strong>
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>2.1 Detail Output Rotary — Non Mahoni (1220 x 2440 mm — Pcs)</div>
              <div style={grid3Style}>
                {['0.4', '0.5', '0.6'].map((t) => (
                  <div key={t}>
                    <label style={labelStyle}>
                      {t} mm (Pcs) — {fmtNum(calcM3(form.rotaryNonMahoni[t], t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.rotaryNonMahoni[t]}
                      onChange={(e) => setNested('rotaryNonMahoni', t, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Subtotal Non Mahoni: <strong>{fmtInt(nonMahoniPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(nonMahoniM3, 4)} M³</strong>
              </div>
            </div>

            {showMahoni ? (
            <div className="content-card" style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={sectionTitleStyle}>2.2 Detail Output Rotary — Mahoni (1220 x 2440 mm — Pcs)</div>
                <button
                  type="button"
                  onClick={handleRemoveMahoni}
                  title="Hapus 2.2 Detail Output Rotary — Mahoni (nilai dikosongkan)"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--bd-red, #f0b7b7)',
                    background: 'var(--bg-red-soft, #fdeeee)',
                    color: 'var(--tx-red, #b42318)',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <X size={14} />
                  Hapus
                </button>
              </div>
              <div style={grid3Style}>
                {['0.4', '0.5', '0.6'].map((t) => (
                  <div key={t}>
                    <label style={labelStyle}>
                      {t} mm (Pcs) — {fmtNum(calcM3(form.rotaryMahoni[t], t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.rotaryMahoni[t]}
                      onChange={(e) => setNested('rotaryMahoni', t, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Subtotal Mahoni: <strong>{fmtInt(mahoniPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(mahoniM3, 4)} M³</strong>
              </div>
            </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowMahoni(true)}
                title="Tambah 2.2 Detail Output Rotary — Mahoni"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  width: '100%',
                  padding: '10px 12px',
                  marginBottom: '12px',
                  borderRadius: '8px',
                  border: '1px dashed var(--bd-brand, #b7e0c6)',
                  background: 'var(--bg-soft, #f6fbf8)',
                  color: 'var(--tx-brand, #178a43)',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                <Plus size={15} />
                Tambah 2.2 Detail Output Rotary — Mahoni
              </button>
            )}

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>3. Press Dryer - F/B (1220 x 2440 mm — Pcs)</div>
              <div style={grid3Style}>
                {['0.4', '0.5', '0.6'].map((t) => (
                  <div key={t}>
                    <label style={labelStyle}>
                      {t} mm (Pcs) — {fmtNum(calcM3(form.pressDryerFb[t], t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.pressDryerFb[t]}
                      onChange={(e) => setNested('pressDryerFb', t, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Total Press Dryer F/B: <strong>{fmtInt(pressDryerFbPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(pressDryerFbM3, 4)} M³</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>4. Press Dryer - Core Input (Pcs)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                {dryerCoreVisible.map((item) => (
                  <div key={item.key}>
                    <label style={labelStyle}>
                      {item.label} — {fmtNum(calcM3(form.pressDryerCore[item.key], item.t, item.w, item.l), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.pressDryerCore[item.key]}
                      onChange={(e) => setNested('pressDryerCore', item.key, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              {dryerCoreToggle}
              <div style={summaryPillStyle}>
                Total Press Dryer Core Input: <strong>{fmtInt(pressDryerCorePcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(pressDryerCoreM3, 4)} M³</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>5. Press Dryer - Core Output (Pcs)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                {dryerCoreVisible.map((item) => (
                  <div key={item.key}>
                    <label style={labelStyle}>
                      {item.label} — {fmtNum(calcM3(form.pressDryerCoreOutput[item.key], item.t, item.w, item.l), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.pressDryerCoreOutput[item.key]}
                      onChange={(e) => setNested('pressDryerCoreOutput', item.key, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              {dryerCoreToggle}
              <div style={summaryPillStyle}>
                Total Press Dryer Core Output: <strong>{fmtInt(pressDryerCoreOutPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(pressDryerCoreOutM3, 4)} M³</strong> | Rendemen (Output ÷ Input):{' '}
                <strong>{fmtNum(pressDryerCoreRend, 2)}%</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>5.1 Total Cycle</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Jumlah</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.totalCycle}
                    onChange={(e) => setField('totalCycle', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Platen (otomatis)</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={totalPlaten > 0 ? fmtNum(totalPlaten, Number.isInteger(totalPlaten) ? 0 : 2) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '4px' }}>Jumlah × {PLATEN_PER_CYCLE}</div>
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>6.1 Core Builder (1.8 mm)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Input 4x4 (1220x1220 — Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.cb18InputPcs}
                    onChange={(e) => setField('cb18InputPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Output 4x8 (1220x2440 — Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.cb18OutputPcs}
                    onChange={(e) => setField('cb18OutputPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={summaryPillStyle}>
                In: <strong>{fmtNum(cb18InM3, 4)} M³</strong> | Out: <strong>{fmtNum(cb18OutM3, 4)} M³</strong> | Rend. CB:{' '}
                <strong>{fmtNum(cb18Rend, 2)}%</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>6.2 Core Builder (2.7 mm)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Input 4x4 (1220x1220 — Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.cb27InputPcs}
                    onChange={(e) => setField('cb27InputPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Output 4x8 (1220x2440 — Pcs)</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.cb27OutputPcs}
                    onChange={(e) => setField('cb27OutputPcs', e.target.value)}
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={summaryPillStyle}>
                In: <strong>{fmtNum(cb27InM3, 4)} M³</strong> | Out: <strong>{fmtNum(cb27OutM3, 4)} M³</strong> | Rend. CB:{' '}
                <strong>{fmtNum(cb27Rend, 2)}%</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>6.3 Rendemen Total Core Builder (6.1 + 6.2)</div>
              <div style={summaryPillStyle}>
                Total In: <strong>{fmtNum(cbTotalInM3, 4)} M³</strong> | Total Out:{' '}
                <strong>{fmtNum(cbTotalOutM3, 4)} M³</strong> | Rend. Total CB:{' '}
                <strong>{fmtNum(cbTotalRend, 2)}%</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>7.1 Repair Back Kampung</div>

              {(() => {
                const rkField = (key, label, hint) => (
                  <div>
                    <label style={labelStyle}>{label}</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        placeholder="0"
                        value={rk[key]}
                        onChange={(e) => setNested('repairKampung', key, e.target.value)}
                        style={{ ...inputStyle, paddingRight: '38px' }}
                      />
                      <span style={rkUnitStyle}>Pcs</span>
                    </div>
                    {hint && <div style={rkHintStyle}>{hint}</div>}
                  </div>
                );
                const rkAuto = (label, valueText, formula) => (
                  <div>
                    <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {label}
                      <span style={rkAutoChipStyle}>
                        <Calculator size={10} /> otomatis
                      </span>
                    </label>
                    <div style={rkAutoBoxStyle}>
                      <strong>{valueText}</strong>
                      <span style={{ color: 'var(--tx-mute, #6b7280)', fontSize: '12px' }}>Pcs</span>
                    </div>
                    <div style={rkHintStyle}>{formula}</div>
                  </div>
                );
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                    {/* 1. Wip Awal */}
                    <div style={rkBlockStyle('var(--bg-soft, #f8fafc)', 'var(--bd, #e2e8f0)')}>
                      <div style={rkBlockTitleStyle('var(--tx-2, #334155)')}>
                        <span style={rkStepDotStyle('#64748b')}>1</span> Wip Awal di Kampung
                      </div>
                      <div style={{ display: 'grid', gap: '10px' }}>
                        {rkField('awalSudahRpr', 'Sudah Repair')}
                        {rkField('awalBelumRpr', 'Belum Repair')}
                      </div>
                    </div>

                    {/* 2. Supply */}
                    <div style={rkBlockStyle('var(--bg-amber-soft, #fffbeb)', 'var(--bd-amber, #fde68a)')}>
                      <div style={rkBlockTitleStyle('var(--tx-amber, #92400e)')}>
                        <span style={rkStepDotStyle('#d97706')}>2</span> Supply
                      </div>
                      <div style={{ display: 'grid', gap: '10px' }}>
                        <div>
                          <div style={rkDirTagStyle('var(--tx-amber, #b45309)', 'var(--bg-amber, #fef3c7)')}>
                            <ArrowUpRight size={12} /> OUT
                          </div>
                          {rkField('supplyKeluar', 'Ke Masyarakat — Real (Out)', 'Barang yang keluar dari pabrik ke masyarakat')}
                        </div>
                        <div>
                          <div style={rkDirTagStyle('var(--tx-green, #166534)', 'var(--bg-green, #dcfce7)')}>
                            <ArrowDownLeft size={12} /> IN
                          </div>
                          {rkField('masukPabrik', 'Masuk Pabrik (In)', 'Hasil repair yang masuk kembali ke pabrik')}
                        </div>
                      </div>
                    </div>

                    {/* 3. Hasil Repair */}
                    <div style={rkBlockStyle('var(--bg-green-soft, #f0fdf4)', 'var(--bd-green, #bbf7d0)')}>
                      <div style={rkBlockTitleStyle('var(--tx-green, #166534)')}>
                        <span style={rkStepDotStyle('#16a34a')}>3</span> Hasil Repair
                      </div>
                      <div style={{ display: 'grid', gap: '10px' }}>
                        {rkField('hasilRepair', 'Hasil Repair')}
                      </div>
                    </div>

                    {/* 4. Wip Akhir */}
                    <div style={rkBlockStyle('var(--bg-blue-soft, #eff6ff)', 'var(--bd-blue, #bfdbfe)')}>
                      <div style={rkBlockTitleStyle('var(--tx-blue, #1e40af)')}>
                        <span style={rkStepDotStyle('#2563eb')}>4</span> Wip Akhir di Kampung
                      </div>
                      <div style={{ display: 'grid', gap: '10px' }}>
                        {rkAuto(
                          'Sudah Repair',
                          rkHasData ? fmtInt(rkAkhirSudah) : '-',
                          'Wip Awal Sudah Repair + Hasil Repair − Masuk Pabrik'
                        )}
                        {rkLokasiAda
                          ? rkAuto('Belum Repair', fmtInt(rkLokasiTotal), `Jumlah ${rkLokasiTerisi} dari ${LOKASI_KAMPUNG.length} lokasi`)
                          : rkField('akhirBelumRpr', 'Belum Repair', 'Sisa belum direpair di akhir hari — atau isi rincian per lokasi')}
                        <button
                          type="button"
                          onClick={() => setRkLokasiOpen((v) => !v)}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '6px',
                            border: '1px solid var(--bd-blue, #93c5fd)',
                            background: rkLokasiOpen ? 'var(--bg-blue, #dbeafe)' : 'var(--surface, #ffffff)',
                            color: 'var(--tx-blue, #1e40af)',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                          }}
                        >
                          {rkLokasiOpen
                            ? 'Tutup rincian per lokasi'
                            : rkLokasiAda
                              ? `Ubah rincian per lokasi (${rkLokasiTerisi}/${LOKASI_KAMPUNG.length})`
                              : `Isi per lokasi (${LOKASI_KAMPUNG.length} lokasi)`}
                        </button>
                      </div>
                    </div>

                    {/* 4A. Rincian Belum Repair per lokasi (posisi stok) */}
                    {rkLokasiOpen && (
                      <div style={{ gridColumn: '1 / -1', ...rkBlockStyle('var(--bg-blue-soft, #f8fbff)', 'var(--bd-blue, #bfdbfe)') }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px',
                            marginBottom: '4px',
                          }}
                        >
                          <div style={rkBlockTitleStyle('var(--tx-blue, #1e40af)')}>
                            <span style={rkStepDotStyle('#2563eb')}>4</span> Belum Repair per Lokasi — Wip Akhir di Kampung
                          </div>
                          <div style={{ fontSize: '13px', color: 'var(--tx-blue, #1e3a8a)' }}>
                            Total: <strong style={{ fontSize: '16px' }}>{fmtInt(rkLokasiTotal)}</strong> Pcs · {rkLokasiTerisi}/
                            {LOKASI_KAMPUNG.length} lokasi terisi
                          </div>
                        </div>
                        <div style={{ ...rkHintStyle, marginBottom: '10px' }}>
                          Isi Pcs belum repair tiap lokasi (kosong dihitung 0). Enter = lokasi berikutnya. Bisa tempel (paste) satu kolom angka
                          dari Excel — urutannya sama dengan sheet “posisi stok”. Total di atas otomatis menjadi Belum Repair Wip Akhir.
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
                          {LOKASI_KAMPUNG.map((l, i) => {
                            const v = rk.akhirBelumRprLokasi?.[l.key] ?? '';
                            const pctLok = rkLokasiTotal > 0 ? (parseDec(v) / rkLokasiTotal) * 100 : 0;
                            return (
                              <div key={l.key}>
                                <label style={labelStyle}>
                                  {i + 1}. {l.label}
                                </label>
                                <div style={{ position: 'relative' }}>
                                  <input
                                    type="number"
                                    step="any"
                                    inputMode="numeric"
                                    placeholder="0"
                                    data-rk-lokasi={i}
                                    value={v}
                                    onChange={(e) => setLokasiBelumRepair(l.key, e.target.value)}
                                    onPaste={(e) => pasteLokasiBelumRepair(i, e)}
                                    onKeyDown={(e) => {
                                      if (e.key !== 'Enter') return;
                                      e.preventDefault();
                                      document.querySelector(`[data-rk-lokasi="${i + 1}"]`)?.focus();
                                    }}
                                    style={{ ...inputStyle, paddingRight: '38px' }}
                                  />
                                  <span style={rkUnitStyle}>Pcs</span>
                                </div>
                                <div style={rkHintStyle}>{pctLok > 0 ? `${fmtNum(pctLok, 2)}% dari total` : '\u00A0'}</div>
                              </div>
                            );
                          })}
                        </div>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={clearLokasiBelumRepair}
                            disabled={!rkLokasiAda}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: '1px solid var(--bd-red, #f0b7b7)',
                              background: 'var(--bg-red-soft, #fdeeee)',
                              color: 'var(--tx-red, #b42318)',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: rkLokasiAda ? 'pointer' : 'not-allowed',
                              opacity: rkLokasiAda ? 1 : 0.5,
                            }}
                          >
                            Kosongkan semua lokasi
                          </button>
                          <button
                            type="button"
                            onClick={() => setRkLokasiOpen(false)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: '1px solid var(--bd-blue, #93c5fd)',
                              background: 'var(--surface, #ffffff)',
                              color: 'var(--tx-blue, #1e40af)',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            Selesai
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div
                style={{
                  ...summaryPillStyle,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  background: 'var(--brand-50, #ecf7f0)',
                  border: '1px solid var(--bd-brand, #bbe3c8)',
                }}
              >
                <span>
                  Rendemen Repair{' '}
                  <span style={rkAutoChipStyle}>
                    <Calculator size={10} /> otomatis
                  </span>
                  <span style={{ display: 'block', color: 'var(--tx-mute, #6b7280)', fontSize: '11px', marginTop: '2px' }}>
                    Hasil Repair ÷ (Belum Repair Awal + Ke Masyarakat − Belum Repair Akhir)
                    {rkHasData && rkBahanDiproses > 0 && <> — bahan diproses {fmtInt(rkBahanDiproses)} Pcs</>}
                  </span>
                </span>
                <strong style={{ fontSize: '20px', color: 'var(--tx-brand-ink, #14532d)' }}>
                  {rkRendemen > 0 ? `${fmtNum(rkRendemen, 2)}%` : '-'}
                </strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={sectionTitleStyle}>7.2 Repair Back Pabrik (1220 x 2440 mm — Pcs)</div>
                <button
                  type="button"
                  onClick={() => (showRepair05 ? handleRemoveRepair05() : setShowRepair05(true))}
                  title={showRepair05 ? 'Hapus kolom 0.5 mm (nilai dikosongkan)' : 'Tambah kolom 0.5 mm'}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: showRepair05 ? '1px solid var(--bd-red, #f0b7b7)' : '1px solid var(--bd-brand, #b7e0c6)',
                    background: showRepair05 ? 'var(--bg-red-soft, #fdeeee)' : 'var(--brand-50, #ecf7f0)',
                    color: showRepair05 ? 'var(--tx-red, #b42318)' : 'var(--tx-brand, #178a43)',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  {showRepair05 ? <X size={14} /> : <Plus size={14} />}
                  0.5 mm
                </button>
              </div>
              <div style={grid3Style}>
                {['0.4', '0.5', '0.6'].filter((t) => t !== '0.5' || showRepair05).map((t) => (
                  <div key={t}>
                    <label style={labelStyle}>
                      {t} mm (Pcs) — {fmtNum(calcM3(form.repairBackPabrik[t], t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.repairBackPabrik[t]}
                      onChange={(e) => setNested('repairBackPabrik', t, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Total Repair Back Pabrik: <strong>{fmtInt(repairPabrikPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(repairPabrikM3, 4)} M³</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>7.3 Jumlah Meja Repair Back</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Jumlah</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.jumlahMejaRepairBack}
                    onChange={(e) => setField('jumlahMejaRepairBack', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Pcs per Meja (otomatis)</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={parseDec(form.jumlahMejaRepairBack) > 0 && repairPabrikPcs > 0 ? fmtNum(repairPabrikPcs / parseDec(form.jumlahMejaRepairBack), 2) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '4px' }}>Total Pcs 7.2 ÷ Jumlah</div>
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>9. Input Repair Core (1220 x 2440 mm — Pcs)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>
                    1.8 mm — Dari CB — {fmtNum(calcM3(form.inputRepairCore.core_18_cb, 1.8), 4)} M³
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.inputRepairCore.core_18_cb}
                    onChange={(e) => setNested('inputRepairCore', 'core_18_cb', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>
                    1.8 mm — Dari Supplier — {fmtNum(calcM3(form.inputRepairCore.core_18_supplier, 1.8), 4)} M³
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.inputRepairCore.core_18_supplier}
                    onChange={(e) => setNested('inputRepairCore', 'core_18_supplier', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>
                    2.7 mm — Dari CB — {fmtNum(calcM3(form.inputRepairCore.core_27_cb, 2.7), 4)} M³
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.inputRepairCore.core_27_cb}
                    onChange={(e) => setNested('inputRepairCore', 'core_27_cb', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>
                    2.7 mm — Dari Supplier — {fmtNum(calcM3(form.inputRepairCore.core_27_supplier, 2.7), 4)} M³
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.inputRepairCore.core_27_supplier}
                    onChange={(e) => setNested('inputRepairCore', 'core_27_supplier', e.target.value)}
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={summaryPillStyle}>
                Total Input Repair Core: <strong>{fmtInt(inRepairCorePcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(inRepairCoreM3, 4)} M³</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>9.1 Output Repair Core (1220 x 2440 mm — Pcs)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                {[
                  ['core_18_langsung', '1.8 mm — Langsung', 1.8],
                  ['core_18_local', '1.8 mm — Local', 1.8],
                  ['core_18_export', '1.8 mm — Export', 1.8],
                  ['core_27_langsung', '2.7 mm — Langsung', 2.7],
                  ['core_27_local', '2.7 mm — Local', 2.7],
                  ['core_27_export', '2.7 mm — Export', 2.7],
                ].map(([k, lbl, t]) => (
                  <div key={k}>
                    <label style={labelStyle}>
                      {lbl} — {fmtNum(calcM3(form.outputRepairCore[k], t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.outputRepairCore[k]}
                      onChange={(e) => setNested('outputRepairCore', k, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Total Core 1.8 mm: <strong>{fmtInt(outCore18Pcs)} Pcs</strong> ({fmtNum(outCore18M3, 4)} M³) | Total Core 2.7 mm:{' '}
                <strong>{fmtInt(outCore27Pcs)} Pcs</strong> ({fmtNum(outCore27M3, 4)} M³)
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>9.2 Jumlah Meja Repair Core</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Jumlah</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={form.jumlahMejaRepairCore}
                    onChange={(e) => setField('jumlahMejaRepairCore', e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Pcs per Meja (otomatis)</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={parseDec(form.jumlahMejaRepairCore) > 0 && (outCore18Pcs + outCore27Pcs) > 0 ? fmtNum((outCore18Pcs + outCore27Pcs) / parseDec(form.jumlahMejaRepairCore), 2) : ''}
                    placeholder="Otomatis"
                    style={{ ...inputStyle, background: 'var(--bg-mute, #f1f3f5)', color: 'var(--tx-2, #495057)', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '4px' }}>Total Pcs 9.1 ÷ Jumlah</div>
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '12px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid var(--bd, #e5e7eb)',
                }}
              >
                <div style={{ fontSize: '15px', fontWeight: '700', color: 'var(--tx-ink, #11251b)' }}>
                  10. Grading F/B-LC (1220 x 2440 mm — Pcs)
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {['0.5', '0.6']
                    .filter((t) => !gradingThicknesses.includes(t))
                    .map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleAddGradingThickness(t)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--bd-brand, #b7e0c6)',
                          background: 'var(--brand-50, #ecf7f0)',
                          color: 'var(--tx-brand, #178a43)',
                          fontSize: '12px',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={14} />
                        Tambah {t} mm
                      </button>
                    ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {gradingThicknesses.map((t) => {
                  const rowPcs =
                    parseDec(form.gradingFb[`${t}_uty`]) +
                    parseDec(form.gradingFb[`${t}_uty_export`]) +
                    parseDec(form.gradingFb[`${t}_uty1`]) +
                    parseDec(form.gradingFb[`${t}_back_export`]) +
                    parseDec(form.gradingFb[`${t}_back`]);
                  const rowM3 = calcM3(rowPcs, Number(t));

                  return (
                    <div
                      key={t}
                      style={{
                        background: 'var(--bg-soft, #fafafa)',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid var(--bd, #e5e7eb)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '8px',
                        }}
                      >
                        <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--tx-ink, #1f2937)' }}>
                          Total F/B {t} mm — {fmtInt(rowPcs)} Pcs | {fmtNum(rowM3, 4)} M³
                        </span>

                        {t !== '0.4' && (
                          <button
                            type="button"
                            onClick={() => handleRemoveGradingThickness(t)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              padding: '3px 8px',
                              borderRadius: '5px',
                              border: '1px solid var(--bd-red, #fecaca)',
                              background: 'var(--bg-red-soft, #fef2f2)',
                              color: 'var(--tx-red, #b91c1c)',
                              fontSize: '11px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            <X size={12} />
                            Hapus {t} mm
                          </button>
                        )}
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                          gap: '10px',
                        }}
                      >
                        {[
                          [`${t}_uty`, `${t} Uty`],
                          [`${t}_uty_export`, `${t} Uty Export`],
                          [`${t}_uty1`, `${t} Uty1`],
                          [`${t}_back_export`, `${t} Back Export`],
                          [`${t}_back`, `${t} Back`],
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label style={labelStyle}>
                              {lbl} — {fmtNum(calcM3(form.gradingFb[k], Number(t)), 4)} M³
                            </label>
                            <input
                              type="number"
                              step="any"
                              inputMode="decimal"
                              value={form.gradingFb[k] || ''}
                              onChange={(e) => setNested('gradingFb', k, e.target.value)}
                              style={inputStyle}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {gradingThicknesses.length > 1 && (
                <div style={summaryPillStyle}>
                  Grand Total Grading F/B-LC: <strong>{fmtInt(totalGradingFbPcs)} Pcs</strong> |{' '}
                  <strong>{fmtNum(totalGradingFbM3, 4)} M³</strong>
                </div>
              )}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>11. Packing F/B (1220 x 2440 mm — Pcs)</div>
              {renderGradeChips(
                'packingFb',
                PACKING_FB_GROUPS,
                'packingFb',
                packingFbSummary,
                'Total Packing F/B',
                'Pilih kategori ketebalan/grade, lalu isi jumlahnya.'
              )}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>12. Stok Barang Jadi F/B (1220 x 2440 mm — Pcs)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                {STOK_JADI_FB_ITEMS.map((item) => (
                  <div key={item.key}>
                    <label style={labelStyle}>
                      {item.label} — {fmtNum(calcM3(form.stokJadiFb[item.key], item.t), 4)} M³
                    </label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.stokJadiFb[item.key]}
                      onChange={(e) => setNested('stokJadiFb', item.key, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Total Stok Barang Jadi F/B: <strong>{fmtInt(totalStokJadiFbPcs)} Pcs</strong> |{' '}
                <strong>{fmtNum(totalStokJadiFbM3, 4)} M³</strong>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>13. Rendemen Veneer (Otomatis)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                {[
                  ['Rend. Reeling', 'Reeling ÷ Input Rotary', vnRendReeling],
                  ['Rend. Round Up', 'Spindless ÷ Input Rotary', vnRendRoundUp],
                  ['Rend. G. Veneer', 'Reeling ÷ Input Rotary', vnRendGVeneer],
                  ['Rend. Depan', 'Packing F/B ÷ Reeling', vnRendDepan],
                  ['Rend. Jadi', 'Packing F/B ÷ (Input Rotary − WIP Log)', vnRendJadi],
                ].map(([label, rumus, val]) => (
                  <div key={label} style={summaryPillStyle}>
                    <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)' }}>{label} — {rumus}</div>
                    <strong style={{ fontSize: '18px' }}>{fmtNum(val, 2)}%</strong>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)', marginTop: '8px' }}>
                Dihitung otomatis dari nomor 1 (Input Rotary, Reeling, Spindless, WIP Log) dan nomor 11 (Packing F/B) dalam M³.
              </div>
            </div>
          </>
        )}

        {/* ============================================================== */}
        {/* PAGE 1: LINE PROSES PLYWOOD                                    */}
        {/* ============================================================== */}
        {stepIndex === 1 && (
          <>
            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>1. Pemakaian Lem (Kg — Mendukung Desimal)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                {[
                  ['resin', 'Resin (Kg)'],
                  ['tepung', 'Tepung (Kg)'],
                  ['hardener', 'Hardener (Kg)'],
                  ['air', 'Air (Kg)'],
                ].map(([k, lbl]) => (
                  <div key={k}>
                    <label style={labelStyle}>{lbl}</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={form.pemakaianLem[k]}
                      onChange={(e) => setNested('pemakaianLem', k, e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
              <div style={summaryPillStyle}>
                Total Pemakaian Lem: <strong>{fmtNum(totalLemKg, 2)} Kg</strong>
              </div>
              <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed var(--bd-strong, #d1d5db)' }}>
                <div style={{ ...labelStyle, fontWeight: 700, marginBottom: '4px' }}>
                  Pengambilan dari Gudang (Kg) — total 1 hari
                </div>
                <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)', marginBottom: '8px' }}>
                  Isi <strong>sekali saja per hari</strong> (di Shift A atau Shift B, tidak perlu keduanya). Dipakai sebagai
                  pembanding di Excel: Resin/Tepung Shift A + B dibandingkan dengan total yang diambil dari gudang hari itu.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  {[
                    ['gudangResin', 'Resin Gudang (Kg)'],
                    ['gudangTepung', 'Tepung Gudang (Kg)'],
                  ].map(([k, lbl]) => (
                    <div key={k}>
                      <label style={labelStyle}>{lbl}</label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={form.pemakaianLem[k]}
                        onChange={(e) => setNested('pemakaianLem', k, e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>2. Hasil Glue Spreader (1220 x 2440 mm — Pcs)</div>
              {renderBoardGrid('glueSpreader', gsSummary)}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>3. Berat Labur (otomatis)</div>
              <div style={grid3Style}>
                <div style={{ background: 'var(--bg-soft, #fafafa)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--bd, #e5e7eb)' }}>
                  <div style={labelStyle}>Total Lem (dari No. 1)</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: 'var(--tx-ink, #11251b)' }}>
                    {fmtNum(totalLemKg, 2)} Kg
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '3px' }}>Resin + Tepung + Hardener + Air</div>
                </div>
                <div style={{ background: 'var(--bg-blue-soft, #eff6ff)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--bd-blue, #bfdbfe)' }}>
                  <div style={{ ...labelStyle, color: 'var(--tx-blue, #1e40af)' }}>Jumlah Core (dari No. 2)</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: 'var(--tx-blue, #1e3a8a)' }}>
                    {fmtInt(jumlahCoreGs)} Pcs
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '3px' }}>Pcs glue spreader × pengali core</div>
                </div>
                <div style={{ background: 'var(--brand-50, #ecf7f0)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--bd-brand, #b5dfc4)' }}>
                  <div style={{ ...labelStyle, color: 'var(--tx-brand-ink, #14532d)' }}>Berat Labur</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: 'var(--tx-brand-ink, #14532d)' }}>
                    {fmtNum(beratLaburGrSft, 2)} Gr/Sft
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '3px' }}>
                    (Total Lem ÷ Jumlah Core) × 1000 ÷ {LUAS_CORE_SFT} sft
                  </div>
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>4. Hasil Packing - STBJ (1220 x 2440 mm — Pcs)</div>
              {renderGradeChips('stbj', PACKING_STBJ_GROUPS, 'packingStbj', stbjSummary, 'Grand Total STBJ')}
              <div style={{ ...summaryPillStyle, marginTop: '10px' }}>
                <div style={{ fontSize: '12px', color: 'var(--tx-mute, #6b7280)' }}>
                  Rendemen Veneer - Plywood — Grand Total STBJ ÷ Hasil Glue Spreader (otomatis)
                </div>
                <strong style={{ fontSize: '18px' }}>
                  {gsSummary.m3 > 0 ? `${fmtNum(rendVeneerPlywood, 2)}%` : '-'}
                </strong>
                <div style={{ fontSize: '11px', color: 'var(--tx-mute, #6b7280)', marginTop: '3px' }}>
                  {fmtNum(totalStbjM3, 4)} M³ ÷ {fmtNum(gsSummary.m3, 4)} M³
                </div>
              </div>
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>6. Stok Plywood (Pcs)</div>
              {renderGradeChips('stok', STOK_PLYWOOD_GROUPS, 'stokPlywood', stokPlySummary, 'Total Stok Plywood')}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>7. Hot Press (Pcs)</div>
              {renderGradeChips('hotPress', BOARD_GROUPS, 'hotPress', hotPressSummary, 'Total Hot Press', BOARD_HINT)}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>8. Sizer (Pcs)</div>
              {renderGradeChips('sizer', BOARD_GROUPS, 'sizer', sizerSummary, 'Total Sizer', BOARD_HINT)}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>9. Sander (Pcs)</div>
              {renderGradeChips('sander', BOARD_GROUPS, 'sander', sanderSummary, 'Total Sander', BOARD_HINT)}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>10. Hasil Grading Plywood (Pcs)</div>
              {renderGradeChips('grading', GRADING_PLYWOOD_GROUPS, 'gradingPlywood', gradingPlySummary, 'Total Grading Plywood')}
            </div>

            <div className="content-card" style={cardStyle}>
              <div style={sectionTitleStyle}>11. Dempul (Pcs)</div>
              {renderGradeChips('dempul', BOARD_GROUPS, 'dempul', dempulSummary, 'Total Dempul', BOARD_HINT)}
            </div>

            {REPAIR_BLISTER_GROUPS.map((grp) => {
              const isOptional = REPAIR_OPTIONAL_KEYS.includes(grp.key);
              if (isOptional && !shownRepairOpt.includes(grp.key)) {
                // Penanda tipis di posisi nomornya (No. 15 / No. 18) — tidak perlu scroll
                return (
                  <button
                    key={grp.key}
                    type="button"
                    onClick={() => handleAddRepairOpt(grp.key)}
                    title={`Tambah ${grp.no}. ${grp.name}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      width: '100%',
                      padding: '10px 12px',
                      marginBottom: '12px',
                      borderRadius: '8px',
                      border: '1px dashed var(--bd-brand, #b7e0c6)',
                      background: 'var(--bg-soft, #f6fbf8)',
                      color: 'var(--tx-brand, #178a43)',
                      fontSize: '13px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={15} />
                    Tambah {grp.no}. {grp.name}
                  </button>
                );
              }
              const rowObj = form.repairBlister[grp.key];
              const rowTotalPcs =
                parseDec(rowObj.stokAwal) +
                parseDec(rowObj.blisterGrading) +
                parseDec(rowObj.hasilRepair) +
                parseDec(rowObj.stokAkhir) +
                parseDec(rowObj.sudahRepairBelumGrade) +
                parseDec(rowObj.wipReject);
              const rowTotalM3 = calcM3(rowTotalPcs, grp.t);

              return (
                <div className="content-card" style={cardStyle} key={grp.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <div style={sectionTitleStyle}>
                      {grp.no}. {grp.name} (1220 x 2440 mm — Pcs)
                    </div>
                    {isOptional && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRepairOpt(grp.key)}
                        title={`Hapus ${grp.no}. ${grp.name} (nilai dikosongkan)`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--bd-red, #f0b7b7)',
                          background: 'var(--bg-red-soft, #fdeeee)',
                          color: 'var(--tx-red, #b42318)',
                          fontSize: '12px',
                          fontWeight: '600',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <X size={14} />
                        Hapus
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '10px' }}>
                    {[
                      ['stokAwal', 'Stok Awal'],
                      ['blisterGrading', 'Blister Grading'],
                      ['hasilRepair', 'Hasil Repair'],
                      ['stokAkhir', 'Stok Akhir'],
                      ['sudahRepairBelumGrade', 'Sudah Repair Belum Grade'],
                      ['wipReject', 'WIP Reject'],
                    ].map(([subKey, subLabel]) => (
                      <div key={subKey}>
                        <label style={labelStyle}>{subLabel}</label>
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={rowObj[subKey] ?? ''}
                          onChange={(e) => setDeepNested('repairBlister', grp.key, subKey, e.target.value)}
                          style={inputStyle}
                        />
                      </div>
                    ))}
                  </div>
                  <div style={summaryPillStyle}>
                    Total: <strong>{fmtInt(rowTotalPcs)} Pcs</strong> |{' '}
                    <strong>{fmtNum(rowTotalM3, 4)} M³</strong>
                  </div>
                </div>
              );
            })}
          </>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            marginTop: '10px',
          }}
        >
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => handleGoToStep(0, false)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '8px',
                border: '1px solid var(--bd-strong, #d1d5db)',
                background: stepIndex === 0 ? 'var(--bg-mute, #f3f4f6)' : 'var(--surface, white)',
                color: stepIndex === 0 ? 'var(--tx-faint, #9ca3af)' : 'var(--tx-ink, #1f2937)',
                cursor: stepIndex === 0 ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '600',
              }}
            >
              <ChevronLeft size={16} />
              Sebelumnya (Veneer)
            </button>

            <button
              type="button"
              disabled={stepIndex === 1}
              onClick={() => handleGoToStep(1, true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '8px',
                border: '1px solid var(--brand-600, #178a43)',
                background: stepIndex === 1 ? 'var(--bg-mute, #f3f4f6)' : 'var(--brand-50, #ecf7f0)',
                color: stepIndex === 1 ? 'var(--tx-faint, #9ca3af)' : 'var(--tx-brand, #178a43)',
                cursor: stepIndex === 1 ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '600',
              }}
            >
              Berikutnya (Plywood)
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || editLoading}
            className="primary-button"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Save size={15} />
            {submitting ? 'Menyimpan...' : 'Simpan Produksi Harian'}
          </button>
        </div>
      </form>
    </div>
  );
}