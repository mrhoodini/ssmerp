import { useCallback, useEffect, useState } from 'react';
import { Save, Loader2, SlidersHorizontal, Calculator, History, MapPin, Plus, Trash2, Pencil, Lock, Info, Check, X } from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { useRegisterUnsaved } from '../lib/unsavedGuard';
import { useLiveDoing } from '../lib/liveActivity';
import { fmtWaktu } from '../lib/gudang';
import { STATUS, STATUS_NAMA, BORONGAN, bacaJam, fmtBulan, fmtJam, fmtN, fmtRp } from '../lib/hrd';

const digit = (t) => String(t ?? '').replace(/[^\d]/g, '');
const ribuan = (t) => (digit(t) ? fmtN(digit(t)) : '');
const keForm = (c) => ({
  umk: String(Math.round(c.umk)), hari_pembagi: String(c.hari_pembagi), jam_masuk: c.jam_masuk, jam_pulang: c.jam_pulang, tarif_lembur: String(Math.round(c.tarif_lembur)),
  potongan_alpa: String(Math.round(c.potongan_alpa)), umk_training: String(Math.round(c.umk_training ?? c.umk)),
  h_boiler: String(c.h_boiler ?? 280), h_press_core: String(c.h_press_core ?? 280), h_repair_fb: String(c.h_repair_fb ?? 550), h_repair_core: String(c.h_repair_core ?? 600), lembur_malam: c.lembur_malam, dibayar: [...c.dibayar],
});
const untukBulan = (rows, bulan) => rows.reduce((a, c) => (c.bulan <= bulan ? c : a), rows[0]);
const KET_STATUS = {
  H: 'Selalu dibayar. Jam normatif dan lembur dihitung dari jam masuk dan jam pulang.',
  S: 'Sakit dengan surat dokter. Tidak ada lembur.',
  I: 'Izin resmi. Tidak ada lembur.',
  C: 'Cuti tahunan / normatif. Tidak ada lembur.',
  K: 'Kecelakaan kerja di pabrik. Tidak ada lembur.',
  A: 'Tidak pernah dibayar, ditambah potongan per hari alpa kalau diisi.',
  L: 'Libur mingguan / nasional.',
};

