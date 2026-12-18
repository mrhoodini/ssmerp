import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Save, Loader2, X, Trash2, Truck, AlertTriangle, Search, ArrowUp, ArrowDown, Pencil, Tags, Info, RotateCcw, Undo2, Lock, CalendarDays, ChevronDown, Factory, Wrench, PackageX, Layers, ShoppingCart, CheckCircle2,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { fmtTanggal } from '../lib/gudang';
import DateQuick from './DateQuick';
import { saveNewDraft, clearNewDraft, useRegisterUnsaved, fmtDraftTime, guardClose } from '../lib/unsavedGuard';
import { JENIS_INFO, kubikasi, fmtInt, fmtM3, fmtTebal, normNo, nextCrateNo, draftKeyFor, splitCrateNos, ASAL, TUJUAN } from '../lib/plyVeneer';

const fmtWaktu = (v) => {
  const d = new Date(v);
  return !v || Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};

// Pesan konfirmasi nomor crate dobel (jawaban 409 dari server)
export function dupMessage(dup) {
  const lines = [];
  if (dup?.inForm?.length) lines.push(`Dobel di isian ini: ${dup.inForm.join(', ')}.`);
  if (dup?.inStok?.length) {
    const nos = [...new Set(dup.inStok.map((d) => d.no))];
    lines.push(`Sudah ada di stok gudang: ${nos.slice(0, 12).join(', ')}${nos.length > 12 ? '…' : ''}.`);
  }
  return `${lines.join(' ')} Tetap simpan?`;
}

