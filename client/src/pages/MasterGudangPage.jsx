import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Warehouse, Search, Plus, Pencil, Trash2, Download, Tags, X, Loader2, Shield, Lock,
  ChevronLeft, ChevronRight, PackageSearch, Save, CalendarClock, BookOpenText,
} from 'lucide-react';
import { apiJson, API_BASE, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import KartuStokModal from '../components/KartuStokModal';
import { useLiveDoing } from '../lib/liveActivity';
import { useRegisterUnsaved, guardClose } from '../lib/unsavedGuard';

const PAGE_SIZE = 50;

const fmtNum = (v) =>
  v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 4 });
const fmtRp = (v) => (v === null || v === undefined ? '-' : `Rp ${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`);

// Daftar isian (datalist): satu nilai per ejaan huruf besar/kecil, yang paling sering dipakai ("Pcs", bukan "PCS"/"pCS")
function commonValues(values) {
  const byLower = new Map();
  values.forEach((v) => {
    if (!v) return;
    const k = v.toLowerCase();
    const m = byLower.get(k) || new Map();
    m.set(v, (m.get(v) || 0) + 1);
    byLower.set(k, m);
  });
  return [...byLower.values()]
    .map((m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0][0])
    .sort((a, b) => a.localeCompare(b, 'id'));
}

const emptyForm = () => ({ prefix: '', nomor: '', nama_barang: '', satuan: '', qty_awal: '', kategori: '', minimum_stok: '', harga_barang: '' });

