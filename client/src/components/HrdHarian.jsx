import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Save, Loader2, Search, ChevronLeft, ChevronRight, CalendarDays, UserCheck, Coffee, ListChecks, RotateCcw, Trash2, AlertTriangle, Moon, Users, RefreshCw,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { toYmd, fmtTanggal } from '../lib/gudang';
import { saveNewDraft, clearNewDraft, listDrafts, useRegisterUnsaved, useDraftTick, fmtDraftTime } from '../lib/unsavedGuard';
import { useLiveDoing } from '../lib/liveActivity';
import DateQuick from './DateQuick';
import { KunciBuku } from './HrdBuku';
import { STATUS, KELOMPOK, namaBorongan, bacaJam, hitungJam, fmtJam, fmtN, fmtRp, namaHari, hariPendek, isMinggu, fmtBulan, draftPrefixHrd, namaDept } from '../lib/hrd';

const PAGE_SIZES = [25, 50, 100, 1000];
const geser = (ymd, n) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + n); return toYmd(d); };
const asal = (r) => ({ status: r.status || '', masuk: r.masuk || '', pulang: r.pulang || '' });
const sama = (a, b) => a.status === b.status && (a.status !== 'H' || (a.masuk === b.masuk && a.pulang === b.pulang));
const LAMA_MAKS = 16; // jam kerja lebih lama dari ini biasanya salah ketik

