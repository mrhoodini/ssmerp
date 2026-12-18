import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Tags, Truck, Layers, SquareStack, Boxes, PackageCheck, Clock, Lock, AlertTriangle, TreePine, Flag,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { useLiveDoing } from '../lib/liveActivity';
import { hasDraft, useDraftTick } from '../lib/unsavedGuard';
import { JENIS_INFO, fmtInt, fmtM3, draftKeyFor } from '../lib/plyVeneer';
import CrateDays from '../components/CrateDays';
import MutasiStok from '../components/MutasiStok';
import { fmtTanggal } from '../lib/gudang';
import { AddCratesModal, EditHariModal, KeluarModal, GradeModal } from '../components/PlyVeneerModals';

// Halaman Input Stok Plywood / Input Stok Veneer F/B (sheet "Data Stok" di Excel masing-masing).
export default function StokPlyVeneerPage({ jenis }) {
  const info = JENIS_INFO[jenis];
  const user = getSessionUser();
  useDraftTick(); // render ulang saat draft Tambah Crate berubah -> catatan "belum disimpan" selalu sesuai
  const location = useLocation();
  const navigate = useNavigate();

  const [meta, setMeta] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [stokAwal, setStokAwal] = useState(false);
  const [editHari, setEditHari] = useState(null); // { tanggal, perKeluar, disaring, qs }
  const [keluarRows, setKeluarRows] = useState(null);
  const [showGrade, setShowGrade] = useState(false);
  const [showKayu, setShowKayu] = useState(false);

  // Dibuka dari lonceng aktivitas: crate langsung dicari
  const [initial, setInitial] = useState(() => location.state?.plyVeneer || {});
  const [tableKey, setTableKey] = useState(0);
  useEffect(() => {
    const st = location.state?.plyVeneer;
    if (st) {
      setInitial(st);
      setTableKey((k) => k + 1);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const loadMeta = async () => {
    setLoadErr('');
    try {
      setMeta(await apiJson(`/api/ply-veneer/${jenis}/meta`));
    } catch (e) {
      setLoadErr(e.message);
    }
  };
  useEffect(() => { loadMeta(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [jenis]);

  const refreshAll = () => {
    loadMeta();
    setReloadKey((k) => k + 1);
  };

  const pendingDraft = hasDraft(draftKeyFor(jenis, user?.id));
  const pendingAwal = hasDraft(draftKeyFor(jenis, user?.id, true));
  const perms = meta?.permissions || {};

  useLiveDoing(
    adding ? `Menambah crate ${info.label}`
      : stokAwal ? `Mengisi Stok Awal ${info.label}`
      : editHari ? `Mengedit crate ${info.label} ${editHari.tanggal ? fmtTanggal(editHari.tanggal) : ''}`
        : keluarRows ? `Mengeluarkan crate ${info.label}`
          : showGrade ? `Mengelola grade ${info.label}`
            : showKayu ? 'Mengelola jenis kayu' : null,
  );

  const handleDelete = async (row) => {
    const ok = await confirmDialog({
      title: 'Hapus crate?',
      message: `Crate ${row.no_crate} (${row.grade}, ${fmtInt(row.isi)} pcs) dihapus dari data stok. Kalau crate ini hanya sudah keluar, centang lalu pakai "Keluarkan" saja, jangan dihapus.`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/ply-veneer/${jenis}/crates/${row.id}`, { method: 'DELETE' });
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
      const d = await apiJson(`/api/ply-veneer/${jenis}/batal-keluar`, { method: 'POST', body: { ids: rows.map((r) => r.id) } });
      toast.success('Tersimpan', d.message);
      refreshAll();
    } catch (e) {
      toast.error('Gagal menyimpan', e.message);
    }
  };

  const Icon = jenis === 'plywood' ? Layers : SquareStack;
  const c = meta?.counts;

  return (
    <div className="page-scroll users-page pv-page" data-mod={jenis === 'plywood' ? 'ply' : 'ven'}>
      <div className="welcome-section">
        <div>
          <h1>{info.title}</h1>
          <p>{info.desc}</p>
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
              <button type="button" className="btn btn-secondary" onClick={() => setShowGrade(true)} disabled={!meta}>
                <Tags size={15} /> Kelola Grade
              </button>
              {jenis === 'plywood' && (
                <button type="button" className="btn btn-secondary" onClick={() => setShowKayu(true)} disabled={!meta}>
                  <TreePine size={15} /> Kelola Jenis Kayu
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setKeluarRows([])} disabled={!meta}>
                <Truck size={15} /> Keluarkan lewat Nomor
              </button>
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

      {pendingDraft && perms.canCreate && !adding && (
        <div className="pv-draft-note">
          <AlertTriangle size={15} /> Ada isian Tambah Crate yang belum disimpan.
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} disabled={!meta}><Plus size={14} /> Lanjutkan isian</button>
        </div>
      )}

      {loadErr && (
        <div className="alert alert-error" role="alert">
          <span>{loadErr}</span>
          <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => loadMeta()}>Coba lagi</button>
        </div>
      )}

      <div className="u-stats pv-stats">
        <div><span className="u-stat-icon"><Icon size={18} /></span><b>{c ? fmtInt(c.stok) : '—'}</b><small>Crate di gudang</small></div>
        <div><span className="u-stat-icon ok"><Boxes size={18} /></span><b>{c ? fmtInt(c.stok_pcs) : '—'}</b><small>Pcs stok</small></div>
        <div><span className="u-stat-icon"><PackageCheck size={18} /></span><b>{c ? fmtM3(c.stok_m3) : '—'}</b><small>m³ stok</small></div>
        <div><span className={`u-stat-icon ${c?.stok_kritis ? 'off' : ''}`}><Clock size={18} /></span><b>{c ? fmtInt(c.stok_kritis) : '—'}</b><small>Stok &gt; 60 hari</small></div>
      </div>

      <h2 className="pv-mutasi-title">Stok awal &amp; stok akhir bulan ini</h2>
      <MutasiStok m={meta?.mutasi} />

      <div className="content-card card-pad">
        <div className="card-title" style={{ marginBottom: 10 }}><Icon size={18} /> Data Stok {info.label}
          {c && <span className="pv-title-sub">{fmtInt(c.stok)} di gudang · {fmtInt(c.out)} sudah keluar</span>}
        </div>
        {meta && (
          <CrateDays
            key={tableKey}
            jenis={jenis}
            grades={meta.grades.map((g) => g.nama)}
            kayuList={meta.jenisKayu || []}
            tebalList={meta.tebalList}
            reloadKey={reloadKey}
            initial={initial}
            canEdit={perms.canEdit}
            canEditOut={perms.canEditOut}
            onEditDay={setEditHari}
            onDelete={handleDelete}
            onKeluar={setKeluarRows}
            onBatal={handleBatal}
          />
        )}
      </div>

      {adding && meta && (
        <AddCratesModal jenis={jenis} meta={meta} userId={user?.id} onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); refreshAll(); }} />
      )}
      {stokAwal && meta && (
        <AddCratesModal awal jenis={jenis} meta={meta} userId={user?.id} onClose={() => setStokAwal(false)}
          onSaved={() => { setStokAwal(false); refreshAll(); }} />
      )}
      {editHari && meta && (
        <EditHariModal jenis={jenis} meta={meta} hari={editHari} onClose={() => setEditHari(null)}
          onSaved={() => { setEditHari(null); refreshAll(); }} />
      )}
      {keluarRows && meta && (
        <KeluarModal jenis={jenis} today={meta.today} initialRows={keluarRows} onClose={() => setKeluarRows(null)}
          onDone={() => { setKeluarRows(null); refreshAll(); }} />
      )}
      {showGrade && meta && (
        <GradeModal jenis={jenis} grades={meta.grades} onClose={() => setShowGrade(false)} onChanged={() => { loadMeta(); setReloadKey((k) => k + 1); }} />
      )}
      {showKayu && meta && (
        <GradeModal tipe="kayu" jenis={jenis} grades={meta.kayu || []} onClose={() => setShowKayu(false)} onChanged={() => { loadMeta(); setReloadKey((k) => k + 1); }} />
      )}
    </div>
  );
}