export default function MasterGudangPage() {
  const user = getSessionUser();
  const access = accessOf(user);
  const location = useLocation();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [kode, setKode] = useState([]);
  const [perms, setPerms] = useState(null);
  const [periode, setPeriode] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [query, setQuery] = useState('');
  const [kodeFilter, setKodeFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [form, setForm] = useState(null); // { mode: 'add' | 'edit', original?, values }
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [showKode, setShowKode] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [busyKode, setBusyKode] = useState(null);
  const [kartu, setKartu] = useState(null); // { kode, nama } -> Kartu Stok

  const load = async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadErr('');
    }
    try {
      const data = await apiJson('/api/gudang/master');
      setItems(data.items || []);
      setKode(data.kode || []);
      setPerms(data.permissions || null);
      setPeriode(data.periode_aktif || '');
    } catch (e) {
      setLoadErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Dari lonceng aktivitas: { cari: kode barang } atau { kode: awalan } -> langsung tersaring ke barang itu
  const handledKey = useRef(null);
  useEffect(() => {
    const m = location.state?.master;
    if (!m || handledKey.current === location.key) return;
    handledKey.current = location.key;
    setQuery(m.cari || '');
    setKodeFilter(m.kode || 'all');
    setPage(1);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // Hak akses dari server menang; tampilan awal memakai tebakan dari role di browser
  const canEditData = perms ? perms.canEditData : access.masterEditData;
  const canViewHarga = perms ? perms.canViewHarga : access.masterViewHarga;
  const canEditHarga = perms ? perms.canEditHarga : access.masterEditHarga;
  // Terlihat di Manajemen User (kolom Kehadiran)
  useLiveDoing(form
    ? (form.mode === 'add' ? 'Menambah barang baru' : `${canEditData ? 'Mengedit barang' : 'Mengisi harga'} ${form.original?.kode_barang || ''}`.trim())
    : showKode ? 'Mengelola kode & detail barang' : null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (kodeFilter !== 'all' && !it.kode_barang.startsWith(kodeFilter)) return false;
      if (!q) return true;
      return it.kode_barang.toLowerCase().includes(q) || it.nama_barang.toLowerCase().includes(q);
    });
  }, [items, query, kodeFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  useEffect(() => { setPage(1); }, [query, kodeFilter]);

  const stats = useMemo(() => ({
    total: items.length,
    kode: kode.length,
    tanpaHarga: items.filter((it) => !it.harga_barang).length,
  }), [items, kode]);

  const satuanOptions = useMemo(() => commonValues(items.map((i) => i.satuan)), [items]);
  const kategoriOptions = useMemo(() => [...new Set(kode.map((k) => k.detail))].sort((a, b) => a.localeCompare(b, 'id')), [kode]);

  // Nomor berikutnya untuk tiap awalan kode (SPR930 -> SPR931)
  const nextNumber = useMemo(() => {
    const max = {};
    items.forEach((it) => {
      const n = parseInt(it.kode_barang.slice(3), 10);
      if (Number.isFinite(n)) max[it.kode_barang.slice(0, 3)] = Math.max(max[it.kode_barang.slice(0, 3)] || 0, n);
    });
    return (prefix) => String((max[prefix] || 0) + 1).padStart(3, '0');
  }, [items]);

  // ---- Form tambah / ubah barang ----
  const openAdd = () => {
    const prefix = kodeFilter !== 'all' ? kodeFilter : kode[0]?.kode || '';
    const values = { ...emptyForm(), prefix, nomor: prefix ? nextNumber(prefix) : '', kategori: kode.find((k) => k.kode === prefix)?.detail || '' };
    setForm({ mode: 'add', values, initial: values });
    setFormErr('');
  };
  const openEdit = (it) => {
    const values = {
      ...emptyForm(),
      nama_barang: it.nama_barang,
      satuan: it.satuan,
      qty_awal: String(it.qty_awal ?? ''),
      kategori: it.kategori,
      minimum_stok: String(it.minimum_stok ?? ''),
      harga_barang: it.harga_barang === undefined ? '' : String(it.harga_barang ?? ''),
    };
    setForm({ mode: 'edit', original: it, values, initial: values });
    setFormErr('');
  };
  // Peringatan "belum disimpan": saat pindah menu / tutup tab, dan saat form ditutup (klik di luar / Batal)
  const formDirty = Boolean(form) && JSON.stringify(form.values) !== JSON.stringify(form.initial);
  useRegisterUnsaved(formDirty);
  const closeForm = () => guardClose(formDirty && !saving, () => setForm(null));

  const setVal = (k, v) => setForm((f) => ({ ...f, values: { ...f.values, [k]: v } }));
  // Ganti kode awalan -> nomor berikutnya & kategori ikut menyesuaikan Detail kode itu
  const changePrefix = (prefix) => setForm((f) => ({ ...f, values: { ...f.values, prefix, nomor: nextNumber(prefix), kategori: kode.find((k) => k.kode === prefix)?.detail || f.values.kategori } }));
  // Sebaliknya juga (hanya saat menambah barang; kode barang yang sudah ada tidak berubah). Kode yang sudah cocok dibiarkan.
  const changeKategori = (kategori) => setForm((f) => {
    const values = { ...f.values, kategori };
    const cocok = kode.filter((k) => k.detail === kategori);
    if (f.mode === 'add' && cocok.length && !cocok.some((k) => k.kode === values.prefix)) {
      values.prefix = cocok[0].kode;
      values.nomor = nextNumber(values.prefix);
    }
    return { ...f, values };
  });

  const submitForm = async (e) => {
    e.preventDefault();
    const v = form.values;
    setFormErr('');
    const adding = form.mode === 'add';
    if (adding && !v.prefix) return setFormErr('Pilih kode awalan barang.');
    if (adding && !/^\d{1,6}$/.test(v.nomor.trim())) return setFormErr('Nomor kode harus berupa angka.');
    if (canEditData) {
      if (!v.nama_barang.trim()) return setFormErr('Nama barang wajib diisi.');
      if (!v.satuan.trim()) return setFormErr('Satuan / UoM wajib diisi.');
      if (!v.kategori) return setFormErr('Pilih kategori.');
    }

    const body = {};
    if (canEditData) {
      Object.assign(body, {
        nama_barang: v.nama_barang,
        satuan: v.satuan,
        qty_awal: v.qty_awal === '' ? 0 : v.qty_awal,
        kategori: v.kategori,
        minimum_stok: v.minimum_stok === '' ? 0 : v.minimum_stok,
      });
    }
    if (canEditHarga) body.harga_barang = v.harga_barang === '' ? 0 : v.harga_barang;

    setSaving(true);
    try {
      if (adding) {
        const kodeBarang = `${v.prefix}${v.nomor.trim().padStart(3, '0')}`;
        const data = await apiJson('/api/gudang/master', { method: 'POST', body: { ...body, kode_barang: kodeBarang } });
        setItems((prev) => [...prev, data.item].sort((a, b) => a.kode_barang.localeCompare(b.kode_barang)));
        setKode((prev) => prev.map((k) => (k.kode === v.prefix ? { ...k, jumlah_barang: k.jumlah_barang + 1 } : k)));
        toast.success('Barang ditambahkan', `${kodeBarang} — ${data.item.nama_barang}`);
      } else {
        const data = await apiJson(`/api/gudang/master/${encodeURIComponent(form.original.kode_barang)}`, { method: 'PUT', body });
        setItems((prev) => prev.map((it) => (it.kode_barang === data.item.kode_barang ? data.item : it)));
        toast.success('Perubahan disimpan', `${data.item.kode_barang} — ${data.item.nama_barang}`);
      }
      setForm(null);
    } catch (err) {
      setFormErr(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (it) => {
    const ok = await confirmDialog({
      title: 'Hapus barang?',
      message: `${it.kode_barang} — ${it.nama_barang}\nakan dihapus dari Master Gudang dan tidak bisa dikembalikan.`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiJson(`/api/gudang/master/${encodeURIComponent(it.kode_barang)}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.kode_barang !== it.kode_barang));
      setKode((prev) => prev.map((k) => (k.kode === it.kode_barang.slice(0, 3) ? { ...k, jumlah_barang: Math.max(0, k.jumlah_barang - 1) } : k)));
      toast.success('Barang dihapus', it.kode_barang);
    } catch (err) {
      toast.error('Gagal menghapus', err.message);
    }
  };

  // ---- Kode & Detail ----
  const [newKode, setNewKode] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [kodeErr, setKodeErr] = useState('');
  const [editDetail, setEditDetail] = useState({}); // { SPR: 'teks baru' }

  const addKode = async (e) => {
    e.preventDefault();
    setKodeErr('');
    const k = newKode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(k)) return setKodeErr('Kode harus tepat 3 huruf, contoh: SPR.');
    if (!newDetail.trim()) return setKodeErr('Detail wajib diisi.');
    setBusyKode('new');
    try {
      const data = await apiJson('/api/gudang/master/kode', { method: 'POST', body: { kode: k, detail: newDetail } });
      setKode((prev) => [...prev, data.kode].sort((a, b) => a.kode.localeCompare(b.kode)));
      setNewKode('');
      setNewDetail('');
      toast.success('Kode ditambahkan', `${data.kode.kode} = ${data.kode.detail}`);
    } catch (err) {
      setKodeErr(err.message);
    } finally {
      setBusyKode(null);
    }
  };

  const saveDetail = async (k) => {
    const detail = (editDetail[k.kode] ?? k.detail).trim();
    if (!detail || detail === k.detail) {
      setEditDetail((p) => { const n = { ...p }; delete n[k.kode]; return n; });
      return;
    }
    setBusyKode(k.kode);
    try {
      await apiJson(`/api/gudang/master/kode/${k.kode}`, { method: 'PUT', body: { detail } });
      setKode((prev) => prev.map((x) => (x.kode === k.kode ? { ...x, detail } : x)));
      setItems((prev) => prev.map((it) => (it.kode_barang.startsWith(k.kode) ? { ...it, detail } : it)));
      setEditDetail((p) => { const n = { ...p }; delete n[k.kode]; return n; });
      toast.success('Detail diperbarui', `${k.kode} = ${detail}`);
    } catch (err) {
      toast.error('Gagal menyimpan', err.message);
    } finally {
      setBusyKode(null);
    }
  };

  const removeKode = async (k) => {
    const ok = await confirmDialog({
      title: 'Hapus kode?',
      message: `Kode ${k.kode} (${k.detail}) akan dihapus dari tabel bantu.`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    setBusyKode(k.kode);
    try {
      await apiJson(`/api/gudang/master/kode/${k.kode}`, { method: 'DELETE' });
      setKode((prev) => prev.filter((x) => x.kode !== k.kode));
      if (kodeFilter === k.kode) setKodeFilter('all');
      toast.success('Kode dihapus', k.kode);
    } catch (err) {
      toast.error('Gagal menghapus kode', err.message);
    } finally {
      setBusyKode(null);
    }
  };

  // ---- Export Excel ----
  const exportExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch(`${API_BASE}/api/gudang/master/export`);
      if (!res.ok) {
        const msg = (await res.json().catch(() => ({}))).message;
        throw new Error(msg || `Gagal membuat file Excel (HTTP ${res.status}).`);
      }
      const cd = res.headers.get('Content-Disposition') || '';
      const m = /filename="?([^";]+)"?/.exec(cd);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = m ? m[1] : 'Master-Barang.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      toast.error('Export gagal', err.message);
    } finally {
      setExporting(false);
    }
  };

  if (!access.canMasterGudang) {
    return (
      <div className="page-scroll">
        <div className="content-card">
          <div className="empty-state">
            <Shield size={35} />
            <h3>Akses Ditolak</h3>
            <p>Halaman Master Gudang hanya untuk role Master Gudang, Gudang Finance, Manager, dan Admin.</p>
          </div>
        </div>
      </div>
    );
  }

  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const periodeLabel = /^\d{4}-\d{2}/.test(periode) ? `${BLN[Number(periode.slice(5, 7)) - 1]} ${periode.slice(0, 4)}` : '';
  const periodeShort = periodeLabel ? `${periodeLabel.slice(0, 3)} ${periode.slice(0, 4)}` : '';
  const readOnlyNote = !canEditData && canEditHarga
    ? 'Role Anda (Gudang Finance) hanya dapat mengedit harga barang.'
    : canEditData && !canViewHarga
      ? 'Role Anda (Master Gudang) tidak dapat melihat atau mengedit harga barang.'
      : !canEditData && !canEditHarga
        ? 'Anda hanya dapat melihat dan export data Master Gudang.'
        : '';

  const fv = form?.values;
  const dataLocked = form && !canEditData; // finance: hanya harga yang bisa diisi

  return (
    <div className="page-scroll users-page mg-page">
      <div className="welcome-section">
        <div>
          <h1>Master Gudang</h1>
          <p>Daftar barang inventory SPBP — dasar untuk transaksi masuk, transaksi keluar, dan ringkasan stok.</p>
          {readOnlyNote && <p className="mg-note"><Lock size={13} /> {readOnlyNote}</p>}
          {periodeLabel && (
            <p className="mg-periode"><CalendarClock size={14} /><span>Qty Awal = stok awal <b>{periodeLabel}</b>. Setiap tanggal 1 otomatis diganti dengan stok akhir hari terakhir bulan sebelumnya.</span></p>
          )}
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={exportExcel} disabled={exporting || loading}>
            {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Export Excel
          </button>
          {canEditData && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => { setKodeErr(''); setShowKode(true); }}>
                <Tags size={15} /> Kode &amp; Detail
              </button>
              <button type="button" className="btn btn-primary" onClick={openAdd} disabled={kode.length === 0}>
                <Plus size={16} /> Tambah barang
              </button>
            </>
          )}
        </div>
      </div>

      <div className={`u-stats ${canViewHarga ? '' : 'mg-stats-3'}`}>
        <div><span className="u-stat-icon"><Warehouse size={18} /></span><b>{fmtNum(stats.total)}</b><small>Total barang</small></div>
        <div><span className="u-stat-icon ok"><Tags size={18} /></span><b>{stats.kode}</b><small>Jenis kode</small></div>
        <div><span className="u-stat-icon"><PackageSearch size={18} /></span><b>{fmtNum(filtered.length)}</b><small>Sesuai pencarian</small></div>
        {canViewHarga && (
          <div><span className="u-stat-icon off"><Lock size={18} /></span><b>{fmtNum(stats.tanpaHarga)}</b><small>Belum ada harga</small></div>
        )}
      </div>

      <div className="content-card card-pad">
        <div className="u-toolbar">
          <div className="card-title" style={{ margin: 0 }}><Warehouse size={18} /> Daftar Barang</div>
          <div className="u-filters">
            <div className="field-wrap u-search">
              <Search size={15} className="field-icon" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari kode / nama barang" aria-label="Cari barang" />
            </div>
            <select className="input u-role-filter" value={kodeFilter} onChange={(e) => setKodeFilter(e.target.value)} aria-label="Filter kode">
              <option value="all">Semua kode</option>
              {kode.map((k) => <option key={k.kode} value={k.kode}>{k.kode} — {k.detail}</option>)}
            </select>
          </div>
        </div>

        {loadErr && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
            <span>{loadErr}</span>
            <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => load()}>Coba lagi</button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 44 }} />)}</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state" style={{ minHeight: 160 }}>
            <PackageSearch size={30} />
            <h3>{items.length === 0 ? 'Belum ada data barang' : 'Tidak ada yang cocok'}</h3>
            <p>{items.length === 0 ? 'Jalankan "npm run seed:master" di server untuk impor dari Excel, atau tambahkan barang manual.' : 'Coba kata kunci atau filter kode lain.'}</p>
          </div>
        ) : (
          <>
            <div className="u-table-wrap">
              <table className="stack-table u-table mg-table">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>Nama Barang</th>
                    <th>Satuan</th>
                    <th className="num" title={periodeLabel ? `Stok awal ${periodeLabel}` : undefined}>Qty Awal{periodeShort ? <small className="mg-th-sub">{periodeShort}</small> : null}</th>
                    <th>Kategori</th>
                    {canViewHarga && <th className="num">Harga Barang</th>}
                    <th className="num">Min. Stok</th>
                    <th>Detail</th>
                    <th className="u-act-col">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((it) => (
                    <tr key={it.kode_barang}>
                      <td data-label="Kode"><b className="mg-kode">{it.kode_barang}</b></td>
                      <td data-label="Nama Barang" className="mg-nama">{it.nama_barang}</td>
                      <td data-label="Satuan">{it.satuan || '-'}</td>
                      <td data-label="Qty Awal" className={`num ${it.qty_awal < 0 ? 'mg-neg' : ''}`} title={it.qty_awal < 0 ? 'Minus: pengeluaran tercatat lebih besar dari stok — mohon dicek' : undefined}>{fmtNum(it.qty_awal)}</td>
                      <td data-label="Kategori">{it.kategori ? <span className="mg-pill">{it.kategori}</span> : '-'}</td>
                      {canViewHarga && <td data-label="Harga Barang" className="num">{it.harga_barang ? fmtRp(it.harga_barang) : <span className="u-muted">-</span>}</td>}
                      <td data-label="Min. Stok" className="num">{it.minimum_stok ? fmtNum(it.minimum_stok) : <span className="u-muted">-</span>}</td>
                      <td data-label="Detail">{it.detail || <span className="u-muted">-</span>}</td>
                      <td data-label="Aksi" className="u-act-col">
                        <div className="u-actions gd-day-actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setKartu({ kode: it.kode_barang, nama: it.nama_barang })} title={`Kartu stok ${it.kode_barang}: semua masuk & keluar`} aria-label={`Kartu stok ${it.kode_barang}`}>
                            <BookOpenText size={14} /> Kartu Stok
                          </button>
                          {(canEditData || canEditHarga) && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(it)} title={canEditData ? 'Edit barang' : 'Edit harga'} aria-label={`Edit ${it.kode_barang}`}>
                              <Pencil size={14} /> {canEditData ? 'Edit' : 'Edit harga'}
                            </button>
                          )}
                          {canEditData && (
                            <button type="button" className="btn btn-sm u-del" onClick={() => handleDelete(it)} title="Hapus barang" aria-label={`Hapus ${it.kode_barang}`}>
                              <Trash2 size={14} /> Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <div className="mg-pager">
                <span>{(curPage - 1) * PAGE_SIZE + 1}–{Math.min(curPage * PAGE_SIZE, filtered.length)} dari {fmtNum(filtered.length)}</span>
                <div>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={curPage <= 1} onClick={() => setPage(curPage - 1)} ><ChevronLeft size={15} /> Sebelumnya</button>
                  <b>Hal. {curPage} / {pageCount}</b>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={curPage >= pageCount} onClick={() => setPage(curPage + 1)} ><span>Berikutnya</span> <ChevronRight size={15} /></button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {form && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !saving && closeForm()}>
          <form className="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="mg-title" onMouseDown={(e) => e.stopPropagation()} onSubmit={submitForm} noValidate>
            <div className="modal-title" id="mg-title">
              {form.mode === 'add' ? 'Tambah barang' : `Edit barang — ${form.original.kode_barang}`}
            </div>
            {dataLocked && <p className="modal-desc">Anda hanya dapat mengedit <b>harga barang</b>. Kolom lain hanya untuk dilihat.</p>}
            {formErr && <div className="alert alert-error" role="alert">{formErr}</div>}

            <div className="mg-form-grid">
              <div className="form-field">
                <label htmlFor="mg-prefix">Kode barang</label>
                {form.mode === 'add' ? (
                  <div className="mg-kode-input">
                    <select id="mg-prefix" className="input" value={fv.prefix} onChange={(e) => changePrefix(e.target.value)}>
                      {kode.map((k) => <option key={k.kode} value={k.kode}>{k.kode} — {k.detail}</option>)}
                    </select>
                    <input className="input" inputMode="numeric" value={fv.nomor} maxLength={6} aria-label="Nomor kode"
                      onChange={(e) => setVal('nomor', e.target.value.replace(/\D/g, ''))} />
                  </div>
                ) : (
                  <input id="mg-prefix" className="input" value={form.original.kode_barang} readOnly disabled />
                )}
                {form.mode === 'add' && <div className="field-hint">Hasil: <b>{fv.prefix}{(fv.nomor || '').padStart(3, '0')}</b> (nomor otomatis berikutnya, boleh diubah)</div>}
              </div>
              <div className="form-field mg-wide">
                <label htmlFor="mg-nama">Nama barang</label>
                <input id="mg-nama" className="input" value={fv.nama_barang} maxLength={200} disabled={dataLocked}
                  onChange={(e) => setVal('nama_barang', e.target.value)} autoFocus={form.mode === 'add'} />
              </div>
              <div className="form-field">
                <label htmlFor="mg-satuan">Satuan / UoM</label>
                <input id="mg-satuan" className="input" list="mg-satuan-list" value={fv.satuan} maxLength={30} disabled={dataLocked}
                  onChange={(e) => setVal('satuan', e.target.value.toUpperCase())} placeholder="PCS, METER, KG…" />
                <datalist id="mg-satuan-list">{satuanOptions.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
              <div className="form-field">
                <label htmlFor="mg-qty">Qty awal{periodeLabel ? ` (${periodeLabel})` : ''}</label>
                <input id="mg-qty" className="input" type="number" step="any" value={fv.qty_awal} disabled={dataLocked}
                  onChange={(e) => setVal('qty_awal', e.target.value)} placeholder="0" />
              </div>
              <div className="form-field">
                <label htmlFor="mg-kat">Kategori</label>
                <select id="mg-kat" className="input" value={fv.kategori} disabled={dataLocked} onChange={(e) => changeKategori(e.target.value)}>
                  {!kategoriOptions.includes(fv.kategori) && <option value={fv.kategori}>{fv.kategori || '— pilih kategori —'}</option>}
                  {kategoriOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <div className="field-hint">Pilihan diambil dari Kode &amp; Detail.</div>
              </div>
              <div className="form-field">
                <label htmlFor="mg-min">Minimum stok</label>
                <input id="mg-min" className="input" type="number" min="0" step="any" value={fv.minimum_stok} disabled={dataLocked}
                  onChange={(e) => setVal('minimum_stok', e.target.value)} placeholder="0" />
              </div>
              {canViewHarga && (
                <div className="form-field">
                  <label htmlFor="mg-harga">Harga barang</label>
                  <span className="rp-field">
                    <span className="rp-pre">Rp</span>
                    <input id="mg-harga" className="input" type="number" min="0" step="any" value={fv.harga_barang} disabled={!canEditHarga}
                      onChange={(e) => setVal('harga_barang', e.target.value)} placeholder="0" autoFocus={form.mode === 'edit' && dataLocked} />
                  </span>
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={saving}><X size={16} /> Batal</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {kartu && <KartuStokModal kode={kartu.kode} nama={kartu.nama} onClose={() => setKartu(null)} />}

      {showKode && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setShowKode(false)}>
          <div className="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="mk-title" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mg-modal-head">
              <div className="modal-title" id="mk-title">Kode &amp; Detail</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowKode(false)}><X size={14} /> Tutup</button>
            </div>
            <p className="modal-desc">
              Tiga huruf awal kode barang menentukan <b>Detail</b>-nya (tabel bantu di Excel). Tambahkan kode baru bila ada jenis barang baru.
            </p>
            <div className="mg-kode-list">
              {kode.map((k) => (
                <div key={k.kode} className="mg-kode-row">
                  <b className="mg-kode">{k.kode}</b>
                  <input className="input" value={editDetail[k.kode] ?? k.detail} maxLength={60} aria-label={`Detail ${k.kode}`}
                    onChange={(e) => setEditDetail((p) => ({ ...p, [k.kode]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveDetail(k); }} />
                  <small>{k.jumlah_barang} barang</small>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busyKode === k.kode || (editDetail[k.kode] ?? k.detail).trim() === k.detail} onClick={() => saveDetail(k)}>
                    <Save size={14} /> Simpan
                  </button>
                  <button type="button" className="btn btn-sm u-del" disabled={busyKode === k.kode || k.jumlah_barang > 0}
                    title={k.jumlah_barang > 0 ? 'Masih dipakai barang' : 'Hapus kode'} onClick={() => removeKode(k)} aria-label={`Hapus kode ${k.kode}`}>
                    <Trash2 size={14} /> Hapus
                  </button>
                </div>
              ))}
            </div>
            <form className="mg-kode-add" onSubmit={addKode} noValidate>
              <input className="input" placeholder="Kode (3 huruf)" value={newKode} maxLength={3} aria-label="Kode baru"
                onChange={(e) => setNewKode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
              <input className="input" placeholder="Detail, mis. Alat Safety" value={newDetail} maxLength={60} aria-label="Detail baru"
                onChange={(e) => setNewDetail(e.target.value)} />
              <button type="submit" className="btn btn-primary" disabled={busyKode === 'new'}>
                {busyKode === 'new' ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Tambah kode
              </button>
            </form>
            {kodeErr && <div className="alert alert-error" role="alert" style={{ marginTop: 10 }}>{kodeErr}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
