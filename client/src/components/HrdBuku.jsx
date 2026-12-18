import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, BookCheck, BookOpen, CalendarRange, Eye, Info, Loader2, Lock, LockOpen, Pencil, Save,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { fmtTanggal, fmtWaktu, toYmd } from '../lib/gudang';
import { fmtN, fmtRp, namaBorongan, namaDept, namaHari, sic } from '../lib/hrd';
import PeriodFilter, { usePeriod } from './PeriodFilter';
import { ModalShell } from './PlyVeneerModals';

// Buku gaji: satu buku = satu masa bayar, dari tanggal buka sampai tanggal tutup yang dipilih sendiri (lihat src/utils/hrdBuku.js).
const namaBuku = (b) => `${fmtTanggal(b.mulai)} – ${b.selesai ? fmtTanggal(b.selesai) : 'sekarang'}`;
const statusBuku = (b) => (b.tutup ? ['Ditutup', 's-L'] : b.selesai ? ['Dibuka lagi', 's-K'] : ['Sedang dibuka', 's-H']);
const besok = (ymd) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + 1); return toYmd(d); };
const hariDari = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000) + 1;
const daftarTanggal = (list, maks = 6) => `${list.slice(0, maks).map((t) => fmtTanggal(t)).join(', ')}${list.length > maks ? `, dan ${fmtN(list.length - maks)} hari lagi` : ''}`;

function useBuku() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    try { setData(await apiJson('/api/hrd/buku')); } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}

// Periode laporan: buku yang dipilih (awalnya buku terbaru), atau tanggal bebas. qs = null selama daftar buku belum dimuat.
export function usePeriodeHrd(tanggal = null) {
  const buku = useBuku();
  const period = usePeriod(tanggal, 'bulanan');
  const [pilih, setPilih] = useState(''); // '' = buku terbaru, 'tanggal' = tanggal bebas, selain itu id buku
  const rows = buku.data?.rows || [];
  const terpilih = pilih === 'tanggal' ? null : rows.find((b) => String(b.id) === pilih) || rows[0] || null;
  let qs = null;
  if (buku.data && terpilih) qs = `buku=${terpilih.id}`;
  else if (buku.data && period.rangeFrom && period.rangeTo) qs = `from=${period.rangeFrom}&to=${period.rangeTo}`;
  return { buku, period, terpilih, setPilih, qs };
}

export function PeriodeHrdFilter({ periode }) {
  const { buku, period, terpilih, setPilih } = periode;
  if (buku.err) return <div className="alert alert-error" role="alert"><span>{buku.err}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={buku.load}>Coba lagi</button></div>;
  if (!buku.data) return <div className="skeleton" style={{ height: 38, flex: 1 }} />;
  if (!buku.data.rows.length) return <PeriodFilter period={period} />;
  const st = terpilih && statusBuku(terpilih);
  return (
    <div className="hk-filter">
      <label className="hk-pilih"><BookOpen size={15} /> Buku gaji
        <select className="input" value={terpilih ? String(terpilih.id) : 'tanggal'} onChange={(e) => setPilih(e.target.value)}>
          {buku.data.rows.map((b) => <option key={b.id} value={b.id}>{namaBuku(b)} ({statusBuku(b)[0]})</option>)}
          <option value="tanggal">Pilih tanggal sendiri</option>
        </select>
      </label>
      {st && <span className={`hr-pill ${st[1]}`}>{terpilih.tutup ? <Lock size={12} /> : <LockOpen size={12} />} {st[0]}</span>}
      {!terpilih && <PeriodFilter period={period} />}
      {!terpilih && <p className="pv-period-note"><Info size={14} /> Tanggal bebas dihitung dengan pengaturan sekarang, jadi bisa berbeda dari gaji di buku yang sudah ditutup.</p>}
    </div>
  );
}

// Pemberitahuan di halaman input: tanggal ini terkunci karena bukunya sudah ditutup / belum dibuka
export function KunciBuku({ kunci }) {
  if (!kunci) return null;
  return (
    <div className="pv-draft-note hk-kunci" role="status">
      <Lock size={15} /> <span>{kunci.pesan}</span>
      <Link to="/laporan-hrd" className="btn btn-secondary btn-sm"><BookOpen size={14} /> Lihat buku gaji</Link>
    </div>
  );
}

