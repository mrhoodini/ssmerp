import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, TreePine, Boxes, PackageCheck, Lock, AlertTriangle, Scale, Package, Clock, Tags,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { useLiveDoing } from '../lib/liveActivity';
import { hasDraft, useDraftTick } from '../lib/unsavedGuard';
import { fmtPcs, fmtVol, draftKeyLog } from '../lib/stokLog';
import { fmtTanggal } from '../lib/gudang';
import LogTable from '../components/LogTable';
import { AddMasukModal, EditHariLogModal, PindahModal, SaldoModal } from '../components/LogModals';
import { HargaLogDialog } from '../components/HargaLog';

// Halaman Input Stok Log: masuk per No Induk (tanggal, No Induk, pcs, volume) lalu pilih Keluar / Jual / Keluar & Jual.
export default function StokLogPage() {
  const user = getSessionUser();
  const location = useLocation();
  const navigate = useNavigate();
  useDraftTick();

  const [meta, setMeta] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editHari, setEditHari] = useState(null); // { tanggal, perKeluar, disaring, qs }
  const [pindahRows, setPindahRows] = useState(null);
  const [showSaldo, setShowSaldo] = useState(false);
  const [showHarga, setShowHarga] = useState(false);

  const [initial, setInitial] = useState(() => location.state?.stokLog || {});
  const [tableKey, setTableKey] = useState(0);
  useEffect(() => {
    const st = location.state?.stokLog;
    if (st) {
      setInitial(st);
      setTableKey((k) => k + 1);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const loadMeta = async () => {
    setLoadErr('');
    try {
      setMeta(await apiJson('/api/log/meta'));
    } catch (e) {
      setLoadErr(e.message);
    }
  };
  useEffect(() => { loadMeta(); }, []);
  const refreshAll = () => { loadMeta(); setReloadKey((k) => k + 1); };

  const perms = meta?.permissions || {};
  // Kartu "stok > 60 hari": tampilkan No Induk yang masih stok dan sudah lama, umur paling lama dulu
  const showLama = () => {
    setInitial({ status: 'stok', umur: '60+', sort: 'lama' });
    setTableKey((k) => k + 1);
    setTimeout(() => document.querySelector('.lg-page .pv-table-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const pendingDraft = hasDraft(draftKeyLog(user?.id));

  useLiveDoing(
    adding ? 'Menambah masuk Stok Log'
      : editHari ? `Mengedit Stok Log ${editHari.tanggal ? fmtTanggal(editHari.tanggal) : ''}`
        : pindahRows ? 'Mengeluarkan / menjual Stok Log' : null,
  );

  const handleDelete = async (row) => {
    const out = row.keluar_pcs + row.jual_pcs;
    const ok = await confirmDialog({
      title: 'Hapus No Induk?',
      message: `No Induk ${row.no_induk || '-'} (${fmtPcs(row.pcs)} pcs, ${fmtVol(row.volume)} m³) dihapus${out > 0 ? ` beserta catatan keluar / jualnya (${fmtPcs(out)} pcs)` : ''}. Kalau No Induk ini hanya sudah keluar, pakai "Keluar / Jual", jangan dihapus.`,
      confirmText: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/log/masuk/${row.id}`, { method: 'DELETE' });
      toast.success('Dihapus', d.message);
      refreshAll();
    } catch (e) {
      toast.error('Gagal menghapus', e.message);
    }
  };

  const handleBatal = async (rows) => {
    const ok = await confirmDialog({
      title: 'Batal keluar / jual?',
      message: `${rows.length === 1 ? `No Induk ${rows[0].no_induk}` : `${rows.length} No Induk`} dikembalikan ke stok (catatan keluar dan jualnya dihapus).`,
      confirmText: 'Kembalikan ke stok',
    });
    if (!ok) return;
    try {
      const d = await apiJson('/api/log/batal', { method: 'POST', body: { ids: rows.map((r) => r.id) } });
      toast.success('Tersimpan', d.message);
      refreshAll();
    } catch (e) {
      toast.error('Gagal menyimpan', e.message);
    }
  };

  const c = meta?.counts;
  return (
    <div className="page-scroll users-page pv-page lg-page" data-mod="log">
      <div className="welcome-section">
        <div>
          <h1>Input Stok Log</h1>
          <p>Catat penerimaan log seperti SSM Rekap Volume (jenis kayu, panjang, pemasok, rincian per diameter, harga), lalu pilih Keluar, Jual, atau Keluar &amp; Jual. Stok dan umur stok dihitung otomatis.</p>
          {meta && !perms.canCreate && perms.canEdit && (
            <p className="mg-note"><Lock size={13} /> Role Anda bisa mengedit, mengeluarkan / menjual, dan menghapus, tetapi tidak menambah data masuk baru.</p>
          )}
        </div>
        <div className="head-actions">
          {perms.canSaldo && (
            <button type="button" className="btn btn-secondary" onClick={() => setShowSaldo(true)} disabled={!meta}><Scale size={15} /> Saldo Awal</button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setShowHarga(true)} disabled={!meta}><Tags size={15} /> Harga Log</button>
          {perms.canCreate && (
            <button type="button" className="btn btn-primary pv-add-btn" onClick={() => setAdding(true)} disabled={!meta}>
              <Plus size={16} /> Tambah Masuk
              {pendingDraft && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
            </button>
          )}
        </div>
      </div>

      {pendingDraft && perms.canCreate && !adding && (
        <div className="pv-draft-note">
          <AlertTriangle size={15} /> Ada isian Tambah Masuk yang belum disimpan.
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> Lanjutkan isian</button>
        </div>
      )}

      {loadErr && (
        <div className="alert alert-error" role="alert">
          <span>{loadErr}</span>
          <button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => loadMeta()}>Coba lagi</button>
        </div>
      )}

      <div className="u-stats pv-stats lg-stats">
        <div><span className="u-stat-icon"><Package size={18} /></span><b>{c ? fmtPcs(c.stok) : '—'}</b><small>No Induk belum keluar</small></div>
        <div><span className="u-stat-icon ok"><Boxes size={18} /></span><b>{meta ? fmtPcs(meta.stok.pcs) : '—'}</b><small>{meta ? `Stock log hari ini · ${fmtVol(meta.stok.volume)} m³` : 'Stock log hari ini'}</small></div>
        <div><span className="u-stat-icon"><PackageCheck size={18} /></span><b>{c ? fmtPcs(c.total) : '—'}</b><small>Total No Induk tercatat</small></div>
        <div><span className="u-stat-icon"><Scale size={18} /></span><b>{meta ? fmtPcs(meta.saldo.pcs) : '—'}</b><small>{meta ? `Saldo awal ${fmtTanggal(meta.saldo.tgl)}` : 'Saldo awal'}</small></div>
        <div>
          <span className={`u-stat-icon ${c?.kritis ? 'off' : ''}`}><Clock size={18} /></span><b>{c ? fmtPcs(c.kritis) : '—'}</b>
          <small>No Induk stok &gt; 60 hari</small>
          {c?.kritis > 0 && (
            <button type="button" className="btn btn-secondary btn-sm lg-stat-btn" onClick={showLama}><Clock size={14} /> Lihat</button>
          )}
        </div>
      </div>

      <div className="content-card card-pad">
        <div className="card-title" style={{ marginBottom: 10 }}><TreePine size={18} /> Log masuk per tanggal
          {c && <span className="pv-title-sub">{fmtPcs(c.stok)} belum keluar · {fmtPcs(c.total - c.stok)} sudah keluar / jual</span>}
        </div>
        {meta && (
          <LogTable
            key={tableKey}
            reloadKey={reloadKey}
            initial={initial}
            canEdit={perms.canEdit}
            onEditDay={setEditHari}
            onDelete={handleDelete}
            onPindah={setPindahRows}
            onBatal={handleBatal}
          />
        )}
      </div>

      {adding && meta && (
        <AddMasukModal meta={meta} userId={user?.id} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); refreshAll(); }} />
      )}
      {editHari && meta && (
        <EditHariLogModal hari={editHari} meta={meta} onClose={() => setEditHari(null)} onSaved={() => { setEditHari(null); refreshAll(); }} />
      )}
      {pindahRows && meta && (
        <PindahModal today={meta.today} initialRows={pindahRows} onClose={() => setPindahRows(null)} onDone={() => { setPindahRows(null); refreshAll(); }} />
      )}
      {showSaldo && meta && (
        <SaldoModal saldo={meta.saldo} onClose={() => setShowSaldo(false)} onSaved={() => { setShowSaldo(false); refreshAll(); }} />
      )}
      {showHarga && meta && (
        <HargaLogDialog harga={meta.harga} canEdit={!!perms.canHarga} onClose={() => setShowHarga(false)}
          onChanged={(h) => setMeta((m) => ({ ...m, harga: h }))} />
      )}
    </div>
  );
}
