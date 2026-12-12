import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Download, Loader2, Shield, Eye, Pencil, Trash2, X, PackagePlus, PackageMinus, FileText, Layers, Boxes, CalendarRange,
  Printer,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { toYmd, fmtTanggal, fmtNum, fmtRp, downloadFile } from '../lib/gudang';
import { printDocument } from '../lib/print';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import GudangDayModal from './GudangDayModal';
import GudangSummary from './GudangSummary';

const lastDay = (y, m) => new Date(y, m, 0).getDate();
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const dayName = (ymd) => HARI[new Date(`${ymd}T00:00:00`).getDay()];

function presetsFor(today) {
  const d = new Date(today);
  const ago = (n) => { const x = new Date(d); x.setDate(x.getDate() - n); return toYmd(x); };
  const ym = toYmd(d).slice(0, 7);
  const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const pym = toYmd(prev).slice(0, 7);
  return [
    { id: 'today', label: 'Hari ini', from: toYmd(d), to: toYmd(d), mode: 'harian' },
    { id: 'yesterday', label: 'Kemarin', from: ago(1), to: ago(1), mode: 'harian' },
    { id: '7d', label: '7 hari terakhir', from: ago(6), to: toYmd(d), mode: 'custom' },
    { id: '30d', label: '30 hari terakhir', from: ago(29), to: toYmd(d), mode: 'custom' },
    { id: 'thismonth', label: 'Bulan ini', from: `${ym}-01`, to: toYmd(d), mode: 'custom' },
    { id: 'lastmonth', label: 'Bulan lalu', from: `${pym}-01`, to: `${pym}-${lastDay(prev.getFullYear(), prev.getMonth() + 1)}`, mode: 'custom' },
  ];
}

