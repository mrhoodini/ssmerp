import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Save, Loader2, Search, ChevronLeft, ChevronRight, CalendarDays, Lock, Coins, Plus, Trash2, RotateCcw, Users, UserCheck, AlertTriangle, Table2, Calculator, RefreshCw,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { toYmd, fmtTanggal } from '../lib/gudang';
import { useRegisterUnsaved } from '../lib/unsavedGuard';
import { useLiveDoing } from '../lib/liveActivity';
import DateQuick from '../components/DateQuick';
import { KunciBuku } from '../components/HrdBuku';
import { BORONGAN, STATUS_NAMA, fmtN, fmtRp, namaHari, namaDept } from '../lib/hrd';

const geser = (ymd, n) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + n); return toYmd(d); };
const angka = (t) => { const n = Number(String(t ?? '').replace(',', '.')); return Number.isFinite(n) && String(t ?? '').trim() !== '' ? n : null; };
const nf2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const pcsText = (v) => (v === null || v === undefined ? '' : String(v));

// Keadaan awal satu bagian dari server: yang dipakai hanya karyawan Hadir.
function awal(line, b) {
  const hadir = b.orang.filter((o) => o.status === 'H');
  return {
    pcs: pcsText(b.pcs),
    mejas: b.mejas.map((m) => ({ meja: String(m.meja), pcs: pcsText(m.pcs) })),
    tugas: Object.fromEntries(hadir.filter((o) => o.meja).map((o) => [o.id, String(o.meja)])),
    line,
  };
}

