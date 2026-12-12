import { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  RefreshCw,
  FileBarChart,
  Pencil,
  Trash2,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  Layers,
  Factory,
  Boxes,
  Calendar,
  CalendarDays,
  CalendarRange,
} from 'lucide-react';
import { ProduksiDetail, WipDetail } from './LaporanDetail';
import { RekapBulanan, RekapTahunan } from './RekapPeriode';

// Tab "Rekap Bulanan" & "Rekap Tahunan" disembunyikan sementara.
// Untuk menampilkan lagi cukup ubah menjadi true (kode & API rekap tidak dihapus).
const SHOW_REKAP = false;
import ExportButtons from './ExportButtons';
import DetailExportButton from './DetailExportButton';
import { fbRendemen } from '../lib/fbRendemen';

import { confirmDialog } from '../lib/confirm';
import { accessOf } from '../lib/roles';
const API_BASE =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`;

// ---------------------------------------------------------------------------
// Helper angka & tanggal
// ---------------------------------------------------------------------------
function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

function fmtNum(val, decimals = 3) {
  return parseDec(val).toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtInt(val) {
  return parseDec(val).toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

// Tanggal lokal (bukan UTC) supaya tidak mundur sehari di pagi hari WIB
function toYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function getPresets() {
  const today = new Date();
  const firstThis = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastThis = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const firstPrev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastPrev = new Date(today.getFullYear(), today.getMonth(), 0);
  return [
    { id: 'today', label: 'Hari ini', from: toYmd(today), to: toYmd(today) },
    { id: 'yesterday', label: 'Kemarin', from: toYmd(addDays(today, -1)), to: toYmd(addDays(today, -1)) },
    { id: 'week', label: 'Minggu ini (Sen–Min)', from: toYmd(addDays(today, -((today.getDay() + 6) % 7))), to: toYmd(addDays(today, 6 - ((today.getDay() + 6) % 7))) },
    { id: '7d', label: '7 hari terakhir', from: toYmd(addDays(today, -6)), to: toYmd(today) },
    { id: 'month', label: 'Bulan ini', from: toYmd(firstThis), to: toYmd(lastThis) },
    { id: 'prev', label: 'Bulan lalu', from: toYmd(firstPrev), to: toYmd(lastPrev) },
  ];
}

function fmtTanggalPanjang(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('ssmerp_user') || 'null');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Style bersama
// ---------------------------------------------------------------------------
const sectionTitleStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontSize: '15px',
  fontWeight: '700',
  marginBottom: '12px',
  paddingBottom: '8px',
  borderBottom: '1px solid #edf1ee',
  color: '#11251b',
};

const fieldStyle = {
  width: '100%',
  padding: '8px 10px',
  border: '1px solid #d3dcd6',
  borderRadius: '8px',
  fontSize: '13px',
  background: 'white',
};
const fieldLabel = { display: 'block', fontSize: '12px', fontWeight: '600', marginBottom: '4px', color: '#374151' };

const btnBase = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '5px 9px',
  borderRadius: '7px',
  cursor: 'pointer',
  fontSize: '12px',
  whiteSpace: 'nowrap',
};
const btnDetail = { ...btnBase, border: '1px solid #b7e0c6', background: '#ecf7f0', color: '#178a43', fontWeight: '600' };
const btnEdit = { ...btnBase, border: '1px solid #d1d5db', background: 'white' };
const btnDelete = { ...btnBase, border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontWeight: '600' };

const thStyle = {
  padding: '10px 8px',
  fontSize: '11px',
  fontWeight: '700',
  textTransform: 'uppercase',
  letterSpacing: '0.4px',
  color: '#6b7280',
  textAlign: 'left',
  whiteSpace: 'nowrap',
};
const thNum = { ...thStyle, textAlign: 'right' };
const tdStyle = { padding: '10px 8px' };
const tdNum = { ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

// ---------------------------------------------------------------------------
// Komponen kecil
// ---------------------------------------------------------------------------
// Stok WIP tidak punya shift (shift === 'HARIAN'): data dan label-nya per tanggal saja.
const isDaily = (row) => !row?.shift || row.shift === 'HARIAN';
const rowLabel = (row) => (isDaily(row) ? row.tanggal : `${row.tanggal} — ${row.shift}`);
const shortShift = (shift) => String(shift || '').replace('SHIFT ', '');

function VersionBadge({ row }) {
  if (!row || !row.versiTotal || row.versiTotal < 2) return null;
  const latest = row.isLatest;
  return (
    <span
      title={
        latest
          ? `Ada ${row.versiTotal} data untuk ${isDaily(row) ? 'tanggal' : 'tanggal & shift'} ini. Ini yang terbaru dan dihitung di ringkasan.`
          : 'Versi lama — tidak dihitung di ringkasan. Hapus manual jika sudah tidak diperlukan.'
      }
      style={{
        display: 'inline-block',
        marginLeft: '8px',
        padding: '2px 7px',
        borderRadius: '999px',
        fontSize: '10.5px',
        fontWeight: '700',
        background: latest ? '#dcfce7' : '#e5e7eb',
        color: latest ? '#166534' : '#4b5563',
        verticalAlign: 'middle',
        whiteSpace: 'nowrap',
      }}
    >
      {latest ? `Terbaru · ${row.versiTotal} versi` : 'Versi lama'}
    </span>
  );
}

// Siapa yang input / terakhir mengubah (data lama sebelum fitur ini tidak punya catatan)
function isEdited(createdAt, updatedAt) {
  if (!createdAt || !updatedAt) return false;
  return new Date(updatedAt).getTime() - new Date(createdAt).getTime() > 60 * 1000;
}

function fmtWaktu(v) {
  return v ? new Date(v).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

function AuditCell({ row }) {
  const creator = row.createdBy;
  const editor = row.updatedBy;
  if (!creator && !editor) {
    return <span style={{ color: '#9ca3af', fontSize: '12px' }}>tidak tercatat</span>;
  }
  const edited = isEdited(row.createdAt, row.updatedAt) && editor;
  return (
    <div style={{ lineHeight: 1.3 }}>
      <div style={{ fontSize: '12.5px', fontWeight: 600 }}>{creator || editor}</div>
      {edited && (
        <div
          title={`Diubah oleh ${editor} pada ${fmtWaktu(row.updatedAt)}`}
          style={{ fontSize: '11px', color: '#92400e' }}
        >
          diubah: {editor}
        </div>
      )}
    </div>
  );
}

function ShiftTag({ shift }) {
  const isA = shift === 'SHIFT A';
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: '6px',
        fontSize: '12px',
        fontWeight: '700',
        background: isA ? '#d6efe0' : '#fef3c7',
        color: isA ? '#14532d' : '#92400e',
      }}
    >
      {shift}
    </span>
  );
}

function StatCard({ title, value, sub }) {
  return (
    <div className="stat-card">
      <div className="stat-title">{title}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Halaman utama
// ---------------------------------------------------------------------------
export default function LaporanPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const savedInfo = location.state?.saved || null;
  const openedSavedRef = useRef(false);
  const listTableRef = useRef(null);
  const currentUser = getCurrentUser();
  const canEditOrDelete = accessOf(currentUser).canInput;
  const authHeaders = useMemo(
    () => (currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.token]
  );

  const presets = useMemo(() => getPresets(), []);

  // Default selalu "Produksi + Stok WIP" (gabungan); operator bisa pindah ke Produksi saja / WIP saja.
  const [reportType, setReportType] = useState('gabungan'); // gabungan | produksi | wip | bulanan | tahunan
  const [dateFrom, setDateFrom] = useState(() => savedInfo?.tanggal || toYmd(new Date()));
  const [dateTo, setDateTo] = useState(() => savedInfo?.tanggal || toYmd(new Date()));
  // Mode periode: harian | custom (mingguan / bebas) | bulanan | tahunan
  const [periodMode, setPeriodMode] = useState('harian');
  const [monthVal, setMonthVal] = useState(() => (savedInfo?.tanggal || toYmd(new Date())).slice(0, 7));
  const [yearVal, setYearVal] = useState(() => Number((savedInfo?.tanggal || toYmd(new Date())).slice(0, 4)));
  const [showOld, setShowOld] = useState(true);

  const [recordsP, setRecordsP] = useState([]);
  const [recordsW, setRecordsW] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState(
    savedInfo?.message ? { type: 'success', text: savedInfo.message } : null
  );

  // Detail modal: { type: 'produksi'|'wip', row, record }
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Rentang efektif (kalau terbalik, otomatis ditukar)
  const rangeFrom = dateFrom && dateTo && dateFrom > dateTo ? dateTo : dateFrom;
  const rangeTo = dateFrom && dateTo && dateFrom > dateTo ? dateFrom : dateTo;

  // ---- Periode: bulanan & tahunan "terkunci" (tanggal awal-akhir dihitung otomatis)
  const applyMonth = (v) => {
    setMonthVal(v);
    if (!/^\d{4}-\d{2}$/.test(v)) return;
    const [y, m] = v.split('-').map(Number);
    setDateFrom(`${v}-01`);
    setDateTo(`${v}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`);
  };
  const applyYear = (y) => {
    setYearVal(y);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return;
    setDateFrom(`${y}-01-01`);
    setDateTo(`${y}-12-31`);
  };
  const changeMode = (mode) => {
    setPeriodMode(mode);
    const base = rangeFrom || toYmd(new Date());
    if (mode === 'harian') {
      setDateFrom(base);
      setDateTo(base);
    } else if (mode === 'bulanan') {
      applyMonth(base.slice(0, 7));
    } else if (mode === 'tahunan') {
      applyYear(Number(base.slice(0, 4)));
    }
  };

  const fetchType = async (type) => {
    // Tanpa filter shift: semua shift (produksi) / data per hari (WIP) ikut sesuai rentang tanggal
    const params = new URLSearchParams({ type });
    if (rangeFrom) params.set('from', rangeFrom);
    if (rangeTo) params.set('to', rangeTo);
    const res = await fetch(`${API_BASE}/api/laporan?${params.toString()}`, { headers: authHeaders });
    if (!res.ok) throw new Error('API not ready');
    const data = await res.json();
    return Array.isArray(data.records) ? data.records : [];
  };

  const loadLaporan = async () => {
    if (reportType === 'bulanan' || reportType === 'tahunan') return; // rekap memuat datanya sendiri
    setLoading(true);
    try {
      if (reportType === 'gabungan') {
        const [p, w] = await Promise.all([fetchType('produksi'), fetchType('wip')]);
        setRecordsP(p);
        setRecordsW(w);
      } else if (reportType === 'wip') {
        setRecordsW(await fetchType('wip'));
        setRecordsP([]);
      } else {
        setRecordsP(await fetchType('produksi'));
        setRecordsW([]);
      }
    } catch {
      setRecordsP([]);
      setRecordsW([]);
      setStatusMsg({ type: 'error', text: 'Gagal memuat laporan dari server. Pastikan backend berjalan.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLaporan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, rangeFrom, rangeTo]);

  // Tutup modal dengan tombol Esc
  useEffect(() => {
    if (!detail) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setDetail(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail]);

  const openDetail = async (type, row) => {
    setDetail({ type, row, record: null });
    let rendFbTotal = '-';
    setDetailLoading(true);
    setDetailError('');
    try {
      const url = type === 'wip' ? `${API_BASE}/api/wip/${row.id}` : `${API_BASE}/api/produksi/${row.id}`;
      const res = await fetch(url, { headers: authHeaders });
      if (!res.ok) throw new Error('fail');
      const data = await res.json();
      if (type !== 'wip') {
        // ambil kedua shift di tanggal ini
        const q = new URLSearchParams({ type: 'produksi', from: row.tanggal, to: row.tanggal });
        const dayRes = await fetch(`${API_BASE}/api/laporan?${q}`, { headers: authHeaders });
        if (dayRes.ok) {
          const day = (await dayRes.json()).records || [];
          const { num, den } = rendFbOf(day.filter((r) => r.isLatest));
          rendFbTotal = fmtRend(den, num);
        }
      }
      setDetail({ type, row, record: data.record, rendFbTotal });
    } catch {
      setDetailError('Gagal memuat detail data dari server.');
    } finally {
      setDetailLoading(false);
    }
  };

  // Setelah simpan dari halaman input / klik aktivitas di lonceng: tampilkan tanggal itu dan
  // langsung buka detail datanya. Dicek tiap navigasi (location.key) supaya tetap jalan walau
  // pengguna sudah berada di halaman Laporan.
  useEffect(() => {
    if (!savedInfo?.id || openedSavedRef.current === location.key) return;
    openedSavedRef.current = location.key;
    if (/^\d{4}-\d{2}-\d{2}$/.test(savedInfo.tanggal || '')) {
      setPeriodMode('harian');
      setDateFrom(savedInfo.tanggal);
      setDateTo(savedInfo.tanggal);
      setMonthVal(savedInfo.tanggal.slice(0, 7));
      setYearVal(Number(savedInfo.tanggal.slice(0, 4)));
    }
    const t = savedInfo.type || 'produksi';
    if (reportType !== 'gabungan' && reportType !== t) setReportType('gabungan');
    if (savedInfo.message) setStatusMsg({ type: 'success', text: savedInfo.message });
    openDetail(t, {
      id: savedInfo.id,
      tanggal: savedInfo.tanggal,
      shift: savedInfo.shift,
    });
    navigate(location.pathname, { replace: true, state: null }); // refresh tidak membuka ulang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // Edit = buka halaman input dengan ?edit=ID. Halaman input memuat record dari server,
  // jadi tetap benar walau pengguna pindah halaman lalu kembali.
  const handleEdit = (type, row) => {
    navigate(type === 'wip' ? `/wip?edit=${row.id}` : `/input-produksi?edit=${row.id}`);
  };

  const handleDelete = async (type, row) => {
    if (!canEditOrDelete) return;

    const label = type === 'wip' ? 'Stok WIP' : 'Produksi';
    const extra =
      row.isLatest && row.versiTotal > 1
        ? '\n\nData ini adalah versi terbaru. Setelah dihapus, versi sebelumnya akan menjadi data aktif.'
        : '';
    const ok = await confirmDialog({
      title: `Hapus data ${label}?`,
      message: `Data ${label} tanggal ${row.tanggal}${isDaily(row) ? '' : ` (${row.shift})`} akan dihapus.${extra}`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;

    setStatusMsg(null);
    const endpoint = type === 'wip' ? `${API_BASE}/api/wip/${row.id}` : `${API_BASE}/api/produksi/${row.id}`;

    try {
      const res = await fetch(endpoint, { method: 'DELETE', headers: authHeaders });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data.message || `Gagal menghapus data (HTTP ${res.status}).` });
      } else {
        setDetail(null);
        setStatusMsg({
          type: 'success',
          text: `Data ${label} (${rowLabel(row)}) berhasil dihapus.`,
        });
        await loadLaporan();
      }
    } catch {
      setStatusMsg({ type: 'error', text: 'Gagal terhubung ke server saat menghapus data.' });
    }
  };

  // Hapus Produksi (semua shift) + Stok WIP sekaligus untuk satu tanggal (tampilan gabungan)
  const handleDeleteBoth = async (row) => {
    if (!canEditOrDelete) return;
    const targets = [];
    row.ps.forEach((p) =>
      targets.push({ label: `Produksi ${shortShift(p.shift)}`, url: `${API_BASE}/api/produksi/${p.id}` })
    );
    if (row.w) targets.push({ label: 'Stok WIP', url: `${API_BASE}/api/wip/${row.w.id}` });
    if (targets.length === 0) return;

    const olderExists = row.ps.some((p) => (p.versiTotal || 1) > 1) || (row.w?.versiTotal || 1) > 1;
    const extra = olderExists
      ? '\n\nCatatan: ada versi lama untuk tanggal ini. Setelah dihapus, versi sebelumnya akan menjadi data aktif.'
      : '';
    const ok = await confirmDialog({
      title: 'Hapus semua data tanggal ini?',
      message: `${targets.map((t) => t.label).join(' + ')} tanggal ${row.tanggal} akan dihapus.${extra}`,
      confirmText: 'Hapus semua',
      danger: true,
    });
    if (!ok) return;

    setStatusMsg(null);
    const failed = [];
    for (const t of targets) {
      try {
        const res = await fetch(t.url, { method: 'DELETE', headers: authHeaders });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          failed.push(`${t.label}: ${data.message || `HTTP ${res.status}`}`);
        }
      } catch {
        failed.push(`${t.label}: gagal terhubung ke server`);
      }
    }
    setDetail(null);
    if (failed.length === 0) {
      setStatusMsg({
        type: 'success',
        text: `Data ${targets.map((t) => t.label).join(' + ')} (${row.tanggal}) berhasil dihapus.`,
      });
    } else {
      setStatusMsg({ type: 'error', text: `Sebagian gagal dihapus — ${failed.join('; ')}` });
    }
    await loadLaporan();
  };

  // -------------------------------------------------------------------------
  // Data turunan. Ringkasan HANYA menjumlahkan versi terbaru (isLatest).
  // -------------------------------------------------------------------------
  const latestP = recordsP.filter((r) => r.isLatest);
  const latestW = recordsW.filter((r) => r.isLatest);
  const oldCountP = recordsP.length - latestP.length;
  const oldCountW = recordsW.length - latestW.length;
  const visibleP = showOld ? recordsP : latestP;
  const visibleW = showOld ? recordsW : latestW;

  const sumOf = (list, key) => list.reduce((s, r) => s + parseDec(r[key]), 0);
  const sumP = (key) => latestP.reduce((s, r) => s + parseDec(r[key]), 0);
  const sumW = (key) => latestW.reduce((s, r) => s + parseDec(r[key]), 0);

  const totalRotary = sumP('inputRotaryM3');
  const totalReeling = sumP('reelingM3');
  const totalSpindless = sumP('spindlessM3');
  const totalPackingFb = sumP('packingFbM3');
  const totalStbjPcs = sumP('totalStbjPcs');
  const totalStbjM3 = sumP('totalStbjM3');
  const totalGsM3 = sumP('gsM3');
  // Rendemen Veneer - Plywood (Excel baris 207) = Grand Total STBJ ÷ Hasil Glue Spreader (M³)
  const rendVeneerPlywood = totalGsM3 > 0 ? (totalStbjM3 / totalGsM3) * 100 : 0;

  const rendReeling = totalRotary > 0 ? (totalReeling / totalRotary) * 100 : 0;
  const rendRoundUp = totalRotary > 0 ? (totalSpindless / totalRotary) * 100 : 0;
  const totalWipLogM3 = sumP('wipLogM3');
  // Rumus Production Manager (Excel baris 22–26): Depan = Packing F/B ÷ Reeling; Jadi = Packing F/B ÷ (Rotary − WIP Log)
  const rendDepan = totalReeling > 0 ? (totalPackingFb / totalReeling) * 100 : 0;
  const rendJadiVeneer =
    totalRotary - totalWipLogM3 > 0 ? (totalPackingFb / (totalRotary - totalWipLogM3)) * 100 : 0;

  // Rendemen Press Dryer Core (output ÷ input) & Rendemen TOTAL Core Builder 6.1 + 6.2 (output ÷ input)
  const totalDryerCoreIn = sumP('pressDryerCoreInM3');
  const totalDryerCoreOut = sumP('pressDryerCoreOutM3');
  const totalCbIn = sumP('cbTotalInM3');
  const totalCbOut = sumP('cbTotalOutM3');
  const rendDryerCore = totalDryerCoreIn > 0 ? (totalDryerCoreOut / totalDryerCoreIn) * 100 : 0;
  const rendCbTotal = totalCbIn > 0 ? (totalCbOut / totalCbIn) * 100 : 0;
  const fmtRend = (inM3, outM3) => (inM3 > 0 ? `${fmtNum((outM3 / inM3) * 100, 2)}%` : '-');
  const fbParts = (get) => ({
    packing: get('packingFbM3'),
    rotary: get('inputRotaryM3'),
    logBesar: get('logBesarM3'),
    wipLog: get('wipLogM3'),
    reeling: get('reelingM3'),
    green: get('wipFbGreenM3'),
  });
  // Rendemen F/B hanya untuk gabungan Shift A + B (bukan per shift)
  const rendFbOf = (list) => {
    const sum = (k) => list.reduce((s, r) => s + parseDec(r[k]), 0);
    const { num, den } = fbRendemen(fbParts(sum));
    const lengkap = new Set(list.map((r) => r.shift)).size > 1;
    return { num, den: lengkap ? den : 0 };
  };
  const totalFb = rendFbOf(latestP);

  const totalWipFbM3 = sumW('fbM3');
  const totalWipCoreM3 = sumW('coreM3');
  const totalWipPlyM3 = sumW('plywoodM3');
  const totalWipAllM3 = sumW('totalM3');

  // Gabungan: satu baris per TANGGAL. Produksi = semua shift di tanggal itu (versi terbaru tiap shift),
  // Stok WIP = satu data per tanggal (tanpa shift).
  const combinedRows = useMemo(() => {
    const map = new Map();
    const touch = (tanggal) => {
      if (!map.has(tanggal)) map.set(tanggal, { key: tanggal, tanggal, ps: [], w: null });
      return map.get(tanggal);
    };
    recordsP.filter((r) => r.isLatest).forEach((r) => touch(r.tanggal).ps.push(r));
    recordsW.filter((r) => r.isLatest).forEach((r) => (touch(r.tanggal).w = r));
    map.forEach((row) => row.ps.sort((a, b) => a.shift.localeCompare(b.shift)));
    return Array.from(map.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [recordsP, recordsW]);

  const isSingleDay = rangeFrom && rangeFrom === rangeTo;
  const rangeLabel = !rangeFrom && !rangeTo
    ? 'Semua tanggal'
    : isSingleDay
      ? fmtTanggalPanjang(rangeFrom)
      : `${fmtTanggalPanjang(rangeFrom)} — ${fmtTanggalPanjang(rangeTo)}`;

  const activePreset = presets.find((p) => p.from === rangeFrom && p.to === rangeTo)?.id;

  const scrollContainerStyle = {
    maxHeight: 'calc(100vh - var(--page-chrome, 145px))',
    overflowY: 'auto',
    paddingRight: '8px',
    paddingBottom: '28px',
  };

  const rowHover = (r) => ({
    className: 'lap-row',
    style: {
      borderBottom: '1px solid #f3f4f6',
      cursor: 'pointer',
      opacity: r.isLatest === false ? 0.62 : 1,
      background: r.isLatest === false ? '#f9fafb' : undefined,
    },
    ...(r.isLatest === false ? { 'data-old': '1' } : {}),
  });

  const renderActions = (type, r) => (
    <td style={tdStyle}>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button type="button" onClick={() => openDetail(type, r)} style={btnDetail}>
          <Eye size={12} />
          Detail
        </button>
        {canEditOrDelete && (
          <>
            <button type="button" onClick={() => handleEdit(type, r)} style={btnEdit}>
              <Pencil size={12} />
              Edit
            </button>
            <button type="button" onClick={() => handleDelete(type, r)} style={btnDelete}>
              <Trash2 size={12} />
              Hapus
            </button>
          </>
        )}
      </div>
    </td>
  );

  const rowClickProps = (type, r) => ({
    ...rowHover(r),
    onClick: (e) => {
      if (e.target.closest('button')) return;
      openDetail(type, r);
    },
  });

  const typeTabs = [
    { id: 'gabungan', label: 'Produksi + Stok WIP', icon: <Layers size={14} /> },
    { id: 'produksi', label: 'Laporan Produksi', icon: <Factory size={14} /> },
    { id: 'wip', label: 'Laporan Stok WIP', icon: <Boxes size={14} /> },
    { id: 'bulanan', label: 'Rekap Bulanan', icon: <CalendarDays size={14} /> },
    { id: 'tahunan', label: 'Rekap Tahunan', icon: <CalendarRange size={14} /> },
  ].filter((t) => SHOW_REKAP || (t.id !== 'bulanan' && t.id !== 'tahunan'));
  const isRekap = SHOW_REKAP && (reportType === 'bulanan' || reportType === 'tahunan');

  const oldTotal = (reportType === 'wip' ? 0 : oldCountP) + (reportType === 'produksi' ? 0 : oldCountW);
  const hasAny = reportType === 'gabungan'
    ? combinedRows.length > 0
    : reportType === 'wip'
      ? visibleW.length > 0
      : visibleP.length > 0;

  return (
    <div style={scrollContainerStyle}>
      <style>{`
        .lap-row:hover { background: #f3faf6 !important; }
        .lap-chip { transition: background .12s, border-color .12s; }
        .lap-chip:hover { border-color: #86cfa0; }
      `}</style>

      <div className="welcome-section">
        <div>
          <h1>Laporan Produksi &amp; Stok WIP</h1>
          <p>
            Rekap & kelola Laporan Produksi (per shift) dan Stok WIP (per hari, tanpa shift). Pilih satu hari atau
            rentang tanggal — semua shift di tanggal itu ikut ditampilkan. Klik baris untuk melihat detail lengkap.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLaporan}
          disabled={loading}
          className="primary-button"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={15} />
          {loading ? 'Memuat...' : 'Refresh Data'}
        </button>
      </div>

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
          <span style={{ flex: 1 }}>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Tutup pesan"
            style={{ background: 'none', border: 'none', color: 'inherit', display: 'inline-flex' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Jenis laporan */}
      <div className="content-card" style={{ marginBottom: '18px', padding: '12px 14px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: 0 }}>
          {typeTabs.map((t) => {
            const on = reportType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportType(t.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '600',
                  border: `1px solid ${on ? '#178a43' : '#d1d5db'}`,
                  background: on ? '#178a43' : 'white',
                  color: on ? 'white' : '#374151',
                }}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>

      </div>

      {isRekap && reportType === 'bulanan' && <RekapBulanan />}
      {isRekap && reportType === 'tahunan' && <RekapTahunan />}

      {!isRekap && (
        <>
      {/* Filter */}
      <div className="content-card" style={{ marginBottom: '18px' }}>
        <div style={sectionTitleStyle}>
          <Calendar size={16} />
          Filter Laporan
        </div>

        {/* Mode periode */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {[
            ['harian', 'Harian'],
            ['custom', 'Mingguan / Custom'],
            ['bulanan', 'Bulanan'],
            ['tahunan', 'Tahunan'],
          ].map(([id, label]) => {
            const on = periodMode === id;
            return (
              <button
                key={id}
                type="button"
                className="lap-chip"
                onClick={() => changeMode(id)}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '700',
                  border: `1px solid ${on ? '#11251b' : '#d1d5db'}`,
                  background: on ? '#11251b' : 'white',
                  color: on ? 'white' : '#374151',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Pintasan tanggal (harian & custom) */}
        {(periodMode === 'harian' || periodMode === 'custom') && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
            {presets
              .filter((p) => (periodMode === 'harian' ? ['today', 'yesterday'].includes(p.id) : !['today', 'yesterday'].includes(p.id)))
              .map((p) => {
                const on = activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="lap-chip"
                    onClick={() => {
                      setDateFrom(p.from);
                      setDateTo(p.to);
                    }}
                    style={{
                      padding: '5px 11px',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: '600',
                      border: `1px solid ${on ? '#178a43' : '#d1d5db'}`,
                      background: on ? '#dff3e6' : 'white',
                      color: on ? '#12703a' : '#4b5563',
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(170px, 100%), 180px))', gap: '12px' }}>
          {periodMode === 'harian' && (
            <div>
              <label style={fieldLabel}>Tanggal</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setDateTo(e.target.value);
                }}
                style={fieldStyle}
              />
            </div>
          )}
          {periodMode === 'custom' && (
            <>
              <div>
                <label style={fieldLabel}>Dari Tanggal</label>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={fieldStyle} />
              </div>
              <div>
                <label style={fieldLabel}>Sampai Tanggal</label>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={fieldStyle} />
              </div>
            </>
          )}
          {periodMode === 'bulanan' && (
            <div>
              <label style={fieldLabel}>Bulan</label>
              <input type="month" value={monthVal} onChange={(e) => applyMonth(e.target.value)} style={fieldStyle} />
            </div>
          )}
          {periodMode === 'tahunan' && (
            <div>
              <label style={fieldLabel}>Tahun</label>
              <input
                type="number"
                min="2000"
                max="2100"
                value={yearVal}
                onChange={(e) => applyYear(Number(e.target.value))}
                style={fieldStyle}
              />
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            marginTop: '12px',
            fontSize: '12.5px',
            color: '#6b7280',
          }}
        >
          <span>
            Menampilkan: <strong style={{ color: '#11251b' }}>{rangeLabel}</strong>
          </span>
          {reportType !== 'gabungan' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />
              Tampilkan versi lama{oldTotal > 0 ? ` (${oldTotal})` : ''}
            </label>
          )}
        </div>

        {/* Export Excel DETAIL — mengikuti periode yang dipilih di atas (semua shift) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            marginTop: '12px',
            paddingTop: '12px',
            borderTop: '1px dashed #d1d5db',
          }}
        >
          <DetailExportButton
            disabled={!rangeFrom || !rangeTo}
            params={{
              from: rangeFrom || '',
              to: rangeTo || '',
              shift: 'ALL',
              scope: reportType === 'produksi' ? 'produksi' : reportType === 'wip' ? 'wip' : 'semua',
            }}
          />
          <span style={{ fontSize: '12px', color: '#6b7280', flex: 1, minWidth: '220px' }}>
            Excel berisi isi Detail
            {reportType === 'produksi' ? ' Produksi' : reportType === 'wip' ? ' Stok WIP' : ' Produksi + Stok WIP'}
            {' '}untuk periode di atas (maks. 1 tahun). Produksi per tanggal &amp; shift, Stok WIP per tanggal.
          </span>
        </div>
      </div>

      {oldTotal > 0 && reportType !== 'gabungan' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '8px',
            marginBottom: '18px',
            fontSize: '12.5px',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
          }}
        >
          <AlertCircle size={16} />
          <span>
            Ada {oldTotal} versi lama untuk tanggal (& shift) yang sama. Versi lama tidak dihitung di ringkasan agar angka
            tidak dobel — hapus manual jika sudah tidak diperlukan.
          </span>
        </div>
      )}

      {/* Kartu ringkasan */}
      {reportType === 'produksi' && (
        <div className="stats-grid" style={{ marginBottom: '18px' }}>
          <StatCard
            title="Rend. Reeling (Veneer)"
            value={`${fmtNum(rendReeling, 2)}%`}
            sub={`Reeling ${fmtNum(totalReeling, 3)} / Rotary ${fmtNum(totalRotary, 3)} M³`}
          />
          <StatCard
            title="Rend. Round Up (Spindless)"
            value={`${fmtNum(rendRoundUp, 2)}%`}
            sub={`Spindless ${fmtNum(totalSpindless, 3)} / Rotary ${fmtNum(totalRotary, 3)} M³`}
          />
          <StatCard
            title="Rend. Depan"
            value={`${fmtNum(rendDepan, 2)}%`}
            sub={`Packing F/B ${fmtNum(totalPackingFb, 3)} / Reeling ${fmtNum(totalReeling, 3)} M³`}
          />
          <StatCard
            title="Rend. Jadi"
            value={`${fmtNum(rendJadiVeneer, 2)}%`}
            sub={`Packing F/B ${fmtNum(totalPackingFb, 3)} / (Rotary − WIP Log ${fmtNum(totalWipLogM3, 3)}) M³`}
          />
          <StatCard
            title="Rendemen F/B"
            value={fmtRend(totalFb.den, totalFb.num)}
            sub={
              totalFb.den > 0
                ? `Total A + B: ${fmtNum(totalFb.num, 3)} / ${fmtNum(totalFb.den, 3)} M³`
                : 'Perlu data Shift A + B pada tanggal yang sama'
            }
          />
          <StatCard
            title="Rend. Press Dryer Core"
            value={`${fmtNum(rendDryerCore, 2)}%`}
            sub={`Output ${fmtNum(totalDryerCoreOut, 3)} / Input ${fmtNum(totalDryerCoreIn, 3)} M³`}
          />
          <StatCard
            title="Rend. Total Core Builder (6.1 + 6.2)"
            value={`${fmtNum(rendCbTotal, 2)}%`}
            sub={`Output ${fmtNum(totalCbOut, 3)} / Input ${fmtNum(totalCbIn, 3)} M³`}
          />
          <StatCard
            title="Grand Total STBJ (Plywood)"
            value={fmtNum(totalStbjM3, 3)}
            sub={`${fmtInt(totalStbjPcs)} Pcs`}
          />
          <StatCard
            title="Rendemen Veneer - Plywood"
            value={totalGsM3 > 0 ? `${fmtNum(rendVeneerPlywood, 2)}%` : '-'}
            sub={`STBJ ${fmtNum(totalStbjM3, 3)} / Glue Spreader ${fmtNum(totalGsM3, 3)} M³`}
          />
        </div>
      )}

      {reportType === 'wip' && (
        <div className="stats-grid" style={{ marginBottom: '18px' }}>
          <StatCard title="Total WIP F/B (M³)" value={fmtNum(totalWipFbM3, 3)} sub="Veneer Face / Back" />
          <StatCard title="Total WIP Core (M³)" value={fmtNum(totalWipCoreM3, 3)} sub="Core / Repair / CB" />
          <StatCard title="Total WIP Plywood (M³)" value={fmtNum(totalWipPlyM3, 3)} sub="Assembly / Press / Grading" />
          <StatCard
            title="Akumulasi Stok WIP (M³)"
            value={fmtNum(totalWipAllM3, 3)}
            sub={isSingleDay ? 'Stok akhir hari terpilih' : 'Jumlah semua hari di rentang ini (indikatif)'}
          />
        </div>
      )}

      {reportType === 'gabungan' && (
        <div className="stats-grid" style={{ marginBottom: '18px' }}>
          <StatCard title="Input Rotary (M³)" value={fmtNum(totalRotary, 3)} sub={`Rend. jadi ${fmtNum(rendJadiVeneer, 2)}%`} />
          <StatCard title="Grand Total STBJ (M³)" value={fmtNum(totalStbjM3, 3)} sub={`${fmtInt(totalStbjPcs)} Pcs plywood`} />
          <StatCard
            title="Total Stok WIP (M³)"
            value={fmtNum(totalWipAllM3, 3)}
            sub={`F/B ${fmtNum(totalWipFbM3, 2)} · Core ${fmtNum(totalWipCoreM3, 2)} · Ply ${fmtNum(totalWipPlyM3, 2)}`}
          />
          <StatCard
            title="Jumlah Hari Terekap"
            value={fmtInt(combinedRows.length)}
            sub={`${latestP.length} data produksi (shift) · ${latestW.length} data WIP (hari)`}
          />
        </div>
      )}

      {/* Tabel */}
      <div className="content-card">
        <div style={{ ...sectionTitleStyle, flexWrap: 'wrap' }}>
          <FileBarChart size={16} />
          <span style={{ flex: 1 }}>
            {reportType === 'produksi' && 'Rekap Data Produksi per Shift'}
            {reportType === 'wip' && 'Rekap Data Stok WIP per Hari'}
            {reportType === 'gabungan' && 'Rekap Produksi (semua shift) + Stok WIP per Hari'}
          </span>
          {reportType !== 'gabungan' && (
            <ExportButtons
              hideExcel
              disabled={!hasAny}
              excelParams={{ type: reportType, from: rangeFrom || '', to: rangeTo || '', shift: 'ALL' }}
              getTable={() => listTableRef.current}
              printOptions={{
                title: reportType === 'wip' ? 'Laporan Stok WIP per Hari' : 'Laporan Produksi per Shift',
                subtitle: `${rangeLabel}  |  ${reportType === 'wip' ? 'Per hari (tanpa shift)' : 'Semua Shift'}`,
                fontPx: 9,
                dropLastColumn: reportType !== 'produksi',
              }}
            />
          )}
        </div>

        {!hasAny ? (
          <div className="empty-state">
            <FileBarChart size={35} />
            <h3>{loading ? 'Memuat data...' : 'Belum ada data laporan'}</h3>
            <p>Ubah rentang tanggal atau input data baru terlebih dahulu.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            {reportType === 'produksi' && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                    <th style={thStyle}>Tanggal</th>
                    <th style={thStyle}>Shift</th>
                    <th style={thNum}>Input Rotary (M³)</th>
                    <th style={thNum}>STBJ (Pcs)</th>
                    <th style={thNum}>STBJ (M³)</th>
                    <th style={thStyle}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleP.map((r) => (
                    <tr key={r.id} {...rowClickProps('produksi', r)}>
                      <td style={tdStyle}>{r.tanggal}</td>
                      <td style={tdStyle}>
                        <ShiftTag shift={r.shift} />
                        <VersionBadge row={r} />
                      </td>
                      <td style={tdNum}>{fmtNum(r.inputRotaryM3, 3)}</td>
                      <td style={tdNum}>{fmtInt(r.totalStbjPcs)}</td>
                      <td style={{ ...tdNum, fontWeight: '700' }}>{fmtNum(r.totalStbjM3, 3)}</td>
                      {renderActions('produksi', r)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {reportType === 'produksi' && (
              // Tabel lengkap, tidak tampil di layar: dipakai tombol Cetak / PDF
              <div style={{ display: 'none' }}>
              <table ref={listTableRef} style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                    <th style={thStyle}>Tanggal</th>
                    <th style={thStyle}>Shift</th>
                    <th style={thNum}>Input Rotary (M³)</th>
                    <th style={thNum}>Reeling (M³)</th>
                    <th style={thNum}>Lem (Kg)</th>
                    <th style={thNum}>STBJ (Pcs)</th>
                    <th style={thNum}>STBJ (M³)</th>
                    <th style={thNum}>Rend. Reeling</th>
                    <th style={thNum}>Rend. Round Up</th>
                    <th style={thNum}>Rend. Depan</th>
                    <th style={thNum}>Rend. Jadi</th>
                    <th style={thNum}>Rend. Dryer Core</th>
                    <th style={thNum}>Rend. Total CB</th>
                    <th style={thStyle}>Diinput oleh</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleP.map((r) => (
                    <tr key={r.id} {...rowClickProps('produksi', r)}>
                      <td style={tdStyle}>{r.tanggal}</td>
                      <td style={tdStyle}>
                        <ShiftTag shift={r.shift} />
                        <VersionBadge row={r} />
                      </td>
                      <td style={tdNum}>{fmtNum(r.inputRotaryM3, 3)}</td>
                      <td style={tdNum}>{fmtNum(r.reelingM3, 3)}</td>
                      <td style={tdNum}>{fmtNum(r.totalLemKg, 2)}</td>
                      <td style={tdNum}>{fmtInt(r.totalStbjPcs)}</td>
                      <td style={{ ...tdNum, fontWeight: '700' }}>{fmtNum(r.totalStbjM3, 3)}</td>
                      <td style={tdNum}>{fmtRend(r.inputRotaryM3, r.reelingM3)}</td>
                      <td style={tdNum}>{fmtRend(r.inputRotaryM3, r.spindlessM3)}</td>
                      <td style={tdNum}>{fmtRend(r.reelingM3, r.packingFbM3)}</td>
                      <td style={tdNum}>{fmtRend(r.inputRotaryM3 - r.wipLogM3, r.packingFbM3)}</td>
                      <td style={tdNum}>{fmtRend(r.pressDryerCoreInM3, r.pressDryerCoreOutM3)}</td>
                      <td style={tdNum}>{fmtRend(r.cbTotalInM3, r.cbTotalOutM3)}</td>
                      <td style={tdStyle}><AuditCell row={r} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            {reportType === 'wip' && (
              <table ref={listTableRef} style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                    <th style={thStyle}>Tanggal</th>
                    <th style={thNum}>WIP F/B (M³)</th>
                    <th style={thNum}>WIP Core (M³)</th>
                    <th style={thNum}>WIP Plywood (M³)</th>
                    <th style={thNum}>Total WIP (M³)</th>
                    <th style={thStyle}>Diinput oleh</th>
                    <th style={thStyle}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleW.map((r) => (
                    <tr key={r.id} {...rowClickProps('wip', r)}>
                      <td style={tdStyle}>
                        {r.tanggal}
                        <VersionBadge row={r} />
                      </td>
                      <td style={tdNum}>{fmtNum(r.fbM3, 3)}</td>
                      <td style={tdNum}>{fmtNum(r.coreM3, 3)}</td>
                      <td style={tdNum}>{fmtNum(r.plywoodM3, 3)}</td>
                      <td style={{ ...tdNum, fontWeight: '700' }}>{fmtNum(r.totalM3, 3)}</td>
                      <td style={tdStyle}><AuditCell row={r} /></td>
                      {renderActions('wip', r)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {reportType === 'gabungan' && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                    <th style={thStyle}>Tanggal</th>
                    <th style={thStyle}>Shift Produksi</th>
                    <th style={thNum}>Rotary (M³)</th>
                    <th style={thNum}>STBJ (Pcs)</th>
                    <th style={thNum}>STBJ (M³)</th>
                    <th style={thNum}>WIP F/B</th>
                    <th style={thNum}>WIP Core</th>
                    <th style={thNum}>WIP Ply</th>
                    <th style={thNum}>Total WIP (M³)</th>
                    <th style={thStyle}>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {combinedRows.map((row) => (
                    <tr key={row.key} className="lap-row" style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={tdStyle}>{row.tanggal}</td>
                      <td style={tdStyle}>
                        {row.ps.length > 0 ? (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {row.ps.map((p) => (
                              <ShiftTag key={p.id} shift={p.shift} />
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#9ca3af', fontSize: '12px' }}>-</span>
                        )}
                      </td>
                      {row.ps.length > 0 ? (
                        <>
                          <td style={tdNum}>{fmtNum(sumOf(row.ps, 'inputRotaryM3'), 3)}</td>
                          <td style={tdNum}>{fmtInt(sumOf(row.ps, 'totalStbjPcs'))}</td>
                          <td style={{ ...tdNum, fontWeight: '700' }}>{fmtNum(sumOf(row.ps, 'totalStbjM3'), 3)}</td>
                        </>
                      ) : (
                        <td colSpan={3} style={{ ...tdStyle, textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>
                          belum ada data produksi
                        </td>
                      )}
                      {row.w ? (
                        <>
                          <td style={tdNum}>{fmtNum(row.w.fbM3, 3)}</td>
                          <td style={tdNum}>{fmtNum(row.w.coreM3, 3)}</td>
                          <td style={tdNum}>{fmtNum(row.w.plywoodM3, 3)}</td>
                          <td style={{ ...tdNum, fontWeight: '700' }}>{fmtNum(row.w.totalM3, 3)}</td>
                        </>
                      ) : (
                        <td colSpan={4} style={{ ...tdStyle, textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>
                          belum ada data stok WIP
                        </td>
                      )}
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          {row.ps.map((p) => (
                            <button key={p.id} type="button" onClick={() => openDetail('produksi', p)} style={btnDetail}>
                              <Factory size={12} />
                              Produksi {shortShift(p.shift)}
                            </button>
                          ))}
                          {row.w && (
                            <button type="button" onClick={() => openDetail('wip', row.w)} style={btnDetail}>
                              <Boxes size={12} />
                              WIP
                            </button>
                          )}
                          {canEditOrDelete && (row.ps.length > 0 || row.w) && (
                            <button type="button" onClick={() => handleDeleteBoth(row)} style={btnDelete}>
                              <Trash2 size={12} />
                              Hapus Semua
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {reportType === 'gabungan' && (oldCountP > 0 || oldCountW > 0) && (
          <p style={{ marginTop: '12px', fontSize: '12px', color: '#6b7280' }}>
            Tampilan gabungan memakai versi terbaru (produksi per shift, WIP per hari). Ada {oldCountP} versi lama produksi dan {oldCountW}{' '}
            versi lama WIP — buka tab Laporan Produksi / Stok WIP untuk melihat atau menghapusnya.
          </p>
        )}
      </div>

        </>
      )}

      {/* Modal Detail */}
      {detail && (
        <div
          onClick={() => setDetail(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(17,24,39,0.55)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'white',
              borderRadius: '12px',
              width: 'min(1000px, 100%)',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                padding: '14px 18px',
                borderBottom: '1px solid #e5e7eb',
              }}
            >
              <div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: '#11251b' }}>
                  Detail {detail.type === 'wip' ? 'Stok WIP' : 'Produksi Harian'}
                  <VersionBadge row={detail.row} />
                </div>
                <div style={{ fontSize: '12px', color: '#6b7280' }}>
                  {rowLabel(detail.row)}
                  {detail.record?.updated_at
                    ? ` • terakhir diubah ${new Date(detail.record.updated_at).toLocaleString('id-ID')}`
                    : ''}
                </div>
                {detail.record && (
                  <div style={{ fontSize: '12px', color: '#4b5563', marginTop: '2px' }}>
                    Diinput oleh{' '}
                    <strong>{detail.record.created_by_name || 'tidak tercatat'}</strong>
                    {detail.record.created_at ? ` • ${fmtWaktu(detail.record.created_at)}` : ''}
                    {isEdited(detail.record.created_at, detail.record.updated_at) && detail.record.updated_by_name
                      ? ` • diubah terakhir oleh ${detail.record.updated_by_name} (${fmtWaktu(detail.record.updated_at)})`
                      : ''}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {canEditOrDelete && (
                  <>
                    <button type="button" onClick={() => handleEdit(detail.type, detail.row)} style={btnEdit}>
                      <Pencil size={12} />
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDelete(detail.type, detail.row)} style={btnDelete}>
                      <Trash2 size={12} />
                      Hapus
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Tutup"
                  style={{ ...btnEdit, padding: '5px 7px' }}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div style={{ padding: '14px 18px', overflowY: 'auto' }}>
              {detailLoading && <div style={{ fontSize: '13px' }}>Memuat detail...</div>}
              {detailError && <div style={{ fontSize: '13px', color: '#b91c1c' }}>{detailError}</div>}
              {detail.record &&
                (detail.type === 'wip' ? (
                  <WipDetail record={detail.record} />
                ) : (
                  <ProduksiDetail record={detail.record} rendFbTotal={detail.rendFbTotal} />
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