// Kartu di atas Laporan HRD: keadaan buku sekarang + tombol buka / tutup
export function KartuBuku({ buku, onBerubah }) {
  const [modal, setModal] = useState(null); // { jenis: 'buka' | 'ubah' | 'tutup', b }
  const d = buku.data;
  if (!d) return null;
  const bisa = d.permissions.canEdit;
  const terbuka = d.rows.find((b) => !b.selesai);
  const koreksi = d.rows.filter((b) => b.selesai && !b.tutup);
  const selesai = () => { setModal(null); onBerubah(); };
  return (
    <div className="content-card card-pad hk-kartu">
      <div className="hk-baris">
        <span className={`hk-ikon ${terbuka ? 'on' : ''}`}>{terbuka ? <BookOpen size={20} /> : <BookCheck size={20} />}</span>
        <div className="hk-teks">
          {terbuka ? (
            <><b>Buku gaji sedang dibuka</b><small>Mulai {namaHari(terbuka.mulai)}, {fmtTanggal(terbuka.mulai)}{terbuka.mulai <= d.today ? ` · hari ke-${fmtN(hariDari(terbuka.mulai, d.today))}` : ' · belum mulai'}. Gaji dihitung dari tanggal ini sampai buku ditutup.</small></>
          ) : d.rows.length ? (
            <><b>Tidak ada buku yang dibuka</b><small>Buku terakhir ditutup {fmtTanggal(d.akhirSebelumnya)}. Kehadiran berikutnya baru bisa diisi setelah buku baru dibuka.</small></>
          ) : (
            <><b>Belum ada buku gaji</b><small>Buka buku untuk menentukan mulai tanggal berapa gaji dihitung.</small></>
          )}
        </div>
        {bisa && (
          <div className="hk-aksi">
            {terbuka ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setModal({ jenis: 'ubah', b: terbuka })}><Pencil size={15} /> Ubah Tanggal Buka</button>
                <button type="button" className="btn btn-primary" disabled={terbuka.mulai > d.today} onClick={() => setModal({ jenis: 'tutup', b: terbuka })}><BookCheck size={16} /> Tutup Buku</button>
              </>
            ) : <button type="button" className="btn btn-primary" onClick={() => setModal({ jenis: 'buka' })}><BookOpen size={16} /> Buka Buku</button>}
          </div>
        )}
      </div>
      {koreksi.map((b) => (
        <div key={b.id} className="pv-draft-note hk-koreksi">
          <AlertTriangle size={15} /> <span>Buku {namaBuku(b)} sedang dibuka lagi untuk koreksi.</span>
          {bisa && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ jenis: 'tutup', b })}><BookCheck size={14} /> Tutup Buku</button>}
        </div>
      ))}
      {(modal?.jenis === 'buka' || modal?.jenis === 'ubah') && <BukaModal d={d} b={modal.b} onClose={() => setModal(null)} onSaved={selesai} />}
      {modal?.jenis === 'tutup' && <TutupModal d={d} b={modal.b} onClose={() => setModal(null)} onSaved={selesai} />}
    </div>
  );
}

// Buka buku baru, atau memperbaiki tanggal buka buku yang sedang dibuka
function BukaModal({ d, b, onClose, onSaved }) {
  const akhir = d.akhirSebelumnya;
  const min = akhir ? besok(akhir) : undefined;
  const [mulai, setMulai] = useState(b?.mulai || min || d.tanggalIsi[0] || d.today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const terlewat = d.tanggalIsi.filter((t) => t < mulai);
  const simpan = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await apiJson(`/api/hrd/buku${b ? `/${b.id}` : ''}`, { method: b ? 'PUT' : 'POST', body: { mulai } });
      toast.success(b ? 'Tersimpan' : 'Buku dibuka', r.message);
      onSaved();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };
  return (
    <ModalShell title={b ? 'Ubah tanggal buka buku' : 'Buka buku gaji'} desc="Gaji mulai dihitung dari tanggal ini." onClose={onClose} busy={busy} wide={false} closeText="Batal" className="hk-modal">
      <form onSubmit={simpan} noValidate>
        <div className="form-field">
          <label htmlFor="hk-mulai">Tanggal buka buku</label>
          <input id="hk-mulai" type="date" className="input" value={mulai} min={min} onChange={(e) => { setMulai(e.target.value); setErr(''); }} autoFocus />
          {mulai && <small className="hr-hint">{namaHari(mulai)}{akhir ? ` · buku sebelumnya ditutup ${fmtTanggal(akhir)}` : ''}</small>}
        </div>
        {mulai && terlewat.length > 0 && (
          <div className="pv-draft-note hk-cek"><AlertTriangle size={15} /> <span>Kehadiran sudah diisi sebelum tanggal ini dan <b>tidak masuk buku mana pun</b>, jadi tidak ikut digaji: {daftarTanggal(terlewat)}.</span></div>
        )}
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || !mulai}>{busy ? <Loader2 size={16} className="spin" /> : b ? <Save size={16} /> : <BookOpen size={16} />} {b ? 'Simpan Tanggal' : 'Buka Buku'}</button>
        </div>
      </form>
    </ModalShell>
  );
}