// Halaman Borongan: Boiler Borongan & Press Core (total pcs per hari), Repair Face Back & Repair Core (pcs per meja).
// Karyawan tetap diabsen di departemennya; di sini hanya yang Hadir pada tanggal itu yang dihitung upah borongannya.
export default function BoronganPage() {
  const access = accessOf(getSessionUser());
  const location = useLocation();
  const navigate = useNavigate();
  const today = toYmd(new Date());
  const st = location.state?.borongan;
  const [tanggal, setTanggal] = useState(st?.tanggal && st.tanggal <= today ? st.tanggal : toYmd(new Date(Date.now() - 86400000))); // biasanya diisi H-1
  const [line, setLine] = useState(BORONGAN.some((b) => b.id === st?.line) ? st.line : BORONGAN[0].id);
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [edit, setEdit] = useState({}); // line -> keadaan yang sedang diubah (hanya yang berbeda)
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => { if (st) navigate(location.pathname, { replace: true, state: null }); }, [st, navigate, location.pathname]);

  const load = useCallback(async () => {
    setLoadErr('');
    try {
      const d = await apiJson(`/api/hrd/borongan?tanggal=${tanggal}`);
      setData(d);
    } catch (e) {
      setLoadErr(e.message);
    }
  }, [tanggal]);
  useEffect(() => { setData(null); setEdit({}); setErr(null); load(); }, [load]);

  const dirty = Object.keys(edit).length > 0;
  useRegisterUnsaved(dirty);
  useLiveDoing(dirty ? `Mengisi borongan ${BORONGAN.find((b) => b.id === Object.keys(edit)[0])?.nama} ${fmtTanggal(tanggal)}` : null);

  const ganti = async (t) => {
    if (!t || t > today || t === tanggal) return;
    if (dirty) {
      const ok = await confirmDialog({ title: 'Ganti tanggal?', message: 'Isian borongan yang belum disimpan akan hilang.', confirmText: 'Ganti tanggal', danger: true });
      if (!ok) return;
    }
    setTanggal(t);
  };

  const cfgLine = BORONGAN.find((b) => b.id === line);
  const server = data?.lines[line];
  const sedang = edit[line] || (server ? awal(line, server) : null);
  const ubah = (f) => setEdit((p) => {
    const cur = p[line] || awal(line, server);
    const baru = f(cur);
    const asli = awal(line, server);
    const n = { ...p };
    if (JSON.stringify({ ...baru, tugas: sortObj(baru.tugas) }) === JSON.stringify({ ...asli, tugas: sortObj(asli.tugas) })) delete n[line]; else n[line] = baru;
    return n;
  });

  const simpan = async () => {
    setErr(null);
    const e = edit[line];
    if (!e) return;
    const body = { tanggal, line, ver: server.ver };
    if (cfgLine.meja) {
      const mejas = [];
      for (const m of e.mejas) {
        const no = Number(m.meja);
        const p = angka(m.pcs);
        if (!Number.isInteger(no) || no < 1) { setErr({ msg: 'Nomor meja harus angka bulat mulai dari 1.' }); return; }
        if (p === null || p < 0) { setErr({ msg: `Isi total pcs untuk Meja ${no}.` }); return; }
        mejas.push({ meja: no, pcs: p });
      }
      if (new Set(mejas.map((m) => m.meja)).size !== mejas.length) { setErr({ msg: 'Ada nomor meja yang sama. Setiap meja harus punya nomor berbeda.' }); return; }
      body.mejas = mejas;
      body.tugas = Object.entries(e.tugas).filter(([, m]) => mejas.some((x) => x.meja === Number(m))).map(([id, m]) => ({ id: Number(id), meja: Number(m) }));
    } else {
      const p = angka(e.pcs);
      if (e.pcs.trim() !== '' && (p === null || p < 0)) { setErr({ msg: 'Total pcs harus berupa angka.' }); return; }
      body.pcs = e.pcs.trim() === '' ? null : p;
    }
    setSaving(true);
    try {
      const d = await apiJson('/api/hrd/borongan', { method: 'PUT', body });
      toast.success('Tersimpan', d.message);
      setEdit((p) => { const n = { ...p }; delete n[line]; return n; });
      await load();
    } catch (ex) {
      setErr({ msg: ex.message, stale: ex.data?.stale });
    } finally {
      setSaving(false);
    }
  };
  const batal = async () => {
    const ok = await confirmDialog({ title: 'Buang perubahan?', message: `Isian ${cfgLine.nama} yang belum disimpan akan hilang.`, confirmText: 'Buang perubahan', danger: true });
    if (!ok) return;
    setErr(null);
    setEdit((p) => { const n = { ...p }; delete n[line]; return n; });
  };

  const canEdit = access.hrdEdit && !!data && !data.kunci && tanggal <= today;
  return (
    <div className="page-scroll users-page pv-page lg-page hr-page hb-page">
      <div className="welcome-section">
        <div>
          <h1>Borongan</h1>
          <p>Upah borongan dihitung dari pcs hasil kerja. Yang dihitung hanya karyawan yang <b>Hadir</b> pada tanggal itu menurut absensi departemennya.</p>
          {!access.hrdEdit && <p className="mg-note"><Lock size={13} /> Role Anda hanya bisa melihat.</p>}
        </div>
      </div>

      <div className="content-card card-pad hr-datebar">
        <div className="hr-date-row">
          <button type="button" className="btn btn-secondary" onClick={() => ganti(geser(tanggal, -1))}><ChevronLeft size={16} /> Hari sebelumnya</button>
          <div className="hr-date-pick">
            <label htmlFor="hb-tgl"><CalendarDays size={15} /> Tanggal borongan</label>
            <input id="hb-tgl" type="date" className="input" value={tanggal} max={today} onChange={(e) => ganti(e.target.value)} />
          </div>
          <button type="button" className="btn btn-secondary" disabled={tanggal >= today} onClick={() => ganti(geser(tanggal, 1))}>Hari berikutnya <ChevronRight size={16} /></button>
          <DateQuick value={tanggal} onPick={ganti} />
        </div>
        <p className="hr-hint hb-day">{namaHari(tanggal)}, {fmtTanggal(tanggal)}</p>
      </div>

      <div className="gd-seg hr-tabs" role="tablist" aria-label="Bagian borongan">
        {BORONGAN.map((b) => {
          const n = data ? data.lines[b.id].orang.filter((o) => o.status === 'H').length : null;
          return (
            <button key={b.id} type="button" role="tab" aria-selected={line === b.id} className={line === b.id ? 'on' : ''} onClick={() => { setLine(b.id); setErr(null); }}>
              <Coins size={15} /> {b.nama}{n !== null && <span className="pv-seg-n">{fmtN(n)}</span>}{edit[b.id] && <span className="edit-pending-dot" title="Ada isian yang belum disimpan" />}
            </button>
          );
        })}
      </div>

      {loadErr && <div className="alert alert-error" role="alert"><span>{loadErr}</span><button type="button" className="link-btn" style={{ marginLeft: 'auto' }} onClick={load}>Coba lagi</button></div>}
      {!data && !loadErr && <div className="u-skel"><div className="skeleton" style={{ height: 220 }} /></div>}
      {data && sedang && (
        <div className="content-card card-pad hr-form">
          <div className="card-title"><Coins size={18} /> {cfgLine.nama}<span className="pv-title-sub">harga {fmtRp(data.harga[line])} per pcs</span></div>
          <KunciBuku kunci={data.kunci} />
          {cfgLine.meja
            ? <FormMeja key={`${tanggal}-${line}`} orang={server.orang} v={sedang} harga={data.harga[line]} canEdit={canEdit} ubah={ubah} />
            : <FormTotal key={`${tanggal}-${line}`} orang={server.orang} v={sedang} harga={data.harga[line]} canEdit={canEdit} ubah={ubah} />}
          {canEdit && (dirty || err) && (
            <div className="gd-savebar hr-savebar">
              {err && (
                <div className="alert alert-error" role="alert"><span>{err.msg}</span>
                  {err.stale && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setErr(null); setEdit((p) => { const n = { ...p }; delete n[line]; return n; }); load(); }}><RefreshCw size={14} /> Muat ulang data</button>}
                </div>
              )}
              <span className="gd-count"><AlertTriangle size={15} /> {edit[line] ? <>Isian <b>{cfgLine.nama}</b> belum disimpan</> : 'Ada isian bagian lain yang belum disimpan'}</span>
              <button type="button" className="btn btn-secondary" onClick={batal} disabled={saving || !edit[line]}><RotateCcw size={15} /> Buang perubahan</button>
              <button type="button" className="btn btn-primary" onClick={simpan} disabled={saving || !edit[line]}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {cfgLine.pendek}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const sortObj = (o) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => Number(a) - Number(b)));

// Orang yang tidak ikut dihitung (sakit / izin / belum diisi absensinya)
function Lainnya({ orang }) {
  const lain = orang.filter((o) => o.status !== 'H');
  if (!lain.length) return null;
  const belum = lain.filter((o) => !o.status).length;
  const status = {};
  lain.filter((o) => o.status).forEach((o) => { status[o.status] = (status[o.status] || 0) + 1; });
  const teks = [...Object.entries(status).map(([s, n]) => `${n} ${STATUS_NAMA[s]}`), ...(belum ? [`${belum} belum diisi absensinya`] : [])].join(', ');
  return <p className="pv-period-note hb-lain"><AlertTriangle size={14} /> Tidak ikut dihitung: {teks}. {belum > 0 && 'Isi absensinya dulu di halaman Kehadiran departemen masing-masing.'}</p>;
}

function Ringkas({ items }) {
  return (
    <div className="hb-stats">
      {items.map(([label, val, hint]) => (
        <div key={label}><small>{label}</small><b>{val}</b>{hint && <em>{hint}</em>}</div>
      ))}
    </div>
  );
}

// Boiler Borongan & Press Core: total pcs hari itu dibagi rata ke yang Hadir
function FormTotal({ orang, v, harga, canEdit, ubah }) {
  const hadir = orang.filter((o) => o.status === 'H');
  const pcs = angka(v.pcs) ?? 0;
  const per = hadir.length ? pcs / hadir.length : 0;
  const upah = per * harga;
  return (
    <>
      <div className="hb-input">
        <label htmlFor="hb-pcs">Total pcs hari ini</label>
        <input id="hb-pcs" className="input" inputMode="decimal" value={v.pcs} disabled={!canEdit} placeholder="contoh 3082,5" onFocus={(e) => e.target.select()} onChange={(e) => { const t = e.target.value.replace(/[^\d.,]/g, ''); ubah((c) => ({ ...c, pcs: t })); }} />
        <span className="hr-hint"><Calculator size={13} /> total pcs ÷ {fmtN(hadir.length)} orang Hadir × {fmtRp(harga)}</span>
      </div>
      <Ringkas items={[['Karyawan Hadir', fmtN(hadir.length)], ['Pcs per orang', nf2.format(per)], ['Upah per orang', fmtRp(upah)], ['Total upah hari ini', fmtRp(upah * hadir.length)]]} />
      <Lainnya orang={orang} />
      {hadir.length === 0
        ? <div className="empty-state" style={{ minHeight: 120 }}><Users size={28} /><h3>Belum ada yang Hadir</h3><p>Isi absensi karyawan bagian ini di halaman Kehadiran departemennya.</p></div>
        : (
          <div className="u-table-wrap pv-table-wrap">
            <table className="stack-table u-table pv-table lg-table hb-table">
              <thead><tr><th>NIK</th><th>Nama Karyawan</th><th>Departemen</th><th className="num">Pcs</th><th className="num">Upah</th></tr></thead>
              <tbody>
                {hadir.map((o) => (
                  <tr key={o.id}>
                    <td data-label="NIK"><span className="pv-crate">{o.nik}</span></td>
                    <td data-label="Nama" className="hr-nama"><div><b>{o.nama}</b>{o.masa === 'training' && <small>Training</small>}</div></td>
                    <td data-label="Departemen">{namaDept(o.departemen)}</td>
                    <td data-label="Pcs" className="num">{nf2.format(per)}</td>
                    <td data-label="Upah" className="num"><b>{fmtN(upah)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </>
  );
}

// Repair Face Back & Repair Core: tambah meja, isi total pcs tiap meja, lalu tempatkan karyawan yang Hadir ke meja
function FormMeja({ orang, v, harga, canEdit, ubah }) {
  const hadir = useMemo(() => orang.filter((o) => o.status === 'H'), [orang]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('semua');
  const [pilih, setPilih] = useState(() => new Set());
  const [massal, setMassal] = useState('');
  const barisBaru = useRef(null);

  const adaMeja = (no) => v.mejas.some((m) => m.meja === String(no));
  const jml = useMemo(() => {
    const c = {};
    Object.values(v.tugas).forEach((m) => { c[m] = (c[m] || 0) + 1; });
    return c;
  }, [v.tugas]);
  const upahMeja = (m) => { const n = jml[m.meja] || 0; const p = angka(m.pcs) ?? 0; return n ? { pcs: p / n, upah: (p / n) * harga } : { pcs: 0, upah: 0 }; };
  const upahOrang = (o) => { const m = v.mejas.find((x) => x.meja === v.tugas[o.id]); return m ? upahMeja(m) : { pcs: 0, upah: 0 }; };

  const belum = hadir.filter((o) => !v.tugas[o.id] || !adaMeja(v.tugas[o.id]));
  const totalPcs = v.mejas.reduce((a, m) => a + (angka(m.pcs) ?? 0), 0);
  const totalUpah = hadir.reduce((a, o) => a + upahOrang(o).upah, 0);
  const mejaKosong = v.mejas.filter((m) => !jml[m.meja] && (angka(m.pcs) ?? 0) > 0);

  const tambahMeja = () => {
    const no = Math.max(0, ...v.mejas.map((m) => Number(m.meja) || 0)) + 1;
    ubah((c) => ({ ...c, mejas: [...c.mejas, { meja: String(no), pcs: '' }] }));
    setTimeout(() => { const l = barisBaru.current?.querySelectorAll('input[data-pcs]'); l?.[l.length - 1]?.focus(); }, 60);
  };
  const ubahMeja = (i, f, t) => ubah((c) => {
    const lama = c.mejas[i].meja;
    const mejas = c.mejas.map((m, j) => (j === i ? { ...m, [f]: t } : m));
    // nomor meja diganti: penempatan ikut pindah ke nomor baru
    const tugas = f === 'meja' && t !== lama && !c.mejas.some((m, j) => j !== i && m.meja === t)
      ? Object.fromEntries(Object.entries(c.tugas).map(([id, m]) => [id, m === lama ? t : m])) : c.tugas;
    return { ...c, mejas, tugas };
  });
  const hapusMeja = (i) => ubah((c) => {
    const no = c.mejas[i].meja;
    return { ...c, mejas: c.mejas.filter((_, j) => j !== i), tugas: Object.fromEntries(Object.entries(c.tugas).filter(([, m]) => m !== no)) };
  });
  const tempatkan = (ids, no) => ubah((c) => {
    const tugas = { ...c.tugas };
    ids.forEach((id) => { if (no) tugas[id] = no; else delete tugas[id]; });
    return { ...c, tugas };
  });

  const kunci = q.trim().toLowerCase();
  const tampil = hadir.filter((o) => (!kunci || o.nama.toLowerCase().includes(kunci) || o.nik.toLowerCase().includes(kunci))
    && (filter === 'semua' || (filter === 'belum' ? belum.includes(o) : v.tugas[o.id] === filter)));
  const urutMeja = [...v.mejas].sort((a, b) => Number(a.meja) - Number(b.meja));
  const semuaDipilih = tampil.length > 0 && tampil.every((o) => pilih.has(o.id));

  return (
    <>
      <Ringkas items={[['Karyawan Hadir', fmtN(hadir.length)], ['Jumlah meja', fmtN(v.mejas.length)], ['Total pcs', nf2.format(totalPcs)], ['Belum ditempatkan', fmtN(belum.length), belum.length ? 'tidak dapat upah borongan' : ''], ['Total upah hari ini', fmtRp(totalUpah)]]} />
      <Lainnya orang={orang} />

      <div className="hb-sec">
        <div className="hb-sec-h">
          <b><Table2 size={16} /> Meja &amp; total pcs</b>
          <span className="hr-hint"><Calculator size={13} /> total pcs meja ÷ orang di meja itu × {fmtRp(harga)}</span>
          {canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={tambahMeja}><Plus size={14} /> Tambah Meja</button>}
        </div>
        {v.mejas.length === 0 ? (
          <p className="u-muted">Belum ada meja. {canEdit ? 'Tekan Tambah Meja, lalu isi total pcs tiap meja.' : ''}</p>
        ) : (
          <div className="u-table-wrap pv-table-wrap" ref={barisBaru}>
            <table className="stack-table u-table pv-table lg-table hb-table hb-meja">
              <thead><tr><th>No Meja</th><th>Total Pcs Meja</th><th className="num">Orang di Meja</th><th className="num">Pcs per Orang</th><th className="num">Upah per Orang</th>{canEdit && <th className="u-act-col">Aksi</th>}</tr></thead>
              <tbody>
                {v.mejas.map((m, i) => {
                  const u = upahMeja(m);
                  const dobel = v.mejas.filter((x) => x.meja === m.meja).length > 1;
                  return (
                    <tr key={i}>
                      <td data-label="No Meja"><input className={`input hb-no ${dobel ? 'gd-bad' : ''}`} inputMode="numeric" value={m.meja} disabled={!canEdit} aria-label="Nomor meja" onFocus={(e) => e.target.select()} onChange={(e) => ubahMeja(i, 'meja', e.target.value.replace(/\D/g, '').slice(0, 3))} /></td>
                      <td data-label="Total Pcs Meja"><input className="input hb-pcs" data-pcs inputMode="decimal" value={m.pcs} disabled={!canEdit} aria-label={`Total pcs meja ${m.meja}`} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => ubahMeja(i, 'pcs', e.target.value.replace(/[^\d.,]/g, ''))} /></td>
                      <td data-label="Orang di Meja" className="num">{jml[m.meja] ? fmtN(jml[m.meja]) : <span className="gd-warn">belum ada</span>}</td>
                      <td data-label="Pcs per Orang" className="num">{jml[m.meja] ? nf2.format(u.pcs) : '-'}</td>
                      <td data-label="Upah per Orang" className="num">{jml[m.meja] ? <b>{fmtN(u.upah)}</b> : '-'}</td>
                      {canEdit && <td className="u-act-col"><button type="button" className="btn btn-secondary btn-sm gd-del" onClick={() => hapusMeja(i)}><Trash2 size={14} /> Hapus Meja</button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {mejaKosong.length > 0 && <p className="pv-period-note hb-lain"><AlertTriangle size={14} /> Meja {mejaKosong.map((m) => m.meja).join(', ')} punya pcs tetapi belum ada karyawan yang ditempatkan, jadi pcs-nya belum dibayarkan.</p>}
      </div>

      <div className="hb-sec">
        <div className="hb-sec-h"><b><UserCheck size={16} /> Tempatkan karyawan ke meja</b></div>
        {hadir.length === 0 ? (
          <div className="empty-state" style={{ minHeight: 120 }}><Users size={28} /><h3>Belum ada yang Hadir</h3><p>Isi absensi karyawan bagian ini di halaman Kehadiran departemennya.</p></div>
        ) : (
          <>
            <div className="pv-filters">
              <div className="chip-row pv-status hr-chips" role="group" aria-label="Saring karyawan">
                <button type="button" aria-pressed={filter === 'semua'} className={`chip ${filter === 'semua' ? 'active' : ''}`} onClick={() => setFilter('semua')}>Semua <span className="pv-seg-n">{fmtN(hadir.length)}</span></button>
                <button type="button" aria-pressed={filter === 'belum'} className={`chip ${filter === 'belum' ? 'active' : ''}`} onClick={() => setFilter('belum')}>Belum ditempatkan <span className="pv-seg-n">{fmtN(belum.length)}</span></button>
                {urutMeja.filter((m) => jml[m.meja]).map((m) => (
                  <button key={m.meja} type="button" aria-pressed={filter === m.meja} className={`chip ${filter === m.meja ? 'active' : ''}`} onClick={() => setFilter(m.meja)}>Meja {m.meja} <span className="pv-seg-n">{fmtN(jml[m.meja])}</span></button>
                ))}
              </div>
              <div className="pv-filter-row">
                <label className="hr-search"><Search size={15} /><input className="input" value={q} placeholder="Cari nama atau NIK" aria-label="Cari nama atau NIK" onChange={(e) => setQ(e.target.value)} /></label>
              </div>
              {canEdit && (
                <div className="hr-massal">
                  <span><UserCheck size={15} /> {fmtN(pilih.size)} orang dipilih</span>
                  <select className="input" value={massal} aria-label="Meja tujuan" onChange={(e) => setMassal(e.target.value)}>
                    <option value="">Pilih meja tujuan</option>
                    {urutMeja.map((m) => <option key={m.meja} value={m.meja}>Meja {m.meja}</option>)}
                    <option value="-">Lepas dari meja</option>
                  </select>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!massal || !pilih.size} onClick={() => { tempatkan([...pilih], massal === '-' ? null : massal); setPilih(new Set()); }}><UserCheck size={14} /> Tempatkan yang dipilih</button>
                </div>
              )}
            </div>
            <div className="u-table-wrap pv-table-wrap">
              <table className="stack-table u-table pv-table lg-table hb-table">
                <thead>
                  <tr>
                    {canEdit && <th className="hb-cek"><input type="checkbox" aria-label="Pilih semua yang tampil" checked={semuaDipilih} onChange={(e) => setPilih(e.target.checked ? new Set(tampil.map((o) => o.id)) : new Set())} /></th>}
                    <th>NIK</th><th>Nama Karyawan</th><th>Meja</th><th className="num">Pcs</th><th className="num">Upah</th>
                  </tr>
                </thead>
                <tbody>
                  {tampil.map((o) => {
                    const no = v.tugas[o.id];
                    const ok = no && adaMeja(no);
                    const u = upahOrang(o);
                    return (
                      <tr key={o.id} className={ok ? '' : 'hr-off'}>
                        {canEdit && <td className="hb-cek" data-label=""><input type="checkbox" aria-label={`Pilih ${o.nama}`} checked={pilih.has(o.id)} onChange={(e) => setPilih((p) => { const n = new Set(p); if (e.target.checked) n.add(o.id); else n.delete(o.id); return n; })} /></td>}
                        <td data-label="NIK"><span className="pv-crate">{o.nik}</span></td>
                        <td data-label="Nama" className="hr-nama"><div><b>{o.nama}</b><small>{namaDept(o.departemen)}{o.masa === 'training' ? ' · Training' : ''}</small></div></td>
                        <td data-label="Meja">
                          <select className="input hb-sel" value={ok ? no : ''} disabled={!canEdit} aria-label={`Meja ${o.nama}`} onChange={(e) => tempatkan([o.id], e.target.value || null)}>
                            <option value="">Belum ditempatkan</option>
                            {urutMeja.map((m) => <option key={m.meja} value={m.meja}>Meja {m.meja}</option>)}
                          </select>
                        </td>
                        <td data-label="Pcs" className="num">{ok ? nf2.format(u.pcs) : '-'}</td>
                        <td data-label="Upah" className="num">{ok ? <b>{fmtN(u.upah)}</b> : '-'}</td>
                      </tr>
                    );
                  })}
                  {tampil.length === 0 && <tr><td colSpan={canEdit ? 6 : 5} className="u-muted">Tidak ada karyawan yang cocok.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
