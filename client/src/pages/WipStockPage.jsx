import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import CalcInput from './CalcInput';
import DateQuick from '../components/DateQuick';

import { confirmDialog } from '../lib/confirm';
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

const WIP_TABS = [
  { id: 'fb', label: 'WIP F/B (Akhir Hari)', short: 'F/B' },
  { id: 'core', label: 'WIP CORE (Akhir Hari)', short: 'Core' },
  { id: 'plywood', label: 'WIP PLYWOOD (Assembly - Finishing)', short: 'Plywood' },
];

function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const normalized = String(val).replace(',', '.');
  const num = Number(normalized);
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

function fmtNum(val, decimals = 4) {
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

// Stok WIP diinput 1x per hari (stok akhir hari, TANPA shift) -> satu draft per tanggal
// (mencakup F/B, Core, dan Plywood sekaligus).
// Draft lama berformat `ssmerp_draft_wip_<tanggal>_<SHIFT A|B>` tetap terbaca lewat banner "Lanjutkan".
const DRAFT_PREFIX = 'ssmerp_draft_wip_';
function getDraftKey(tanggal) {
  return `${DRAFT_PREFIX}${tanggal || 'no-date'}`;
}

// Halaman selalu dibuka dengan tanggal hari ini. Draft yang dimuat otomatis hanya milik tanggal itu;
// draft tanggal lain ditawarkan lewat banner "Lanjutkan / Buang" (lihat otherDrafts).
function readInitialDraft(base) {
  try {
    const raw = localStorage.getItem(getDraftKey(base.tanggal));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.form && formHasData({ fb: {}, core: {}, plywood: {}, ...parsed.form })) return parsed;
    }
  } catch {
    // abaikan draft rusak
  }
  return null;
}

// Tanggal default = hari ini (tanggal lokal perangkat, bukan UTC). Operator tinggal ganti kalau input H+1.
function defaultTanggal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formHasData(form) {
  return ['fb', 'core', 'plywood'].some((tab) =>
    Object.values(form[tab] || {}).some(
      (e) => parseDec(e.pcs) > 0 || parseDec(e.m3) > 0 || String(e.keterangan || '').trim() !== ''
    )
  );
}

// ---------------------------------------------------------------------------
// Definisi section (key field sama persis dengan versi sebelumnya)
// ---------------------------------------------------------------------------
const row = (key, label, t, l = 2440, w = 1220) => ({ key, label, t, w, l });
const manualRow = (key, label) => ({ key, label, manualM3: true });
const three = (prefix) => [
  row(`${prefix}_040`, '0.40 mm', 0.4),
  row(`${prefix}_050`, '0.50 mm', 0.5),
  row(`${prefix}_060`, '0.60 mm', 0.6),
];
const four = (prefix) => [
  row(`${prefix}25`, '2.5 mm', 2.5),
  row(`${prefix}27`, '2.7 mm', 2.7),
  row(`${prefix}36`, '3.6 mm', 3.6),
  row(`${prefix}46`, '4.6 mm', 4.6),
];

const FB_SECTIONS = [
  {
    no: '1',
    title: 'WIP Log',
    rows: [
      manualRow('belum_barker', 'Belum barker'),
      manualRow('sdh_barker_blm_kupas', 'Sdh barker blm kupas'),
      manualRow('afkir_log', 'Afkir'),
    ],
  },
  { no: '2', title: 'WIP FB Basah (1220 x 2440)', rows: three('basah') },
  {
    no: '3',
    title: 'Back belum Repair (1220 x 2440)',
    rows: [...three('back_blm_rpr'), row('back_blm_rpr_060_pendekan', '0.60 mm pendekan (1220 x 1220)', 0.6, 1220)],
  },
  { no: '4', title: 'FB Belum Setting (1220 x 2440)', rows: three('fb_blm_setting') },
];