// Tutup buku: pilih tanggal terakhir, lihat total gajinya, lalu kunci
function TutupModal({ d, b, onClose, onSaved }) {
  const isi = d.tanggalIsi.filter((t) => t >= b.mulai && t <= d.today);
  const [selesai, setSelesai] = useState(b.selesai || isi.at(-1) || d.today);
  const [cek, setCek] = useState(null);
  const [ulang, setUlang] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null); // { msg }
  useEffect(() => {
    let alive = true;
    setCek(null);
    if (!selesai) return undefined;
    const tunda = setTimeout(() => {
      apiJson(`/api/hrd/buku/${b.id}/cek?selesai=${selesai}`)
        .then((r) => { if (alive) setCek(r); })
        .catch((e) => { if (alive) setErr({ msg: e.message }); });
    }, 250);
    return () => { alive = false; clearTimeout(tunda); };
  }, [b.id, selesai, ulang]);

  const simpan = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await apiJson(`/api/hrd/buku/${b.id}/tutup`, { method: 'POST', body: { selesai, total: cek.total.total } });
      toast.success('Buku ditutup', r.message);
      onSaved();
    } catch (ex) {
      setErr({ msg: ex.message });
      setBusy(false);
      if (ex.data?.hitungUlang) setUlang((n) => n + 1);
    }
  };
  const t = cek?.total;
  const sesudah = b.selesai ? [] : isi.filter((x) => x > selesai);
  return (
    <ModalShell title="Tutup buku gaji" desc={`Buku dibuka ${namaHari(b.mulai)}, ${fmtTanggal(b.mulai)}.`} onClose={onClose} busy={busy} wide={false} closeText="Batal" className="hk-modal">
      <form onSubmit={simpan} noValidate>
        <div className="form-field">
          <label htmlFor="hk-selesai">Tanggal tutup buku (hari terakhir yang digaji)</label>
          <input id="hk-selesai" type="date" className="input" value={selesai} min={b.mulai} max={d.today} disabled={!!b.selesai} onChange={(e) => { setSelesai(e.target.value); setErr(null); }} />
          {selesai && <small className="hr-hint">{namaHari(selesai)}{selesai >= b.mulai ? ` · ${fmtN(hariDari(b.mulai, selesai))} hari` : ''}{b.selesai ? ' · tanggal tutup tetap karena buku berikutnya sudah dibuka' : ''}</small>}
        </div>
        {!cek && !err && selesai && <div className="u-skel"><div className="skeleton" style={{ height: 150 }} /></div>}
        {t && (
          <>
            <dl className="hk-total">
              <div><dt>Hadir</dt><dd>{fmtN(t.n.H)} hari kerja</dd></div>
              <div><dt>Sakit / Izin / Cuti</dt><dd>{fmtN(sic(t.n))} hari</dd></div>
              <div><dt>Alpa</dt><dd>{fmtN(t.n.A)} hari</dd></div>
              <div><dt>Upah basis UMK</dt><dd>{fmtRp(t.pokok)}</dd></div>
              <div><dt>Upah lembur</dt><dd>{fmtRp(t.upahLembur)}</dd></div>
              <div><dt>Upah borongan</dt><dd>{fmtRp(t.upahBorongan)}</dd></div>
              {t.potongan > 0 && <div><dt>Potongan alpa</dt><dd>- {fmtRp(t.potongan)}</dd></div>}
              <div className="hk-jumlah"><dt>Total gaji</dt><dd>{fmtRp(t.total)}</dd></div>
            </dl>
            {(cek.kosong.length > 0 || cek.borongan.length > 0) && (
              <div className="pv-draft-note hk-cek"><AlertTriangle size={15} />
                <div><b>Periksa dulu sebelum ditutup:</b>
                  <ul>
                    {cek.kosong.slice(0, 5).map((k) => <li key={k.tanggal}>{namaHari(k.tanggal)}, {fmtTanggal(k.tanggal)}: kehadiran belum diisi ({k.dept.length === 4 ? 'semua departemen' : k.dept.map(namaDept).join(', ')})</li>)}
                    {cek.kosong.length > 5 && <li>{fmtN(cek.kosong.length - 5)} hari lain juga belum diisi lengkap</li>}
                    {cek.borongan.map((x) => <li key={x.line}>{namaBorongan(x.line)}: ada yang Hadir tetapi pcs-nya masih 0 di {fmtN(x.tanggal.length)} hari ({daftarTanggal(x.tanggal, 3)})</li>)}
                  </ul>
                </div>
              </div>
            )}
            {sesudah.length > 0 && <p className="pv-period-note"><Info size={14} /> Kehadiran {daftarTanggal(sesudah, 3)} tidak ikut buku ini. Masuk ke buku berikutnya kalau dibuka dari tanggal itu.</p>}
            <p className="pv-period-note"><Lock size={14} /> Setelah ditutup, kehadiran dan borongan di tanggal itu terkunci. Hanya admin yang bisa membukanya lagi.</p>
          </>
        )}
        {err && <div className="alert alert-error" role="alert">{err.msg}</div>}
        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || !cek}>{busy ? <Loader2 size={16} className="spin" /> : <BookCheck size={16} />} Tutup Buku</button>
        </div>
      </form>
    </ModalShell>
  );
}

