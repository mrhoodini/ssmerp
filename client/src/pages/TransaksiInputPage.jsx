import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PackagePlus, PackageMinus, Plus, Copy, Trash2, Save, Loader2, Shield, CheckCircle2, FileText, X,
  AlertTriangle, History,
} from 'lucide-react';
import { apiJson, getSessionUser } from '../lib/api';
import { accessOf } from '../lib/roles';
import { toYmd, makeItemIndex, fmtNum, fmtTanggal } from '../lib/gudang';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { saveNewDraft, clearNewDraft, useRegisterUnsaved } from '../lib/unsavedGuard';
import DateQuick from '../components/DateQuick';
import { useLiveDoing } from '../lib/liveActivity';

// Input Transaksi Masuk / Keluar. Satu "dokumen" = satu surat jalan (masuk) / satu permintaan barang (keluar):
// data umum diisi sekali di atas, lalu daftar barangnya. Boleh banyak dokumen sekaligus, lalu "Simpan semua".
// Satu komponen dipakai dua halaman (prop kind = 'masuk' | 'keluar').
const CONFIG = {
  masuk: {
    title: 'Transaksi Masuk',
    desc: 'Catat barang yang datang ke gudang SPBP.',
    icon: PackagePlus,
    docLabel: 'Surat Jalan',
    endpoint: '/api/gudang/masuk',
    header: () => ({ tanggal: toYmd(new Date()), no_sj: '', nama_supplier: '', nama_pic: '' }),
    carry: ['tanggal', 'nama_pic'],
  },
  keluar: {
    title: 'Transaksi Keluar',
    desc: 'Catat pemakaian / pengeluaran barang dari gudang SPBP per departemen dan shift. Area diisi per barang, karena satu No PB bisa dipakai di beberapa area.',
    icon: PackageMinus,
    docLabel: 'Permintaan Barang',
    endpoint: '/api/gudang/keluar',
    header: () => ({ tanggal: toYmd(new Date()), no_pb: '', departemen: '', shift: '' }),
    carry: ['tanggal', 'shift'],
  },
};

let seq = 0;
const newLine = () => ({ id: ++seq, kode_barang: '', nama_barang: '', qty: '', area: '', catatan: '', harga_satuan: '', total_harga: '', last: '' });
const toNum = (v) => Number(String(v).replace(',', '.'));
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
const newDoc = (cfg, prev) => {
  const header = cfg.header();
  if (prev) cfg.carry.forEach((k) => { header[k] = prev.header[k]; });
  return { id: ++seq, header, lines: [newLine(), newLine(), newLine()] };
};

// Draft: isian yang belum disimpan disimpan otomatis di browser (per user & per halaman), jadi tidak hilang
// saat pindah menu, refresh, atau browser tertutup. Dipulihkan saat halaman dibuka lagi.
export const draftKeyFor = (kind, userId) => `ssmerp_draft_gudang_${kind}_u${userId || 'x'}_`;
const DOC_NO = { masuk: 'no_sj', keluar: 'no_pb' };
const HEADER_DATA = { masuk: ['no_sj', 'nama_supplier'], keluar: ['no_pb', 'departemen'] }; // tanpa isian yang terbawa
const lineBlank = (l) => !String(l.kode_barang).trim() && !String(l.nama_barang).trim() && !String(l.qty).trim();
// Ringkasan isian bermakna (dipakai juga untuk tanda kuning di menu samping)
function draftContent(kind, docs) {
  const out = [];
  docs.forEach((d) => {
    HEADER_DATA[kind].forEach((k) => { if (String(d.header[k] || '').trim()) out.push(`H:${k}:${d.header[k]}`); });
    d.lines.forEach((l) => { if (!lineBlank(l)) out.push(`L:${l.kode_barang}|${l.nama_barang}|${l.qty}|${l.area || ''}`); });
  });
  return out;
}
function readDraft(key) {
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    return d && Array.isArray(d.docs) && d.docs.length ? d : null;
  } catch {
    return null;
  }
}
const normNo = (v) => String(v || '').trim().toLowerCase();

