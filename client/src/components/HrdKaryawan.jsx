import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Save, Loader2, Search, Users, X } from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { fmtTanggal } from '../lib/gudang';
import { guardClose, useRegisterUnsaved } from '../lib/unsavedGuard';
import { useLiveDoing } from '../lib/liveActivity';
import { ModalShell } from './PlyVeneerModals';
import { Pager } from './HrdHarian';
import { DEPTS, KELOMPOK, BORONGAN, MASA, fmtN, namaDept, namaBorongan } from '../lib/hrd';

// Tab "Data Karyawan": daftar NIK, nama, jabatan per departemen (kolom B - D tabel atas di Excel)
export default function HrdKaryawan({ dept, canEdit }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [kelompok, setKelompok] = useState('');
  const [status, setStatus] = useState('aktif');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [form, setForm] = useState(null); // {} = baru

  const load = useCallback(async () => {
    setErr('');
    try { setRows((await apiJson(`/api/hrd/karyawan?dept=${dept}`)).rows); } catch (e) { setErr(e.message); }
  }, [dept]);
  useEffect(() => { load(); }, [load]);

  const daftarJabatan = useMemo(() => [...new Set((rows || []).map((r) => r.jabatan))].sort((a, b) => a.localeCompare(b)), [rows]);
  const kunci = q.trim().toLowerCase();
  const list = (rows || []).filter((r) => (status === 'semua' || r.aktif === (status === 'aktif')) && (!jabatan || r.jabatan === jabatan)
    && (!kelompok || (kelompok === '-' ? !r.kelompok : r.kelompok === kelompok)) && (!kunci || r.nama.toLowerCase().includes(kunci) || r.nik.toLowerCase().includes(kunci)));
  useEffect(() => { setPage(1); }, [kunci, jabatan, kelompok, status, pageSize]);
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
  const hal = Math.min(page, pageCount);
  const nAktif = (rows || []).filter((r) => r.aktif).length;

  const hapus = async (r) => {
    const ok = await confirmDialog({ title: 'Hapus karyawan?', message: `${r.nama} (NIK ${r.nik}) dihapus dari daftar. Hanya bisa untuk karyawan yang belum punya catatan kehadiran.`, confirmText: 'Hapus', danger: true });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/hrd/karyawan/${r.id}`, { method: 'DELETE' });
      toast.success('Dihapus', d.message);
      load();
    } catch (e) {
      toast.error('Gagal menghapus', e.message);
    }
  };

  return (
    <div className="content-card card-pad">
      <div className="card-title">
        <Users size={18} /> Data karyawan {namaDept(dept)}
        {rows && <span className="pv-title-sub">{fmtN(nAktif)} aktif · {fmtN(rows.length - nAktif)} sudah keluar</span>}
        {canEdit && <button type="button" className="btn btn-primary pv-title-btn" onClick={() => setForm({})}><Plus size={16} /> Tambah Karyawan</button>}
      </div>
      {err && <div className="alert alert-error" role="alert"><span>{err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}
      {!rows && !err && <div className="u-skel"><div className="skeleton" style={{ height: 160 }} /></div>}
      {rows && (
        <>
          <div className="pv-filter-row hr-rekap-filter">
            <label className="hr-search"><Search size={15} /><input className="input" value={q} placeholder="Cari nama atau NIK" aria-label="Cari nama atau NIK" onChange={(e) => setQ(e.target.value)} /></label>
            <select className="input" value={jabatan} aria-label="Jabatan / line" onChange={(e) => setJabatan(e.target.value)}>
              <option value="">Semua jabatan / line</option>
              {daftarJabatan.map((j) => <option key={j} value={j}>{j}</option>)}
            </select>
            <select className="input" value={kelompok} aria-label="Kelompok" onChange={(e) => setKelompok(e.target.value)}>
              <option value="">Semua kelompok</option>
              {KELOMPOK.map((k) => <option key={k} value={k}>Kelompok {k}</option>)}
              <option value="-">Tanpa kelompok</option>
            </select>
            <select className="input" value={status} aria-label="Status karyawan" onChange={(e) => setStatus(e.target.value)}>
              <option value="aktif">Karyawan aktif</option><option value="keluar">Sudah keluar</option><option value="semua">Semua</option>
            </select>
          </div>
          <div className="u-table-wrap pv-table-wrap">
            <table className="stack-table u-table pv-table lg-table hr-kar">
              <thead><tr><th>NIK</th><th>Nama Karyawan</th><th>JK</th><th>Kelompok</th><th>Jabatan / Line</th><th>Upah</th><th>Mulai Kerja</th><th>Status</th>{canEdit && <th className="u-act-col">Aksi</th>}</tr></thead>
              <tbody>
                {list.slice((hal - 1) * pageSize, hal * pageSize).map((r) => (
                  <tr key={r.id}>
                    <td data-label="NIK"><span className="pv-crate">{r.nik}</span></td>
                    <td data-label="Nama"><b>{r.nama}</b></td>
                    <td data-label="JK">{r.jk || <span className="u-muted">-</span>}</td>
                    <td data-label="Kelompok">{r.kelompok || <span className="u-muted">-</span>}</td>
                    <td data-label="Jabatan / Line">{r.jabatan}</td>
                    <td data-label="Upah">{r.borongan ? <span className="hr-pill s-K">Borongan {namaBorongan(r.borongan)}</span> : <span className="u-muted">Harian</span>}{r.masa === 'training' && <span className="hr-pill s-S hr-gap">Training</span>}</td>
                    <td data-label="Mulai Kerja">{r.tgl_masuk ? fmtTanggal(r.tgl_masuk) : <span className="u-muted">-</span>}</td>
                    <td data-label="Status">{r.aktif ? <span className="hr-pill s-H">Aktif{r.tgl_keluar ? ` s/d ${fmtTanggal(r.tgl_keluar)}` : ''}</span> : <span className="hr-pill s-L">Keluar {fmtTanggal(r.tgl_keluar)}</span>}</td>
                    {canEdit && (
                      <td className="u-act-col">
                        <div className="u-actions hr-act">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm(r)}><Pencil size={14} /> Edit</button>
                          {!r.ada_kehadiran && <button type="button" className="btn btn-secondary btn-sm gd-del" onClick={() => hapus(r)}><Trash2 size={14} /> Hapus</button>}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {list.length === 0 && <tr><td colSpan={9} className="u-muted">Tidak ada karyawan yang cocok.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={hal} pageCount={pageCount} pageSize={pageSize} total={list.length} satuan="karyawan" onPage={setPage} onSize={setPageSize} />
        </>
      )}
      {form && <KaryawanModal awal={form} dept={dept} daftarJabatan={daftarJabatan} onClose={() => setForm(null)} onSaved={(lagi) => { if (!lagi) setForm(null); load(); }} />}
    </div>
  );
}

function KaryawanModal({ awal, dept, daftarJabatan, onClose, onSaved }) {
  const baru = !awal.id;
  const isi0 = { nik: awal.nik || '', nama: awal.nama || '', jabatan: awal.jabatan || '', departemen: awal.departemen || dept, jk: awal.jk || '', kelompok: awal.kelompok || '', borongan: awal.borongan || '', masa: awal.masa || 'tetap', tgl_masuk: awal.tgl_masuk || '', tgl_keluar: awal.tgl_keluar || '' };
  const [v, setV] = useState(isi0);
  const [dasar, setDasar] = useState(isi0);
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(dasar);
  useRegisterUnsaved(dirty);
  useLiveDoing(baru ? 'Menambah karyawan' : `Mengedit karyawan ${awal.nama}`);
  const close = () => guardClose(dirty, onClose);
  const set = (k) => (e) => { setErr(null); setV((p) => ({ ...p, [k]: e.target.value })); };
  const cls = (k) => `input ${err?.field === k ? 'gd-bad' : ''}`;

  const simpan = async (lagi) => {
    setSaving(true);
    setErr(null);
    try {
      const d = await apiJson(baru ? '/api/hrd/karyawan' : `/api/hrd/karyawan/${awal.id}`, { method: baru ? 'POST' : 'PUT', body: v });
      toast.success('Tersimpan', d.message);
      if (lagi) {
        const kosong = { ...v, nik: '', nama: '' };
        setV(kosong);
        setDasar(kosong);
        document.getElementById('hk-nik')?.focus();
      }
      onSaved(lagi);
    } catch (e) {
      setErr({ msg: e.message, field: e.field });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={baru ? 'Tambah Karyawan' : `Edit ${awal.nama}`} onClose={close} busy={saving}>
      <form onSubmit={(e) => { e.preventDefault(); simpan(false); }}>
        <div className="u-form-grid">
          <div className="form-field"><label htmlFor="hk-nik">NIK</label><input id="hk-nik" className={cls('nik')} value={v.nik} onChange={set('nik')} autoFocus autoComplete="off" /></div>
          <div className="form-field"><label htmlFor="hk-nama">Nama karyawan</label><input id="hk-nama" className={cls('nama')} value={v.nama} onChange={set('nama')} autoComplete="off" /></div>
          <div className="form-field">
            <label htmlFor="hk-jab">Jabatan / line</label>
            <input id="hk-jab" className={cls('jabatan')} value={v.jabatan} onChange={set('jabatan')} list="hk-jab-list" autoComplete="off" />
            <datalist id="hk-jab-list">{daftarJabatan.map((j) => <option key={j} value={j} />)}</datalist>
          </div>
          <div className="form-field">
            <label htmlFor="hk-dept">Departemen</label>
            <select id="hk-dept" className={cls('departemen')} value={v.departemen} onChange={set('departemen')}>{DEPTS.map((d) => <option key={d.id} value={d.id}>{d.nama}</option>)}</select>
          </div>
          <div className="form-field">
            <label htmlFor="hk-jk">Jenis kelamin</label>
            <select id="hk-jk" className={cls('jk')} value={v.jk} onChange={set('jk')}><option value="">Belum diisi</option><option value="L">Laki-laki (L)</option><option value="P">Perempuan (P)</option></select>
          </div>
          <div className="form-field">
            <label htmlFor="hk-kel">Kelompok / shift</label>
            <select id="hk-kel" className={cls('kelompok')} value={v.kelompok} onChange={set('kelompok')}><option value="">Tanpa kelompok</option>{KELOMPOK.map((k) => <option key={k} value={k}>Kelompok {k}</option>)}</select>
          </div>
          <div className="form-field">
            <label htmlFor="hk-masa">Status karyawan</label>
            <select id="hk-masa" className={cls('masa')} value={v.masa} onChange={set('masa')}>{MASA.map((m) => <option key={m.id} value={m.id}>{m.nama}</option>)}</select>
            <small className="hr-hint">Training memakai UMK acuan training (Pengaturan HRD)</small>
          </div>
          <div className="form-field">
            <label htmlFor="hk-bor">Sistem upah</label>
            <select id="hk-bor" className={cls('borongan')} value={v.borongan} onChange={set('borongan')}><option value="">Harian (UMK per hari)</option>{BORONGAN.map((b) => <option key={b.id} value={b.id}>Borongan {b.nama}</option>)}</select>
            <small className="hr-hint">Borongan: upah dari pcs di halaman Borongan</small>
          </div>
          <div className="form-field"><label htmlFor="hk-masuk">Mulai kerja (boleh kosong)</label><input id="hk-masuk" type="date" className={cls('tgl_masuk')} value={v.tgl_masuk} onChange={set('tgl_masuk')} /></div>
          <div className="form-field"><label htmlFor="hk-keluar">Terakhir kerja (isi kalau sudah keluar)</label><input id="hk-keluar" type="date" className={cls('tgl_keluar')} value={v.tgl_keluar} onChange={set('tgl_keluar')} /></div>
        </div>
        {!baru && v.departemen !== awal.departemen && (
          <div className="pv-inline-alert">Karyawan dipindah ke {namaDept(v.departemen)}. Kehadiran yang sudah tercatat tetap dihitung di {namaDept(awal.departemen)}, jadi upahnya tidak dobel.</div>
        )}
        {err && <div className="alert alert-error" role="alert">{err.msg}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}><X size={16} /> Batal</button>
          {baru && <button type="button" className="btn btn-secondary" onClick={() => simpan(true)} disabled={saving}><Plus size={16} /> Simpan &amp; tambah lagi</button>}
          <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan</button>
        </div>
      </form>
    </ModalShell>
  );
}