// Tombol aksi: selalu ikon + TULISAN (supaya jelas untuk semua pengguna)
function Act({ icon: Icon, label, onClick, danger, title }) {
  return (
    <button type="button" className={`btn btn-sm ${danger ? 'u-del' : 'btn-secondary'}`} title={title || label} onClick={onClick}><Icon size={14} /> {label}</button>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="modal-card gd-day-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head">
          <div className="modal-title">{title}</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}><X size={14} /> Tutup</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---- Print / simpan PDF Laporan Gudang ------------------------------------------------------
// Kolom sama dengan export Excel: role yang boleh melihat harga mendapat versi harga / nilai.
function buildPrintSections({ want, stokFilter, masuk, keluar, sumRows, pM, pK }) {
  const sections = [];
  const sumOf = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  if (want.masuk) {
    if (pM.viewHarga) {
      sections.push({
        title: 'Transaksi Masuk Harga',
        columns: [{ label: 'Tanggal', align: 'center' }, { label: 'No SJ' }, { label: 'Kode', align: 'center' }, { label: 'Nama Barang' }, { label: 'UoM', align: 'center' }, { label: 'Qty', align: 'right' }, { label: 'Harga Satuan', align: 'right' }, { label: 'Total Harga', align: 'right' }, { label: 'Nama Supplier' }],
        rows: masuk.map((r) => [fmtTanggal(r.tanggal), r.no_sj || '-', r.kode_barang, r.nama_barang, r.satuan, fmtNum(r.qty), r.harga_satuan != null ? fmtRp(r.harga_satuan) : 'belum diisi', r.total_harga != null ? fmtRp(r.total_harga) : '-', r.nama_supplier || '-']),
        foot: ['', '', '', 'Total', '', '', '', fmtRp(Math.round(sumOf(masuk, 'total_harga'))), ''],
      });
    } else {
      sections.push({
        title: 'Transaksi Masuk',
        columns: [{ label: 'Tanggal', align: 'center' }, { label: 'No SJ' }, { label: 'Kode', align: 'center' }, { label: 'Nama Barang' }, { label: 'Satuan', align: 'center' }, { label: 'Qty', align: 'right' }, { label: 'Nama Supplier' }, { label: 'Nama PIC' }, { label: 'Catatan' }],
        rows: masuk.map((r) => [fmtTanggal(r.tanggal), r.no_sj || '-', r.kode_barang, r.nama_barang, r.satuan, fmtNum(r.qty), r.nama_supplier || '-', r.nama_pic || '-', r.catatan || '']),
      });
    }
  }
  if (want.keluar) {
    const base = (r) => [fmtTanggal(r.tanggal), r.no_pb || '-', r.kode_barang, r.nama_barang, fmtNum(r.qty), r.departemen || '-', r.area || '-', r.shift || '-', r.satuan];
    const cols = [{ label: 'Tanggal', align: 'center' }, { label: 'No PB' }, { label: 'Kode', align: 'center' }, { label: 'Nama Barang' }, { label: 'Qty', align: 'right' }, { label: 'Departemen' }, { label: 'Area' }, { label: 'Shift', align: 'center' }, { label: 'UoM', align: 'center' }];
    if (pK.viewConsumption) {
      sections.push({
        title: 'Transaksi Keluar Nilai',
        columns: [...cols, { label: 'Total Nilai Keluar', align: 'right' }, { label: 'Kategori' }],
        rows: keluar.map((r) => [...base(r), fmtRp(Math.round(r.consumption || 0)), r.kategori || '-']),
        foot: ['', '', '', 'Total', '', '', '', '', '', fmtRp(Math.round(sumOf(keluar, 'consumption'))), ''],
      });
    } else {
      sections.push({ title: 'Transaksi Keluar', columns: [...cols, { label: 'Kategori' }], rows: keluar.map((r) => [...base(r), r.kategori || '-']) });
    }
  }
  if (want.stok) {
    const rows = sumRows.filter((r) => (stokFilter === 'bergerak' ? r.total_masuk > 0 || r.total_keluar > 0 : stokFilter === 'restock' ? r.status === 'Restock' : true));
    const nilai = rows.length > 0 && rows[0].nilai_stok_akhir !== undefined;
    const note = stokFilter === 'bergerak' ? 'Hanya barang yang ada transaksi masuk / keluar pada periode ini.' : stokFilter === 'restock' ? 'Hanya barang dengan stok akhir di bawah minimum stok.' : '';
    const cols = [{ label: 'Kode', align: 'center' }, { label: 'Nama Barang' }, { label: 'UoM', align: 'center' }, { label: 'Stok Awal', align: 'right' }, { label: 'Penerimaan', align: 'right' }, { label: 'Pengeluaran', align: 'right' }, { label: 'Stok Akhir', align: 'right' }, { label: 'Min.', align: 'right' }, { label: 'Status', align: 'center' }];
    const base = (r) => [r.kode_barang, r.nama_barang, r.satuan, fmtNum(r.stok_awal), fmtNum(r.total_masuk), fmtNum(r.total_keluar), fmtNum(r.stok_akhir), r.minimum_stok ? fmtNum(r.minimum_stok) : '-', r.status];
    sections.push(nilai ? {
      title: 'Stok Gudang',
      note,
      columns: [...cols, { label: 'Nilai Stok Awal', align: 'right' }, { label: 'Nilai Masuk', align: 'right' }, { label: 'Harga / Unit', align: 'right' }, { label: 'Total Nilai Keluar', align: 'right' }, { label: 'Nilai Stok Akhir', align: 'right' }],
      rows: rows.map((r) => [...base(r), fmtRp(Math.round(r.nilai_stok_awal)), fmtRp(Math.round(r.nilai_masuk)), fmtRp(Math.round(r.harga_rata)), fmtRp(Math.round(r.nilai_keluar)), fmtRp(Math.round(r.nilai_stok_akhir))]),
      foot: ['', 'Total', '', '', '', '', '', '', '', fmtRp(Math.round(sumOf(rows, 'nilai_stok_awal'))), fmtRp(Math.round(sumOf(rows, 'nilai_masuk'))), '', fmtRp(Math.round(sumOf(rows, 'nilai_keluar'))), fmtRp(Math.round(sumOf(rows, 'nilai_stok_akhir')))],
    } : { title: 'Summary Gudang', note, columns: cols, rows: rows.map(base) });
  }
  return sections;
}

function PrintGudangModal({ kategori, access, pM, pK, from, to, rangeLabel, onClose }) {
  const opts = [
    pM.canView && { id: 'masuk', label: pM.viewHarga ? 'Transaksi Masuk Harga' : 'Transaksi Masuk', icon: PackagePlus },
    pK.canView && { id: 'keluar', label: pK.viewConsumption ? 'Transaksi Keluar Nilai' : 'Transaksi Keluar', icon: PackageMinus },
    access.summaryView && { id: 'stok', label: access.summaryNilai ? 'Stok Gudang' : 'Summary Gudang', icon: Boxes },
  ].filter(Boolean);
  const initial = kategori === 'gabungan' ? opts.map((o) => o.id) : [kategori === 'summary' ? 'stok' : kategori];
  const [want, setWant] = useState(() => Object.fromEntries(opts.map((o) => [o.id, initial.includes(o.id)])));
  const [stokFilter, setStokFilter] = useState('bergerak');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const any = Object.values(want).some(Boolean);

  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ from, to });
      const needTx = want.masuk || want.keluar;
      const [lap, sum] = await Promise.all([
        needTx ? apiJson(`/api/gudang/laporan?${new URLSearchParams({ type: 'gabungan', from, to })}`) : null,
        want.stok ? apiJson(`/api/gudang/summary?${qs}`) : null,
      ]);
      const sections = buildPrintSections({
        want, stokFilter, masuk: lap?.masuk || [], keluar: lap?.keluar || [], sumRows: sum?.rows || [], pM, pK,
      });
      printDocument({ title: 'Laporan Gudang SPBP', subtitle: `Periode ${rangeLabel}`, sections });
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !busy && onClose()}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="pg-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title" id="pg-title"><Printer size={18} /> Print / Simpan PDF</div>
        <p className="modal-desc">Periode <b>{rangeLabel}</b>. Di jendela print, pilih printer atau <b>Save as PDF</b> untuk menyimpan file PDF.</p>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="pg-group">
          <b>Yang dicetak</b>
          {opts.map((o) => {
            const Icon = o.icon;
            return (
              <label key={o.id} className={`pg-check ${want[o.id] ? 'on' : ''}`}>
                <input type="checkbox" checked={!!want[o.id]} onChange={(e) => setWant((w) => ({ ...w, [o.id]: e.target.checked }))} />
                <Icon size={15} /> {o.label}
              </label>
            );
          })}
        </div>
        {want.stok && (
          <div className="pg-group">
            <b>Barang di {access.summaryNilai ? 'Stok Gudang' : 'Summary Gudang'}</b>
            {[['bergerak', 'Hanya yang bergerak (ada masuk / keluar)'], ['restock', 'Hanya yang perlu restock'], ['semua', 'Semua barang (banyak halaman)']].map(([v, l]) => (
              <label key={v} className={`pg-check ${stokFilter === v ? 'on' : ''}`}>
                <input type="radio" name="pg-stok" checked={stokFilter === v} onChange={() => setStokFilter(v)} /> {l}
              </label>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={go} disabled={busy || !any}>
            {busy ? <Loader2 size={16} className="spin" /> : <Printer size={16} />} Print / PDF
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LaporanGudangPage() {
  const access = accessOf(getSessionUser());
  const today = useMemo(() => toYmd(new Date()), []);
  const presets = useMemo(() => presetsFor(today), [today]);
  const location = useLocation();
  const navigate = useNavigate();
  // Dari lonceng aktivitas: { tanggal, kind: 'masuk' | 'keluar', open } -> tampilkan tanggal itu & buka detailnya
  const fromBell = /^\d{4}-\d{2}-\d{2}$/.test(location.state?.gudang?.tanggal || '') ? location.state.gudang : null;

  const kinds = [access.masukView && 'masuk', access.keluarView && 'keluar', access.summaryView && 'summary'].filter(Boolean);
  const viewable = [kinds.length > 1 && 'gabungan', ...kinds].filter(Boolean);
  const [kategori, setKategori] = useState(viewable[0] || 'gabungan');
  const [mode, setMode] = useState(fromBell ? 'harian' : 'bulanan');
  const [dateFrom, setDateFrom] = useState(fromBell?.tanggal || `${today.slice(0, 7)}-01`);
  const [dateTo, setDateTo] = useState(fromBell?.tanggal || `${today.slice(0, 7)}-${String(lastDay(Number(today.slice(0, 4)), Number(today.slice(5, 7)))).padStart(2, '0')}`);
  const [monthVal, setMonthVal] = useState((fromBell?.tanggal || today).slice(0, 7));
  const [yearVal, setYearVal] = useState(Number((fromBell?.tanggal || today).slice(0, 4)));

  const [data, setData] = useState({ masuk: [], keluar: [], permissions: null });
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [exporting, setExporting] = useState(false);
  const [dayView, setDayView] = useState(null); // { mode: 'detail' | 'edit', kind, tanggal }
  const [sumView, setSumView] = useState(null); // { from, to, title, moving }
  const [printing, setPrinting] = useState(false);

  const rangeFrom = dateFrom && dateTo && dateFrom > dateTo ? dateTo : dateFrom;
  const rangeTo = dateFrom && dateTo && dateFrom > dateTo ? dateFrom : dateTo;
  const activePreset = presets.find((p) => p.from === dateFrom && p.to === dateTo)?.id;

  // ---- periode ----
  const applyMonth = (v) => {
    setMonthVal(v);
    if (!/^\d{4}-\d{2}$/.test(v)) return;
    const [y, m] = v.split('-').map(Number);
    setDateFrom(`${v}-01`);
    setDateTo(`${v}-${String(lastDay(y, m)).padStart(2, '0')}`);
  };
  const applyYear = (y) => {
    setYearVal(y);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return;
    setDateFrom(`${y}-01-01`);
    setDateTo(`${y}-12-31`);
  };
  const changeMode = (m) => {
    setMode(m);
    const base = rangeFrom || today;
    if (m === 'harian') { setDateFrom(base); setDateTo(base); }
    else if (m === 'bulanan') applyMonth(base.slice(0, 7));
    else if (m === 'tahunan') applyYear(Number(base.slice(0, 4)));
  };

  const loadsTransaksi = kategori !== 'summary' && (access.masukView || access.keluarView);
  const load = useCallback(async () => {
    if (!rangeFrom || !rangeTo || !loadsTransaksi) { setData({ masuk: [], keluar: [], permissions: null }); return; }
    setLoading(true);
    setLoadErr('');
    try {
      const qs = new URLSearchParams({ type: kategori, from: rangeFrom, to: rangeTo });
      setData(await apiJson(`/api/gudang/laporan?${qs}`));
    } catch (e) {
      setLoadErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [kategori, rangeFrom, rangeTo, loadsTransaksi]);

  useEffect(() => { load(); }, [load]);

  // Klik aktivitas di lonceng (juga saat sudah berada di halaman ini): pindah ke tanggal itu,
  // lalu buka Detail transaksinya begitu datanya termuat. Refresh tidak membuka ulang.
  const pendingOpen = useRef(null);
  const handledKey = useRef(null);
  useEffect(() => {
    if (!fromBell || handledKey.current === location.key) return;
    handledKey.current = location.key;
    setMode('harian');
    setDateFrom(fromBell.tanggal);
    setDateTo(fromBell.tanggal);
    setMonthVal(fromBell.tanggal.slice(0, 7));
    setYearVal(Number(fromBell.tanggal.slice(0, 4)));
    if (kategori !== 'gabungan' && kategori !== fromBell.kind) {
      setKategori(viewable.includes('gabungan') ? 'gabungan' : fromBell.kind);
    }
    pendingOpen.current = fromBell.open && viewable.includes(fromBell.kind) ? { kind: fromBell.kind, tanggal: fromBell.tanggal } : null;
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => {
    const want = pendingOpen.current;
    if (!want) return;
    if ((data[want.kind] || []).some((r) => r.tanggal === want.tanggal)) {
      pendingOpen.current = null;
      setDayView({ mode: 'detail', kind: want.kind, tanggal: want.tanggal });
    } else if (!loading && data.permissions && rangeFrom === want.tanggal && rangeTo === want.tanggal) {
      pendingOpen.current = null; // datanya sudah tidak ada (mis. sudah dihapus)
    }
  }, [data, loading, rangeFrom, rangeTo]);

  const perms = data.permissions;
  const pM = perms?.masuk || { canView: access.masukView, canEdit: access.masukEdit, viewHarga: access.viewHarga, editHarga: access.editHarga };
  const pK = perms?.keluar || { canView: access.keluarView, canEdit: access.keluarEdit, viewConsumption: access.viewConsumption };
  const showMasuk = (kategori === 'gabungan' || kategori === 'masuk') && pM.canView;
  const showKeluar = (kategori === 'gabungan' || kategori === 'keluar') && pK.canView;
  const showSummaryCol = kategori === 'gabungan' && access.summaryView;
  const both = showMasuk && showKeluar;

  const tabs = [
    { id: 'gabungan', label: 'Semua', icon: Layers },
    { id: 'masuk', label: 'Transaksi Masuk', icon: PackagePlus },
    { id: 'keluar', label: 'Transaksi Keluar', icon: PackageMinus },
    { id: 'summary', label: 'Summary Stok', icon: Boxes },
  ].filter((t) => viewable.includes(t.id));

  // ---- satu baris per tanggal ----
  const days = useMemo(() => {
    const map = new Map();
    const put = (kind, r) => {
      if (!map.has(r.tanggal)) map.set(r.tanggal, { tanggal: r.tanggal, masuk: [], keluar: [] });
      map.get(r.tanggal)[kind].push(r);
    };
    data.masuk.forEach((r) => put('masuk', r));
    data.keluar.forEach((r) => put('keluar', r));
    return [...map.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }, [data]);

  const KIND_LABEL = { masuk: 'Transaksi Masuk', keluar: 'Transaksi Keluar' };

  // Hapus satu jenis transaksi pada satu tanggal ("Hapus") atau keduanya ("Hapus Semua")
  const removeDay = async (day, kinds) => {
    const lines = kinds.map((k) => `• ${KIND_LABEL[k]}: ${fmtNum(day[k].length)} baris`).join('\n');
    const ok = await confirmDialog({
      title: kinds.length > 1 ? 'Hapus semua data tanggal ini?' : `Hapus ${KIND_LABEL[kinds[0]]}?`,
      message: `Tanggal ${fmtTanggal(day.tanggal)}\n${lines}\n\nData akan dihapus permanen dan tidak bisa dikembalikan.`,
      confirmText: kinds.length > 1 ? 'Hapus semua' : 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      for (const k of kinds) {
        await apiJson(`/api/gudang/${k}?${new URLSearchParams({ from: day.tanggal, to: day.tanggal })}`, { method: 'DELETE' });
      }
      toast.success('Data dihapus', `${kinds.map((k) => KIND_LABEL[k]).join(' + ')} · ${fmtTanggal(day.tanggal)}`);
    } catch (e) {
      toast.error('Gagal menghapus', e.message);
    }
    await load();
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/gudang/laporan/export?${new URLSearchParams({ type: kategori, from: rangeFrom, to: rangeTo })}`, 'Laporan-Gudang.xlsx');
    } catch (e) {
      toast.error('Export gagal', e.message);
    } finally {
      setExporting(false);
    }
  };

  if (!access.canLaporanGudang) {
    return (
      <div className="page-scroll">
        <div className="content-card">
          <div className="empty-state">
            <Shield size={35} />
            <h3>Akses Ditolak</h3>
            <p>Laporan Gudang hanya untuk role gudang (Masuk, Keluar, Finance, Master Gudang), Manager, dan Admin.</p>
          </div>
        </div>
      </div>
    );
  }

  const rangeLabel = rangeFrom === rangeTo ? fmtTanggal(rangeFrom) : `${fmtTanggal(rangeFrom)} – ${fmtTanggal(rangeTo)}`;

  // Tombol aksi satu jenis transaksi pada satu tanggal
  const kindActions = (day, kind, p) => {
    if (day[kind].length === 0) return <span className="u-muted">–</span>;
    return (
      <div className="u-actions gd-day-actions">
        <Act icon={Eye} label="Detail" onClick={() => setDayView({ mode: 'detail', kind, tanggal: day.tanggal })} />
        {(p.canEdit || (kind === 'masuk' && p.editHarga)) && (
          <Act icon={Pencil} label={!p.canEdit ? 'Isi Harga' : 'Edit'} title={!p.canEdit ? 'Isi / ubah harga transaksi masuk tanggal ini' : 'Edit'} onClick={() => setDayView({ mode: 'edit', kind, tanggal: day.tanggal })} />
        )}
        {p.canEdit && <Act icon={Trash2} label="Hapus" danger onClick={() => removeDay(day, [kind])} />}
      </div>
    );
  };
  const deleteAllKinds = (d) => ['masuk', 'keluar'].filter((k) => (k === 'masuk' ? showMasuk && pM.canEdit : showKeluar && pK.canEdit) && d[k].length > 0);
  const showDeleteAll = both && ((showMasuk && pM.canEdit) || (showKeluar && pK.canEdit));
  const colSpan = 1 + (showMasuk ? 1 : 0) + (showKeluar ? 1 : 0) + (showSummaryCol ? 1 : 0) + (showDeleteAll ? 1 : 0);

  return (
    <div className="page-scroll users-page gd-page gd-laporan">
      <div className="welcome-section">
        <div>
          <h1>Laporan Gudang</h1>
          <p>Transaksi masuk, transaksi keluar, dan summary stok gudang SPBP.</p>
        </div>
        <div className="head-actions">
          {access.masukCreate && <Link to="/transaksi-masuk" className="btn btn-secondary"><PackagePlus size={15} /> Input Masuk</Link>}
          {access.keluarCreate && <Link to="/transaksi-keluar" className="btn btn-secondary"><PackageMinus size={15} /> Input Keluar</Link>}
        </div>
      </div>

      <div className="content-card gd-filter">
        <div className="gd-filter-top">
          {tabs.length > 1 ? (
            <div className="gd-seg" role="tablist" aria-label="Kategori laporan">
              {tabs.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.id} type="button" role="tab" aria-selected={kategori === t.id} className={kategori === t.id ? 'on' : ''} onClick={() => setKategori(t.id)}>
                    <Icon size={15} /> {t.label}
                  </button>
                );
              })}
            </div>
          ) : <span />}
          <div className="gd-export-group">
            <button type="button" className="btn btn-secondary" onClick={() => setPrinting(true)} disabled={!rangeFrom || !rangeTo}>
              <Printer size={15} /> Print / PDF
            </button>
            <button type="button" className="btn btn-primary gd-export" onClick={exportExcel} disabled={exporting || !rangeFrom || !rangeTo}>
              {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Excel
            </button>
          </div>
        </div>

        <div className="gd-filter-row">
          <div className="gd-seg sm" role="tablist" aria-label="Periode">
            {[['harian', 'Harian'], ['custom', 'Custom'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'on' : ''} onClick={() => changeMode(id)}>{label}</button>
            ))}
          </div>
          <div className="gd-dates">
            {mode === 'harian' && <input className="input" type="date" aria-label="Tanggal" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setDateTo(e.target.value); }} />}
            {mode === 'custom' && (
              <>
                <input className="input" type="date" aria-label="Dari tanggal" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                <span className="gd-dash">–</span>
                <input className="input" type="date" aria-label="Sampai tanggal" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </>
            )}
            {mode === 'bulanan' && <input className="input" type="month" aria-label="Bulan" value={monthVal} onChange={(e) => applyMonth(e.target.value)} />}
            {mode === 'tahunan' && <input className="input gd-year" type="number" min="2000" max="2100" aria-label="Tahun" value={yearVal} onChange={(e) => applyYear(Number(e.target.value))} />}
          </div>
          {(mode === 'harian' || mode === 'custom') && (
            <div className="gd-presets">
              {presets.filter((p) => p.mode === mode).map((p) => (
                <button key={p.id} type="button" className={`chip ${activePreset === p.id ? 'active' : ''}`} onClick={() => { setDateFrom(p.from); setDateTo(p.to); }}>{p.label}</button>
              ))}
            </div>
          )}
          <span className="gd-range"><CalendarRange size={14} /> {rangeLabel}</span>
        </div>
      </div>

      {loadErr && (
        <div className="alert alert-error" role="alert" style={{ margin: '14px 0' }}>
          <span>{loadErr}</span>
          <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button>
        </div>
      )}

      {kategori === 'summary' ? (
        <div className="content-card card-pad gd-block">
          <GudangSummary from={rangeFrom} to={rangeTo} />
        </div>
      ) : (
        <div className="content-card gd-block gd-tablecard">
          {loading && days.length === 0 ? (
            <div className="u-skel" style={{ padding: 16 }}>{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 44 }} />)}</div>
          ) : (
            <div className="u-table-wrap">
              <table className="stack-table gd-days">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    {showMasuk && <th><PackagePlus size={14} /> Transaksi Masuk</th>}
                    {showKeluar && <th><PackageMinus size={14} /> Transaksi Keluar</th>}
                    {showSummaryCol && <th><Boxes size={14} /> Summary Stok</th>}
                    {showDeleteAll && <th className="gd-th-right">Hapus Semua</th>}
                  </tr>
                </thead>
                <tbody>
                  {showSummaryCol && (
                    <tr className="gd-period-row">
                      <td data-label="Tanggal"><b>Seluruh periode</b><small>{rangeLabel}</small></td>
                      {showMasuk && <td data-label="Transaksi Masuk"><span className="u-muted">–</span></td>}
                      {showKeluar && <td data-label="Transaksi Keluar"><span className="u-muted">–</span></td>}
                      <td data-label="Summary Stok">
                        <div className="u-actions gd-day-actions"><Act icon={Eye} label="Detail" title="Lihat summary stok seluruh periode" onClick={() => setSumView({ from: rangeFrom, to: rangeTo, title: `Summary Stok — ${rangeLabel}`, moving: false })} /></div>
                      </td>
                      {showDeleteAll && <td />}
                    </tr>
                  )}
                  {days.map((d) => {
                    const kinds = deleteAllKinds(d);
                    return (
                      <tr key={d.tanggal}>
                        <td data-label="Tanggal"><b>{fmtTanggal(d.tanggal)}</b><small>{dayName(d.tanggal)}</small></td>
                        {showMasuk && <td data-label="Transaksi Masuk">{kindActions(d, 'masuk', pM)}</td>}
                        {showKeluar && <td data-label="Transaksi Keluar">{kindActions(d, 'keluar', pK)}</td>}
                        {showSummaryCol && (
                          <td data-label="Summary Stok">
                            <div className="u-actions gd-day-actions"><Act icon={Eye} label="Detail" title="Lihat summary stok tanggal ini" onClick={() => setSumView({ from: d.tanggal, to: d.tanggal, title: `Summary Stok — ${fmtTanggal(d.tanggal)}`, moving: true })} /></div>
                          </td>
                        )}
                        {showDeleteAll && (
                          <td data-label="Hapus Semua" className="gd-td-right">
                            {kinds.length ? <Act icon={Trash2} label="Hapus Semua" title="Hapus semua transaksi masuk + keluar pada tanggal ini" danger onClick={() => removeDay(d, kinds)} /> : <span className="u-muted">–</span>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {days.length === 0 && !loading && (
                    <tr><td colSpan={colSpan} className="gd-empty"><FileText size={26} /><b>Tidak ada data</b><span>Tidak ada transaksi gudang pada periode ini.</span></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {dayView && (
        <GudangDayModal
          key={`${dayView.mode}-${dayView.kind}-${dayView.tanggal}`}
          mode={dayView.mode}
          kind={dayView.kind}
          tanggal={dayView.tanggal}
          rows={data[dayView.kind].filter((r) => r.tanggal === dayView.tanggal)}
          perms={dayView.kind === 'masuk' ? pM : pK}
          onClose={() => setDayView(null)}
          onChanged={load}
        />
      )}

      {printing && (
        <PrintGudangModal kategori={kategori} access={access} pM={pM} pK={pK} from={rangeFrom} to={rangeTo} rangeLabel={rangeLabel} onClose={() => setPrinting(false)} />
      )}

      {sumView && (
        <Modal title={sumView.title} onClose={() => setSumView(null)}>
          <GudangSummary from={sumView.from} to={sumView.to} defaultOnlyMoving={sumView.moving} />
        </Modal>
      )}
    </div>
  );
}