// Semua buku, terbaru di atas
export function DaftarBuku({ buku, onLihat, onBerubah }) {
  const [busy, setBusy] = useState(0);
  const d = buku.data;
  if (!d) return null;
  const bukaLagi = async (b) => {
    const ok = await confirmDialog({
      title: 'Buka lagi buku ini?',
      message: `Buku ${namaBuku(b)}: ${fmtRp(b.total)}. Kehadiran dan borongannya bisa diubah lagi, dan total gajinya dihitung ulang saat buku ditutup lagi.`,
      confirmText: 'Buka lagi',
      danger: true,
    });
    if (!ok) return;
    setBusy(b.id);
    try {
      const r = await apiJson(`/api/hrd/buku/${b.id}/buka-lagi`, { method: 'POST' });
      toast.success('Buku dibuka lagi', r.message);
      onBerubah();
    } catch (e) {
      toast.error('Buku tidak dibuka', e.message);
    } finally {
      setBusy(0);
    }
  };
  if (!d.rows.length) return <div className="empty-state" style={{ minHeight: 150 }}><BookOpen size={30} /><h3>Belum ada buku gaji</h3><p>Buku yang dibuka akan tampil di sini, lengkap dengan tanggal dan total gajinya.</p></div>;
  return (
    <div className="u-table-wrap pv-table-wrap">
      <table className="stack-table u-table pv-table lg-table hk-daftar">
        <thead><tr><th>Buku gaji</th><th>Status</th><th className="num">Total Gaji</th><th>Ditutup</th><th className="u-act-col">Aksi</th></tr></thead>
        <tbody>
          {d.rows.map((b) => {
            const st = statusBuku(b);
            return (
              <tr key={b.id}>
                <td data-label="Buku gaji"><b><CalendarRange size={14} /> {namaBuku(b)}</b></td>
                <td data-label="Status"><span className={`hr-pill ${st[1]}`}>{st[0]}</span></td>
                <td data-label="Total Gaji" className="num">{b.tutup ? <b>{fmtRp(b.total)}</b> : <span className="u-muted">masih berjalan</span>}</td>
                <td data-label="Ditutup">{b.tutup ? <span className="u-muted">{b.ditutup_oleh || '-'}, {fmtWaktu(b.ditutup_at)}</span> : <span className="u-muted">-</span>}</td>
                <td className="u-act-col">
                  <div className="u-actions hr-act">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onLihat(b)}><Eye size={14} /> Lihat Gaji</button>
                    {b.tutup && d.permissions.canBukaLagi && <button type="button" className="btn btn-secondary btn-sm" disabled={busy === b.id} onClick={() => bukaLagi(b)}>{busy === b.id ? <Loader2 size={14} className="spin" /> : <LockOpen size={14} />} Buka Lagi</button>}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
