import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Truck, Boxes, Grid2x2, PackageCheck, Clock, Lock, AlertTriangle, Flag, Contact, Droplets, Sun, CheckCheck } from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { useLiveDoing } from '../lib/liveActivity';
import { hasDraft, useDraftTick } from '../lib/unsavedGuard';
import { fmtTanggal } from '../lib/gudang';
import { fmtInt, fmtM3 } from '../lib/plyVeneer';
import { CORE_INFO, CORE_JENIS, draftCore } from '../lib/veneerCore';
import CoreDays from '../components/CoreDays';
import MutasiStok from '../components/MutasiStok';
import { AddCoreModal, EditCoreModal, KeluarCoreModal, SupplierModal } from '../components/CoreModals';

const IKON = { basah: Droplets, kering: Sun, jadi: CheckCheck };

// Halaman Input Stok Veneer Core: tab Core Basah / Core Kering / Core Jadi, masing-masing punya stok & supplier sendiri.
export default function StokVeneerCorePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [jenis, setJenis] = useState(() => (CORE_JENIS.includes(location.state?.core?.jenis) ? location.state.core.jenis : 'basah'));
  // Dibuka dari lonceng aktivitas: pindah ke jenisnya, crate langsung dicari
  const [initial, setInitial] = useState(() => location.state?.core || {});
  const [kunci, setKunci] = useState(0);
  const [stok, setStok] = useState(null); // jumlah crate di gudang per jenis (angka di tab)
  useDraftTick(); // titik "belum disimpan" di tab selalu sesuai
  useEffect(() => {
    const st = location.state?.core;
    if (!st) return;
    if (CORE_JENIS.includes(st.jenis)) setJenis(st.jenis);
    setInitial(st);
    setKunci((k) => k + 1);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const userId = getSessionUser()?.id;
  const tab = (
    <div className="gd-seg vc-tabs" role="tablist" aria-label="Jenis core">
      {CORE_JENIS.map((j) => {
        const Icon = IKON[j];
        return (
          <button key={j} type="button" role="tab" aria-selected={jenis === j} className={jenis === j ? 'on' : ''} onClick={() => { setInitial({}); setJenis(j); }}>
            <Icon size={16} /> {CORE_INFO[j].label}{stok && <small className="pv-seg-n">{fmtInt(stok[j])} crate</small>}
            {(hasDraft(draftCore(j, userId)) || hasDraft(draftCore(j, userId, true))) && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
          </button>
        );
      })}
    </div>
  );
  return <StokCore key={`${jenis}-${kunci}`} jenis={jenis} initial={initial} tab={tab} userId={userId} onStok={setStok} />;
}

function StokCore({ jenis, initial, tab, userId, onStok }) {
  const info = CORE_INFO[jenis];
  const [meta, setMeta] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [stokAwal, setStokAwal] = useState(false);
  const [editHari, setEditHari] = useState(null); // { tanggal, perKeluar, disaring, qs }
  const [keluarRows, setKeluarRows] = useState(null);
  const [showSupplier, setShowSupplier] = useState(false);

  const loadMeta = async () => {
    setLoadErr('');
    try {
      const m = await apiJson(`/api/veneer-core/${jenis}/meta`);
      setMeta(m);
      onStok(m.stokPerJenis);
    } catch (e) {
      setLoadErr(e.message);
    }
  };
  useEffect(() => { loadMeta(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const refreshAll = () => {
    setReloadKey((k) => k + 1);
    return loadMeta();
  };

  const pendingDraft = hasDraft(draftCore(jenis, userId));
  const pendingAwal = hasDraft(draftCore(jenis, userId, true));
  const perms = meta?.permissions || {};

  useLiveDoing(
    adding ? `Menambah crate ${info.label}`
      : stokAwal ? `Mengisi Stok Awal ${info.label}`
        : editHari ? `Mengedit crate ${info.label} ${fmtTanggal(editHari.tanggal)}`
          : keluarRows ? `Mengeluarkan crate ${info.label}`
            : showSupplier ? `Mengelola supplier ${info.label}` : null,
  );

  const handleDelete = async (row) => {
    const ok = await confirmDialog({
      title: 'Hapus crate?',
      message: `Crate ${row.no_crate} (${row.nama || row.grade}, ${fmtInt(row.isi)} pcs) dihapus dari data stok. Kalau crate ini hanya sudah dipakai, centang lalu pakai "Keluarkan" saja, jangan dihapus.`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/veneer-core/${jenis}/crates/${row.id}`, { method: 'DELETE' });
      toast.success('Dihapus', d.message);
      refreshAll();
    } catch (e) {
      toast.error('Gagal menghapus', e.message);
    }
  };
  const handleBatal = async (rows) => {
    const ok = await confirmDialog({
      title: 'Batal keluar?',
      message: `${rows.length === 1 ? `Crate ${rows[0].no_crate}` : `${rows.length} crate`} dikembalikan ke stok (tanggal keluar dikosongkan).`,
      confirmText: 'Kembalikan ke stok',
    });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/veneer-core/${jenis}/batal-keluar`, { method: 'POST', body: { ids: rows.map((r) => r.id) } });
      toast.success('Tersimpan', d.message);
      refreshAll();
    } catch (e) {
      toast.error('Gagal menyimpan', e.message);
    }
  };

  const c = meta?.counts;
  return (
    <div className="page-scroll users-page pv-page" data-mod="vco">
      <div className="welcome-section">
        <div>
          <h1>Input Stok Veneer Core</h1>
          <p>Catat crate core basah, kering, dan jadi yang masuk gudang, lalu isi tanggal keluarnya saat crate dipakai. Kubikasi, status, dan umur stok dihitung otomatis.</p>
          {meta && !perms.canEdit && perms.canEditOut && (
            <p className="mg-note"><Lock size={13} /> Role Anda hanya bisa mengubah crate yang sudah keluar (Out): batal keluar, edit, dan hapus.</p>
          )}
          {meta && !perms.canCreate && perms.canEdit && (
            <p className="mg-note"><Lock size={13} /> Role Anda bisa mengedit, mengeluarkan, dan menghapus crate, tetapi tidak menambah crate baru.</p>
          )}
        </div>
        <div className="head-actions">
          {perms.canStokAwal && (
            <button type="button" className="btn btn-secondary pv-add-btn" onClick={() => setStokAwal(true)} disabled={!meta}>
              <Flag size={15} /> Stok Awal
              {pendingAwal && <span className="edit-pending-dot" title="Ada isian Stok Awal yang belum disimpan" />}
            </button>
          )}
          {perms.canEdit && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowSupplier(true)} disabled={!meta}><Contact size={15} /> Kelola Supplier</button>
              <button type="button" className="btn btn-secondary" onClick={() => setKeluarRows([])} disabled={!meta}><Truck size={15} /> Keluarkan lewat Nomor</button>
            </>
          )}
          {perms.canCreate && (
            <button type="button" className="btn btn-primary pv-add-btn" onClick={() => setAdding(true)} disabled={!meta}>
              <Plus size={16} /> Tambah Crate
              {pendingDraft && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
            </button>
          )}
        </div>
      </div>
      {tab}

      {pendingDraft && perms.canCreate && !adding && (
        <div className="pv-draft-note">
          <AlertTriangle size={15} /> Ada isian Tambah Crate {info.label} yang belum disimpan.
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} disabled={!meta}><Plus size={14} /> Lanjutkan isian</button>
        </div>
      )}
      {loadErr && (
        <div className="alert alert-error" role="alert">
          <span>{loadErr}</span>
          <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={loadMeta}>Coba lagi</button>
        </div>
      )}

      <div className="u-stats pv-stats">
        <div><span className="u-stat-icon"><Grid2x2 size={18} /></span><b>{c ? fmtInt(c.stok) : '—'}</b><small>Crate di gudang</small></div>
        <div><span className="u-stat-icon ok"><Boxes size={18} /></span><b>{c ? fmtInt(c.stok_pcs) : '—'}</b><small>Pcs stok</small></div>
        <div><span className="u-stat-icon"><PackageCheck size={18} /></span><b>{c ? fmtM3(c.stok_m3) : '—'}</b><small>m³ stok</small></div>
        <div><span className={`u-stat-icon ${c?.stok_kritis ? 'off' : ''}`}><Clock size={18} /></span><b>{c ? fmtInt(c.stok_kritis) : '—'}</b><small>Stok &gt; 60 hari</small></div>
      </div>

      <h2 className="pv-mutasi-title">Stok awal &amp; stok akhir {info.label} bulan ini</h2>
      <MutasiStok m={meta?.mutasi} />

      <div className="content-card card-pad">
        <div className="card-title" style={{ marginBottom: 10 }}><Grid2x2 size={18} /> Data Stok {info.label}
          {c && <span className="pv-title-sub">{fmtInt(c.stok)} di gudang · {fmtInt(c.out)} sudah keluar</span>}
        </div>
        {meta && (
          <CoreDays jenis={jenis} suppliers={meta.suppliers} tebalList={meta.tebalList} reloadKey={reloadKey} initial={initial} canEdit={perms.canEdit} canEditOut={perms.canEditOut}
            onEditDay={setEditHari} onDelete={handleDelete} onKeluar={setKeluarRows} onBatal={handleBatal} />
        )}
      </div>

      {meta && (adding || stokAwal) && (
        <AddCoreModal key={stokAwal ? 'awal' : 'baru'} awal={stokAwal} jenis={jenis} meta={meta} userId={userId} onClose={() => { setAdding(false); setStokAwal(false); }}
          onSaved={() => { setAdding(false); setStokAwal(false); refreshAll(); }} />
      )}
      {meta && editHari && <EditCoreModal jenis={jenis} meta={meta} hari={editHari} onClose={() => setEditHari(null)} onSaved={() => { setEditHari(null); refreshAll(); }} />}
      {meta && keluarRows && <KeluarCoreModal jenis={jenis} today={meta.today} initialRows={keluarRows} onClose={() => setKeluarRows(null)} onDone={() => { setKeluarRows(null); refreshAll(); }} />}
      {meta && showSupplier && <SupplierModal jenis={jenis} suppliers={meta.suppliers} onClose={() => setShowSupplier(false)} onChanged={refreshAll} />}
    </div>
  );
}
