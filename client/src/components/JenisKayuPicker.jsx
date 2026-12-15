import { useState } from 'react';
import { Plus, Save, X, Loader2 } from 'lucide-react';
import { useJenisKayu, addJenis } from '../lib/logJenis';
import { toast } from '../lib/toast';

// Pilih jenis kayu dari daftar (Albazia, Jabon, Jenitri, Sengon, Mahoni, ...). Tombol "Tambah" untuk jenis baru:
// jenis baru langsung masuk daftar dan terpilih.
// ringkas: tanpa tombol Tambah (dipakai di baris sempit)
export default function JenisKayuPicker({ id, value, onChange, invalid = false, ringkas = false }) {
  const { list, err } = useJenisKayu();
  const [adding, setAdding] = useState(false);
  const [nama, setNama] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const known = list.some((j) => j.nama.toLowerCase() === String(value || '').toLowerCase());

  const save = async () => {
    const n = nama.replace(/\s+/g, ' ').trim();
    if (n.length < 3) { setMsg('Minimal 3 huruf.'); return; }
    setBusy(true);
    setMsg('');
    try {
      const r = await addJenis(n);
      onChange(r.nama);
      if (r.baru) toast.success('Jenis kayu ditambahkan', r.nama);
      else toast.info('Sudah ada di daftar', `${r.nama} dipilih.`);
      setAdding(false);
      setNama('');
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (adding) {
    return (
      <div className="jk-add">
        <div className="jk-row">
          <input id={id} className="input" value={nama} maxLength={40} autoFocus placeholder="Nama jenis kayu baru"
            onChange={(e) => { setMsg(''); setNama(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); save(); }
              if (e.key === 'Escape') { e.preventDefault(); setAdding(false); }
            }} />
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Simpan
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAdding(false); setMsg(''); }} disabled={busy}><X size={14} /> Batal</button>
        </div>
        {msg && <small className="jk-msg">{msg}</small>}
      </div>
    );
  }

  return (
    <div className="jk-row">
      <select id={id} className={`input ${invalid ? 'need' : ''}`} value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">— pilih —</option>
        {value && !known && <option value={value}>{value}</option>}
        {list.map((j) => <option key={j.id} value={j.nama}>{j.nama}</option>)}
      </select>
      {!ringkas && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)} title="Tambah jenis kayu baru ke daftar"><Plus size={14} /> Tambah</button>}
      {err && <small className="jk-msg">{err}</small>}
    </div>
  );
}