// Ukuran 1220 x 1220 (4x4) vs 1220 x 2440 (4x8), versi biasa vs mc.
// `rows` = langsung bisa diinput (default); `optRows` = jarang dipakai -> lewat tombol (+) / (x).
const CORE_SECTIONS = [
  {
    no: '1',
    title: 'WIP Core Basah (DDPN IN MESIN PREES CORE)',
    rows: [
      row('basah_18_4x8', '1.8 mm (1220 x 2440)', 1.8),
      row('basah_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220),
    ],
    optRows: [
      row('basah_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220),
      row('basah_27_4x8', '2.7 mm (1220 x 2440)', 2.7),
    ],
  },
  {
    no: '2',
    title: 'WIP Core Kering belum CB',
    rows: [
      row('kering_blm_cb_18_4x8', '1.8 mm (1220 x 2440)', 1.8),
      row('kering_blm_cb_18_mc_4x8', '1.8 mm mc (1220 x 2440)', 1.8),
      row('kering_blm_cb_27', '2.7 mm (1220 x 1220)', 2.7, 1220),
      row('kering_blm_cb_27_mc', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
    optRows: [
      row('kering_blm_cb_18', '1.8 mm (1220 x 1220)', 1.8, 1220),
      row('kering_blm_cb_18_mc', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_blm_cb_27_4x8', '2.7 mm (1220 x 2440)', 2.7),
      row('kering_blm_cb_27_mc_4x8', '2.7 mm mc (1220 x 2440)', 2.7),
    ],
  },
  {
    no: '3',
    title: 'WIP Core Kering sudah CB, blm repair (1220 x 2440)',
    rows: [
      row('kering_sdh_cb_18', '1.8 mm (1220 x 2440)', 1.8),
      row('kering_sdh_cb_27', '2.7 mm (1220 x 2440)', 2.7),
    ],
    optRows: [
      row('kering_sdh_cb_18_mc', '1.8 mm mc (1220 x 2440)', 1.8),
      row('kering_sdh_cb_27_mc', '2.7 mm mc (1220 x 2440)', 2.7),
      row('kering_sdh_cb_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_cb_18_mc_4x4', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_cb_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220),
      row('kering_sdh_cb_27_mc_4x4', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
  },
  {
    no: '4',
    title: 'WIP Core kering sudah repair, belum STD/ STBJ (1220 x 2440)',
    rows: [
      row('kering_sdh_rpr_18', '1.8 mm (1220 x 2440)', 1.8),
      row('kering_sdh_rpr_27', '2.7 mm (1220 x 2440)', 2.7),
    ],
    optRows: [
      row('kering_sdh_rpr_18_mc', '1.8 mm mc (1220 x 2440)', 1.8),
      row('kering_sdh_rpr_27_mc', '2.7 mm mc (1220 x 2440)', 2.7),
      row('kering_sdh_rpr_18_4x4', '1.8 mm (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_rpr_18_mc_4x4', '1.8 mm mc (1220 x 1220)', 1.8, 1220),
      row('kering_sdh_rpr_27_4x4', '2.7 mm (1220 x 1220)', 2.7, 1220),
      row('kering_sdh_rpr_27_mc_4x4', '2.7 mm mc (1220 x 1220)', 2.7, 1220),
    ],
  },
];

// Baris tanpa M³ (Excel hanya mencatat Pcs, mis. WIP 2 Plywood)
const pcsRow = (key, label) => ({ key, label, pcsOnly: true });

// Section ketebalan (No. 4 s/d 11): 4 ketebalan Reguler selalu tampil, Kruing 2.5 mm tampil di ujung Reguler
// (Kruing lainnya lewat tombol expand), Mahoni lewat tombol (+) / (x).
const SIZES = [
  ['25', '2.5 mm', 2.5],
  ['27', '2.7 mm', 2.7],
  ['36', '3.6 mm', 3.6],
  ['46', '4.6 mm', 4.6],
];
const thicknessRows = (prefix) => ({
  hasVariants: true,
  rows: SIZES.map(([c, l, t]) => row(`${prefix}${c}`, l, t)), // Reguler (key lama tidak berubah)
  kruRows: SIZES.map(([c, l, t]) => row(`${prefix}kru_${c}`, `${l} Kruing`, t)),
  mhnRows: SIZES.map(([c, l, t]) => row(`${prefix}mhn_${c}`, `${l} Mahoni`, t)),
});
const thicknessSection = (no, title, prefix) => ({ no, title, ...thicknessRows(prefix) });

// Urutan & nama mengikuti sheet "WIP PLYWOOD" di Excel (template terbaru); No. 2 = WIP 2 Plywood (hanya Pcs).
const PLYWOOD_WIP_SECTIONS = [
  { no: '1', title: 'WIP FB diinput GS belum pakai (Sdh PB) (1220 x 2440)', rows: three('wip_fb_gs') },
  {
    no: '2',
    title: 'WIP 2 Plywood',
    pcsOnly: true,
    rows: [
      pcsRow('ply2_back', 'Back'),
      pcsRow('ply2_long_core', 'Long core'),
      pcsRow('ply2_kruing', 'Kruing'),
    ],
  },
  {
    no: '3',
    title: 'WIP Core diinput GS belum pakai (Sdh PB) (1220 x 2440)',
    rows: [
      // 1.8 mm tetap 1220 x 2440 (angka 1.22 x 1.22 di Excel ternyata salah ketik)
      row('wip_core_gs_18', '1.8 mm', 1.8),
      row('wip_core_gs_27', '2.7 mm', 2.7),
    ],
  },
  thicknessSection('4', 'WIP Plywood di input - Output Coldpress (1220 x 2440)', 'cp_'),
  thicknessSection('5', 'WIP Plywood di input - Output Hot Press (1220 x 2440)', 'hp_'),
  thicknessSection('6', 'WIP Plywood di input - Output Sizer (1220 x 2440)', 'sizer_'),
  thicknessSection('7', 'WIP Plywood di input - Output Sander (1220 x 2440)', 'sander_'),
  thicknessSection('8', 'WIP Plywood di area grading (blm grade, blm std) (1220 x 2440)', 'grading_'),
  thicknessSection('9', 'WIP Plywood di area repair plywood (blakang grading) (1220 x 2440)', 'rpr_belakang_'),
  thicknessSection('10', 'WIP Plywood di area repair plywood (depan pintu masuk) (1220 x 2440)', 'rpr_depan_'),
  thicknessSection('11', 'WIP Plywood sudah STD, belum diserahkan (1220 x 2440)', 'std_blm_serah_'),
];

// Section lama (sebelum disamakan dengan Excel). Tidak lagi dipakai untuk input baru; hanya DITAMPILKAN
// bila record lama (edit) masih berisi angka, supaya data tersimpan tidak hilang tersembunyi.
const LEGACY_PLYWOOD_SECTIONS = [
  { no: 'Lama', title: '(Data lama) WIP Plywood di area dekat rotary (1220 x 2440)', rows: four('rotary_area_') },
  {
    no: 'Lama',
    title: '(Data lama) WIP Plywood di area sander exp (1220 x 2440)',
    rows: [
      row('sander_exp_25_kru_afkir', '2.5 mm KRU (Afkir)', 2.5),
      row('sander_exp_25_kru_rpr', '2.5 mm KRU (Sudah repair)', 2.5),
      row('sander_exp_27_reject', '2.7 mm (Reject)', 2.7),
      row('sander_exp_36_reject', '3.6 mm (Reject)', 3.6),
      row('sander_exp_46_reject', '4.6 mm (Reject)', 4.6),
    ],
  },
  {
    no: 'Lama',
    title: '(Data lama) WIP Plywood sudah STD — 2.5 mm (reject sudah repair area sander exp)',
    rows: [row('std_blm_serah_25_rpr', '2.5 mm (reject sudah repair area sander exp)', 2.5)],
  },
];

// Semua baris sebuah section (Reguler + Kruing + Mahoni bila ada)
const allRowsOf = (sec) => [...sec.rows, ...(sec.kruRows || []), ...(sec.mhnRows || []), ...(sec.optRows || [])];

function buildSectionRows(sections) {
  const obj = {};
  sections.forEach((sec) => {
    allRowsOf(sec).forEach((r) => {
      obj[r.key] = {
        pcs: '',
        m3: '',
        keterangan: '',
      };
    });
  });
  return obj;
}

function createInitialWipState() {
  return {
    tanggal: defaultTanggal(),
    catatan: '',
    fb: buildSectionRows(FB_SECTIONS),
    core: buildSectionRows(CORE_SECTIONS),
    plywood: buildSectionRows([...PLYWOOD_WIP_SECTIONS, ...LEGACY_PLYWOOD_SECTIONS]),
  };
}

// Style halaman ini ditanam di komponen supaya cukup mengganti 1 file (tidak bergantung pada App.css).
const WIP_CSS = `
/* ==========================================================================
   WIP STOCK PAGE — responsif (PC / tablet / HP)
   ========================================================================== */
.wip-scroll {
  max-height: calc(100vh - var(--page-chrome, 145px));
  overflow-y: auto;
  padding-right: 8px;
  padding-bottom: 28px;
}

.wip-input {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid #d3dcd6;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  background: white;
}

/* Desktop: baris tabel 4 kolom */
.wip-scrollx { overflow-x: auto; }
.wip-inner { min-width: 560px; }
.wip-head,
.wip-row {
  display: grid;
  grid-template-columns: minmax(150px, 1.4fr) minmax(100px, 0.9fr) minmax(120px, 1fr) minmax(150px, 1.3fr);
  gap: 10px;
}
.wip-head { padding: 0 8px 4px; }
.wip-rows { display: flex; flex-direction: column; gap: 6px; }
.wip-row {
  align-items: center;
  background: #fafafa;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid #e5e7eb;
}
.wip-row.is-filled { background: #f0fdf4; border-color: #bbf7d0; }
.wip-item { font-size: 13px; font-weight: 600; color: #1f2937; }
.wip-m3 {
  padding: 7px 9px;
  background: #f3f4f6;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #111827;
}
.wip-cell::before { display: none; }

.wip-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.wip-tabs { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.wip-tab-short { display: none; }
.wip-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.wip-bottom-nav { display: flex; gap: 10px; flex-wrap: wrap; }

/* Tablet */
@media (max-width: 900px) {
  .wip-scroll { max-height: none; overflow: visible; padding-right: 0; padding-bottom: 20px; }
  .dashboard-content { padding: 22px; }
}

/* HP */
@media (max-width: 700px) {
  .dashboard-content { padding: 14px; }
  .welcome-section h1 { font-size: 20px; margin-bottom: 6px; }
  .welcome-section p { font-size: 13px; }
  .welcome-section { margin-bottom: 18px; }

  /* ukuran 16px mencegah iPhone zoom otomatis saat mengetik */
  .wip-input { font-size: 16px; padding: 10px 12px; min-height: 44px; }


  /* tombol header: penuh lebar, mudah ditekan */
  .wip-actions { width: 100%; }
  .wip-actions > * { flex: 1 1 140px; justify-content: center; min-height: 44px; }
  .wip-actions > span { min-height: 0; }

  /* tab: 3 tombol sebaris dengan label pendek */
  .wip-tabs { flex-wrap: nowrap; gap: 6px; }
  .wip-tab { flex: 1; justify-content: center; padding: 10px 6px !important; min-height: 44px; }
  .wip-tab-full { display: none; }
  .wip-tab-short { display: inline; }
  .wip-page-count { display: none; }

  /* baris input -> kartu bertumpuk, tanpa geser kiri-kanan */
  .wip-scrollx { overflow: visible; }
  .wip-inner { min-width: 0; }
  .wip-head { display: none; }
  .wip-row {
    grid-template-columns: 1fr 1fr;
    gap: 8px 10px;
    padding: 10px;
  }
  .wip-item { grid-column: 1 / -1; font-size: 14px; }
  .wip-cell-ket { grid-column: 1 / -1; }
  .wip-cell::before {
    display: block;
    content: attr(data-label);
    font-size: 11px;
    font-weight: 700;
    color: #6b7280;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    margin-bottom: 3px;
  }
  .wip-m3 { padding: 10px 12px; min-height: 44px; display: flex; align-items: center; font-size: 15px; }

  /* tombol navigasi & simpan menempel di bawah layar */
  .wip-bottom {
    position: sticky;
    bottom: 0;
    z-index: 15;
    background: white;
    padding: 10px;
    margin: 10px -14px -14px;
    border-top: 1px solid #e5e7eb;
    box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.06);
  }
  .wip-bottom-nav { width: 100%; }
  .wip-bottom-nav > button { flex: 1; justify-content: center; min-height: 44px; }
  .wip-bottom > button[type="submit"] { width: 100%; justify-content: center; min-height: 46px; font-size: 15px; }
}
`;

export default function WipStockPage() {
  const navigate = useNavigate();
  const scrollContainerRef = useRef(null);
  const pendingScrollRef = useRef('top'); // 'top' | 'bottom' | null
  // Mode edit dibawa di URL (?edit=ID) supaya aman saat pindah halaman / refresh
  const [searchParams, setSearchParams] = useSearchParams();
  const editParam = Number(searchParams.get('edit')) || null;
  const prevEditParamRef = useRef(editParam);

  const [activeTab, setActiveTab] = useState('fb');

  const [form, setForm] = useState(() => {
    const base = createInitialWipState();

    // Mode edit: data dimuat dari server di effect di bawah, jangan pakai draft
    if (editParam) return base;

    const parsed = readInitialDraft(base);
    if (parsed?.form) return { ...base, ...parsed.form };
    return base;
  });

  const [lastAutoSave, setLastAutoSave] = useState(() => readInitialDraft(createInitialWipState())?.savedAt || null);

  const [availableDraft, setAvailableDraft] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [editId, setEditId] = useState(editParam);
  const [editLoading, setEditLoading] = useState(!!editParam);
  const [statusMsg, setStatusMsg] = useState(null);
  // Record tersimpan di server untuk tanggal yang dipilih (versi terbaru) — supaya simpan tidak menimpa tab lain
  const [existing, setExisting] = useState(null);

  // Snapshot form hasil muat dari server (mode edit) -> pembanding untuk mendeteksi perubahan belum disimpan.
  const baselineRef = useRef(null);
  const [reloadTick, setReloadTick] = useState(0);
  // Kruing (expand) & Mahoni (+ / x) di section ketebalan Plywood. Baris yang sudah berisi data selalu tampil.
  const [kruOpen, setKruOpen] = useState({}); // { [secNo]: true }
  const [mhnShown, setMhnShown] = useState({}); // { [rowKey]: true }
  const [mhnPicker, setMhnPicker] = useState({}); // { [secNo]: true } -> pilihan ketebalan Mahoni terbuka
  const prevDraftKeyRef = useRef(null);
  const formJson = useMemo(() => (editId ? JSON.stringify(form) : ''), [form, editId]);
  const isDirty = !!editId && !editLoading && baselineRef.current !== null && baselineRef.current !== formJson;
  // Peringatan keluar halaman: mode edit (ada perubahan) ATAU input baru yang sudah terisi tapi belum disimpan
  useRegisterUnsaved(isDirty || (!editId && !editLoading && formHasData(form)));

  const tabIndex = WIP_TABS.findIndex((t) => t.id === activeTab);

  // Pindah tab + tentukan posisi scroll ('top' atau 'bottom')
  const goToTab = (tabId, where = 'top') => {
    pendingScrollRef.current = where;
    setActiveTab(tabId);
    // Jika tab yang sama, effect di bawah tidak jalan -> scroll langsung
    if (tabId === activeTab) scrollNow(where);
  };

  const scrollNow = (where) => {
    const el = scrollContainerRef.current;
    // Desktop: kontainer form punya scroll sendiri. HP/tablet kecil: halaman yang scroll (window).
    if (el && el.scrollHeight > el.clientHeight + 1) {
      el.scrollTo({ top: where === 'bottom' ? el.scrollHeight : 0, behavior: 'smooth' });
      return;
    }
    window.scrollTo({
      top: where === 'bottom' ? document.documentElement.scrollHeight : 0,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    const where = pendingScrollRef.current;
    if (!where) return undefined;
    pendingScrollRef.current = null;
    // tunggu render tab baru selesai agar scrollHeight benar
    const id = requestAnimationFrame(() => scrollNow(where));
    return () => cancelAnimationFrame(id);
  }, [activeTab]);

  // Mode edit: muat record dari server berdasarkan ?edit=ID
  useEffect(() => {
    const prev = prevEditParamRef.current;
    prevEditParamRef.current = editParam;

    if (!editParam) {
      setEditId(null);
      setEditLoading(false);
      if (prev) setForm(createInitialWipState()); // keluar dari mode edit lewat menu -> form kosong lagi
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
        const res = await fetch(`${API_BASE}/api/wip/${editParam}`, {
          headers: savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {},
        });
        if (!res.ok) throw new Error('fail');
        const data = await res.json();
        if (!active) return;
        const rec = data.record;
        const base = createInitialWipState();
        const loaded = {
          ...base,
          tanggal: rec.tanggal || base.tanggal,
          catatan: rec.catatan || '',
          fb: { ...base.fb, ...(rec.wip_data?.fb || {}) },
          core: { ...base.core, ...(rec.wip_data?.core || {}) },
          plywood: { ...base.plywood, ...(rec.wip_data?.plywood || {}) },
        };
        baselineRef.current = JSON.stringify(loaded);
        // Ada perubahan edit yang belum sempat disimpan (pindah halaman / refresh)? Pulihkan.
        const draft = readEditDraft('wip', editParam);
        const restored = draft?.form
          ? {
              ...base,
              ...draft.form,
              tanggal: loaded.tanggal,
              fb: { ...base.fb, ...(draft.form.fb || {}) },
              core: { ...base.core, ...(draft.form.core || {}) },
              plywood: { ...base.plywood, ...(draft.form.plywood || {}) },
            }
          : null;
        setForm(restored || loaded);
        if (restored && JSON.stringify(restored) !== baselineRef.current) {
          if (draft.activeTab) setActiveTab(draft.activeTab);
          setStatusMsg({
            type: 'success',
            text: `Perubahan edit yang belum disimpan (tersimpan otomatis pukul ${draft.savedAt || '-'}) sudah dipulihkan. Tekan Simpan untuk menyimpan ke server, atau "Buang perubahan" untuk kembali ke data tersimpan.`,
          });
        } else if (draft) {
          removeEditDraft('wip', editParam);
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
    if (isDirty) writeEditDraft('wip', editId, { form, activeTab });
    else removeEditDraft('wip', editId);
  }, [form, activeTab, editId, editLoading, isDirty]);

  useEffect(() => {
    if (editId) {
      setAvailableDraft(null);
      return;
    }
    const key = getDraftKey(form.tanggal);
    const raw = localStorage.getItem(key);
    if (!raw) {
      setAvailableDraft(null);
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.form && JSON.stringify(parsed.form) !== JSON.stringify(form)) {
        setAvailableDraft(parsed);
      } else {
        setAvailableDraft(null);
      }
    } catch {
      setAvailableDraft(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.tanggal, editId]);

  useEffect(() => {
    // Saat mode edit, data sumbernya ada di server -> jangan timpa draft
    if (editId || editLoading) return;
    const key = getDraftKey(form.tanggal);
    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    // Tanggal diganti saat form berisi data -> isian pindah ke key baru, hapus draft key lama
    // supaya tidak ada draft "hantu" di tanggal sebelumnya.
    const prevKey = prevDraftKeyRef.current;
    prevDraftKeyRef.current = key;
    if (prevKey && prevKey !== key && formHasData(form)) clearNewDraft(prevKey);

    if (!formHasData(form)) {
      clearNewDraft(key);
      return;
    }
    saveNewDraft(key, { form, savedAt: nowTime });
    setLastAutoSave(nowTime);
  }, [form, editId, editLoading]);

  // Draft input baru milik tanggal LAIN (atau draft format lama per-shift) yang belum disimpan. Ditawarkan hanya saat form kosong,
  // supaya ada jalan kembali ke input yang tertunda sekaligus cara membuangnya (tanda kuning tidak nyangkut).
  const draftTick = useDraftTick();
  const formIsEmpty = !formHasData(form);
  const otherDrafts = useMemo(() => {
    if (editId || editLoading || !formIsEmpty) return [];
    const cur = getDraftKey(form.tanggal);
    return listDrafts(DRAFT_PREFIX).filter((d) => d.key !== cur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftTick, formIsEmpty, editId, editLoading, form.tanggal]);

  const handleResumeDraft = (d) => {
    const base = createInitialWipState();
    const { shift: _legacyShift, ...df } = d.parsed.form; // draft lama punya field shift -> dibuang
    setForm({
      ...base,
      ...df,
      fb: { ...base.fb, ...(df.fb || {}) },
      core: { ...base.core, ...(df.core || {}) },
      plywood: { ...base.plywood, ...(df.plywood || {}) },
    });
    // Draft format lama (key per-shift) dipindah ke key baru per-tanggal supaya tidak jadi draft "hantu"
    if (d.key !== getDraftKey(df.tanggal)) clearNewDraft(d.key);
    setLastAutoSave(d.parsed.savedAt || null);
    setStatusMsg({
      type: 'success',
      text: `Draft ${df.tanggal} dilanjutkan. Tekan Simpan kalau sudah selesai.`,
    });
  };

  const handleDiscardDraft = async (d) => {
    if (!(await confirmDialog({ title: 'Buang draft?', message: `Draft Stok WIP ${d.parsed.form.tanggal} yang belum disimpan akan dihapus dari browser ini.`, confirmText: 'Buang draft', danger: true }))) return;
    clearNewDraft(d.key);
  };


  // Cek apakah sudah ada data WIP tersimpan untuk tanggal ini.
  // Kalau form masih kosong -> langsung dimuat (mode edit) agar tab lain tidak hilang.
  useEffect(() => {
    if (editId || editLoading || !form.tanggal) {
      setExisting(null);
      return undefined;
    }
    let active = true;
    (async () => {
      try {
        const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
        const qs = new URLSearchParams({ type: 'wip', from: form.tanggal, to: form.tanggal });
        const res = await fetch(`${API_BASE}/api/laporan?${qs.toString()}`, {
          headers: savedUser?.token ? { Authorization: `Bearer ${savedUser.token}` } : {},
        });
        if (!res.ok) throw new Error('fail');
        const data = await res.json();
        if (!active) return;
        const latest = (data.records || []).find((r) => r.isLatest);
        setExisting(latest ? { id: latest.id, tanggal: latest.tanggal } : null);
      } catch {
        if (active) setExisting(null);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.tanggal, editId, editLoading]);

  // (Auto-redirect ke mode edit dihapus: sebelumnya halaman selalu terlempar ke ?edit=ID
  //  kalau data tanggal itu sudah ada. Sekarang edit hanya lewat tombol / halaman Laporan.)

  const handleRestoreDraft = () => {
    if (!availableDraft?.form) return;
    setForm((prev) => ({
      ...prev,
      ...availableDraft.form,
      fb: { ...prev.fb, ...(availableDraft.form.fb || {}) },
      core: { ...prev.core, ...(availableDraft.form.core || {}) },
      plywood: { ...prev.plywood, ...(availableDraft.form.plywood || {}) },
    }));
    setLastAutoSave(availableDraft.savedAt || lastAutoSave);
    setAvailableDraft(null);
    setStatusMsg({
      type: 'success',
      text: `Draft WIP (${form.tanggal}) berhasil dipulihkan.`,
    });
  };

  const setRowField = (tabKey, rowKey, field, value) => {
    setForm((prev) => ({
      ...prev,
      [tabKey]: {
        ...prev[tabKey],
        [rowKey]: {
          ...prev[tabKey][rowKey],
          [field]: value,
        },
      },
    }));
  };

  const getRowEffectiveM3 = (tabKey, rowDef) => {
    const entry = form[tabKey][rowDef.key] || {};
    if (rowDef.manualM3) {
      return parseDec(entry.m3);
    }
    return calcSheetM3(entry.pcs, rowDef.t, rowDef.w, rowDef.l);
  };

  const summarizeSections = (tabKey, sections, source = form) => {
    let totalPcs = 0;
    let totalM3 = 0;
    sections.forEach((sec) => {
      allRowsOf(sec).forEach((r) => {
        const entry = source[tabKey][r.key] || {};
        totalPcs += parseDec(entry.pcs);
        totalM3 += r.manualM3
          ? parseDec(entry.m3)
          : calcSheetM3(entry.pcs, r.t, r.w, r.l);
      });
    });
    return { totalPcs, totalM3 };
  };

  const fbSummary = summarizeSections('fb', FB_SECTIONS);
  const coreSummary = summarizeSections('core', CORE_SECTIONS);
  const plywoodSummary = summarizeSections('plywood', [...PLYWOOD_WIP_SECTIONS, ...LEGACY_PLYWOOD_SECTIONS]);
  const tabSummary = { fb: fbSummary, core: coreSummary, plywood: plywoodSummary };

  const handleReset = () => {
    const fresh = createInitialWipState();
    const tabLabel = WIP_TABS.find((t) => t.id === activeTab)?.label || activeTab;
    const next = { ...form, [activeTab]: fresh[activeTab] };
    // Kalau setelah tab ini dikosongkan semua tab kosong -> kembali ke kondisi awal (tanggal hari ini)
    setForm(formHasData(next) ? next : fresh);
    if (activeTab === 'plywood') {
      setKruOpen({});
      setMhnShown({});
      setMhnPicker({});
    }
    setAvailableDraft(null);
    setStatusMsg({ type: 'success', text: `Tab ${tabLabel} dikosongkan.` });
  };

  // Kosongkan SEMUA tab (F/B, Core, Plywood) + hapus draft + kembali ke tanggal hari ini
  const handleResetAll = async () => {
    if (formHasData(form) && !(await confirmDialog({ title: 'Reset semua tab?', message: 'Semua tab (F/B, Core, Plywood) dikosongkan dan tanggal kembali ke hari ini.', confirmText: 'Reset', danger: true }))) return;
    clearNewDraft(getDraftKey(form.tanggal));
    setForm(createInitialWipState());
    setKruOpen({});
    setMhnShown({});
    setMhnPicker({});
    setAvailableDraft(null);
    setActiveTab('fb');
    setStatusMsg({ type: 'success', text: 'Semua tab dikosongkan.' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);

    // Sudah ada data tersimpan untuk tanggal ini (dan bukan mode edit)?
    // -> gabungkan: baris yang diisi sekarang menimpa, baris kosong mempertahankan data lama.
    let mergedForm = form;
    let targetId = editId || undefined;
    if (!editId && existing) {
      try {
        const savedUser0 = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
        const r0 = await fetch(`${API_BASE}/api/wip/${existing.id}`, {
          headers: savedUser0?.token ? { Authorization: `Bearer ${savedUser0.token}` } : {},
        });
        if (!r0.ok) throw new Error('fail');
        const old = (await r0.json()).record;
        const mergeTab = (tab) => {
          const out = { ...(old.wip_data?.[tab] || {}), ...form[tab] };
          Object.keys(form[tab]).forEach((k) => {
            const e = form[tab][k];
            const has = parseDec(e.pcs) > 0 || parseDec(e.m3) > 0 || String(e.keterangan || '').trim() !== '';
            if (!has && old.wip_data?.[tab]?.[k]) out[k] = old.wip_data[tab][k];
          });
          return out;
        };
        mergedForm = {
          ...form,
          catatan: form.catatan || old.catatan || '',
          fb: mergeTab('fb'),
          core: mergeTab('core'),
          plywood: mergeTab('plywood'),
        };
        targetId = existing.id;
      } catch {
        setSubmitting(false);
        setStatusMsg({
          type: 'error',
          text: 'Data WIP untuk tanggal ini sudah ada tetapi gagal dimuat untuk digabung. Simpan dibatalkan agar data lama tidak tertimpa — coba lagi.',
        });
        scrollNow('top');
        return;
      }
    }

    const mFb = summarizeSections('fb', FB_SECTIONS, mergedForm);
    const mCore = summarizeSections('core', CORE_SECTIONS, mergedForm);
    const mPly = summarizeSections('plywood', [...PLYWOOD_WIP_SECTIONS, ...LEGACY_PLYWOOD_SECTIONS], mergedForm);

    const payload = {
      recordId: targetId,
      tanggal: mergedForm.tanggal,
      catatan: mergedForm.catatan,
      activeTab,
      data: {
        fb: mergedForm.fb,
        core: mergedForm.core,
        plywood: mergedForm.plywood,
      },
      summary: {
        fb: mFb,
        core: mCore,
        plywood: mPly,
        totalPcs: mFb.totalPcs + mCore.totalPcs + mPly.totalPcs,
        totalM3: mFb.totalM3 + mCore.totalM3 + mPly.totalM3,
      },
    };

    try {
      const savedUser = JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
      const res = await fetch(`${API_BASE}/api/wip`, {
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
          text: data.message || `Gagal menyimpan Stok WIP (HTTP ${res.status}).`,
        });
      } else {
        // hapus draft semua tab (F/B, Core, Plywood) untuk tanggal ini
        clearNewDraft(getDraftKey(form.tanggal));
        if (editId) removeEditDraft('wip', editId);
        if (data.record?.id) removeEditDraft('wip', data.record.id);
        baselineRef.current = formJson; // tidak lagi dianggap belum disimpan
        navigate('/laporan', {
          state: {
            saved: {
              type: 'wip',
              id: data.record?.id,
              tanggal: form.tanggal,
              message: `Stok WIP Akhir Hari (${form.tanggal}) berhasil ${targetId ? 'diperbarui' : 'disimpan sebagai data baru'}.`,
            },
          },
        });
        return;
      }
    } catch {
      const drafts = JSON.parse(localStorage.getItem('ssmerp_wip_drafts') || '[]');
      drafts.unshift({ id: Date.now(), ...payload });
      localStorage.setItem('ssmerp_wip_drafts', JSON.stringify(drafts.slice(0, 20)));
      setStatusMsg({
        type: 'error',
        text: 'Backend /api/wip belum aktif — draft Stok WIP tetap tersimpan aman di browser (localStorage).',
      });
    } finally {
      setSubmitting(false);
      // Pesan hasil simpan ada di atas halaman -> kembali ke atas agar langsung terlihat
      scrollNow('top');
    }
  };

  const cardStyle = { marginBottom: '18px' };
  const sectionTitleStyle = {
    fontSize: '15px',
    fontWeight: '700',
    marginBottom: '14px',
    paddingBottom: '10px',
    borderBottom: '1px solid #edf1ee',
    color: '#11251b',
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
    color: '#374151',
  };

  const headCell = {
    fontSize: '11px',
    fontWeight: '700',
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  };

  // Satu baris input (Item | Pcs | M³ | Keterangan). `onRemove` -> tombol (x) di baris Mahoni.
  const renderWipRow = (tabKey, r, onRemove, pcsOnlySec) => {
    const entry = form[tabKey][r.key] || { pcs: '', m3: '', keterangan: '' };
    const computedM3 = getRowEffectiveM3(tabKey, r);
    const filled = parseDec(entry.pcs) > 0 || parseDec(entry.m3) > 0;

    return (
      <div
        key={r.key}
        className={`wip-row${filled ? ' is-filled' : ''}`}
        style={pcsOnlySec ? { gridTemplateColumns: 'minmax(150px, 1.4fr) minmax(100px, 0.9fr)', maxWidth: '420px' } : undefined}
      >
        <div className="wip-item" style={onRemove ? { display: 'flex', alignItems: 'center', gap: '8px' } : undefined}>
          <span style={{ flex: 1 }}>{r.label}</span>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Hapus baris ini (isinya dikosongkan)"
              aria-label={`Hapus ${r.label}`}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '6px',
                border: '1px solid #f0b7b7',
                background: '#fdeeee',
                color: '#b42318',
                cursor: 'pointer',
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </div>

        <div className="wip-cell" data-label="Batang / Pcs">
          <CalcInput
            aria-label={`${r.label} — Pcs`}
            value={entry.pcs}
            onValue={(v) => setRowField(tabKey, r.key, 'pcs', v)}
            className="wip-input"
          />
        </div>

        {!pcsOnlySec && (
          <>
        <div className="wip-cell" data-label="M³">
          {r.manualM3 ? (
            <CalcInput
              placeholder="M³ (input)"
              aria-label={`${r.label} — M³`}
              value={entry.m3}
              onValue={(v) => setRowField(tabKey, r.key, 'm3', v)}
              className="wip-input"
            />
          ) : r.pcsOnly ? (
            <div className="wip-m3" style={{ color: '#9ca3af' }}>—</div>
          ) : (
            <div className="wip-m3">{fmtNum(computedM3, 4)}</div>
          )}
        </div>

        <div className="wip-cell wip-cell-ket" data-label="Keterangan">
          <input
            type="text"
            aria-label={`${r.label} — Keterangan`}
            value={entry.keterangan}
            onChange={(e) => setRowField(tabKey, r.key, 'keterangan', e.target.value)}
            placeholder="Opsional"
            className="wip-input"
          />
        </div>
          </>
        )}
      </div>
    );
  };

  const rowHasData = (tabKey, r) => {
    const e = form[tabKey][r.key] || {};
    return parseDec(e.pcs) > 0 || parseDec(e.m3) > 0 || String(e.keterangan || '').trim() !== '';
  };

  const smallBtn = (tone) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '5px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
    border: tone === 'red' ? '1px solid #f0b7b7' : tone === 'gray' ? '1px solid #d1d5db' : '1px solid #b7e0c6',
    background: tone === 'red' ? '#fdeeee' : tone === 'gray' ? '#f9fafb' : '#ecf7f0',
    color: tone === 'red' ? '#b42318' : tone === 'gray' ? '#374151' : '#178a43',
  });

  const renderWipSections = (tabKey, sections) =>
    sections.map((sec) => {
      const secKey = `${sec.no}-${sec.title}`;
      const secRows = allRowsOf(sec);
      const secPcs = secRows.reduce((s, r) => s + parseDec(form[tabKey][r.key]?.pcs), 0);
      const secM3 = secRows.reduce((s, r) => s + getRowEffectiveM3(tabKey, r), 0);

      // --- Kruing: 2.5 mm tampil di ujung Reguler, ukuran lain lewat expand ---
      const kruMain = sec.kruRows ? sec.kruRows.slice(0, 1) : [];
      const kruMore = sec.kruRows ? sec.kruRows.slice(1) : [];
      const kruMoreHasData = kruMore.some((r) => rowHasData(tabKey, r));
      const kruExpanded = !!kruOpen[secKey] || kruMoreHasData;

      // --- Mahoni: tampil bila sudah ditambah (+) atau sudah berisi data ---
      // (sec.optRows = ukuran jarang dipakai di section Core, mekanisme sama: (+) / (x))
      const optList = sec.mhnRows || sec.optRows || [];
      const mhnVisible = optList.filter((r) => mhnShown[r.key] || rowHasData(tabKey, r));
      const mhnAvailable = optList.filter((r) => !mhnVisible.includes(r));

      const removeMhn = (r) => {
        setMhnShown((prev) => ({ ...prev, [r.key]: false }));
        setForm((prev) => ({
          ...prev,
          [tabKey]: { ...prev[tabKey], [r.key]: { pcs: '', m3: '', keterangan: '' } },
        }));
      };

      return (
        <div key={secKey} className="content-card" style={{ ...cardStyle, padding: '14px 16px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '10px',
              paddingBottom: '8px',
              borderBottom: '1px solid #e5e7eb',
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: '700', color: '#11251b' }}>
              {sec.no === 'Lama' ? '' : `${sec.no}. `}
              {sec.title}
            </div>
            <div
              style={{
                fontSize: '12px',
                fontWeight: '700',
                color: secPcs > 0 ? '#065f46' : '#6b7280',
                background: secPcs > 0 ? '#d1fae5' : '#f3f4f6',
                padding: '3px 10px',
                borderRadius: '999px',
              }}
            >
              {sec.pcsOnly ? `${fmtInt(secPcs)} Pcs` : `${fmtInt(secPcs)} Pcs | ${fmtNum(secM3, 4)} M³`}
            </div>
          </div>

          <div className="wip-scrollx">
            <div className="wip-inner">
              <div
                className="wip-head"
                style={sec.pcsOnly ? { gridTemplateColumns: 'minmax(150px, 1.4fr) minmax(100px, 0.9fr)', maxWidth: '420px' } : undefined}
              >
                <div style={headCell}>Item</div>
                <div style={headCell}>Batang / Pcs</div>
                {!sec.pcsOnly && <div style={headCell}>M³</div>}
                {!sec.pcsOnly && <div style={headCell}>Keterangan</div>}
              </div>

              <div className="wip-rows">
                {sec.rows.map((r) => renderWipRow(tabKey, r, undefined, sec.pcsOnly))}

                {sec.hasVariants && (
                  <>
                    {/* Kruing 2.5 mm: paling sering dipakai -> tampil di ujung Reguler */}
                    {kruMain.map((r) => renderWipRow(tabKey, r))}
                    {kruExpanded && kruMore.map((r) => renderWipRow(tabKey, r))}
                  </>
                )}

                {/* Mahoni / ukuran jarang dipakai: hanya muncul lewat (+), dihapus lewat (x) */}
                {mhnVisible.map((r) => renderWipRow(tabKey, r, () => removeMhn(r)))}
              </div>

              {(sec.hasVariants || optList.length > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '8px' }}>
                  {sec.hasVariants && (
                  <button
                    type="button"
                    onClick={() => setKruOpen((prev) => ({ ...prev, [secKey]: !kruExpanded }))}
                    disabled={kruMoreHasData && kruExpanded}
                    title={kruMoreHasData ? 'Ada isian di ukuran Kruing lain, jadi tetap tampil' : undefined}
                    style={{ ...smallBtn('gray'), opacity: kruMoreHasData && kruExpanded ? 0.55 : 1 }}
                  >
                    {kruExpanded ? '▾ Sembunyikan Kruing lainnya' : '▸ Kruing lainnya (2.7 / 3.6 / 4.6 mm)'}
                  </button>
                  )}

                  {mhnAvailable.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMhnPicker((prev) => ({ ...prev, [secKey]: !prev[secKey] }))}
                      style={smallBtn(mhnPicker[secKey] ? 'red' : 'green')}
                    >
                      {mhnPicker[secKey] ? '× Tutup' : sec.optRows ? '+ Ukuran lain' : '+ Mahoni'}
                    </button>
                  )}

                  {mhnPicker[secKey] &&
                    mhnAvailable.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => {
                          setMhnShown((prev) => ({ ...prev, [r.key]: true }));
                          if (mhnAvailable.length === 1) setMhnPicker((prev) => ({ ...prev, [secKey]: false }));
                        }}
                        style={smallBtn('green')}
                      >
                        + {r.label}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    });

  // Section data lama hanya tampil bila ada isinya (record lama yang diedit)
  const legacyPlywoodSections = LEGACY_PLYWOOD_SECTIONS.filter((sec) =>
    allRowsOf(sec).some((r) => rowHasData('plywood', r))
  );

  const prevTab = tabIndex > 0 ? WIP_TABS[tabIndex - 1] : null;
  const nextTab = tabIndex < WIP_TABS.length - 1 ? WIP_TABS[tabIndex + 1] : null;

  return (
    <div ref={scrollContainerRef} className="wip-scroll">
      <style>{WIP_CSS}</style>
      <form onSubmit={handleSubmit}>
      {editLoading && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }}>
          Memuat data yang akan diedit...
        </div>
      )}
      {editId && (
        <div
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap',
            padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px',
            background: '#ecf7f0', border: '1px solid #b7e0c6', color: '#14532d',
          }}
        >
          <span>
            <strong>Mode Edit</strong> — menyimpan akan memperbarui data yang sama (ID #{editId}), bukan membuat salinan.
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                removeEditDraft('wip', editId);
                baselineRef.current = null;
                prevEditParamRef.current = null;
                setEditId(null);
                setSearchParams({}, { replace: true });
              }}
              style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #86cfa0', background: 'white', fontSize: '12px', cursor: 'pointer' }}
            >
              Simpan sebagai data baru
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={async () => {
                  if (!(await confirmDialog({ title: 'Buang perubahan?', message: 'Semua perubahan edit yang belum disimpan dibuang, lalu data dimuat ulang dari server.', confirmText: 'Buang perubahan', danger: true }))) return;
                  removeEditDraft('wip', editId);
                  baselineRef.current = null;
                  setReloadTick((n) => n + 1);
                }}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #fca5a5', background: 'white', color: '#991b1b', fontSize: '12px', cursor: 'pointer' }}
              >
                Buang perubahan
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (isDirty && !(await confirmDialog({ title: 'Batalkan edit?', message: 'Perubahan edit yang belum disimpan akan dibuang.', confirmText: 'Batalkan edit', cancelText: 'Lanjut mengedit', danger: true }))) return;
                removeEditDraft('wip', editId);
                baselineRef.current = null;
                navigate('/laporan');
              }}
              style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #d1d5db', background: 'white', fontSize: '12px', cursor: 'pointer' }}
            >
              Batal edit
            </button>
          </div>
        </div>
      )}
        <div className="welcome-section">
          <div>
            <h1>Stok WIP Akhir Hari (FB / Core / Plywood)</h1>
            <p>Input stok akhir hari per area, cukup 1x per hari (tanpa shift) — semua kolom opsional dan tersimpan otomatis.</p>
          </div>
          <div className="wip-actions">
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: '#065f46',
                background: '#d1fae5',
                padding: '7px 11px',
                borderRadius: '8px',
                fontWeight: '600',
              }}
            >
              <Clock size={14} />
              Auto-save {lastAutoSave ? `(${lastAutoSave})` : 'aktif'}
            </span>

            <button
              type="button"
              onClick={handleReset}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 13px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                background: 'white',
                cursor: 'pointer',
                fontSize: '13px',
              }}
            >
              <RotateCcw size={15} />
              Reset Tab
            </button>

            <button
              type="button"
              onClick={handleResetAll}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 13px',
                borderRadius: '8px',
                border: '1px solid #fca5a5',
                background: 'white',
                color: '#991b1b',
                cursor: 'pointer',
                fontSize: '13px',
              }}
            >
              <RotateCcw size={15} />
              Reset Semua
            </button>

            <button
              type="submit"
              disabled={submitting || editLoading}
              className="primary-button"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Save size={15} />
              {submitting ? 'Menyimpan...' : 'Simpan Stok WIP'}
            </button>
          </div>
        </div>

        {/* Tab Selector — menempel di atas saat scroll, jadi tidak perlu scroll ke atas untuk pindah */}
        <div
          className="content-card"
          style={{
            ...cardStyle,
            padding: '10px 14px',
            position: 'sticky',
            top: 0,
            zIndex: 20,
            background: 'white',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          }}
        >
          <div className="wip-tabs">
            {WIP_TABS.map((t, idx) => {
              const isAct = t.id === activeTab;
              const s = tabSummary[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  className="wip-tab"
                  onClick={() => goToTab(t.id, 'top')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: isAct ? '1px solid #178a43' : '1px solid #e5e7eb',
                    background: isAct ? '#178a43' : '#f9fafb',
                    color: isAct ? 'white' : '#1f2937',
                    fontWeight: isAct ? '700' : '600',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {idx + 1}. <span className="wip-tab-full">{t.label}</span>
                  <span className="wip-tab-short">{t.short}</span>
                  {s.totalPcs > 0 && (
                    <span
                      style={{
                        background: isAct ? 'rgba(255,255,255,0.25)' : '#d1fae5',
                        color: isAct ? 'white' : '#065f46',
                        padding: '1px 7px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                      }}
                    >
                      {fmtInt(s.totalPcs)}
                    </span>
                  )}
                </button>
              );
            })}
            <span className="wip-page-count" style={{ marginLeft: 'auto', fontSize: '12px', color: '#6b7280' }}>
              Halaman {tabIndex + 1} dari {WIP_TABS.length}
            </span>
          </div>
        </div>

        {otherDrafts.length > 0 && (
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
              padding: '12px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px',
              background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a',
            }}
          >
            <span>
              Ada input WIP yang belum disimpan untuk <strong>{otherDrafts[0].parsed.form.tanggal}</strong>
              , tersimpan otomatis pukul {otherDrafts[0].parsed.savedAt || '-'}
              {otherDrafts.length > 1 ? ` (+${otherDrafts.length - 1} draft lain)` : ''}.
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => handleResumeDraft(otherDrafts[0])}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #f59e0b', background: 'white', fontSize: '12px', cursor: 'pointer' }}
              >
                Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => handleDiscardDraft(otherDrafts[0])}
                style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #fca5a5', background: 'white', color: '#991b1b', fontSize: '12px', cursor: 'pointer' }}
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
              background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a',
            }}
          >
            <span>
              Data WIP <strong>{form.tanggal}</strong> sudah tersimpan. Saat disimpan, isian kamu
              <strong> digabung</strong> ke data tersebut — baris yang kosong tidak menghapus data lama.
            </span>
            <button
              type="button"
              onClick={() => setSearchParams({ edit: String(existing.id) }, { replace: true })}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #f59e0b', background: 'white', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}
            >
              Ganti dengan data tersimpan
            </button>
          </div>
        )}

        {availableDraft && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '12px 14px',
              borderRadius: '8px',
              marginBottom: '16px',
              fontSize: '13px',
              background: '#ecf7f0',
              color: '#14532d',
              border: '1px solid #b7e0c6',
            }}
          >
            <span>
              Ditemukan draft WIP tersimpan untuk <strong>{form.tanggal}</strong> pukul{' '}
              <strong>{availableDraft.savedAt || '-'}</strong>.
            </span>
            <button
              type="button"
              onClick={handleRestoreDraft}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '6px',
                border: 'none',
                background: '#178a43',
                color: 'white',
                fontWeight: '600',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <FolderOpen size={14} />
              Pulihkan Draft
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
              background: statusMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
              color: statusMsg.type === 'success' ? '#166534' : '#b91c1c',
            }}
          >
            {statusMsg.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Identitas: sama seperti Input Produksi — diisi sekali di halaman pertama, berlaku untuk F/B, Core & Plywood */}
        {activeTab === 'fb' && (
          <div className="content-card" style={cardStyle}>
            <div style={sectionTitleStyle}>Identitas Tanggal</div>
            <div style={grid3Style}>
              <div>
                <label style={labelStyle}>Tanggal *</label>
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={(e) => setForm((prev) => ({ ...prev, tanggal: e.target.value }))}
                  className="wip-input"
                  required
                />
                <DateQuick value={form.tanggal} onPick={(v) => setForm((prev) => ({ ...prev, tanggal: v }))} />
              </div>
              <div>
                <label style={labelStyle}>Catatan WIP (opsional)</label>
                <input
                  type="text"
                  value={form.catatan}
                  onChange={(e) => setForm((prev) => ({ ...prev, catatan: e.target.value }))}
                  placeholder="Catatan stok opname / akhir hari"
                  className="wip-input"
                />
              </div>
            </div>
            <div style={{ marginTop: '8px', fontSize: '12px', color: '#6b7280' }}>
              Stok WIP diinput 1x per hari (stok akhir hari, tanpa shift). Tanggal cukup diisi sekali di sini
              (default: hari ini) — berlaku untuk semua halaman, dan tombol Simpan menyimpan F/B, Core, dan Plywood sekaligus.
            </div>
          </div>
        )}

        {activeTab === 'fb' && renderWipSections('fb', FB_SECTIONS)}
        {activeTab === 'core' && renderWipSections('core', CORE_SECTIONS)}
        {activeTab === 'plywood' && renderWipSections('plywood', [...PLYWOOD_WIP_SECTIONS, ...legacyPlywoodSections])}

        {/* Navigasi & Simpan di bagian bawah */}
        <div className="wip-bottom">
          <div className="wip-bottom-nav">
            <button
              type="button"
              disabled={!prevTab}
              onClick={() => prevTab && goToTab(prevTab.id, 'bottom')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                background: !prevTab ? '#f3f4f6' : 'white',
                color: !prevTab ? '#9ca3af' : '#1f2937',
                cursor: !prevTab ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '600',
              }}
            >
              <ChevronLeft size={16} />
              Sebelumnya{prevTab ? ` (${prevTab.short})` : ''}
            </button>

            <button
              type="button"
              disabled={!nextTab}
              onClick={() => nextTab && goToTab(nextTab.id, 'top')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '8px',
                border: '1px solid #178a43',
                background: !nextTab ? '#f3f4f6' : '#ecf7f0',
                color: !nextTab ? '#9ca3af' : '#178a43',
                cursor: !nextTab ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '600',
              }}
            >
              Berikutnya{nextTab ? ` (${nextTab.short})` : ''}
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
            {submitting ? 'Menyimpan...' : 'Simpan Stok WIP'}
          </button>
        </div>
      </form>
    </div>
  );
}