// Tab "Input Harian": pengganti tabel log di bagian bawah tiap sheet Excel. Satu tanggal = satu daftar semua karyawan
// departemen; isi cepat untuk semua orang, lalu ubah hanya yang berbeda.
export default function HrdHarian({ dept, userId, tanggal, onTanggal, cari, canEdit, canCreate }) {
  useDraftTick();
  const today = toYmd(new Date());
  const prefix = draftPrefixHrd(dept, userId);
  const [kal, setKal] = useState({});
  const [kalKey, setKalKey] = useState(0);
  const bulan = tanggal.slice(0, 7);

  useEffect(() => {
    let alive = true;
    apiJson(`/api/hrd/kalender?dept=${dept}&bulan=${bulan}`)
      .then((d) => { if (alive) setKal(Object.fromEntries(d.rows.map((r) => [r.tanggal, r]))); })
      .catch(() => {});
    return () => { alive = false; };
  }, [dept, bulan, kalKey]);

  // Hari yang dipilih selalu terlihat di deretan hari
  const stripRef = useRef(null);
  useEffect(() => {
    const el = stripRef.current?.querySelector('.hr-day.on');
    if (el) stripRef.current.scrollLeft = el.offsetLeft - stripRef.current.offsetLeft - stripRef.current.clientWidth / 2 + el.offsetWidth / 2;
  }, [tanggal]);

  const pending = listDrafts(prefix).map((d) => d.key.slice(prefix.length));
  const lain = pending.filter((t) => t !== tanggal).sort();
  const jumlahHari = new Date(Number(bulan.slice(0, 4)), Number(bulan.slice(5, 7)), 0).getDate();
  const hari = Array.from({ length: jumlahHari }, (_, i) => `${bulan}-${String(i + 1).padStart(2, '0')}`);

  return (
    <>
      <div className="content-card card-pad hr-datebar">
        <div className="hr-date-row">
          <button type="button" className="btn btn-secondary" onClick={() => onTanggal(geser(tanggal, -1))}><ChevronLeft size={16} /> Hari sebelumnya</button>
          <div className="hr-date-pick">
            <label htmlFor="hr-tgl"><CalendarDays size={15} /> Tanggal kehadiran</label>
            <input id="hr-tgl" type="date" className="input" value={tanggal} max={today} onChange={(e) => { if (e.target.value && e.target.value <= today) onTanggal(e.target.value); }} />
          </div>
          <button type="button" className="btn btn-secondary" disabled={tanggal >= today} onClick={() => onTanggal(geser(tanggal, 1))}>Hari berikutnya <ChevronRight size={16} /></button>
          <DateQuick value={tanggal} onPick={onTanggal} />
        </div>
        <div className="hr-strip" ref={stripRef} role="group" aria-label={`Hari di bulan ${fmtBulan(bulan)}`}>
          {hari.map((t) => {
            const k = kal[t];
            const ket = t > today ? '' : k ? `${k.hadir} hadir` : 'kosong';
            return (
              <button
                key={t}
                type="button"
                className={`hr-day ${t === tanggal ? 'on' : ''} ${k ? 'isi' : ''} ${isMinggu(t) ? 'minggu' : ''}`}
                disabled={t > today}
                aria-pressed={t === tanggal}
                title={`${namaHari(t)}, ${fmtTanggal(t)}${k ? ` — ${k.terisi} karyawan terisi, ${k.hadir} hadir` : t > today ? '' : ' — belum diisi'}`}
                onClick={() => onTanggal(t)}
              >
                <small>{hariPendek(t)}</small>
                <b>{Number(t.slice(8))}</b>
                <em>{ket}</em>
                {pending.includes(t) && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
              </button>
            );
          })}
        </div>
        {lain.length > 0 && (
          <div className="pv-draft-note hr-draft-note">
            <AlertTriangle size={15} /> Ada isian yang belum disimpan di tanggal lain:
            {lain.slice(0, 5).map((t) => (
              <button key={t} type="button" className="btn btn-secondary btn-sm" onClick={() => onTanggal(t)}><CalendarDays size={14} /> Buka {fmtTanggal(t)}</button>
            ))}
          </div>
        )}
      </div>
      <FormHari
        key={`${dept}-${tanggal}`}
        dept={dept}
        tanggal={tanggal}
        draftKey={`${prefix}${tanggal}`}
        cari={cari}
        canEdit={canEdit}
        canCreate={canCreate}
        onSaved={() => setKalKey((k) => k + 1)}
      />
    </>
  );
}

function FormHari({ dept, tanggal, draftKey, cari, canEdit: bolehEdit, canCreate: bolehIsi, onSaved }) {
  const [data, setData] = useState(null); // { rows, cfg, kunci }
  const canEdit = bolehEdit && !data?.kunci; // kunci = buku gaji tanggal ini sudah ditutup / belum dibuka
  const canCreate = bolehIsi && !data?.kunci;
  const [loadErr, setLoadErr] = useState('');
  const [edits, setEdits] = useState({}); // id -> { status, masuk, pulang } hanya yang berbeda dari server
  const [restored, setRestored] = useState(null);
  const [filter, setFilter] = useState('semua');
  const [q, setQ] = useState(cari || '');
  const [jabatan, setJabatan] = useState('');
  const [kelompok, setKelompok] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null); // { msg, id, stale }
  const [massal, setMassal] = useState({ status: 'H', masuk: '', pulang: '' });
  const asalRef = useRef(new Map()); // id -> baris dari server

  const load = useCallback(async () => {
    setLoadErr('');
    try {
      const d = await apiJson(`/api/hrd/hari?dept=${dept}&tanggal=${tanggal}`);
      const map = new Map(d.rows.map((r) => [r.id, r]));
      asalRef.current = map;
      // Pulihkan isian yang belum disimpan. Baris yang sementara itu diubah orang lain tidak ditimpa.
      let draft = null;
      try { draft = d.kunci ? null : JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { /* draft rusak */ }
      const pulih = {};
      let batal = 0;
      Object.entries(draft?.edits || {}).forEach(([id, e]) => {
        const r = map.get(Number(id));
        if (!r || (draft.vers?.[id] || null) !== (r.ver || null)) { batal += 1; return; }
        if (!sama(e, asal(r))) pulih[id] = e;
      });
      setEdits(pulih);
      setRestored(Object.keys(pulih).length ? draft.savedTs || true : null);
      if (batal) toast.warning('Sebagian isian lama dilewati', `${batal} karyawan sudah diubah orang lain, jadi memakai data terbaru.`);
      setData(d);
      setMassal((m) => ({ ...m, masuk: m.masuk || d.cfg.jam_masuk, pulang: m.pulang || d.cfg.jam_pulang }));
    } catch (e) {
      setLoadErr(e.message);
    }
  }, [dept, tanggal, draftKey]);
  useEffect(() => { load(); }, [load]);

  const jumlahUbah = Object.keys(edits).length;
  const dirty = jumlahUbah > 0;
  useRegisterUnsaved(dirty);
  useLiveDoing(dirty ? `Mengisi kehadiran ${namaDept(dept)} ${fmtTanggal(tanggal)} · ${jumlahUbah} karyawan` : null);
  useEffect(() => {
    if (!data || data.kunci?.jenis === 'luar') return; // bukunya belum dibuka: isian yang tertunda disimpan dulu
    if (!dirty) { clearNewDraft(draftKey); return; }
    const vers = {};
    Object.keys(edits).forEach((id) => { vers[id] = asalRef.current.get(Number(id))?.ver || null; });
    saveNewDraft(draftKey, { form: { isi: `${jumlahUbah} karyawan` }, edits, vers });
  }, [edits, dirty, data, draftKey, jumlahUbah]);

  const cfg = data?.cfg;
  // Jam awal saat memilih Hadir: jam kerja terakhir karyawan itu, atau jam normatif
  const isiHadir = useCallback((r) => ({ status: 'H', masuk: r.terakhir_masuk || cfg.jam_masuk, pulang: r.terakhir_pulang || cfg.jam_pulang }), [cfg]);

  const terapkan = useCallback((daftar) => { // [[id, nilai]]
    setErr(null);
    setEdits((p) => {
      const n = { ...p };
      daftar.forEach(([id, v]) => {
        const r = asalRef.current.get(id);
        const lama = p[id] || asal(r);
        const baru = typeof v === 'function' ? v(lama, r) : v;
        if (sama(baru, asal(r))) delete n[id]; else n[id] = baru;
      });
      return n;
    });
  }, []);
  const ubahStatus = useCallback((id, status) => terapkan([[id, (v, r) => {
    if (status === v.status) return v;
    if (status !== 'H') return { status, masuk: '', pulang: '' };
    return r.status === 'H' ? asal(r) : isiHadir(r);
  }]]), [terapkan, isiHadir]);
  const ubahJam = useCallback((id, f, text) => terapkan([[id, (v) => ({ ...v, [f]: text })]]), [terapkan]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const nilai = useCallback((r) => edits[r.id] || asal(r), [edits]);
  const hitung = useMemo(() => {
    const c = { semua: rows.length, kosong: 0, ubah: 0, H: 0, S: 0, I: 0, C: 0, K: 0, A: 0, L: 0, lembur: 0 };
    rows.forEach((r) => {
      const v = nilai(r);
      if (v.status) c[v.status] += 1; else c.kosong += 1;
      c.lembur += hitungJam(v.status, v.masuk, v.pulang, cfg).lembur;
    });
    c.ubah = jumlahUbah;
    return c;
  }, [rows, nilai, cfg, jumlahUbah]);
  const daftarJabatan = useMemo(() => [...new Set(rows.map((r) => r.jabatan))].sort((a, b) => a.localeCompare(b)), [rows]);

  const kunci = q.trim().toLowerCase();
  const tampil = rows.filter((r) => {
    if (jabatan && r.jabatan !== jabatan) return false;
    if (kelompok && (kelompok === '-' ? r.kelompok : r.kelompok !== kelompok)) return false;
    if (kunci && !r.nama.toLowerCase().includes(kunci) && !r.nik.toLowerCase().includes(kunci)) return false;
    if (filter === 'semua') return true;
    if (filter === 'ubah') return !!edits[r.id];
    const s = nilai(r).status;
    return filter === 'kosong' ? !s : s === filter;
  });
  const pageCount = Math.max(1, Math.ceil(tampil.length / pageSize));
  const hal = Math.min(page, pageCount);
  const slice = tampil.slice((hal - 1) * pageSize, hal * pageSize);
  useEffect(() => { setPage(1); }, [filter, kunci, jabatan, kelompok, pageSize]);

  const kosongRows = rows.filter((r) => !nilai(r).status);
  const isiKosong = (mode) => {
    terapkan(kosongRows.map((r) => [r.id, mode === 'H' ? isiHadir(r) : { status: mode, masuk: '', pulang: '' }]));
    toast.info('Belum tersimpan', `${kosongRows.length} karyawan diisi ${mode === 'H' ? 'Hadir' : 'Libur'}. Ubah yang berbeda, lalu tekan Simpan Kehadiran.`);
  };
  const terapkanMassal = async () => {
    let v = { status: massal.status, masuk: '', pulang: '' };
    if (massal.status === 'H') {
      v = { status: 'H', masuk: bacaJam(massal.masuk), pulang: bacaJam(massal.pulang) };
      if (!v.masuk || !v.pulang || v.masuk === v.pulang) { toast.error('Jam belum benar', 'Isi jam masuk dan jam pulang, contoh 07:30 dan 19:30.'); return; }
    }
    // Owner hanya mengoreksi: karyawan yang belum diisi dilewati
    const target = canCreate ? tampil : tampil.filter((r) => r.status);
    if (!target.length) return;
    const nama = STATUS.find((s) => s.id === v.status)?.nama || 'kosong (belum diisi)';
    const ok = await confirmDialog({
      title: `Ubah ${fmtN(target.length)} karyawan sekaligus?`,
      message: `Semua karyawan yang sedang tampil${jabatan ? ` (${jabatan})` : ''} diubah menjadi ${nama}${v.status === 'H' ? ` ${v.masuk} – ${v.pulang}` : ''}. Baru tersimpan setelah tombol Simpan Kehadiran ditekan.`,
      confirmText: 'Ubah semua',
    });
    if (ok) terapkan(target.map((r) => [r.id, v]));
  };
  const batalkan = async () => {
    const ok = await confirmDialog({ title: 'Buang perubahan?', message: `Perubahan ${jumlahUbah} karyawan yang belum disimpan akan hilang.`, confirmText: 'Buang perubahan', danger: true });
    if (!ok) return;
    setEdits({});
    setRestored(null);
    setErr(null);
  };

  // Tampilkan baris yang salah walau sedang tersaring / di halaman lain
  const tunjuk = (id) => {
    setFilter('semua'); setQ(''); setJabatan(''); setKelompok('');
    setTimeout(() => {
      setPage(Math.floor(rows.findIndex((r) => r.id === id) / pageSize) + 1);
      setTimeout(() => document.querySelector(`[data-hr="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    }, 0);
  };

  const simpan = async () => {
    setErr(null);
    const kirim = [];
    const lama = [];
    for (const r of rows) {
      const v = edits[r.id];
      if (!v) continue;
      let { masuk, pulang } = v;
      if (v.status === 'H') {
        masuk = bacaJam(masuk);
        pulang = bacaJam(pulang);
        const salah = !masuk ? 'jam masuk belum benar (contoh 07:30).' : !pulang ? 'jam pulang belum benar (contoh 19:30).' : masuk === pulang ? 'jam masuk dan jam pulang tidak boleh sama.' : '';
        if (salah) { setErr({ msg: `${r.nama} (${r.nik}): ${salah}`, id: r.id }); tunjuk(r.id); return; }
        const j = hitungJam('H', masuk, pulang, cfg);
        if (j.durasi > LAMA_MAKS) lama.push(`• ${r.nama}: ${masuk} – ${pulang} = ${fmtJam(j.durasi)} jam`);
      }
      kirim.push({ id: r.id, status: v.status || null, masuk: masuk || null, pulang: pulang || null, ver: r.ver });
    }
    if (!kirim.length) return;
    if (lama.length) {
      const ok = await confirmDialog({
        title: 'Periksa jam kerja',
        message: `Jam kerja berikut lebih dari ${LAMA_MAKS} jam:\n${lama.slice(0, 10).join('\n')}${lama.length > 10 ? `\n… dan ${lama.length - 10} lainnya` : ''}\n\nSudah benar?`,
        confirmText: 'Sudah benar, simpan',
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const d = await apiJson('/api/hrd/hari', { method: 'PUT', body: { dept, tanggal, rows: kirim } });
      clearNewDraft(draftKey);
      setRestored(null);
      toast.success('Tersimpan', d.message);
      onSaved();
      await load();
    } catch (e) {
      setErr({ msg: e.message, id: e.data?.id, stale: e.data?.stale });
      if (e.data?.id) tunjuk(e.data.id);
    } finally {
      setSaving(false);
    }
  };

  // Enter / panah bawah = pindah ke karyawan berikutnya di kolom yang sama
  const pindahBaris = useCallback((e) => {
    if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key) || !e.target.dataset.kol) return;
    e.preventDefault();
    const semua = [...e.currentTarget.querySelectorAll(`input[data-kol="${e.target.dataset.kol}"]`)];
    const el = semua[semua.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1)];
    if (el) { el.focus(); el.select(); }
  }, []);

  if (loadErr) {
    return <div className="alert alert-error" role="alert"><span>{loadErr}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>;
  }
  if (!data) return <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 60 }} />)}</div>;

  const chips = [['semua', 'Semua', hitung.semua], ['kosong', 'Belum diisi', hitung.kosong], ...STATUS.map((s) => [s.id, s.pendek, hitung[s.id]]), ...(dirty ? [['ubah', 'Belum disimpan', hitung.ubah]] : [])];
  return (
    <div className="content-card card-pad hr-form">
      <div className="card-title">
        <Users size={18} /> {namaHari(tanggal)}, {fmtTanggal(tanggal)}
        <span className="pv-title-sub">{fmtN(rows.length)} karyawan · {fmtN(hitung.H)} hadir · {fmtJam(hitung.lembur)} jam lembur</span>
      </div>

      <KunciBuku kunci={data.kunci} />
      {restored && (
        <div className="pv-draft-note hr-restored">
          <RotateCcw size={15} /> <span>Isian yang belum disimpan{fmtDraftTime(restored)} dipulihkan. Periksa dulu sebelum disimpan.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={batalkan}><Trash2 size={14} /> Buang isian</button>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="empty-state" style={{ minHeight: 150 }}><Users size={30} /><h3>Belum ada karyawan</h3><p>Tambahkan karyawan di tab Data Karyawan terlebih dahulu.</p></div>
      ) : (
        <>
          {canCreate && kosongRows.length > 0 && (
            <div className="hr-quick">
              <div>
                <b>{fmtN(kosongRows.length)} karyawan belum diisi</b>
                <small>Isi semuanya sekaligus, lalu ubah hanya yang sakit, izin, atau jamnya berbeda.</small>
              </div>
              <div className="hr-quick-btns">
                <button type="button" className="btn btn-primary" onClick={() => isiKosong('H')}><UserCheck size={16} /> Isi semua Hadir</button>
                <button type="button" className="btn btn-secondary" onClick={() => isiKosong('L')}><Coffee size={16} /> Isi semua Libur</button>
              </div>
              <p>Jam Hadir mengikuti jam kerja terakhir masing-masing karyawan.</p>
            </div>
          )}

          <div className="pv-filters">
            <div className="chip-row pv-status hr-chips" role="group" aria-label="Saring status">
              {chips.map(([id, label, n]) => (
                <button key={id} type="button" aria-pressed={filter === id} className={`chip ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>{label} <span className="pv-seg-n">{fmtN(n)}</span></button>
              ))}
            </div>
            <div className="pv-filter-row">
              <label className="hr-search"><Search size={15} /><input className="input" value={q} placeholder="Cari nama atau NIK" aria-label="Cari nama atau NIK" onChange={(e) => setQ(e.target.value)} /></label>
              <select className="input" value={jabatan} onChange={(e) => setJabatan(e.target.value)} aria-label="Jabatan / line">
                <option value="">Semua jabatan / line</option>
                {daftarJabatan.map((j) => <option key={j} value={j}>{j}</option>)}
              </select>
              <select className="input" value={kelompok} onChange={(e) => setKelompok(e.target.value)} aria-label="Kelompok">
                <option value="">Semua kelompok</option>
                {KELOMPOK.map((k) => <option key={k} value={k}>Kelompok {k}</option>)}
                <option value="-">Tanpa kelompok</option>
              </select>
            </div>
            {canEdit && (
              <div className="hr-massal">
                <span><ListChecks size={15} /> Ubah banyak sekaligus</span>
                <select className="input" value={massal.status} aria-label="Status untuk banyak karyawan" onChange={(e) => setMassal((m) => ({ ...m, status: e.target.value }))}>
                  {STATUS.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
                  <option value="">Kosongkan (belum diisi)</option>
                </select>
                {massal.status === 'H' && (
                  <>
                    <JamInput value={massal.masuk} onChange={(t) => setMassal((m) => ({ ...m, masuk: t }))} label="Jam masuk untuk banyak karyawan" />
                    <span className="gd-dash">–</span>
                    <JamInput value={massal.pulang} onChange={(t) => setMassal((m) => ({ ...m, pulang: t }))} label="Jam pulang untuk banyak karyawan" />
                  </>
                )}
                <button type="button" className="btn btn-secondary btn-sm" disabled={!tampil.length} onClick={terapkanMassal}><ListChecks size={14} /> Terapkan ke {fmtN(tampil.length)} yang tampil</button>
              </div>
            )}
          </div>

          <div className="u-table-wrap pv-table-wrap" onKeyDown={pindahBaris}>
            <table className="stack-table u-table pv-table lg-table hr-table">
              <thead>
                <tr><th>NIK</th><th>Nama Karyawan</th><th>Status</th><th>Jam Masuk</th><th>Jam Pulang</th><th className="num">Durasi</th><th className="num">Normatif</th><th className="num">Lembur</th><th className="num">Upah Lembur</th></tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <Baris key={r.id} r={r} v={edits[r.id] || null} cfg={cfg} canEdit={canEdit && (canCreate || !!r.status)} salah={err?.id === r.id} onStatus={ubahStatus} onJam={ubahJam} />
                ))}
                {slice.length === 0 && <tr><td colSpan={9} className="u-muted">Tidak ada karyawan yang cocok dengan saringan.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={hal} pageCount={pageCount} pageSize={pageSize} total={tampil.length} satuan="karyawan" onPage={setPage} onSize={setPageSize} />

          {canEdit && (dirty || err) && (
            <div className="gd-savebar hr-savebar">
              {err && (
                <div className="alert alert-error" role="alert"><span>{err.msg}</span>
                  {err.stale && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setErr(null); load(); }}><RefreshCw size={14} /> Muat ulang data</button>}
                </div>
              )}
              <span className="gd-count"><AlertTriangle size={15} /> <b>{fmtN(jumlahUbah)}</b> karyawan belum disimpan</span>
              <button type="button" className="btn btn-secondary" onClick={batalkan} disabled={saving || !dirty}><RotateCcw size={15} /> Buang perubahan</button>
              <button type="button" className="btn btn-primary" onClick={simpan} disabled={saving || !dirty}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan Kehadiran</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function JamInput({ value, onChange, label, kol, bad, disabled }) {
  return (
    <input
      className={`input hr-jam ${bad ? 'gd-bad' : ''}`}
      value={value}
      inputMode="decimal"
      placeholder="07:30"
      maxLength={5}
      aria-label={label}
      aria-invalid={bad || undefined}
      data-kol={kol}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => { const j = bacaJam(value); if (j && j !== value) onChange(j); }}
    />
  );
}

const Baris = memo(function Baris({ r, v: edit, cfg, canEdit, salah, onStatus, onJam }) {
  const v = edit || asal(r);
  const j = hitungJam(v.status, v.masuk, v.pulang, cfg);
  const hadir = v.status === 'H';
  const jamSalah = (t) => hadir && !bacaJam(t);
  return (
    <tr data-hr={r.id} className={`${edit ? 'hr-ubah' : ''} ${hadir ? '' : 'hr-off'} ${salah ? 'pv-row-err' : ''}`}>
      <td data-label="NIK"><span className="pv-crate">{r.nik}</span></td>
      <td data-label="Nama" className="hr-nama"><div><b>{r.nama}</b><small>{r.jabatan}{r.kelompok ? ` · Kelompok ${r.kelompok}` : ''}{r.line ? ` · Borongan ${namaBorongan(r.line)}` : ''}{r.masa_karyawan === 'training' ? ' · Training' : ''}</small></div></td>
      <td data-label="Status" className="hr-status-cell">
        <div className="hr-status" role="group" aria-label={`Status ${r.nama}`}>
          {STATUS.map((s) => (
            <button key={s.id} type="button" className={`hr-st s-${s.id} ${v.status === s.id ? 'on' : ''}`} aria-pressed={v.status === s.id} disabled={!canEdit} title={s.nama} aria-label={s.nama} onClick={() => onStatus(r.id, s.id)}>{s.pendek}</button>
          ))}
        </div>
      </td>
      <td data-label="Jam Masuk">{hadir ? <JamInput kol="masuk" value={v.masuk} bad={jamSalah(v.masuk)} disabled={!canEdit} label={`Jam masuk ${r.nama}`} onChange={(t) => onJam(r.id, 'masuk', t)} /> : <span className="u-muted">-</span>}</td>
      <td data-label="Jam Pulang">
        {hadir ? <JamInput kol="pulang" value={v.pulang} bad={jamSalah(v.pulang)} disabled={!canEdit} label={`Jam pulang ${r.nama}`} onChange={(t) => onJam(r.id, 'pulang', t)} /> : <span className="u-muted">-</span>}
      </td>
      <td data-label="Durasi" className="num">
        <div className="hr-durasi">
          {hadir ? `${fmtJam(j.durasi)} jam` : <span className="u-muted">-</span>}
          {j.malam ? <small className="hr-malam"><Moon size={11} /> shift malam</small> : j.lintas ? <small className="hr-malam"><Moon size={11} /> lewat tengah malam</small> : null}
        </div>
      </td>
      <td data-label="Normatif" className="num">{hadir ? fmtJam(j.normatif) : <span className="u-muted">-</span>}</td>
      <td data-label="Lembur" className="num">{j.lembur ? <b>{fmtJam(j.lembur)}</b> : <span className="u-muted">-</span>}</td>
      <td data-label="Upah Lembur" className="num">{j.lembur ? fmtRp(j.lembur * cfg.tarif_lembur) : <span className="u-muted">-</span>}</td>
    </tr>
  );
});

export function Pager({ page, pageCount, pageSize, total, satuan, onPage, onSize }) {
  if (total === 0) return null;
  return (
    <div className="mg-pager">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} dari {fmtN(total)} {satuan}
        <label className="pv-size">Tampilkan
          <select className="input" value={pageSize} onChange={(e) => onSize(Number(e.target.value))} aria-label="Jumlah baris per halaman">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n === 1000 ? 'Semua' : `${n} baris`}</option>)}
          </select>
        </label>
      </span>
      {pageCount > 1 && (
        <div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={15} /> Sebelumnya</button>
          <b>Hal. {page} / {pageCount}</b>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}><span>Berikutnya</span> <ChevronRight size={15} /></button>
        </div>
      )}
    </div>
  );
}