// Pengaturan HRD = sheet "Pengaturan" di Excel. Berlaku per bulan: UMK baru tidak mengubah laporan bulan sebelumnya.
export default function PengaturanHrdPage() {
  const canEdit = accessOf(getSessionUser()).hrdEdit;
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [bulan, setBulan] = useState('');
  const [v, setV] = useState(null);
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (pilih) => {
    setLoadErr('');
    try {
      const d = await apiJson('/api/hrd/pengaturan');
      setData(d);
      const b = pilih || d.bulanIni;
      setBulan(b);
      setV(keForm(untukBulan(d.rows, b)));
    } catch (e) {
      setLoadErr(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const sumber = data && bulan ? untukBulan(data.rows, bulan) : null;
  const dirty = !!(v && sumber && JSON.stringify(v) !== JSON.stringify(keForm(sumber)));
  useRegisterUnsaved(dirty);
  useLiveDoing(dirty ? 'Mengubah Pengaturan HRD' : null);

  const set = (k, val) => { setErr(null); setV((p) => ({ ...p, [k]: val })); };
  const pilihBulan = async (b) => {
    if (!/^\d{4}-\d{2}$/.test(b) || b === bulan) return;
    if (dirty) {
      const ok = await confirmDialog({ title: 'Ganti bulan?', message: 'Perubahan yang belum disimpan akan hilang.', confirmText: 'Ganti bulan', danger: true });
      if (!ok) return;
    }
    setErr(null);
    setBulan(b);
    setV(keForm(untukBulan(data.rows, b)));
  };
  const sesudah = data?.rows.find((c) => c.bulan > bulan);
  const berlakuText = bulan ? `${fmtBulan(bulan)}${sesudah ? ` sampai sebelum ${fmtBulan(sesudah.bulan)}` : ' dan seterusnya'}` : '';

  const simpan = async (e) => {
    e.preventDefault();
    const jm = bacaJam(v.jam_masuk);
    const jp = bacaJam(v.jam_pulang);
    if (!jm || !jp) { setErr({ msg: 'Jam masuk dan jam pulang normatif belum benar (contoh 07:30).', field: jm ? 'jam_pulang' : 'jam_masuk' }); return; }
    const ok = await confirmDialog({
      title: 'Simpan pengaturan?',
      message: `Berlaku untuk ${berlakuText}. Upah dan lembur di bulan itu langsung dihitung ulang, termasuk kehadiran yang sudah diisi. Buku gaji yang sudah ditutup tidak berubah.`,
      confirmText: 'Simpan pengaturan',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const d = await apiJson('/api/hrd/pengaturan', { method: 'PUT', body: { ...v, umk_training: digit(v.umk_training) === digit(v.umk) ? '' : v.umk_training, jam_masuk: jm, jam_pulang: jp, hari_pembagi: String(v.hari_pembagi).replace(',', '.'), bulan } });
      toast.success('Tersimpan', d.message);
      await load(bulan);
    } catch (ex) {
      setErr({ msg: ex.message, field: ex.field });
    } finally {
      setSaving(false);
    }
  };
  const hapus = async (c) => {
    const ok = await confirmDialog({ title: `Hapus pengaturan ${fmtBulan(c.bulan)}?`, message: 'Bulan itu kembali memakai pengaturan sebelumnya, dan upahnya dihitung ulang.', confirmText: 'Hapus', danger: true });
    if (!ok) return;
    try {
      const d = await apiJson(`/api/hrd/pengaturan/${c.bulan}`, { method: 'DELETE' });
      toast.success('Dihapus', d.message);
      await load(bulan);
    } catch (ex) {
      toast.error('Gagal menghapus', ex.message);
    }
  };

  const pembagi = Number(String(v?.hari_pembagi || '').replace(',', '.'));
  const perHari = v && pembagi > 0 ? Number(digit(v.umk)) / pembagi : 0;
  const cls = (k) => `input ${err?.field === k ? 'gd-bad' : ''}`;
  const uang = (k, label, hint) => (
    <div className="form-field">
      <label htmlFor={`hs-${k}`}>{label}</label>
      <div className="hr-uang"><span>Rp</span><input id={`hs-${k}`} className={cls(k)} inputMode="numeric" value={ribuan(v[k])} disabled={!canEdit} onChange={(e) => set(k, digit(e.target.value))} /></div>
      {hint && <small className="hr-hint">{hint}</small>}
    </div>
  );

  return (
    <div className="page-scroll users-page pv-page lg-page hr-page">
      <div className="welcome-section">
        <div>
          <h1>Pengaturan HRD</h1>
          <p>UMK, jam kerja, dan tarif lembur yang dipakai di semua departemen.</p>
          {!canEdit && <p className="mg-note"><Lock size={13} /> Role Anda hanya bisa melihat pengaturan.</p>}
        </div>
      </div>
      {loadErr && <div className="alert alert-error" role="alert"><span>{loadErr}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => load()}>Coba lagi</button></div>}
      {!v && !loadErr && <div className="u-skel"><div className="skeleton" style={{ height: 260 }} /></div>}
      {v && (
        <>
          <form className="content-card card-pad" onSubmit={simpan}>
            <div className="card-title"><SlidersHorizontal size={18} /> Parameter upah &amp; lembur</div>
            <div className="hr-berlaku">
              <label htmlFor="hs-bulan">Berlaku mulai bulan</label>
              <input id="hs-bulan" type="month" className={cls('bulan')} value={bulan} onChange={(e) => pilihBulan(e.target.value)} />
              <span><Info size={14} /> Dipakai untuk {berlakuText}. Bulan sebelumnya tidak berubah.</span>
            </div>
            <div className="u-form-grid">
              {uang('umk', 'UMK acuan per bulan (karyawan tetap)')}
              {uang('umk_training', 'UMK acuan per bulan (training)', `Upah training per hari = ${fmtRp(Number(digit(v.umk_training)) / (Number(String(v.hari_pembagi).replace(',', '.')) || 1))}. Sama dengan karyawan tetap kalau diisi sama.`)}
              <div className="form-field">
                <label htmlFor="hs-pembagi">Hari kerja pembagi per bulan</label>
                <input id="hs-pembagi" className={cls('hari_pembagi')} inputMode="decimal" value={v.hari_pembagi} disabled={!canEdit} onChange={(e) => set('hari_pembagi', e.target.value)} />
                <small className="hr-hint">UMK dibagi angka ini = upah per hari</small>
              </div>
              <div className="form-field">
                <label htmlFor="hs-jm">Jam masuk normatif</label>
                <input id="hs-jm" className={cls('jam_masuk')} inputMode="decimal" maxLength={5} value={v.jam_masuk} disabled={!canEdit} onChange={(e) => set('jam_masuk', e.target.value)} onBlur={() => { const j = bacaJam(v.jam_masuk); if (j) set('jam_masuk', j); }} />
              </div>
              <div className="form-field">
                <label htmlFor="hs-jp">Jam pulang normatif</label>
                <input id="hs-jp" className={cls('jam_pulang')} inputMode="decimal" maxLength={5} value={v.jam_pulang} disabled={!canEdit} onChange={(e) => set('jam_pulang', e.target.value)} onBlur={() => { const j = bacaJam(v.jam_pulang); if (j) set('jam_pulang', j); }} />
                <small className="hr-hint">Lewat jam ini dihitung lembur</small>
              </div>
              {uang('tarif_lembur', 'Tarif lembur per jam', canEdit ? <button type="button" className="link-btn" onClick={() => set('tarif_lembur', String(Math.round(Number(digit(v.umk)) / 173)))}>Pakai UMK ÷ 173 = {fmtRp(Number(digit(v.umk)) / 173)}</button> : null)}
              {uang('potongan_alpa', 'Potongan tambahan per hari alpa', 'Hari alpa memang sudah tidak dibayar. Isi 0 kalau tidak ada denda.')}
            </div>

            <p className="hr-rumus"><Calculator size={15} /> <span>Upah per hari = {fmtRp(digit(v.umk))} ÷ {v.hari_pembagi || '-'} = <b>{fmtRp(perHari)}</b>. Karyawan yang dibayar 20 hari mendapat upah pokok <b>{fmtRp(perHari * 20)}</b>. Hari ke-26 dan seterusnya tetap dibayar sehari penuh.</span></p>

            <div className="hr-harga">
              <b>Harga borongan per pcs</b>
              <small>Upah borongan = total pcs ÷ jumlah orang × harga per pcs. Boiler Borongan dan Press Core: total pcs per hari ÷ orang yang Hadir hari itu. Repair Face Back dan Repair Core: total pcs per meja ÷ orang yang ditempatkan di meja itu.</small>
              <div className="u-form-grid">
                {BORONGAN.map((b) => (
                  <div className="form-field" key={b.id}>
                    <label htmlFor={`hs-${b.harga}`}>{b.nama}</label>
                    <div className="hr-uang"><span>Rp</span><input id={`hs-${b.harga}`} className={cls(b.harga)} inputMode="decimal" value={v[b.harga]} disabled={!canEdit} onChange={(e) => set(b.harga, e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))} /></div>
                    <small className="hr-hint">per pcs</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="hr-kode">
              <b>Status kehadiran</b>
              {STATUS.map((s) => {
                const tetap = s.id === 'H' || s.id === 'A';
                const on = s.id === 'H' || (s.id !== 'A' && v.dibayar.includes(s.id));
                return (
                  <label key={s.id} className={tetap ? 'tetap' : ''}>
                    <span className={`hr-pill s-${s.id}`}>{s.nama}</span>
                    <small>{KET_STATUS[s.id]}</small>
                    <span className="hr-cek"><input type="checkbox" checked={on} disabled={tetap || !canEdit} onChange={(e) => set('dibayar', STATUS.map((x) => x.id).filter((x) => (x === s.id ? e.target.checked : v.dibayar.includes(x))))} /> Dibayar</span>
                  </label>
                );
              })}
            </div>
            <div className="hr-opsi">
              <label><input type="checkbox" checked={v.lembur_malam} disabled={!canEdit} onChange={(e) => set('lembur_malam', e.target.checked)} /> <span><b>Hitung lembur shift malam</b><small>Contoh masuk 19:30 pulang 07:30 = 8 jam normatif + 4 jam lembur.</small></span></label>
            </div>

            {err && <div className="alert alert-error" role="alert">{err.msg}</div>}
            {canEdit && (
              <div className="card-actions">
                <button type="button" className="btn btn-secondary" disabled={!dirty || saving} onClick={() => { setErr(null); setV(keForm(sumber)); }}><X size={16} /> Batalkan perubahan</button>
                <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan Pengaturan</button>
              </div>
            )}
          </form>

          <div className="content-card card-pad">
            <div className="card-title"><History size={18} /> Riwayat pengaturan</div>
            <div className="u-table-wrap">
              <table className="stack-table u-table lg-table">
                <thead><tr><th>Berlaku mulai</th><th className="num">UMK (Tetap / Training)</th><th className="num">Pembagi</th><th className="num">Harga Borongan / Pcs</th><th className="num">Upah / Hari</th><th>Jam Normatif</th><th className="num">Lembur / Jam</th><th>Dibayar</th><th>Diubah</th><th className="u-act-col">Aksi</th></tr></thead>
                <tbody>
                  {[...data.rows].reverse().map((c) => (
                    <tr key={c.bulan}>
                      <td data-label="Berlaku mulai"><span><b>{fmtBulan(c.bulan)}</b>{c.bulan === data.berlaku && <span className="hr-pill s-H hr-now">dipakai sekarang</span>}</span></td>
                      <td data-label="UMK (Tetap / Training)" className="num">{fmtRp(c.umk)}{c.umk_training !== c.umk ? <small className="hr-sub"> / {fmtRp(c.umk_training)}</small> : ''}</td>
                      <td data-label="Pembagi" className="num">{fmtJam(c.hari_pembagi)} hari</td>
                      <td data-label="Harga Borongan / Pcs" className="num">{fmtN(c.h_boiler)} · {fmtN(c.h_press_core)} · {fmtN(c.h_repair_fb)} · {fmtN(c.h_repair_core)}</td>
                      <td data-label="Upah / Hari" className="num">{fmtRp(c.upah_harian)}</td>
                      <td data-label="Jam Normatif">{c.jam_masuk} – {c.jam_pulang}</td>
                      <td data-label="Lembur / Jam" className="num">{fmtRp(c.tarif_lembur)}</td>
                      <td data-label="Dibayar">{['Hadir', ...c.dibayar.map((s) => STATUS_NAMA[s])].join(', ')}</td>
                      <td data-label="Diubah"><span className="u-muted">{c.updated_by_name || '-'}, {fmtWaktu(c.updated_at)}</span></td>
                      <td className="u-act-col">
                        <div className="u-actions hr-act">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { pilihBulan(c.bulan); document.querySelector('.hr-page')?.scrollIntoView({ behavior: 'smooth' }); }}><Pencil size={14} /> {canEdit ? 'Edit' : 'Lihat'}</button>
                          {canEdit && data.rows.length > 1 && <button type="button" className="btn btn-secondary btn-sm gd-del" onClick={() => hapus(c)}><Trash2 size={14} /> Hapus</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <UmkDaerah rows={data.umkDaerah} canEdit={canEdit} dipakai={Number(digit(v.umk))}
            onPakai={(u) => { set('umk', String(u.umk)); toast.info('Belum tersimpan', `UMK diisi ${u.nama} (${fmtRp(u.umk)}). Tekan Simpan Pengaturan untuk memakainya.`); document.getElementById('hs-umk')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}
            onSaved={(rows) => setData((d) => ({ ...d, umkDaerah: rows }))} />
        </>
      )}
    </div>
  );
}

// Referensi UMK per kabupaten / kota (tabel bawah sheet Pengaturan)
function UmkDaerah({ rows, canEdit, dipakai, onPakai, onSaved }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const ubah = (i, k, val) => setEdit((p) => p.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
  const simpan = async () => {
    setSaving(true);
    setErr('');
    try {
      const d = await apiJson('/api/hrd/umk-daerah', { method: 'PUT', body: { rows: edit.filter((r) => r.nama.trim() || digit(r.umk)).map((r) => ({ nama: r.nama, umk: digit(r.umk) })) } });
      toast.success('Tersimpan', d.message);
      onSaved(d.rows);
      setEdit(null);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="content-card card-pad">
      <div className="card-title">
        <MapPin size={18} /> Referensi UMK Jawa Tengah
        {canEdit && !edit && <button type="button" className="btn btn-secondary btn-sm pv-title-btn" onClick={() => setEdit(rows.map((r) => ({ nama: r.nama, umk: String(r.umk) })))}><Pencil size={14} /> Edit daftar</button>}
      </div>
      {!edit ? (
        <ul className="hr-umk">
          {rows.map((r) => (
            <li key={r.nama}>
              <span><b>{r.nama}</b><small>{fmtRp(r.umk)}</small></span>
              {r.umk === dipakai ? <span className="hr-pill s-H"><Check size={12} /> Dipakai</span>
                : canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPakai(r)}><Check size={14} /> Pakai UMK ini</button>}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="hr-umk-edit">
            {edit.map((r, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div key={i}>
                <input className="input" value={r.nama} placeholder="Kabupaten / kota" aria-label="Kabupaten / kota" onChange={(e) => ubah(i, 'nama', e.target.value)} />
                <div className="hr-uang"><span>Rp</span><input className="input" inputMode="numeric" value={ribuan(r.umk)} aria-label={`UMK ${r.nama}`} onChange={(e) => ubah(i, 'umk', digit(e.target.value))} /></div>
                <button type="button" className="btn btn-secondary btn-sm gd-del" onClick={() => setEdit((p) => p.filter((_, j) => j !== i))}><Trash2 size={14} /> Hapus</button>
              </div>
            ))}
          </div>
          <button type="button" className="gd-addline" onClick={() => setEdit((p) => [...p, { nama: '', umk: '' }])}><Plus size={15} /> Tambah kabupaten / kota</button>
          {err && <div className="alert alert-error" role="alert">{err}</div>}
          <div className="card-actions">
            <button type="button" className="btn btn-secondary" onClick={() => { setEdit(null); setErr(''); }} disabled={saving}><X size={16} /> Batal</button>
            <button type="button" className="btn btn-primary" onClick={simpan} disabled={saving}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan daftar</button>
          </div>
        </>
      )}
    </div>
  );
}
