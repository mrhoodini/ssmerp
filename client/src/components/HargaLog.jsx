import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Tags, Pencil, Plus, Trash2, Save, Loader2, X,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { fmtTanggal } from '../lib/gudang';
import { fmtRp } from '../lib/stokLog';
import { guardClose } from '../lib/unsavedGuard';

// Daftar harga log terbaru (seperti lembar "HARGA LOG TERBARU BERLAKU DR TGL ..."), sebagai pembanding saat input.
// Harga per daerah TIDAK diisi otomatis ke form: daerah pemasok belum tentu memakai harga daerahnya sendiri.
// Dilihat lewat tombol "Harga Log" di halaman Input Stok Log (Admin / Owner bisa mengubah) dan tombol
// "Lihat daftar harga" di tiap kartu No Induk saat Tambah Masuk / Edit.
const kolomLabel = (b) => `Ø ${String(b).replace(' - ', '–')}`;

export function HargaLogTable({ harga, compact = false }) {
  if (!harga?.daerah?.length) return null;
  return (
    <div className={`lh-wrap ${compact ? 'compact' : ''}`}>
      {compact && <div className="lh-caption">Harga log terbaru · berlaku dari {fmtTanggal(harga.berlaku)} · Rp per m³</div>}
      <div className="lh-scroll">
        <table className="lh-table">
          <thead>
            <tr><th>Daerah</th>{harga.kolom.map((k) => <th key={k} className="num">{kolomLabel(k)}</th>)}</tr>
          </thead>
          <tbody>
            {harga.daerah.map((d) => (
              <tr key={d.nama}>
                <th scope="row">{d.nama}</th>
                {harga.kolom.map((k, i) => <td key={k} className="num">{d.harga[i] ? fmtRp(d.harga[i]) : '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Dialog "Harga Log" dari halaman Input Stok Log: lihat daftar harga; Admin / Owner bisa langsung mengubah.
export function HargaLogDialog({ harga, canEdit = false, onClose, onChanged }) {
  const [editing, setEditing] = useState(false);
  const ada = Boolean(harga?.daerah?.length);
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !editing && onClose()}>
      <div className="modal-card modal-wide lh-view-modal" role="dialog" aria-modal="true" aria-label="Harga log terbaru" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head pv-modal-head">
          <div className="modal-title"><Tags size={18} /> Harga log terbaru</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}><X size={14} /> Tutup</button>
        </div>
        <p className="modal-desc">
          {ada ? <>Berlaku dari <b>{fmtTanggal(harga.berlaku)}</b> · Rp per m³ · </> : null}
          Untuk pembanding saat input, tidak terisi otomatis. Saat Tambah Masuk bisa dilihat lewat tombol &quot;Lihat daftar harga&quot;.
        </p>
        {ada ? <HargaLogTable harga={harga} /> : <div className="empty-state" style={{ minHeight: 120 }}><Tags size={26} /><h3>Daftar harga belum diisi</h3></div>}
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}><X size={16} /> Tutup</button>
          {canEdit && ada && (
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}><Pencil size={16} /> Ubah harga</button>
          )}
        </div>
      </div>
      {editing && <HargaLogModal harga={harga} onClose={() => setEditing(false)} onSaved={(h) => { setEditing(false); onChanged?.(h); }} />}
    </div>,
    document.body,
  );
}

const digits = (s) => String(s ?? '').replace(/\D/g, '');
const rupiah = (s) => (digits(s) ? Number(digits(s)).toLocaleString('id-ID') : '');

// Ubah daftar harga (Admin / Owner). Dibuka di atas dialog "Harga Log" -> lewat portal ke <body>.
function HargaLogModal({ harga, onClose, onSaved }) {
  const toForm = (h) => ({ berlaku: h.berlaku, daerah: h.daerah.map((d) => ({ nama: d.nama, harga: h.kolom.map((_, i) => String(d.harga[i] || '')) })) });
  const [init] = useState(() => JSON.stringify(toForm(harga)));
  const [v, setV] = useState(() => toForm(harga));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  // Kalau ada perubahan yang belum disimpan, tanya dulu sebelum ditutup
  const changed = JSON.stringify(v) !== init;
  const close = () => guardClose(changed && !saving, onClose);

  const setD = (i, f, val) => { setErr(''); setV((p) => ({ ...p, daerah: p.daerah.map((d, k) => (k === i ? { ...d, [f]: val } : d)) })); };
  const setH = (i, j, val) => setD(i, 'harga', v.daerah[i].harga.map((x, k) => (k === j ? digits(val) : x)));
  const addD = () => setV((p) => ({ ...p, daerah: [...p.daerah, { nama: '', harga: harga.kolom.map(() => '') }] }));
  const delD = (i) => setV((p) => ({ ...p, daerah: p.daerah.filter((_, k) => k !== i) }));

  const submit = async (e) => {
    e.preventDefault();
    if (!v.berlaku) return setErr('Tanggal berlaku wajib diisi.');
    if (!v.daerah.length) return setErr('Isi minimal satu daerah.');
    if (v.daerah.some((d) => !d.nama.trim())) return setErr('Nama daerah tidak boleh kosong.');
    setSaving(true);
    try {
      const d = await apiJson('/api/log/harga', { method: 'PUT', body: v });
      toast.success('Tersimpan', d.message);
      onSaved(d.harga);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return createPortal(
    <div className="modal-backdrop al-backdrop" role="presentation" onMouseDown={() => !saving && close()}>
      <form className="modal-card modal-wide lh-modal" role="dialog" aria-modal="true" aria-label="Ubah daftar harga log" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="mg-modal-head pv-modal-head">
          <div className="modal-title">Ubah daftar harga log</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={close} disabled={saving}><X size={14} /> Tutup</button>
        </div>
        <p className="modal-desc">Harga per m³ untuk tiap daerah dan diameter. Dipakai sebagai pembanding saat Tambah Masuk / Edit.</p>
        <div className="form-field lh-berlaku">
          <label htmlFor="lh-berlaku">Berlaku dari tanggal</label>
          <input id="lh-berlaku" type="date" className="input" value={v.berlaku} onChange={(e) => { setErr(''); setV((p) => ({ ...p, berlaku: e.target.value })); }} />
        </div>
        <div className="lh-edit-list">
          {v.daerah.map((d, i) => (
            <div key={i} className="lh-edit-row">
              <div className="form-field lh-edit-nama">
                <label htmlFor={`lh-n-${i}`}>Daerah</label>
                <input id={`lh-n-${i}`} className="input" value={d.nama} maxLength={40} placeholder="mis. LOKAL" onChange={(e) => setD(i, 'nama', e.target.value.toUpperCase())} />
              </div>
              {harga.kolom.map((k, j) => (
                <div key={k} className="form-field">
                  <label htmlFor={`lh-${i}-${j}`}>{kolomLabel(k)}</label>
                  <input id={`lh-${i}-${j}`} className="input num" inputMode="numeric" value={rupiah(d.harga[j])} maxLength={13} placeholder="0" onChange={(e) => setH(i, j, e.target.value)} />
                </div>
              ))}
              <button type="button" className="btn btn-sm u-del lh-edit-del" onClick={() => delD(i)} disabled={v.daerah.length === 1}><Trash2 size={14} /> Hapus</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={addD}><Plus size={14} /> Tambah daerah</button>
        {err && <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}><X size={16} /> Batal</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !changed}>
            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan harga
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