export default function TransaksiInputPage({ kind }) {
  const cfg = CONFIG[kind];
  const Icon = cfg.icon;
  const isMasuk = kind === 'masuk';
  const sessionUser = getSessionUser();
  const access = accessOf(sessionUser);
  const allowed = isMasuk ? access.masukCreate : access.keluarCreate;
  // Kolom harga hanya untuk yang berhak mengisi harga (Admin). Gudang Masuk tidak melihat harga.
  const showHarga = isMasuk && access.editHarga;
  const draftKey = draftKeyFor(kind, sessionUser?.id);

  const [restored] = useState(() => readDraft(draftKey));
  const [lookup, setLookup] = useState({ items: [], departemen: [], area: [], supplier: [], pic: [] });
  const [lookupErr, setLookupErr] = useState('');
  const [docs, setDocs] = useState(() => {
    if (!restored) return [newDoc(cfg)];
    // id baru harus lebih besar dari id di draft
    restored.docs.forEach((d) => { seq = Math.max(seq, d.id, ...d.lines.map((l) => l.id)); });
    // draft lama: Area ada di data umum -> pindahkan ke tiap barang
    return restored.docs.map((d) => {
      const { area: oldArea, ...header } = d.header;
      return { ...d, header, lines: d.lines.map((l) => ({ ...l, area: l.area ?? (oldArea || '') })) };
    });
  });
  const [showRestored, setShowRestored] = useState(!!restored);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [errLine, setErrLine] = useState(null);
  const [done, setDone] = useState(0);
  const [stokByDate, setStokByDate] = useState({}); // { 'YYYY-MM-DD': { KODE: stok } }
  const [stokVer, setStokVer] = useState(0); // naik setelah simpan -> stok dimuat ulang
  const [dupByNo, setDupByNo] = useState({}); // { 'no sj (huruf kecil)': [{ tanggal, jumlah, oleh }] }

  useEffect(() => {
    if (!allowed) return;
    apiJson('/api/gudang/lookup').then(setLookup).catch((e) => setLookupErr(e.message));
  }, [allowed]);

  const index = useMemo(() => makeItemIndex(lookup.items), [lookup.items]);

  // ---- draft otomatis + peringatan "belum disimpan" ----
  const content = draftContent(kind, docs);
  const hasData = content.length > 0;
  useRegisterUnsaved(hasData);
  useEffect(() => {
    if (!allowed) return;
    if (hasData) saveNewDraft(draftKey, { form: { isi: content }, docs, savedAt: new Date().toISOString() });
    else clearNewDraft(draftKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs, allowed, draftKey]);

  const discardDraft = async () => {
    const ok = await confirmDialog({
      title: 'Buang isian yang belum disimpan?',
      message: 'Semua barang yang sudah diketik di halaman ini akan dihapus dan tidak bisa dikembalikan.',
      confirmText: 'Buang isian',
      danger: true,
    });
    if (!ok) return;
    setDocs([newDoc(cfg)]);
    setShowRestored(false);
    setErr('');
    setErrLine(null);
  };

  // ---- stok per tanggal dokumen ("Stok: 120" di tiap barang) ----
  const dates = [...new Set(docs.map((d) => d.header.tanggal).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t)))];
  const datesKey = dates.join(',');
  useEffect(() => {
    if (!allowed) return;
    datesKey.split(',').filter(Boolean).forEach((t) => {
      if (stokByDate[t]) return;
      setStokByDate((m) => ({ ...m, [t]: m[t] || {} }));
      apiJson(`/api/gudang/stok?tanggal=${t}`)
        .then((r) => setStokByDate((m) => ({ ...m, [t]: r.stok || {} })))
        .catch(() => { /* stok hanya informasi tambahan */ });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datesKey, allowed, stokVer]);
  const stokOf = (tanggal, kode) => {
    const m = stokByDate[tanggal];
    return m && kode in m ? m[kode] : null;
  };
  // Keluar: jumlah qty barang yang sama pada tanggal yang sama di seluruh isian (dibandingkan dengan stok)
  const needByKey = {};
  if (!isMasuk) {
    docs.forEach((d) => d.lines.forEach((l) => {
      const item = index.byKodeOf(l.kode_barang);
      const q = toNum(l.qty);
      if (!item || !(q > 0)) return;
      const k = `${d.header.tanggal}|${item.kode_barang}`;
      needByKey[k] = (needByKey[k] || 0) + q;
    }));
  }
  const shortages = Object.entries(needByKey)
    .map(([k, need]) => {
      const [tanggal, kode] = k.split('|');
      const stok = stokOf(tanggal, kode);
      return stok !== null && need > stok + 1e-9 ? { tanggal, kode, need, stok } : null;
    })
    .filter(Boolean);
  const shortOf = (tanggal, kode) => shortages.find((x) => x.tanggal === tanggal && x.kode === kode);

  // ---- No SJ / No PB ganda (sudah pernah diinput, atau sama dengan dokumen lain di halaman ini) ----
  const noField = DOC_NO[kind];
  const nosKey = [...new Set(docs.map((d) => normNo(d.header[noField])).filter(Boolean))].join('\u0001');
  useEffect(() => {
    if (!allowed || !nosKey) return undefined;
    const t = setTimeout(() => {
      nosKey.split('\u0001').forEach((no) => {
        if (dupByNo[no]) return;
        apiJson(`/api/gudang/dokumen?${new URLSearchParams({ kind, no })}`)
          .then((r) => setDupByNo((m) => ({ ...m, [no]: r.matches || [] })))
          .catch(() => { /* hanya peringatan */ });
      });
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nosKey, allowed, kind]);
  const dupsOf = (d, di) => {
    const no = normNo(d.header[noField]);
    if (!no) return { saved: [], sameForm: [] };
    const sameForm = docs.map((x, i) => (i !== di && normNo(x.header[noField]) === no ? i + 1 : null)).filter(Boolean);
    return { saved: dupByNo[no] || [], sameForm };
  };

  const patchDoc = (id, fn) => setDocs((ds) => ds.map((d) => (d.id === id ? fn(d) : d)));
  const setHeader = (id, k, v) => patchDoc(id, (d) => ({ ...d, header: { ...d.header, [k]: v } }));
  const setLine = (id, lineId, patch) => patchDoc(id, (d) => ({ ...d, lines: d.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) }));

  // Ketik KODE -> nama terisi otomatis. Ketik NAMA -> kode terisi otomatis.
  const onKode = (id, lineId, v) => {
    const kode = v.toUpperCase();
    const item = index.byKodeOf(kode);
    setLine(id, lineId, { kode_barang: kode, nama_barang: item ? item.nama_barang : '' });
  };
  const onNama = (id, lineId, v) => {
    const { item } = index.byNamaOf(v);
    setLine(id, lineId, { nama_barang: v, kode_barang: item ? item.kode_barang : '' });
  };

  // Harga: isi harga satuan -> total = qty x harga; isi total -> harga satuan = total / qty
  const totalOf = (l) => {
    if (l.last === 't') return l.total_harga;
    if (l.harga_satuan === '') return '';
    const q = toNum(l.qty);
    return Number.isFinite(q) && l.qty !== '' ? round(q * toNum(l.harga_satuan), 2) : '';
  };
  const onHarga = (id, lineId, v) => setLine(id, lineId, { harga_satuan: v, last: v === '' ? '' : 'h' });
  const onTotal = (id, lineId, l, v) => {
    const q = toNum(l.qty);
    setLine(id, lineId, { total_harga: v, harga_satuan: v === '' ? '' : q > 0 ? String(round(toNum(v) / q, 6)) : '', last: v === '' ? '' : 't' });
  };

  const addLine = (id) => {
    const l = newLine();
    patchDoc(id, (d) => ({ ...d, lines: [...d.lines, l] }));
    setTimeout(() => document.querySelector(`[data-kode="${l.id}"]`)?.focus(), 30);
  };
  const delLine = (id, lineId) => patchDoc(id, (d) => ({ ...d, lines: d.lines.length <= 1 ? [newLine()] : d.lines.filter((l) => l.id !== lineId) }));
  const addDoc = () => setDocs((ds) => [...ds, newDoc(cfg, ds[ds.length - 1])]);
  const dupDoc = (d) => setDocs((ds) => {
    const i = ds.findIndex((x) => x.id === d.id);
    const copy = { id: ++seq, header: { ...d.header }, lines: d.lines.map((l) => ({ ...l, id: ++seq })) };
    return [...ds.slice(0, i + 1), copy, ...ds.slice(i + 1)];
  });
  const delDoc = (id) => setDocs((ds) => (ds.length <= 1 ? [newDoc(cfg)] : ds.filter((d) => d.id !== id)));

  const isBlank = lineBlank;
  const totalLines = docs.reduce((n, d) => n + d.lines.filter((l) => !isBlank(l)).length, 0);
  const usedDocs = docs.filter((d) => d.lines.some((l) => !isBlank(l))).length;
  // Terlihat di Manajemen User: "Mengisi Transaksi Masuk · 5 barang, 2 surat jalan"
  useLiveDoing(allowed && totalLines > 0 ? `Mengisi ${cfg.title} · ${totalLines} barang, ${usedDocs} ${cfg.docLabel.toLowerCase()}` : null);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setErrLine(null);
    setDone(0);
    if (totalLines === 0) return setErr('Isi minimal satu barang (kode / nama dan qty).');
    const payload = [];
    for (let di = 0; di < docs.length; di += 1) {
      const d = docs[di];
      for (let li = 0; li < d.lines.length; li += 1) {
        const l = d.lines[li];
        if (isBlank(l)) continue;
        const fail = (m) => { setErr(`${cfg.docLabel} ${di + 1}, barang ${li + 1}: ${m}`); setErrLine(l.id); };
        if (!d.header.tanggal) return setErr(`${cfg.docLabel} ${di + 1}: tanggal wajib diisi.`);
        const item = index.byKodeOf(l.kode_barang);
        if (!item) {
          return fail(l.kode_barang.trim() ? `kode "${l.kode_barang}" tidak ada di Master Gudang.` : l.nama_barang.trim() ? `nama "${l.nama_barang}" tidak ditemukan atau dipakai lebih dari satu barang — pilih dari daftar atau isi kodenya.` : 'kode atau nama barang wajib diisi.');
        }
        const q = Number(String(l.qty).replace(',', '.'));
        if (!Number.isFinite(q) || q <= 0) return fail('qty harus lebih dari 0.');
        const harga = !showHarga || !l.last ? {} : l.last === 't' ? { total_harga: l.total_harga } : { harga_satuan: l.harga_satuan };
        payload.push({ ...d.header, kode_barang: item.kode_barang, qty: l.qty, ...(isMasuk ? { catatan: l.catatan } : { area: l.area }), ...harga });
      }
    }

    // Peringatan sebelum menyimpan: stok tidak cukup (keluar) & nomor dokumen ganda
    const warn = [];
    shortages.forEach((x) => {
      const it = index.byKodeOf(x.kode);
      warn.push(`• ${x.kode} ${it ? it.nama_barang : ''}: keluar ${fmtNum(x.need)}, stok ${fmtTanggal(x.tanggal)} hanya ${fmtNum(x.stok)} ${it?.satuan || ''}`);
    });
    const label = isMasuk ? 'No SJ' : 'No PB';
    docs.forEach((d, di) => {
      if (!d.lines.some((l) => !isBlank(l))) return;
      const { saved, sameForm } = dupsOf(d, di);
      if (saved.length) warn.push(`• ${label} ${d.header[noField]} sudah pernah diinput (${saved.map((m) => fmtTanggal(m.tanggal)).join(', ')})`);
      if (sameForm.length && sameForm[0] > di + 1) warn.push(`• ${label} ${d.header[noField]} dipakai di ${cfg.docLabel} ${di + 1} dan ${sameForm.join(', ')}`);
    });
    if (warn.length) {
      const ok = await confirmDialog({
        title: 'Periksa dulu sebelum menyimpan',
        message: `${warn.join('\n')}\n\nPastikan isian sudah benar. Tetap simpan?`,
        confirmText: 'Tetap simpan',
      });
      if (!ok) return undefined;
    }

    setSaving(true);
    try {
      const data = await apiJson(cfg.endpoint, { method: 'POST', body: { rows: payload } });
      toast.success(`${cfg.title} disimpan`, `${data.inserted} baris berhasil ditambahkan.`);
      setDone(data.inserted);
      setShowRestored(false);
      setDocs([newDoc(cfg, docs[docs.length - 1])]);
      setStokByDate({}); // stok & nomor dokumen berubah setelah disimpan -> muat ulang
      setStokVer((v) => v + 1);
      setDupByNo({});
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  if (!allowed) {
    return (
      <div className="page-scroll">
        <div className="content-card">
          <div className="empty-state">
            <Shield size={35} />
            <h3>Akses Ditolak</h3>
            <p>Halaman {cfg.title} hanya untuk role {isMasuk ? 'Gudang Masuk' : 'Gudang Keluar'}, Manager, dan Admin.</p>
          </div>
        </div>
      </div>
    );
  }

  const field = (label, node, cls = '') => (<label className={`gd-f ${cls}`}><span>{label}</span>{node}</label>);

  return (
    <div className="page-scroll users-page gd-page gd-input">
      <div className="welcome-section">
        <div>
          <h1>{cfg.title}</h1>
          <p>{cfg.desc}{isMasuk && !showHarga ? " Harga diisi oleh Gudang Finance di Laporan Gudang SPBP." : ""}{showHarga ? " Harga satuan / total harga boleh diisi sekarang atau nanti di Laporan Gudang SPBP." : ""}</p>
        </div>
        <div className="head-actions">
        </div>
      </div>

      {done > 0 && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 14 }}>
          <CheckCircle2 size={16} /> <span>{done} baris tersimpan. Lihat, edit, atau export di <Link to="/laporan-gudang">Laporan Gudang SPBP</Link>.</span>
        </div>
      )}
      {showRestored && hasData && (
        <div className="alert gd-restored" role="status" style={{ marginBottom: 14 }}>
          <History size={16} />
          <span>Isian yang belum disimpan dipulihkan{restored?.savedAt ? ` (terakhir diketik ${new Date(restored.savedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })})` : ''}. Lanjutkan, lalu tekan <b>Simpan semua</b>.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={discardDraft}><Trash2 size={14} /> Buang isian</button>
        </div>
      )}
      {lookupErr && <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>{lookupErr}</div>}
      {err && <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>{err}</div>}

      <form onSubmit={submit} noValidate>
        {docs.map((d, di) => (
          <section key={d.id} className="content-card gd-doc">
            <header className="gd-doc-head">
              <span className="gd-doc-badge"><FileText size={14} /> {cfg.docLabel} {di + 1}</span>
              <div className="gd-doc-tools">
                <button type="button" className="btn btn-secondary btn-sm" title={`Salin ${cfg.docLabel.toLowerCase()} ini`} onClick={() => dupDoc(d)}><Copy size={14} /> Duplikat</button>
                <button type="button" className="btn btn-sm u-del" title={`Hapus ${cfg.docLabel.toLowerCase()} ini`} onClick={() => delDoc(d.id)}><Trash2 size={14} /> Hapus</button>
              </div>
            </header>

            <div className="gd-doc-fields">
              <div className="gd-f">
                <span>Tanggal</span>
                <input className="input" type="date" aria-label="Tanggal" value={d.header.tanggal} onChange={(e) => setHeader(d.id, 'tanggal', e.target.value)} />
                <DateQuick value={d.header.tanggal} onPick={(v) => setHeader(d.id, 'tanggal', v)} />
              </div>
              {isMasuk ? (
                <>
                  {field('No SJ', <input className="input" value={d.header.no_sj} maxLength={60} onChange={(e) => setHeader(d.id, 'no_sj', e.target.value)} placeholder="Nomor surat jalan" />)}
                  {field('Nama Supplier', <input className="input" list="gd-supplier" value={d.header.nama_supplier} maxLength={120} onChange={(e) => setHeader(d.id, 'nama_supplier', e.target.value)} />, 'gd-f-wide')}
                  {field('Nama PIC', <input className="input" list="gd-pic" value={d.header.nama_pic} maxLength={80} onChange={(e) => setHeader(d.id, 'nama_pic', e.target.value)} />)}
                </>
              ) : (
                <>
                  {field('No PB', <input className="input" value={d.header.no_pb} maxLength={60} onChange={(e) => setHeader(d.id, 'no_pb', e.target.value)} placeholder="Nomor permintaan" />)}
                  {field('Departemen', (
                    <select className="input" value={d.header.departemen} onChange={(e) => setHeader(d.id, 'departemen', e.target.value)}>
                      <option value="">—</option>
                      {lookup.departemen.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  ))}
                  {field('Shift', (
                    <select className="input" value={d.header.shift} onChange={(e) => setHeader(d.id, 'shift', e.target.value)}>
                      <option value="">—</option><option value="A">A</option><option value="B">B</option><option value="NS">NS</option>
                    </select>
                  ))}
                </>
              )}
            </div>

            {(() => {
              const { saved, sameForm } = dupsOf(d, di);
              if (!saved.length && !sameForm.length) return null;
              const label = isMasuk ? 'No SJ' : 'No PB';
              return (
                <div className="gd-dup-warn" role="alert">
                  <AlertTriangle size={15} />
                  <span>
                    {saved.length > 0 && (
                      <>{label} <b>{d.header[noField]}</b> sudah pernah diinput: {saved.map((m) => `${fmtTanggal(m.tanggal)} (${fmtNum(m.jumlah)} barang${m.oleh ? `, ${m.oleh}` : ''})`).join('; ')}. </>
                    )}
                    {sameForm.length > 0 && <>Nomor ini juga dipakai di {cfg.docLabel} {sameForm.join(', ')} pada halaman ini. </>}
                    Pastikan tidak terinput dua kali.
                  </span>
                </div>
              );
            })()}

            <div className={`gd-lines ${isMasuk ? 'masuk' : 'keluar'} ${showHarga ? 'harga' : ''}`}>
              <div className="gd-lines-head">
                <span>#</span><span>Kode Barang</span><span>Nama Barang</span><span>Satuan</span><span>Qty</span>{!isMasuk && <span>Area</span>}{showHarga && <><span>Harga Satuan</span><span>Total Harga</span></>}{isMasuk && <span>Catatan</span>}<span />
              </div>
              {d.lines.map((l, li) => {
                const item = index.byKodeOf(l.kode_barang);
                const ambiguous = !item && l.nama_barang.trim() && index.byNamaOf(l.nama_barang).ambiguous;
                const unknown = !item && lookup.items.length > 0 && !!l.kode_barang.trim();
                return (
                  <div key={l.id} className={`gd-line ${errLine === l.id ? 'err' : ''}`}>
                    <span className="gd-line-n">{li + 1}</span>
                    <input className={`input ${unknown ? 'gd-bad' : ''}`} data-kode={l.id} list="gd-items" value={l.kode_barang} placeholder="SPR001"
                      onChange={(e) => onKode(d.id, l.id, e.target.value)} aria-label={`Kode barang ${li + 1}`} />
                    <input className={`input ${ambiguous ? 'gd-bad' : ''}`} list="gd-names" value={l.nama_barang} placeholder="atau ketik nama barang"
                      onChange={(e) => onNama(d.id, l.id, e.target.value)} aria-label={`Nama barang ${li + 1}`} />
                    {(() => {
                      const stok = item ? stokOf(d.header.tanggal, item.kode_barang) : null;
                      const short = item && !isMasuk ? shortOf(d.header.tanggal, item.kode_barang) : null;
                      const tip = stok === null ? undefined : short
                        ? `Stok ${fmtTanggal(d.header.tanggal)}: ${fmtNum(stok)} ${item.satuan}. Total keluar di isian ini ${fmtNum(short.need)} — melebihi stok.`
                        : `Stok akhir ${fmtTanggal(d.header.tanggal)} (sebelum isian ini): ${fmtNum(stok)} ${item.satuan}`;
                      return (
                        <span className={`gd-line-uom ${item ? '' : 'empty'} ${short ? 'short' : ''}`} title={tip}>
                          {item ? item.satuan : ambiguous ? 'isi kode' : unknown ? 'tidak ada' : '—'}
                          {stok !== null && <small className={`gd-stok ${short ? 'over' : stok <= 0 ? 'zero' : ''}`}>{short ? <AlertTriangle size={11} /> : null}Stok {fmtNum(stok)}</small>}
                        </span>
                      );
                    })()}
                    <input className="input" type="number" min="0" step="any" value={l.qty} placeholder="0" aria-label={`Qty ${li + 1}`}
                      onChange={(e) => setLine(d.id, l.id, { qty: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter' && li === d.lines.length - 1 && !isMasuk) { e.preventDefault(); document.querySelector(`[data-area="${l.id}"]`)?.focus(); } }} />
                    {!isMasuk && (
                      <input className="input" data-area={l.id} list="gd-area" value={l.area} maxLength={80} placeholder="Area" aria-label={`Area ${li + 1}`}
                        onChange={(e) => setLine(d.id, l.id, { area: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && li === d.lines.length - 1) { e.preventDefault(); addLine(d.id); } }} />
                    )}
                    {showHarga && (
                      <>
                        <span className="rp-field">
                          <span className="rp-pre">Rp</span>
                          <input className="input gd-num" type="number" min="0" step="any" value={l.harga_satuan} placeholder="per unit" aria-label={`Harga satuan ${li + 1}`}
                            onChange={(e) => onHarga(d.id, l.id, e.target.value)} />
                        </span>
                        <span className="rp-field">
                          <span className="rp-pre">Rp</span>
                          <input className="input gd-num" type="number" min="0" step="any" value={totalOf(l)} placeholder="total" aria-label={`Total harga ${li + 1}`}
                            onChange={(e) => onTotal(d.id, l.id, l, e.target.value)} />
                        </span>
                      </>
                    )}
                    {isMasuk && (
                      <input className="input" value={l.catatan} maxLength={500} placeholder="opsional" aria-label={`Catatan ${li + 1}`}
                        onChange={(e) => setLine(d.id, l.id, { catatan: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && li === d.lines.length - 1) { e.preventDefault(); addLine(d.id); } }} />
                    )}
                    <button type="button" className="gd-line-del" title="Hapus barang ini" onClick={() => delLine(d.id, l.id)}><X size={13} /> Hapus</button>
                  </div>
                );
              })}
              <button type="button" className="gd-addline" onClick={() => addLine(d.id)}><Plus size={15} /> Tambah barang</button>
            </div>
          </section>
        ))}

        <datalist id="gd-items">{lookup.items.map((i) => <option key={i.kode_barang} value={i.kode_barang} label={`${i.nama_barang} (${i.satuan})`} />)}</datalist>
        <datalist id="gd-names">{lookup.items.map((i) => <option key={i.kode_barang} value={i.nama_barang} label={i.kode_barang} />)}</datalist>
        <datalist id="gd-supplier">{lookup.supplier.map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="gd-pic">{lookup.pic.map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="gd-area">{lookup.area.map((v) => <option key={v} value={v} />)}</datalist>

        {shortages.length > 0 && (
          <div className="gd-short-warn" role="alert">
            <AlertTriangle size={16} />
            <div>
              <b>Stok tidak cukup untuk {shortages.length} barang</b>
              <ul>
                {shortages.map((x) => {
                  const it = index.byKodeOf(x.kode);
                  return <li key={`${x.tanggal}|${x.kode}`}>{x.kode} {it?.nama_barang}: keluar {fmtNum(x.need)}, stok {fmtTanggal(x.tanggal)} {fmtNum(x.stok)} {it?.satuan}</li>;
                })}
              </ul>
            </div>
          </div>
        )}

        <div className="gd-savebar">
          <button type="button" className="btn btn-secondary" onClick={addDoc}><Plus size={16} /> Tambah {cfg.docLabel}</button>
          <span className="gd-count"><Icon size={15} /> {totalLines} barang · {usedDocs} {cfg.docLabel.toLowerCase()}</span>
          <button type="submit" className="btn btn-primary" disabled={saving || totalLines === 0}>
            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan semua
          </button>
        </div>
      </form>
    </div>
  );
}