export function ModalShell({ title, desc, onClose, busy, wide = true, children, className = '', closeText = 'Tutup' }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !busy && onClose()}>
      <div className={`modal-card ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head pv-modal-head">
          <div className="modal-title">{title}</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={busy}><X size={14} /> {closeText}</button>
        </div>
        {desc && <p className="modal-desc">{desc}</p>}
        {children}
      </div>
    </div>
  );
}

// Pilihan asal / tujuan crate: tombol besar, satu yang dipilih
const IKON_PILIHAN = { produksi: Factory, rework: Wrench, retur: PackageX, alas: Layers, jual: ShoppingCart };
function Pilihan({ label, options, value, onChange }) {
  return (
    <div className="pv-choice" role="group" aria-label={label}>
      {Object.entries(options).map(([v, text]) => {
        const Icon = value === v ? CheckCircle2 : IKON_PILIHAN[v];
        return (
          <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>
            <Icon size={18} /> {text}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tambah crate (banyak baris sekaligus, seperti mengisi sheet Data Stok).
// awal = tombol "Stok Awal": isian yang sama, tapi saat disimpan SEMUA crate jenis ini di database dihapus & diganti.
// ---------------------------------------------------------------------------
let rowSeq = 0;
const rowFilled = (r) => Boolean(normNo(r.no_crate) || r.tebal || r.grade || r.isi || String(r.keterangan || '').trim());
const newRow = (base = {}) => ({
  key: (rowSeq += 1),
  no_crate: '', tgl_produksi: '', tebal: '', grade: '', jenis_kayu: '', isi: '', keterangan: '',
  ...base,
});

// Satu baris isian. memo: saat Stok Awal berisi ratusan crate, mengetik hanya merender ulang baris itu.
const AddRow = memo(function AddRow({ no, r, salah, inStok, dupForm, jenis, grades, kayu, today, onSet, onRemove }) {
  return (
    <tr className={salah ? 'pv-row-err' : ''} data-key={r.key}>
      <td className="pv-idx">{no}</td>
      <td data-label="Nomor Crate">
        <input className="input" value={r.no_crate} maxLength={40} autoFocus={no === 1}
          onChange={(e) => onSet(r.key, 'no_crate', e.target.value.toUpperCase())} placeholder="mis. 27150" aria-label={`Nomor crate baris ${no}`} />
        {(inStok || dupForm) && (
          <small className="pv-warn"><AlertTriangle size={12} />
            {dupForm ? 'Dobel di isian ini' : `Sudah ada di stok (${inStok.map((x) => fmtTanggal(x.tgl_produksi)).join(', ')})`}
          </small>
        )}
      </td>
      <td data-label="Tgl Produksi">
        <input type="date" className="input" max={today} value={r.tgl_produksi} onChange={(e) => onSet(r.key, 'tgl_produksi', e.target.value)} aria-label={`Tanggal produksi baris ${no}`} />
      </td>
      <td data-label="Tebal (mm)">
        <input className="input" inputMode="decimal" list={`pv-tebal-${jenis}`} value={r.tebal} maxLength={6}
          onChange={(e) => onSet(r.key, 'tebal', e.target.value.replace(/[^\d.,]/g, ''))} placeholder="mm" aria-label={`Tebal baris ${no}`} />
      </td>
      {kayu.length > 0 && (
        <td data-label="Jenis Kayu">
          <select className="input" value={r.jenis_kayu} onChange={(e) => onSet(r.key, 'jenis_kayu', e.target.value)} aria-label={`Jenis kayu baris ${no}`}>
            <option value="">— pilih —</option>
            {kayu.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </td>
      )}
      <td data-label="Grade">
        <select className="input" value={r.grade} onChange={(e) => onSet(r.key, 'grade', e.target.value)} aria-label={`Grade baris ${no}`}>
          <option value="">— pilih —</option>
          {grades.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </td>
      <td data-label="Isi (pcs)">
        <input className="input" inputMode="numeric" value={r.isi} maxLength={8}
          onChange={(e) => onSet(r.key, 'isi', e.target.value.replace(/\D/g, ''))} aria-label={`Isi baris ${no}`} />
      </td>
      <td data-label="Kubikasi (m³)" className="num pv-m3">{r.tebal && r.isi ? fmtM3(kubikasi(r.tebal, r.isi)) : '-'}</td>
      <td data-label="Keterangan">
        <input className="input" value={r.keterangan} maxLength={200} onChange={(e) => onSet(r.key, 'keterangan', e.target.value)} placeholder="opsional" aria-label={`Keterangan baris ${no}`} />
      </td>
      <td className="pv-row-del">
        <button type="button" className="btn btn-sm u-del" onClick={() => onRemove(r.key)} aria-label={`Hapus baris ${no}`}><Trash2 size={14} /> Hapus</button>
      </td>
    </tr>
  );
});

export function AddCratesModal({ jenis, meta, userId, awal = false, onClose, onSaved }) {
  const info = JENIS_INFO[jenis];
  const draftKey = draftKeyFor(jenis, userId, awal);
  const grades = useMemo(() => meta.grades.map((g) => g.nama), [meta.grades]);
  const kayu = useMemo(() => meta.jenisKayu || [], [meta.jenisKayu]); // hanya Plywood
  const pilihanAsal = ASAL[jenis]; // Veneer selalu dari produksi -> tidak ditanya
  const tglAwal = awal ? '' : meta.today; // stok awal: tanggal produksi tiap crate berbeda, harus diisi sendiri
  // Isian yang belum disimpan dari sesi sebelumnya (dibaca sekali saat dibuka). Hanya isian yang diketik user sendiri,
  // tidak ada nilai yang diisi otomatis oleh sistem.
  const [draft] = useState(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null');
      return Array.isArray(d?.rows) && d.rows.some(rowFilled) ? d : null;
    } catch {
      return null; // draft rusak -> mulai baru
    }
  });
  const [restored, setRestored] = useState(draft ? draft.savedTs || true : false);
  const [rows, setRows] = useState(() => (draft ? draft.rows.map((r) => newRow(r)) : [newRow({ tgl_produksi: tglAwal })]));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState({ msg: '', row: -1 });
  const [stokMatch, setStokMatch] = useState({}); // NO -> [crate di stok]
  const [asal, setAsal] = useState(draft?.asal || ''); // diterima dari mana (berlaku untuk semua baris)
  const wrapRef = useRef(null);

  const filled = rows.filter(rowFilled);
  const dirty = filled.length > 0;
  useRegisterUnsaved(dirty);

  // Simpan otomatis ke browser (tidak hilang kalau ditutup / pindah halaman / refresh) sampai disimpan atau dibuang
  useEffect(() => {
    const t = setTimeout(() => {
      if (dirty) {
        saveNewDraft(draftKey, {
          form: { isi: filled.map((r) => [r.no_crate, r.tebal, r.grade, r.isi, r.keterangan].join('|')).join(';') },
          rows: rows.map(({ key, ...r }) => r),
          asal,
        });
      } else clearNewDraft(draftKey);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, dirty, draftKey, asal]);

  // Cek nomor crate yang sudah ada di stok (sambil mengetik). Stok Awal: data lama akan dihapus, jadi tidak perlu.
  const nosKey = awal ? '' : [...new Set(rows.map((r) => normNo(r.no_crate)).filter(Boolean))].join(',');
  useEffect(() => {
    if (!nosKey) { setStokMatch({}); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      apiJson(`/api/ply-veneer/${jenis}/cek?nos=${encodeURIComponent(nosKey.split(',').join(';'))}`)
        .then((d) => {
          if (!alive) return;
          const m = {};
          d.rows.filter((x) => x.status === 'Stok').forEach((x) => { const k = normNo(x.no_crate); m[k] = [...(m[k] || []), x]; });
          setStokMatch(m);
        })
        .catch(() => {});
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [nosKey, jenis]);

  const counts = useMemo(() => {
    const c = {};
    rows.forEach((r) => { const k = normNo(r.no_crate); if (k) c[k] = (c[k] || 0) + 1; });
    return c;
  }, [rows]);

  const setField = useCallback((key, field, value) => {
    setErr({ msg: '', row: -1 });
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }, []);

  const addRows = (n) => setRows((prev) => {
    const out = [...prev];
    for (let k = 0; k < n; k += 1) {
      const last = out[out.length - 1] || {};
      out.push(newRow({
        no_crate: awal ? '' : nextCrateNo(last.no_crate), tgl_produksi: last.tgl_produksi || tglAwal, jenis_kayu: last.jenis_kayu || '',
      }));
    }
    return out;
  });
  const removeRow = useCallback((key) => setRows((prev) => (prev.length === 1 ? [newRow({ tgl_produksi: tglAwal })] : prev.filter((r) => r.key !== key))), [tglAwal]);
  // Isi satu kolom untuk semua baris. Stok Awal: kalau barisnya sudah berbeda-beda, tanya dulu supaya ratusan isian tidak tertimpa.
  const setAll = async (field, nama, v) => {
    const beda = awal && new Set(rows.filter(rowFilled).map((r) => r[field]).filter(Boolean)).size > 1;
    if (beda) {
      const ok = await confirmDialog({ title: `Ganti ${nama} semua baris?`, message: `Baris yang sudah diisi punya ${nama} yang berbeda-beda. Semuanya akan diganti menjadi sama.`, confirmText: 'Ya, ganti semua', danger: true });
      if (!ok) return;
    }
    setRows((prev) => prev.map((r) => ({ ...r, [field]: v })));
  };
  const setAllDates = (v) => setAll('tgl_produksi', 'tanggal produksi', v);
  const setAllKayu = (v) => setAll('jenis_kayu', 'jenis kayu', v);

  const discard = async () => {
    const ok = await confirmDialog({ title: 'Buang isian?', message: 'Semua baris yang belum disimpan akan dihapus.', confirmText: 'Buang isian', danger: true });
    if (!ok) return;
    clearNewDraft(draftKey);
    setRows([newRow({ tgl_produksi: tglAwal })]);
    setAsal('');
    setRestored(false);
  };

  const totalPcs = filled.reduce((a, r) => a + (Number(r.isi) || 0), 0);
  const totalM3 = filled.reduce((a, r) => a + kubikasi(r.tebal, r.isi), 0);

  const check = () => {
    if (pilihanAsal && !asal) return { msg: 'Pilih dulu crate ini diterima dari mana: Produksi, Rework, atau Retur.', row: -1 };
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (!rowFilled(r)) continue;
      const bad = (msg) => ({ msg: `Baris ${i + 1}: ${msg}`, row: i });
      if (!normNo(r.no_crate)) return bad('nomor crate wajib diisi.');
      if (!r.tgl_produksi) return bad('tanggal produksi wajib diisi.');
      if (r.tgl_produksi > meta.today) return bad('tanggal produksi tidak boleh setelah hari ini.');
      if (!(Number(String(r.tebal).replace(',', '.')) > 0)) return bad('tebal (mm) wajib diisi.');
      if (!r.grade) return bad('grade belum dipilih.');
      if (kayu.length && !kayu.includes(r.jenis_kayu)) return bad('jenis kayu belum dipilih.');
      const isi = Number(r.isi);
      if (!(isi > 0) || !Number.isInteger(isi)) return bad('isi (pcs) harus bilangan bulat lebih dari 0.');
    }
    return null;
  };

  // Baris yang salah digeser ke layar (Stok Awal bisa ratusan baris)
  const showErr = (e) => {
    setErr(e);
    if (e.row >= 0) wrapRef.current?.querySelector(`[data-key="${rows[e.row].key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // hapus (Stok Awal) = jumlah crate lama yang disetujui user untuk dihapus; server menolak kalau jumlahnya sudah berubah
  const submit = async (confirmDuplicate = false, hapus = undefined) => {
    setSaving(true);
    try {
      const body = {
        asal: pilihanAsal ? asal : undefined,
        hapus,
        confirmDuplicate,
        rows: filled.map((r) => ({
          no_crate: r.no_crate, tgl_produksi: r.tgl_produksi, tebal: String(r.tebal).replace(',', '.'), grade: r.grade, jenis_kayu: r.jenis_kayu, isi: r.isi, keterangan: r.keterangan,
        })),
      };
      const d = await apiJson(`/api/ply-veneer/${jenis}/${awal ? 'stok-awal' : 'crates'}`, { method: 'POST', body });
      clearNewDraft(draftKey);
      toast.success('Tersimpan', d.message);
      onSaved(d.jumlah);
    } catch (e) {
      if (e.status === 409 && e.data?.duplicate && !confirmDuplicate) {
        setSaving(false);
        const ok = await confirmDialog({ title: 'Nomor crate dobel', message: dupMessage(e.data.duplicate), confirmText: 'Tetap simpan' });
        if (ok) await submit(true, hapus);
        return;
      }
      showErr({ msg: e.message, row: Number.isInteger(e.data?.row) ? rows.indexOf(filled[e.data.row]) : -1 });
    } finally {
      setSaving(false);
    }
  };

  // Stok Awal: tunjukkan dulu berapa crate yang akan dihapus (angka terbaru dari server), baru ganti
  const simpanAwal = async () => {
    setSaving(true);
    let c;
    try {
      c = (await apiJson(`/api/ply-veneer/${jenis}/meta`)).counts;
    } catch (e) {
      setErr({ msg: e.message, row: -1 });
      return;
    } finally {
      setSaving(false);
    }
    const lama = c.stok + c.out;
    const ok = await confirmDialog({
      title: `Ganti semua data ${info.label}?`,
      message: `${lama ? `SEMUA ${fmtInt(lama)} crate ${info.label} yang ada sekarang (${fmtInt(c.stok)} di gudang, ${fmtInt(c.out)} sudah keluar) akan DIHAPUS dan tidak bisa dikembalikan. Gantinya: ` : 'Yang disimpan sebagai Stok Awal: '}${fmtInt(filled.length)} crate di isian ini${pilihanAsal ? `, diterima dari ${pilihanAsal[asal].toUpperCase()}` : ''}.`,
      confirmText: lama ? 'Ya, hapus & ganti semua' : 'Simpan Stok Awal',
      danger: lama > 0,
    });
    if (ok) await submit(false, lama);
  };

  // Tombol Simpan: periksa isian, lalu konfirmasi asal crate (Plywood) sebelum dikirim
  const simpan = async () => {
    const problem = check();
    if (problem) { showErr(problem); return; }
    if (!filled.length) { setErr({ msg: 'Belum ada baris yang diisi.', row: -1 }); return; }
    if (awal) { await simpanAwal(); return; }
    if (!pilihanAsal) { await submit(false); return; }
    const ok = await confirmDialog({
      title: `Crate dari ${pilihanAsal[asal]}?`,
      message: `${fmtInt(filled.length)} crate ${info.label} akan dicatat diterima dari ${pilihanAsal[asal].toUpperCase()}. Pastikan sudah benar.`,
      confirmText: `Ya, dari ${pilihanAsal[asal]}`,
    });
    if (ok) await submit(false);
  };

  return (
    <ModalShell title={`${awal ? 'Stok Awal' : 'Tambah crate'} ${info.label}`} onClose={onClose} busy={saving} className="pv-add-modal">
      {awal && (
        <div className="alert alert-error pv-awal-note">
          <AlertTriangle size={18} />
          <span>Isi <b>semua crate {info.label} yang ada di gudang</b> di sini. Saat disimpan, <b>semua data crate {info.label} yang lama dihapus</b> (termasuk yang sudah keluar) dan diganti dengan isian ini.</span>
        </div>
      )}
      <p className="modal-desc">
        Satu baris = satu crate. <b>Kubikasi</b> dihitung otomatis (tebal × isi × 1220 × 2440). Tidak ada isian yang terisi otomatis.
        Yang sudah diketik tersimpan sendiri di browser ini sampai disimpan, jadi tidak hilang kalau halaman ditutup atau pindah menu.
      </p>
      {restored && (
        <div className="draft-restored-banner pv-restored">
          <RotateCcw size={15} /> <span>Isian yang belum disimpan{fmtDraftTime(restored)} dipulihkan. Periksa dulu sebelum disimpan.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={discard}><Trash2 size={14} /> Buang isian</button>
        </div>
      )}
      {(!awal || pilihanAsal) && <div className="pv-add-top">
        {pilihanAsal && (
          <div className="form-field">
            <label>Diterima dari (untuk semua crate)</label>
            <Pilihan label="Diterima dari" options={pilihanAsal} value={asal} onChange={(v) => { setAsal(v); setErr({ msg: '', row: -1 }); }} />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="pv-all-date">Tgl produksi untuk semua baris</label>
          <input id="pv-all-date" type="date" className="input" max={meta.today} value={rows[0]?.tgl_produksi || ''} onChange={(e) => setAllDates(e.target.value)} />
          <DateQuick value={rows[0]?.tgl_produksi} onPick={setAllDates} />
        </div>
        {kayu.length > 0 && (
          <div className="form-field">
            <label htmlFor="pv-all-kayu">Jenis kayu untuk semua baris</label>
            <select id="pv-all-kayu" className="input" value={rows.every((r) => r.jenis_kayu === rows[0].jenis_kayu) ? rows[0].jenis_kayu : ''} onChange={(e) => setAllKayu(e.target.value)}>
              <option value="">— pilih —</option>
              {kayu.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
        )}
      </div>}

      <datalist id={`pv-tebal-${jenis}`}>{meta.tebalList.map((t) => <option key={t.tebal} value={t.tebal} />)}</datalist>
      <div className="pv-add-wrap" ref={wrapRef}>
        <table className="pv-add-table">
          <thead>
            <tr>
              <th>#</th><th>Nomor Crate</th><th>Tgl Produksi</th><th>Tebal (mm)</th>{kayu.length > 0 && <th>Jenis Kayu</th>}<th>Grade</th><th>Isi (pcs)</th><th className="num">Kubikasi (m³)</th><th>Keterangan</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const k = normNo(r.no_crate);
              return (
                <AddRow key={r.key} no={i + 1} r={r} salah={err.row === i} inStok={k ? stokMatch[k] : undefined} dupForm={Boolean(k) && counts[k] > 1}
                  jenis={jenis} grades={grades} kayu={kayu} today={meta.today} onSet={setField} onRemove={removeRow} />
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pv-add-more">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addRows(1)}><Plus size={14} /> Tambah baris</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addRows(awal ? 10 : 5)}><Plus size={14} /> Tambah {awal ? 10 : 5} baris</button>
        <small className="u-muted">{awal
          ? `Baris baru: tanggal${kayu.length ? ' & jenis kayu' : ''} mengikuti baris di atasnya, yang lain diketik sendiri. Baris yang kosong tidak ikut disimpan.`
          : <>Baris baru: nomor crate +1 dan tanggal yang sama. Tebal, grade &amp; isi diketik sendiri{kayu.length > 0 && '; jenis kayu mengikuti baris di atasnya'}.</>}
        </small>
      </div>

      <div className="pv-add-foot">
        {err.msg && <div className="alert alert-error dg-foot-err" role="alert">{err.msg}</div>}
        <span><b>{fmtInt(filled.length)}</b> crate · <b>{fmtInt(totalPcs)}</b> pcs · <b>{fmtM3(totalM3)}</b> m³</span>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Tutup</button>
          <button type="button" className="btn btn-primary" onClick={simpan} disabled={saving || !filled.length}>
            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {awal ? 'Stok Awal ' : ''}{filled.length > 0 ? `${filled.length} crate` : ''}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Edit per tanggal: semua crate satu tanggal dalam satu tabel. Hanya baris yang diubah yang dikirim, dan semuanya
// tersimpan sekaligus (kalau satu baris ditolak, tidak ada yang berubah).
// ---------------------------------------------------------------------------
const formOf = (r) => ({
  no_crate: r.no_crate, tgl_produksi: r.tgl_produksi || '', tebal: String(r.tebal), grade: r.grade, jenis_kayu: r.jenis_kayu || '',
  isi: String(r.isi), tgl_keluar: r.tgl_keluar || '', keterangan: r.keterangan || '', asal: r.asal || '',
});
const EDIT_AWAL = 100; // baris yang langsung tampil; sisanya lewat tombol supaya mengetik tetap ringan

const EditRow = memo(function EditRow({ no, row, ubah, salah, boleh, grades, kayu, today, adaKeluar, asal, tujuan, onSet, onUndo }) {
  const v = { ...formOf(row), ...ubah };
  const set = (f) => (e) => onSet(row, f, e.target.value);
  const di = { disabled: !boleh };
  return (
    <tr className={`${salah ? 'pv-row-err' : ubah ? 'gd-dirty' : ''}`} data-id={row.id}
      title={`Diinput ${row.created_by_name || '-'} · ${fmtWaktu(row.created_at)}${row.updated_at ? ` — diubah ${row.updated_by_name || '-'} · ${fmtWaktu(row.updated_at)}` : ''}`}>
      <td className="pv-idx">{no}</td>
      <td data-label="Nomor Crate"><input className="input" value={v.no_crate} maxLength={40} {...di} onChange={(e) => onSet(row, 'no_crate', e.target.value.toUpperCase())} aria-label={`Nomor crate baris ${no}`} /></td>
      <td data-label="Tgl Produksi"><input type="date" className={`input ${v.tgl_produksi ? '' : 'pv-auto'}`} max={today} value={v.tgl_produksi} {...di} onChange={set('tgl_produksi')} aria-label={`Tanggal produksi baris ${no}`} /></td>
      <td data-label="Tebal (mm)"><input className="input" inputMode="decimal" list="pv-tebal-edit" maxLength={6} value={v.tebal} {...di} onChange={(e) => onSet(row, 'tebal', e.target.value.replace(/[^\d.,]/g, ''))} aria-label={`Tebal baris ${no}`} /></td>
      {kayu.length > 0 && (
        <td data-label="Jenis Kayu">
          <select className="input" value={v.jenis_kayu} {...di} onChange={set('jenis_kayu')} aria-label={`Jenis kayu baris ${no}`}>
            <option value="">— pilih —</option>
            {kayu.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </td>
      )}
      <td data-label="Grade">
        <select className="input" value={v.grade} {...di} onChange={set('grade')} aria-label={`Grade baris ${no}`}>
          {!grades.includes(v.grade) && <option value={v.grade}>{v.grade}</option>}
          {grades.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </td>
      <td data-label="Isi (pcs)"><input className="input" inputMode="numeric" maxLength={8} value={v.isi} {...di} onChange={(e) => onSet(row, 'isi', e.target.value.replace(/\D/g, ''))} aria-label={`Isi baris ${no}`} /></td>
      <td data-label="Kubikasi (m³)" className="num pv-m3">{fmtM3(kubikasi(v.tebal, v.isi))}</td>
      <td data-label="Keterangan"><input className="input" value={v.keterangan} maxLength={200} {...di} onChange={set('keterangan')} placeholder="opsional" aria-label={`Keterangan baris ${no}`} /></td>
      {asal && (
        <td data-label="Diterima dari">
          <select className="input" value={v.asal} {...di} onChange={set('asal')} aria-label={`Asal crate baris ${no}`}>
            {!row.asal && <option value="">—</option>}
            {Object.entries(asal).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
          </select>
        </td>
      )}
      {adaKeluar && (
        <td data-label="Tgl Keluar" className="pv-col-keluar">
          {row.tgl_keluar ? <input type="date" className="input" max={today} min={v.tgl_produksi || undefined} value={v.tgl_keluar} {...di} onChange={set('tgl_keluar')} aria-label={`Tanggal keluar baris ${no}`} /> : <span className="u-muted pv-di-stok">di gudang</span>}
          {row.tgl_keluar && tujuan[row.tujuan_keluar] && <small className="u-muted">ke {tujuan[row.tujuan_keluar]}</small>}
        </td>
      )}
      <td className="pv-row-del">
        {ubah && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUndo(row.id)} title="Kembalikan baris ini seperti semula"><Undo2 size={14} /> Urungkan</button>}
        {!boleh && <small className="u-muted pv-di-stok" title="Crate yang sudah keluar hanya bisa diubah oleh Manager / Owner / Admin"><Lock size={12} /> Terkunci</small>}
      </td>
    </tr>
  );
});

export function EditHariModal({ jenis, meta, hari, onClose, onSaved }) {
  const info = JENIS_INFO[jenis];
  const pm = meta.permissions;
  const grades = useMemo(() => meta.grades.map((g) => g.nama), [meta.grades]);
  const kayu = meta.jenisKayu || [];
  const [rows, setRows] = useState(null);
  const [edits, setEdits] = useState({}); // id -> { kolom: nilai baru } (hanya yang berbeda dari data tersimpan)
  const [cari, setCari] = useState('');
  const [semua, setSemua] = useState(false);
  const [tglBaru, setTglBaru] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState({ msg: '', id: null });
  const wrapRef = useRef(null);

  useEffect(() => {
    let alive = true;
    apiJson(`/api/ply-veneer/${jenis}/crates?${hari.qs}`)
      .then((d) => { if (alive) setRows(d.rows); })
      .catch((e) => { if (alive) setErr({ msg: e.message, id: null }); });
    return () => { alive = false; };
  }, [jenis, hari.qs]);

  const ubahIds = Object.keys(edits).map(Number);
  useRegisterUnsaved(ubahIds.length > 0);
  const close = () => guardClose(ubahIds.length > 0 && !saving, onClose);

  const boleh = (r) => (r.status === 'Out' ? pm.canEditOut : pm.canEdit);
  // Nilai yang sama dengan data tersimpan dibuang, jadi mengetik balik = tidak dihitung sebagai perubahan
  const gabung = (prev, row, f, val) => {
    const next = { ...prev };
    const isi = { ...(prev[row.id] || {}), [f]: val };
    if ((f === 'tebal' ? val.replace(',', '.') : val) === formOf(row)[f]) delete isi[f];
    if (Object.keys(isi).length) next[row.id] = isi; else delete next[row.id];
    return next;
  };
  const setField = useCallback((row, f, val) => { setErr({ msg: '', id: null }); setEdits((p) => gabung(p, row, f, val)); }, []);
  const undo = useCallback((id) => { setErr({ msg: '', id: null }); setEdits((p) => { const n = { ...p }; delete n[id]; return n; }); }, []);

  const list = rows || [];
  const k = normNo(cari);
  const cocok = k ? list.filter((r) => normNo(r.no_crate).includes(k) || normNo(edits[r.id]?.no_crate).includes(k) || normNo(r.keterangan).includes(k)) : list;
  const tampil = semua ? cocok : cocok.slice(0, EDIT_AWAL);
  const bisa = cocok.filter(boleh);
  const adaKeluar = list.some((r) => r.tgl_keluar);
  const total = list.reduce((a, r) => { const v = { ...formOf(r), ...edits[r.id] }; return { pcs: a.pcs + (Number(v.isi) || 0), m3: a.m3 + kubikasi(v.tebal, v.isi) }; }, { pcs: 0, m3: 0 });

  // Satu tanggal salah semua (mis. kertas kemarin diinput dengan tanggal hari ini): ganti sekaligus
  const kolomTgl = hari.perKeluar ? 'tgl_keluar' : 'tgl_produksi';
  const namaTgl = hari.perKeluar ? 'Tgl keluar' : 'Tgl produksi';
  const terapkanTgl = () => {
    setErr({ msg: '', id: null });
    setEdits((p) => bisa.reduce((a, r) => gabung(a, r, kolomTgl, tglBaru), p));
  };

  const showErr = (msg, id = null) => {
    setErr({ msg, id });
    if (id === null) return;
    setCari('');
    setSemua(true);
    setTimeout(() => wrapRef.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };
  const salah = (v) => {
    if (!normNo(v.no_crate)) return 'nomor crate wajib diisi.';
    if (!v.tgl_produksi) return 'tanggal produksi wajib diisi.';
    if (v.tgl_produksi > meta.today) return 'tanggal produksi tidak boleh setelah hari ini.';
    if (!(Number(String(v.tebal).replace(',', '.')) > 0)) return 'tebal (mm) wajib diisi.';
    if (kayu.length && !kayu.includes(v.jenis_kayu)) return 'jenis kayu belum dipilih.';
    if (!(Number(v.isi) > 0)) return 'isi (pcs) harus lebih dari 0.';
    if (v.tgl_keluar && v.tgl_keluar < v.tgl_produksi) return 'tanggal keluar tidak boleh sebelum tanggal produksi.';
    return '';
  };

  const submit = async (confirmDuplicate = false) => {
    const kirim = list.filter((r) => edits[r.id]).map((r) => ({ id: r.id, seen: r.updated_at || null, lama: r.no_crate, ...formOf(r), ...edits[r.id] }));
    for (const v of kirim) {
      const msg = salah(v);
      if (msg) { showErr(`Crate ${v.lama}: ${msg}`, v.id); return; }
    }
    setSaving(true);
    try {
      const body = { confirmDuplicate, rows: kirim.map(({ lama, ...v }) => ({ ...v, tebal: String(v.tebal).replace(',', '.') })) };
      const d = await apiJson(`/api/ply-veneer/${jenis}/crates-hari`, { method: 'PUT', body });
      toast.success('Tersimpan', d.message);
      onSaved();
    } catch (ex) {
      if (ex.status === 409 && ex.data?.duplicate && !confirmDuplicate) {
        setSaving(false);
        const ok = await confirmDialog({ title: 'Nomor crate dobel', message: dupMessage(ex.data.duplicate), confirmText: 'Tetap simpan' });
        if (ok) await submit(true);
        return;
      }
      showErr(ex.message, ex.data?.id ?? null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Edit crate ${info.label} — ${hari.perKeluar ? 'keluar ' : ''}${hari.tanggal ? fmtTanggal(hari.tanggal) : 'tanpa tanggal produksi'}`} onClose={close} busy={saving} className="pv-add-modal pv-hari-modal">
      {hari.disaring && <p className="pv-inline-alert"><Info size={15} /> Hanya crate yang cocok dengan filter di halaman yang tampil. Hapus filter untuk mengedit semua crate tanggal ini.</p>}
      {!rows && !err.msg && <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 40 }} />)}</div>}
      {rows && (
        <>
          <div className="dg-bulk">
            {list.length > 10 && (
              <div className="form-field">
                <label htmlFor="pe-cari">Cari di tanggal ini</label>
                <input id="pe-cari" className="input" value={cari} onChange={(e) => { setCari(e.target.value); setSemua(false); }} placeholder="Nomor crate / keterangan" />
              </div>
            )}
            {bisa.length > 0 && (
              <div className="form-field">
                <label htmlFor="pe-tgl-semua">{namaTgl} salah semua? Ganti sekaligus</label>
                <div className="dg-bulk-row">
                  <input id="pe-tgl-semua" type="date" className="input" max={meta.today} value={tglBaru} onChange={(e) => setTglBaru(e.target.value)} />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={terapkanTgl} disabled={!tglBaru || tglBaru > meta.today}><CalendarDays size={14} /> Ganti {fmtInt(bisa.length)} crate</button>
                </div>
              </div>
            )}
          </div>
          <datalist id="pv-tebal-edit">{meta.tebalList.map((t) => <option key={t.tebal} value={t.tebal} />)}</datalist>
          <div className="pv-add-wrap" ref={wrapRef}>
            <table className="pv-add-table pv-hari-table">
              <thead>
                <tr>
                  <th>#</th><th>Nomor Crate</th><th>Tgl Produksi</th><th>Tebal (mm)</th>{kayu.length > 0 && <th>Jenis Kayu</th>}<th>Grade</th><th>Isi (pcs)</th><th className="num">Kubikasi (m³)</th><th>Keterangan</th>{ASAL[jenis] && <th>Diterima dari</th>}
                  {adaKeluar && <th>Tgl Keluar</th>}<th />
                </tr>
              </thead>
              <tbody>
                {tampil.map((r, i) => (
                  <EditRow key={r.id} no={i + 1} row={r} ubah={edits[r.id]} salah={err.id === r.id} boleh={boleh(r)} grades={grades} kayu={kayu} today={meta.today}
                    adaKeluar={adaKeluar} asal={ASAL[jenis]} tujuan={TUJUAN[jenis]} onSet={setField} onUndo={undo} />
                ))}
                {tampil.length === 0 && <tr><td colSpan={12} className="u-muted" style={{ textAlign: 'center', padding: 18 }}>Tidak ada crate yang cocok.</td></tr>}
              </tbody>
            </table>
          </div>
          {cocok.length > tampil.length && (
            <div className="dg-more"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua(true)}><ChevronDown size={14} /> Tampilkan semua {fmtInt(cocok.length)} crate</button></div>
          )}
        </>
      )}
      <div className="pv-add-foot">
        {err.msg && <div className="alert alert-error dg-foot-err" role="alert">{err.msg}</div>}
        <span><b>{fmtInt(list.length)}</b> crate · <b>{fmtInt(total.pcs)}</b> pcs · <b>{fmtM3(total.m3)}</b> m³{ubahIds.length > 0 && <em className="dg-changed">{fmtInt(ubahIds.length)} diubah</em>}</span>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}><X size={16} /> Tutup</button>
          <button type="button" className="btn btn-primary" onClick={() => submit(false)} disabled={saving || !ubahIds.length}>
            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {ubahIds.length > 0 ? `${fmtInt(ubahIds.length)} perubahan` : 'perubahan'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Keluarkan crate: lihat detail crate yang dipilih / diketik nomornya, pilih tujuannya, isi Tgl Keluar, konfirmasi
// ---------------------------------------------------------------------------
export function KeluarModal({ jenis, today, initialRows = [], onClose, onDone }) {
  const info = JENIS_INFO[jenis];
  const pilihanTujuan = TUJUAN[jenis];
  const [tujuan, setTujuan] = useState(''); // wajib dipilih, tidak ada bawaan
  const [tanggal, setTanggal] = useState(today);
  const [list, setList] = useState(initialRows);
  const [nosText, setNosText] = useState('');
  const [finding, setFinding] = useState(false);
  const [notes, setNotes] = useState([]); // pesan hasil cari nomor
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useRegisterUnsaved(list.length > 0);

  const find = async (e) => {
    e?.preventDefault();
    const nos = splitCrateNos(nosText);
    if (!nos.length) return;
    setFinding(true);
    setErr('');
    try {
      const d = await apiJson(`/api/ply-veneer/${jenis}/cek?nos=${encodeURIComponent(nos.join(';'))}`);
      const have = new Set(list.map((r) => r.id));
      const add = [];
      const msg = [];
      nos.forEach((no) => {
        const all = d.rows.filter((r) => normNo(r.no_crate) === no);
        const stok = all.filter((r) => r.status === 'Stok');
        if (!all.length) msg.push({ no, text: 'tidak ditemukan', bad: true });
        else if (!stok.length) msg.push({ no, text: `sudah keluar (${all.map((r) => fmtTanggal(r.tgl_keluar)).join(', ')})`, bad: true });
        else {
          if (stok.length > 1) msg.push({ no, text: `${stok.length} crate di stok memakai nomor ini — semuanya ditambahkan, hapus yang tidak keluar` });
          stok.forEach((r) => { if (!have.has(r.id)) { add.push(r); have.add(r.id); } });
        }
      });
      setList((prev) => [...prev, ...add]);
      setNotes(msg);
      setNosText('');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setFinding(false);
    }
  };

  const early = list.filter((r) => r.tgl_produksi && tanggal && r.tgl_produksi > tanggal);
  const pcs = list.reduce((a, r) => a + r.isi, 0);
  const m3 = list.reduce((a, r) => a + r.kubikasi, 0);

  const submit = async () => {
    if (!tanggal) return setErr('Tanggal keluar wajib diisi.');
    if (early.length) return setErr(`Tanggal keluar lebih awal dari tanggal produksi crate ${early.map((r) => r.no_crate).join(', ')}.`);
    if (!tujuan) return setErr(`Pilih dulu crate ini mau dikeluarkan untuk apa: ${Object.values(pilihanTujuan).join(', ')}.`);
    setErr('');
    const label = pilihanTujuan[tujuan];
    const nomor = `${list.slice(0, 10).map((r) => r.no_crate).join(', ')}${list.length > 10 ? '…' : ''}`;
    const ok = await confirmDialog({
      title: `Keluarkan ke ${label}?`,
      message: `${fmtInt(list.length)} crate (${nomor}) · ${fmtInt(pcs)} pcs · ${fmtM3(m3)} m³ akan dikeluarkan untuk ${label.toUpperCase()}, tanggal keluar ${fmtTanggal(tanggal)}.`,
      confirmText: `Ya, keluarkan ke ${label}`,
    });
    if (!ok) return undefined;
    setSaving(true);
    setErr('');
    try {
      const d = await apiJson(`/api/ply-veneer/${jenis}/keluar`, { method: 'POST', body: { ids: list.map((r) => r.id), tanggal, tujuan } });
      toast.success('Tersimpan', d.message);
      onDone();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Keluarkan crate ${info.label}`} onClose={onClose} busy={saving} className="pv-keluar-modal"
      desc={`Crate yang ${info.keluarWord} diberi tanggal keluar dan statusnya menjadi Out (tidak dihitung sebagai stok lagi).`}>
      <div className="pv-keluar-top">
        <div className="form-field">
          <label htmlFor="pk-tgl">Tanggal keluar</label>
          <input id="pk-tgl" type="date" className="input" max={today} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          <DateQuick value={tanggal} onPick={setTanggal} />
        </div>
        <form className="form-field pv-find" onSubmit={find}>
          <label htmlFor="pk-nos">Tambah lewat nomor crate</label>
          <div className="pv-find-row">
            <input id="pk-nos" className="input" value={nosText} onChange={(e) => setNosText(e.target.value)} placeholder="Ketik / tempel nomor, pisahkan spasi atau koma" />
            <button type="submit" className="btn btn-secondary" disabled={finding || !nosText.trim()}>
              {finding ? <Loader2 size={15} className="spin" /> : <Search size={15} />} Cari &amp; tambahkan
            </button>
          </div>
        </form>
      </div>
      {notes.length > 0 && (
        <ul className="pv-find-notes">
          {notes.map((n) => <li key={n.no} className={n.bad ? 'bad' : ''}><b>{n.no}</b>: {n.text}</li>)}
        </ul>
      )}
      {list.length === 0 ? (
        <div className="empty-state" style={{ minHeight: 110 }}><Truck size={26} /><p>Belum ada crate. Pilih crate di tabel, atau ketik nomor crate di atas.</p></div>
      ) : (
        <div className="u-table-wrap pv-keluar-list">
          <table className="stack-table u-table">
            <thead><tr><th>Nomor Crate</th><th>Tgl Produksi</th><th className="num">Tebal</th>{jenis === 'plywood' && <th>Jenis Kayu</th>}<th>Grade</th><th className="num">Isi (pcs)</th><th className="num">m³</th>{ASAL[jenis] && <th>Diterima dari</th>}<th className="u-act-col">Aksi</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className={early.includes(r) ? 'pv-row-err' : ''}>
                  <td data-label="Nomor Crate"><b>{r.no_crate}</b></td>
                  <td data-label="Tgl Produksi">{r.tgl_produksi ? fmtTanggal(r.tgl_produksi) : '-'}</td>
                  <td data-label="Tebal" className="num">{fmtTebal(r.tebal)}</td>
                  {jenis === 'plywood' && <td data-label="Jenis Kayu">{r.jenis_kayu || '-'}</td>}
                  <td data-label="Grade">{r.grade}</td>
                  <td data-label="Isi (pcs)" className="num">{fmtInt(r.isi)}</td>
                  <td data-label="m³" className="num">{fmtM3(r.kubikasi)}</td>
                  {ASAL[jenis] && <td data-label="Diterima dari">{ASAL[jenis][r.asal] || '-'}</td>}
                  <td data-label="Aksi" className="u-act-col">
                    <button type="button" className="btn btn-sm u-del" onClick={() => setList((p) => p.filter((x) => x.id !== r.id))}><X size={14} /> Hapus dari daftar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 0 && (
        <div className={`pv-tujuan ${tujuan ? 'ok' : ''}`}>
          <b>Mau dikeluarkan untuk apa? (berlaku untuk {fmtInt(list.length)} crate di atas)</b>
          <Pilihan label="Tujuan keluar" options={pilihanTujuan} value={tujuan} onChange={(v) => { setTujuan(v); setErr(''); }} />
          {!tujuan && <small>Pilih salah satu dulu, baru tombol Keluarkan bisa ditekan.</small>}
        </div>
      )}
      {err && <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
      <div className="pv-add-foot">
        <span><b>{fmtInt(list.length)}</b> crate · <b>{fmtInt(pcs)}</b> pcs · <b>{fmtM3(m3)}</b> m³</span>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Batal</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || !list.length || !tujuan}>
            {saving ? <Loader2 size={16} className="spin" /> : <Truck size={16} />} Keluarkan {list.length || ''} crate{tujuan ? ` ke ${pilihanTujuan[tujuan]}` : ''}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Kelola grade (Master Grade) & jenis kayu: tambah, ganti nama, hapus (kalau belum dipakai). Urutan hanya bisa diubah untuk grade.
// ---------------------------------------------------------------------------
const MASTER_TEXT = {
  grade: {
    path: 'grades', Nama: 'Grade', nama: 'grade', contoh: 'UTY 2', minimal: 0, urut: true,
    judul: (info) => `Master Grade ${info.label}`,
    desc: 'Urutan di sini juga urutan grade di Ringkasan Stok & export Excel. Grade yang masih dipakai crate tidak bisa dihapus, tapi namanya bisa diganti (crate ikut berganti).',
  },
  kayu: {
    path: 'kayu', Nama: 'Jenis kayu', nama: 'jenis kayu', contoh: 'Meranti', minimal: 1,
    judul: (info) => `Jenis Kayu ${info.label}`,
    desc: 'Pilihan yang muncul di kolom Jenis Kayu. Jenis kayu yang masih dipakai crate tidak bisa dihapus, tapi namanya bisa diganti (crate ikut berganti).',
  },
};

export function GradeModal({ jenis, grades, tipe = 'grade', onClose, onChanged }) {
  const info = JENIS_INFO[jenis];
  const t = MASTER_TEXT[tipe];
  const url = `/api/ply-veneer/${jenis}/${t.path}`;
  const [list, setList] = useState(grades);
  const [edit, setEdit] = useState({}); // id -> nama baru
  const [busy, setBusy] = useState(null);
  const [nama, setNama] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setList(grades); }, [grades]);

  const run = async (id, fn) => {
    setBusy(id);
    setErr('');
    try {
      await fn();
      onChanged();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const add = (e) => {
    e.preventDefault();
    const n = nama.replace(/\s+/g, ' ').trim();
    if (!n) return;
    run('new', async () => {
      const d = await apiJson(url, { method: 'POST', body: { nama: n } });
      toast.success(`${t.Nama} ditambahkan`, d[tipe].nama);
      setNama('');
    });
  };

  const rename = (g) => {
    const n = (edit[g.id] ?? g.nama).replace(/\s+/g, ' ').trim();
    if (!n || n === g.nama) return;
    run(g.id, async () => {
      if (g.dipakai > 0) {
        const ok = await confirmDialog({ title: `Ganti nama ${t.nama}?`, message: `${g.nama} → ${n}. ${fmtInt(g.dipakai)} crate yang memakai ${t.nama} ini ikut berganti nama.`, confirmText: 'Ganti nama' });
        if (!ok) return;
      }
      const d = await apiJson(`${url}/${g.id}`, { method: 'PUT', body: { nama: n } });
      toast.success(`${t.Nama} diganti`, d.message);
      setEdit((p) => { const x = { ...p }; delete x[g.id]; return x; });
    });
  };

  const move = (i, dir) => {
    const next = [...list];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
    run(next[j].id, () => apiJson(`${url}-order`, { method: 'PUT', body: { ids: next.map((g) => g.id) } }));
  };

  const remove = async (g) => {
    const ok = await confirmDialog({ title: `Hapus ${t.nama}?`, message: `${t.Nama} ${g.nama} dihapus dari ${t.judul(info)}.`, confirmText: 'Hapus', danger: true });
    if (!ok) return;
    run(g.id, async () => {
      await apiJson(`${url}/${g.id}`, { method: 'DELETE' });
      toast.success(`${t.Nama} dihapus`, g.nama);
    });
  };

  return (
    <ModalShell title={t.judul(info)} onClose={onClose} busy={false} className="pv-grade-modal" desc={t.desc}>
      <div className="pv-grade-list">
        {list.map((g, i) => {
          const val = edit[g.id] ?? g.nama;
          return (
            <div key={g.id} className={`pv-grade-row ${t.urut ? '' : 'tanpa-urut'}`}>
              {t.urut && (
                <div className="pv-grade-move">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={i === 0 || busy !== null} onClick={() => move(i, -1)} aria-label={`Naikkan ${g.nama}`}><ArrowUp size={14} /> Naik</button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={i === list.length - 1 || busy !== null} onClick={() => move(i, 1)} aria-label={`Turunkan ${g.nama}`}><ArrowDown size={14} /> Turun</button>
                </div>
              )}
              <input className="input" value={val} maxLength={40} aria-label={`Nama ${t.nama} ${g.nama}`}
                onChange={(e) => setEdit((p) => ({ ...p, [g.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') rename(g); }} />
              <small className="pv-grade-use">{g.dipakai ? `${fmtInt(g.dipakai)} crate (${fmtInt(g.stok)} di stok)` : 'belum dipakai'}</small>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === g.id || val.trim() === g.nama || !val.trim()} onClick={() => rename(g)}>
                {busy === g.id ? <Loader2 size={14} className="spin" /> : <Pencil size={14} />} Simpan nama
              </button>
              <button type="button" className="btn btn-sm u-del" disabled={busy === g.id || g.dipakai > 0 || list.length <= t.minimal} onClick={() => remove(g)}
                title={g.dipakai > 0 ? 'Masih dipakai crate' : list.length <= t.minimal ? `Minimal harus ada satu ${t.nama}` : `Hapus ${t.nama}`}>
                <Trash2 size={14} /> Hapus
              </button>
            </div>
          );
        })}
      </div>
      <form className="mg-kode-add pv-grade-add" onSubmit={add} noValidate>
        <input className="input" placeholder={`Nama ${t.nama} baru, mis. ${t.contoh}`} value={nama} maxLength={40} onChange={(e) => setNama(e.target.value)} aria-label={`Nama ${t.nama} baru`} />
        <button type="submit" className="btn btn-primary" disabled={busy === 'new' || !nama.trim()}>
          {busy === 'new' ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Tambah {t.nama}
        </button>
      </form>
      {err && <div className="alert alert-error" role="alert" style={{ marginTop: 10 }}><Tags size={15} /> {err}</div>}
    </ModalShell>
  );
}
