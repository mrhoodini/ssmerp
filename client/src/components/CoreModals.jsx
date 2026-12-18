import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Save, Loader2, X, Trash2, Truck, AlertTriangle, Search, Pencil, Info, RotateCcw, Undo2, Lock, CalendarDays, ChevronDown,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { fmtTanggal } from '../lib/gudang';
import { saveNewDraft, clearNewDraft, useRegisterUnsaved, fmtDraftTime, guardClose } from '../lib/unsavedGuard';
import { fmtInt, fmtM3, fmtTebal } from '../lib/plyVeneer';
import {
  CORE_INFO, GRADE_JADI, ukuranTeks, kubikasiCore, normNoCore, nextNoCore, splitNosCore, pilihSupplier, namaUnik, masalahKode, kodeBerikut, draftCore,
} from '../lib/veneerCore';
import DateQuick from './DateQuick';
import { ModalShell, dupMessage } from './PlyVeneerModals';

const fmtWaktu = (v) => {
  const d = new Date(v);
  return !v || Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};
const KOLOM_SUPPLIER = ['kode', 'nama', 'ukuran']; // saling mengisi (lihat pilihSupplier)

// Yang salah di satu baris isian; '' = sudah benar. Aturan sama dengan parseRow di server.
function salahBaris(r, jenis, today, suppliers) {
  if (!normNoCore(r.no_crate)) return 'nomor crate wajib diisi.';
  if (!r.tgl_masuk) return 'tanggal masuk wajib diisi.';
  if (r.tgl_masuk > today) return 'tanggal masuk tidak boleh setelah hari ini.';
  const kode = masalahKode(suppliers, r);
  if (kode) return r.ukuran ? `${kode}. Tambahkan dulu di Kelola Supplier.` : `${kode} (4 x 4 atau 4 x 8).`;
  if (!r.kode && jenis !== 'jadi') return 'supplier belum dipilih (isi kode atau nama supplier).';
  if (jenis === 'jadi' && !r.grade) return 'grade belum dipilih.';
  if (!(Number(String(r.tebal).replace(',', '.')) > 0)) return 'tebal (mm) wajib diisi.';
  if (!(Number(r.isi) > 0)) return `isi ${jenis === 'jadi' ? '' : 'aktual '}(pcs) wajib diisi.`;
  if (r.tgl_keluar && r.tgl_keluar < r.tgl_masuk) return 'tanggal keluar tidak boleh sebelum tanggal masuk.';
  return '';
}
const angka = (v) => v.replace(/\D/g, '');
const desimal = (v) => v.replace(/[^\d.,]/g, '');

// Pilihan kode & nama supplier: memilih salah satu langsung mengisi yang lain
function PilihKode({ value, suppliers, onChange, label, wajib, disabled }) {
  return (
    <select className="input" value={value} disabled={disabled} onChange={(e) => onChange('kode', e.target.value)} aria-label={label}>
      <option value="">{wajib ? '— kode —' : '— tidak ada —'}</option>
      {suppliers.map((s) => <option key={s.id} value={s.kode}>{s.kode}</option>)}
    </select>
  );
}
function PilihNama({ value, names, onChange, label, wajib, disabled }) {
  return (
    <select className="input" value={value} disabled={disabled} onChange={(e) => onChange('nama', e.target.value)} aria-label={label}>
      <option value="">{wajib ? '— nama supplier —' : '— tanpa supplier —'}</option>
      {names.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

// Kolom yang sama di Tambah Crate, Stok Awal, dan Edit per tanggal (setelah kolom nomor crate & tanggal masuk)
const KolomIsi = memo(function KolomIsi({ r, no, jenis, suppliers, names, disabled = false, listId, onSet }) {
  const jadi = jenis === 'jadi';
  const masalah = masalahKode(suppliers, r);
  const m3 = kubikasiCore(r.tebal, r.isi, r.ukuran);
  return (
    <>
      <td data-label="Kode Supplier"><PilihKode value={r.kode} suppliers={suppliers} onChange={onSet} label={`Kode supplier baris ${no}`} wajib={!jadi} disabled={disabled} /></td>
      <td data-label="Nama Supplier">
        <PilihNama value={r.nama} names={names} onChange={onSet} label={`Nama supplier baris ${no}`} wajib={!jadi} disabled={disabled} />
        {masalah && <small className="pv-warn"><AlertTriangle size={12} /> {masalah}</small>}
      </td>
      {jadi ? (
        <td data-label="Grade">
          <select className="input" value={r.grade} disabled={disabled} onChange={(e) => onSet('grade', e.target.value)} aria-label={`Grade baris ${no}`}>
            <option value="">— pilih —</option>
            {GRADE_JADI.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </td>
      ) : (
        <td data-label="Ukuran">
          <select className="input" value={r.ukuran} disabled={disabled} onChange={(e) => onSet('ukuran', e.target.value)} aria-label={`Ukuran baris ${no}`}>
            <option value="">— pilih —</option>
            {CORE_INFO[jenis].ukuran.map((u) => <option key={u} value={u}>{ukuranTeks(u)}</option>)}
          </select>
        </td>
      )}
      <td data-label="Tebal (mm)">
        <input className="input" inputMode="decimal" list={listId} value={r.tebal} maxLength={6} disabled={disabled} onChange={(e) => onSet('tebal', desimal(e.target.value))} placeholder="mm" aria-label={`Tebal baris ${no}`} />
      </td>
      {!jadi && (
        <td data-label="Isi Invoice (pcs)">
          <input className="input" inputMode="numeric" value={r.isi_invoice} maxLength={7} disabled={disabled} onChange={(e) => onSet('isi_invoice', angka(e.target.value))} placeholder="opsional" aria-label={`Isi invoice baris ${no}`} />
        </td>
      )}
      <td data-label={jadi ? 'Isi (pcs)' : 'Isi Aktual (pcs)'}>
        <input className="input" inputMode="numeric" value={r.isi} maxLength={7} disabled={disabled} onChange={(e) => onSet('isi', angka(e.target.value))} aria-label={`Isi ${jadi ? '' : 'aktual '}baris ${no}`} />
      </td>
      <td data-label="Kubikasi (m³)" className="num pv-m3">{m3 ? fmtM3(m3) : '-'}</td>
      <td data-label="Keterangan">
        <input className="input" value={r.keterangan} maxLength={200} disabled={disabled} onChange={(e) => onSet('keterangan', e.target.value)} placeholder="opsional" aria-label={`Keterangan baris ${no}`} />
      </td>
    </>
  );
});
const JudulKolom = ({ jadi }) => (
  <>
    <th>#</th><th>Nomor Crate</th><th>Tgl Masuk</th><th>Kode Supplier</th><th>Nama Supplier</th><th>{jadi ? 'Grade' : 'Ukuran'}</th><th>Tebal (mm)</th>
    {!jadi && <th>Isi Invoice</th>}<th>{jadi ? 'Isi (pcs)' : 'Isi Aktual'}</th><th className="num">Kubikasi (m³)</th><th>Keterangan</th>
  </>
);

// ---------------------------------------------------------------------------
// Tambah crate (banyak baris sekaligus, seperti sheet "AGING STOK").
// awal = tombol "Stok Awal": isian yang sama, tapi saat disimpan SEMUA crate jenis ini di database dihapus & diganti.
// ---------------------------------------------------------------------------
let rowSeq = 0;
const ISIAN = ['no_crate', 'tebal', 'isi_invoice', 'isi', 'grade', 'keterangan']; // tanggal & supplier saja belum dianggap terisi
const rowFilled = (r) => ISIAN.some((k) => String(r[k] || '').trim());
const newRow = (base = {}) => ({
  key: (rowSeq += 1),
  no_crate: '', tgl_masuk: '', kode: '', nama: '', ukuran: '', tebal: '', grade: '', isi_invoice: '', isi: '', keterangan: '',
  ...base,
});

const AddRow = memo(function AddRow({ no, r, salah, inStok, dupForm, jenis, suppliers, names, today, onSet, onRemove }) {
  const set = useCallback((f, v) => onSet(r.key, f, v), [onSet, r.key]);
  return (
    <tr className={salah ? 'pv-row-err' : ''} data-key={r.key}>
      <td className="pv-idx">{no}</td>
      <td data-label="Nomor Crate">
        <input className="input" value={r.no_crate} maxLength={40} autoFocus={no === 1}
          onChange={(e) => set('no_crate', e.target.value.toUpperCase())} placeholder={`mis. ${CORE_INFO[jenis].contoh}`} aria-label={`Nomor crate baris ${no}`} />
        {(inStok || dupForm) && (
          <small className="pv-warn"><AlertTriangle size={12} />
            {dupForm ? 'Dobel di isian ini' : `Sudah ada di stok (${inStok.map((x) => fmtTanggal(x.tgl_masuk)).join(', ')})`}
          </small>
        )}
      </td>
      <td data-label="Tgl Masuk">
        <input type="date" className="input" max={today} value={r.tgl_masuk} onChange={(e) => set('tgl_masuk', e.target.value)} aria-label={`Tanggal masuk baris ${no}`} />
      </td>
      <KolomIsi r={r} no={no} jenis={jenis} suppliers={suppliers} names={names} listId={`vc-tebal-${jenis}`} onSet={set} />
      <td className="pv-row-del">
        <button type="button" className="btn btn-sm u-del" onClick={() => onRemove(r.key)} aria-label={`Hapus baris ${no}`}><Trash2 size={14} /> Hapus</button>
      </td>
    </tr>
  );
});

export function AddCoreModal({ jenis, meta, userId, awal = false, onClose, onSaved }) {
  const info = CORE_INFO[jenis];
  const jadi = jenis === 'jadi';
  const draftKey = draftCore(jenis, userId, awal);
  const { suppliers } = meta;
  const names = useMemo(() => namaUnik(suppliers), [suppliers]);
  const kosong = useMemo(() => ({ tgl_masuk: awal ? '' : meta.today, ukuran: jadi ? '4X8' : '' }), [awal, jadi, meta.today]); // stok awal: tanggal tiap crate berbeda, diisi sendiri
  // Isian yang belum disimpan dari sesi sebelumnya (dibaca sekali saat dibuka). Supplier yang sudah dihapus / diganti kodenya dikosongkan.
  const [draft] = useState(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null');
      return Array.isArray(d?.rows) && d.rows.some(rowFilled) ? d : null;
    } catch {
      return null; // draft rusak -> mulai baru
    }
  });
  const [restored, setRestored] = useState(draft ? draft.savedTs || true : false);
  const [rows, setRows] = useState(() => (draft
    ? draft.rows.map((r) => newRow({ ...r, ...(r.kode ? { ...pilihSupplier(suppliers, r, 'kode', r.kode) } : {}) }))
    : [newRow(kosong)]));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState({ msg: '', row: -1 });
  const [stokMatch, setStokMatch] = useState({}); // NO -> [crate di stok]
  const wrapRef = useRef(null);

  const filled = rows.filter(rowFilled);
  const dirty = filled.length > 0;
  useRegisterUnsaved(dirty);

  // Simpan otomatis ke browser (tidak hilang kalau ditutup / pindah halaman / refresh) sampai disimpan atau dibuang
  useEffect(() => {
    const t = setTimeout(() => {
      if (dirty) saveNewDraft(draftKey, { form: { isi: filled.map((r) => ISIAN.map((k) => r[k]).join('|')).join(';') }, rows: rows.map(({ key, ...r }) => r) });
      else clearNewDraft(draftKey);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, dirty, draftKey]);

  // Cek nomor crate yang sudah ada di stok (sambil mengetik). Stok Awal: data lama akan dihapus, jadi tidak perlu.
  const nosKey = awal ? '' : [...new Set(rows.map((r) => normNoCore(r.no_crate)).filter(Boolean))].join(';');
  useEffect(() => {
    if (!nosKey) { setStokMatch({}); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      apiJson(`/api/veneer-core/${jenis}/cek?nos=${encodeURIComponent(`${nosKey};`)}`)
        .then((d) => {
          if (!alive) return;
          const m = {};
          d.rows.filter((x) => x.status === 'Stok').forEach((x) => { const k = normNoCore(x.no_crate); m[k] = [...(m[k] || []), x]; });
          setStokMatch(m);
        })
        .catch(() => {});
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [nosKey, jenis]);

  const counts = useMemo(() => {
    const c = {};
    rows.forEach((r) => { const k = normNoCore(r.no_crate); if (k) c[k] = (c[k] || 0) + 1; });
    return c;
  }, [rows]);

  const isi = useCallback((r, f, v) => ({ ...r, ...(KOLOM_SUPPLIER.includes(f) ? pilihSupplier(suppliers, r, f, v) : { [f]: v }) }), [suppliers]);
  const setField = useCallback((key, f, v) => {
    setErr({ msg: '', row: -1 });
    setRows((prev) => prev.map((r) => (r.key === key ? isi(r, f, v) : r)));
  }, [isi]);

  const addRows = (n) => setRows((prev) => {
    const out = [...prev];
    for (let k = 0; k < n; k += 1) {
      const last = out[out.length - 1];
      out.push(newRow({ no_crate: awal ? '' : nextNoCore(last.no_crate), tgl_masuk: last.tgl_masuk || kosong.tgl_masuk, kode: last.kode, nama: last.nama, ukuran: last.ukuran }));
    }
    return out;
  });
  const removeRow = useCallback((key) => setRows((prev) => (prev.length === 1 ? [newRow(kosong)] : prev.filter((r) => r.key !== key))), [kosong]);

  // Isi satu kolom untuk semua baris. Kalau barisnya sudah berbeda-beda, tanya dulu supaya isian tidak tertimpa.
  const setAll = async (f, v) => {
    const kunci = f === 'tgl_masuk' ? 'tgl_masuk' : 'kode';
    const nama = f === 'tgl_masuk' ? 'tanggal masuk' : 'supplier';
    if (new Set(filled.map((r) => r[kunci]).filter(Boolean)).size > 1) {
      const ok = await confirmDialog({ title: `Ganti ${nama} semua baris?`, message: `Baris yang sudah diisi punya ${nama} yang berbeda-beda. Semuanya akan diganti menjadi sama.`, confirmText: 'Ya, ganti semua', danger: true });
      if (!ok) return;
    }
    setErr({ msg: '', row: -1 });
    setRows((prev) => prev.map((r) => isi(r, f, v)));
  };
  const sama = (f) => (rows.every((r) => r[f] === rows[0][f]) ? rows[0][f] : '');

  const discard = async () => {
    const ok = await confirmDialog({ title: 'Buang isian?', message: 'Semua baris yang belum disimpan akan dihapus.', confirmText: 'Buang isian', danger: true });
    if (!ok) return;
    clearNewDraft(draftKey);
    setRows([newRow(kosong)]);
    setRestored(false);
  };

  const totalPcs = filled.reduce((a, r) => a + (Number(r.isi) || 0), 0);
  const totalM3 = filled.reduce((a, r) => a + kubikasiCore(r.tebal, r.isi, r.ukuran), 0);

  // Baris yang salah digeser ke layar (Stok Awal bisa ratusan baris)
  const showErr = (e) => {
    setErr(e);
    if (e.row >= 0) wrapRef.current?.querySelector(`[data-key="${rows[e.row].key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // hapus (Stok Awal) = jumlah crate lama yang disetujui user untuk dihapus; server menolak kalau jumlahnya sudah berubah
  const submit = async (confirmDuplicate = false, hapus = undefined) => {
    setSaving(true);
    try {
      const body = { hapus, confirmDuplicate, rows: filled.map(({ key, nama, ukuran, ...r }) => ({ ...r, tebal: String(r.tebal).replace(',', '.') })) };
      const d = await apiJson(`/api/veneer-core/${jenis}/${awal ? 'stok-awal' : 'crates'}`, { method: 'POST', body });
      clearNewDraft(draftKey);
      toast.success('Tersimpan', d.message);
      onSaved();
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
      c = (await apiJson(`/api/veneer-core/${jenis}/meta`)).counts;
    } catch (e) {
      setErr({ msg: e.message, row: -1 });
      return;
    } finally {
      setSaving(false);
    }
    const lama = c.stok + c.out;
    const ok = await confirmDialog({
      title: `Ganti semua data ${info.label}?`,
      message: `${lama ? `SEMUA ${fmtInt(lama)} crate ${info.label} yang ada sekarang (${fmtInt(c.stok)} di gudang, ${fmtInt(c.out)} sudah keluar) akan DIHAPUS dan tidak bisa dikembalikan. Gantinya: ` : 'Yang disimpan sebagai Stok Awal: '}${fmtInt(filled.length)} crate di isian ini.`,
      confirmText: lama ? 'Ya, hapus & ganti semua' : 'Simpan Stok Awal',
      danger: lama > 0,
    });
    if (ok) await submit(false, lama);
  };

  const simpan = async () => {
    for (let i = 0; i < rows.length; i += 1) {
      const msg = rowFilled(rows[i]) && salahBaris(rows[i], jenis, meta.today, suppliers);
      if (msg) { showErr({ msg: `Baris ${i + 1}: ${msg}`, row: i }); return; }
    }
    if (!filled.length) { setErr({ msg: 'Belum ada baris yang diisi.', row: -1 }); return; }
    if (awal) await simpanAwal();
    else await submit(false);
  };

  return (
    <ModalShell title={`${awal ? 'Stok Awal' : 'Tambah crate'} ${info.label}`} onClose={onClose} busy={saving} className="pv-add-modal vc-modal">
      {awal && (
        <div className="alert alert-error pv-awal-note">
          <AlertTriangle size={18} />
          <span>Isi <b>semua crate {info.label} yang ada di gudang</b> di sini. Saat disimpan, <b>semua data crate {info.label} yang lama dihapus</b> (termasuk yang sudah keluar) dan diganti dengan isian ini.</span>
        </div>
      )}
      <p className="modal-desc">
        Satu baris = satu crate (pallet). Pilih <b>kode</b> atau <b>nama supplier</b>, yang satunya terisi sendiri.{' '}
        {jadi ? 'Core Jadi selalu 4 x 8; supplier boleh dikosongkan.' : <>Stok dan kubikasi dihitung dari <b>isi aktual</b>.</>}{' '}
        Yang sudah diketik tersimpan sendiri di browser ini sampai disimpan.
      </p>
      {restored && (
        <div className="draft-restored-banner pv-restored">
          <RotateCcw size={15} /> <span>Isian yang belum disimpan{fmtDraftTime(restored)} dipulihkan. Periksa dulu sebelum disimpan.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={discard}><Trash2 size={14} /> Buang isian</button>
        </div>
      )}
      <div className="pv-add-top">
        <div className="form-field">
          <label htmlFor="vc-all-date">Tgl masuk untuk semua baris</label>
          <input id="vc-all-date" type="date" className="input" max={meta.today} value={sama('tgl_masuk')} onChange={(e) => setAll('tgl_masuk', e.target.value)} />
          <DateQuick value={sama('tgl_masuk')} onPick={(v) => setAll('tgl_masuk', v)} />
        </div>
        <div className="form-field vc-all-sup">
          <label>Supplier untuk semua baris</label>
          <div className="vc-all-row">
            <PilihKode value={sama('kode')} suppliers={suppliers} onChange={setAll} label="Kode supplier untuk semua baris" wajib={!jadi} />
            <PilihNama value={sama('nama')} names={names} onChange={setAll} label="Nama supplier untuk semua baris" wajib={!jadi} />
            {!jadi && (
              <select className="input" value={sama('ukuran')} onChange={(e) => setAll('ukuran', e.target.value)} aria-label="Ukuran untuk semua baris">
                <option value="">— ukuran —</option>
                {info.ukuran.map((u) => <option key={u} value={u}>{ukuranTeks(u)}</option>)}
              </select>
            )}
          </div>
        </div>
      </div>

      <datalist id={`vc-tebal-${jenis}`}>{meta.tebalList.map((t) => <option key={t} value={t} />)}</datalist>
      <div className="pv-add-wrap" ref={wrapRef}>
        <table className={`pv-add-table vc-table ${jadi ? 'jadi' : ''}`}>
          <thead><tr><JudulKolom jadi={jadi} /><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const k = normNoCore(r.no_crate);
              return (
                <AddRow key={r.key} no={i + 1} r={r} salah={err.row === i} inStok={k ? stokMatch[k] : undefined} dupForm={Boolean(k) && counts[k] > 1}
                  jenis={jenis} suppliers={suppliers} names={names} today={meta.today} onSet={setField} onRemove={removeRow} />
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pv-add-more">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addRows(1)}><Plus size={14} /> Tambah baris</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addRows(awal ? 10 : 5)}><Plus size={14} /> Tambah {awal ? 10 : 5} baris</button>
        <small className="u-muted">
          Baris baru: {awal ? '' : 'nomor crate +1, '}tanggal &amp; supplier mengikuti baris di atasnya. Yang lain diketik sendiri.{awal && ' Baris yang kosong tidak ikut disimpan.'}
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
  no_crate: r.no_crate, tgl_masuk: r.tgl_masuk, kode: r.kode || '', nama: r.nama || '', ukuran: r.ukuran, tebal: String(r.tebal), grade: r.grade || '',
  isi_invoice: r.isi_invoice === null ? '' : String(r.isi_invoice), isi: String(r.isi), tgl_keluar: r.tgl_keluar || '', keterangan: r.keterangan || '',
});
const EDIT_AWAL = 100; // baris yang langsung tampil; sisanya lewat tombol supaya mengetik tetap ringan

const EditRow = memo(function EditRow({ no, row, ubah, salah, boleh, jenis, suppliers, names, today, adaKeluar, onSet, onUndo }) {
  const v = useMemo(() => ({ ...formOf(row), ...ubah }), [row, ubah]);
  const set = useCallback((f, nilai) => onSet(row, f, nilai), [onSet, row]);
  return (
    <tr className={salah ? 'pv-row-err' : ubah ? 'gd-dirty' : ''} data-id={row.id}
      title={`Diinput ${row.created_by_name || '-'} · ${fmtWaktu(row.created_at)}${row.updated_at ? ` — diubah ${row.updated_by_name || '-'} · ${fmtWaktu(row.updated_at)}` : ''}`}>
      <td className="pv-idx">{no}</td>
      <td data-label="Nomor Crate"><input className="input" value={v.no_crate} maxLength={40} disabled={!boleh} onChange={(e) => set('no_crate', e.target.value.toUpperCase())} aria-label={`Nomor crate baris ${no}`} /></td>
      <td data-label="Tgl Masuk"><input type="date" className="input" max={today} value={v.tgl_masuk} disabled={!boleh} onChange={(e) => set('tgl_masuk', e.target.value)} aria-label={`Tanggal masuk baris ${no}`} /></td>
      <KolomIsi r={v} no={no} jenis={jenis} suppliers={suppliers} names={names} disabled={!boleh} listId="vc-tebal-edit" onSet={set} />
      {adaKeluar && (
        <td data-label="Tgl Keluar" className="pv-col-keluar">
          {row.tgl_keluar ? <input type="date" className="input" max={today} min={v.tgl_masuk || undefined} value={v.tgl_keluar} disabled={!boleh} onChange={(e) => set('tgl_keluar', e.target.value)} aria-label={`Tanggal keluar baris ${no}`} /> : <span className="u-muted pv-di-stok">di gudang</span>}
        </td>
      )}
      <td className="pv-row-del">
        {ubah && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUndo(row.id)} title="Kembalikan baris ini seperti semula"><Undo2 size={14} /> Urungkan</button>}
        {!boleh && <small className="u-muted pv-di-stok" title="Crate yang sudah keluar hanya bisa diubah oleh Manager / Owner / Admin"><Lock size={12} /> Terkunci</small>}
      </td>
    </tr>
  );
});

export function EditCoreModal({ jenis, meta, hari, onClose, onSaved }) {
  const info = CORE_INFO[jenis];
  const pm = meta.permissions;
  const { suppliers } = meta;
  const names = useMemo(() => namaUnik(suppliers), [suppliers]);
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
    apiJson(`/api/veneer-core/${jenis}/crates?${hari.qs}`)
      .then((d) => { if (alive) setRows(d.rows); })
      .catch((e) => { if (alive) setErr({ msg: e.message, id: null }); });
    return () => { alive = false; };
  }, [jenis, hari.qs]);

  const jumlahUbah = Object.keys(edits).length;
  useRegisterUnsaved(jumlahUbah > 0);
  const close = () => guardClose(jumlahUbah > 0 && !saving, onClose);
  const boleh = (r) => (r.status === 'Out' ? pm.canEditOut : pm.canEdit);

  // Nilai yang sama dengan data tersimpan dibuang, jadi mengetik balik = tidak dihitung sebagai perubahan
  const gabung = useCallback((prev, row, f, val) => {
    const asli = formOf(row);
    const kini = { ...asli, ...prev[row.id] };
    const baru = { ...kini, ...(KOLOM_SUPPLIER.includes(f) ? pilihSupplier(suppliers, kini, f, val) : { [f]: val }) };
    const beda = Object.fromEntries(Object.entries(baru).filter(([k, v]) => (k === 'tebal' ? v.replace(',', '.') : v) !== asli[k]));
    const next = { ...prev };
    if (Object.keys(beda).length) next[row.id] = beda; else delete next[row.id];
    return next;
  }, [suppliers]);
  const setField = useCallback((row, f, val) => { setErr({ msg: '', id: null }); setEdits((p) => gabung(p, row, f, val)); }, [gabung]);
  const undo = useCallback((id) => { setErr({ msg: '', id: null }); setEdits((p) => { const n = { ...p }; delete n[id]; return n; }); }, []);

  const list = rows || [];
  const k = cari.trim().toUpperCase();
  const cocok = k ? list.filter((r) => [r.no_crate, edits[r.id]?.no_crate, r.nama, r.keterangan].some((x) => String(x || '').toUpperCase().includes(k))) : list;
  const tampil = semua ? cocok : cocok.slice(0, EDIT_AWAL);
  const bisa = cocok.filter(boleh);
  const adaKeluar = list.some((r) => r.tgl_keluar);
  const total = list.reduce((a, r) => { const v = { ...formOf(r), ...edits[r.id] }; return { pcs: a.pcs + (Number(v.isi) || 0), m3: a.m3 + kubikasiCore(v.tebal, v.isi, v.ukuran) }; }, { pcs: 0, m3: 0 });

  // Satu tanggal salah semua (mis. kertas kemarin diinput dengan tanggal hari ini): ganti sekaligus
  const terapkanTgl = () => {
    setErr({ msg: '', id: null });
    setEdits((p) => bisa.reduce((a, r) => gabung(a, r, hari.perKeluar ? 'tgl_keluar' : 'tgl_masuk', tglBaru), p));
  };

  const showErr = (msg, id = null) => {
    setErr({ msg, id });
    if (id === null) return;
    setCari('');
    setSemua(true);
    setTimeout(() => wrapRef.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };

  const submit = async (confirmDuplicate = false) => {
    const kirim = [];
    for (const r of list.filter((x) => edits[x.id])) {
      const { nama, ukuran, ...v } = { ...formOf(r), ...edits[r.id] };
      const msg = salahBaris({ ...v, nama, ukuran }, jenis, meta.today, suppliers);
      if (msg) { showErr(`Crate ${r.no_crate}: ${msg}`, r.id); return; }
      kirim.push({ id: r.id, seen: r.updated_at || null, ...v, tebal: v.tebal.replace(',', '.') });
    }
    setSaving(true);
    try {
      const d = await apiJson(`/api/veneer-core/${jenis}/crates-hari`, { method: 'PUT', body: { confirmDuplicate, rows: kirim } });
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
    <ModalShell title={`Edit crate ${info.label} — ${hari.perKeluar ? 'keluar ' : ''}${fmtTanggal(hari.tanggal)}`} onClose={close} busy={saving} className="pv-add-modal vc-modal pv-hari-modal">
      {hari.disaring && <p className="pv-inline-alert"><Info size={15} /> Hanya crate yang cocok dengan filter di halaman yang tampil. Hapus filter untuk mengedit semua crate tanggal ini.</p>}
      {!rows && !err.msg && <div className="u-skel">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 40 }} />)}</div>}
      {rows && (
        <>
          <div className="dg-bulk">
            {list.length > 10 && (
              <div className="form-field">
                <label htmlFor="ve-cari">Cari di tanggal ini</label>
                <input id="ve-cari" className="input" value={cari} onChange={(e) => { setCari(e.target.value); setSemua(false); }} placeholder="Nomor crate / supplier / keterangan" />
              </div>
            )}
            {bisa.length > 0 && (
              <div className="form-field">
                <label htmlFor="ve-tgl-semua">{hari.perKeluar ? 'Tgl keluar' : 'Tgl masuk'} salah semua? Ganti sekaligus</label>
                <div className="dg-bulk-row">
                  <input id="ve-tgl-semua" type="date" className="input" max={meta.today} value={tglBaru} onChange={(e) => setTglBaru(e.target.value)} />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={terapkanTgl} disabled={!tglBaru || tglBaru > meta.today}><CalendarDays size={14} /> Ganti {fmtInt(bisa.length)} crate</button>
                </div>
              </div>
            )}
          </div>
          <datalist id="vc-tebal-edit">{meta.tebalList.map((t) => <option key={t} value={t} />)}</datalist>
          <div className="pv-add-wrap" ref={wrapRef}>
            <table className={`pv-add-table pv-hari-table vc-table ${jenis === 'jadi' ? 'jadi' : ''}`}>
              <thead><tr><JudulKolom jadi={jenis === 'jadi'} />{adaKeluar && <th>Tgl Keluar</th>}<th /></tr></thead>
              <tbody>
                {tampil.map((r, i) => (
                  <EditRow key={r.id} no={i + 1} row={r} ubah={edits[r.id]} salah={err.id === r.id} boleh={boleh(r)} jenis={jenis} suppliers={suppliers} names={names} today={meta.today}
                    adaKeluar={adaKeluar} onSet={setField} onUndo={undo} />
                ))}
                {tampil.length === 0 && <tr><td colSpan={13} className="u-muted" style={{ textAlign: 'center', padding: 18 }}>Tidak ada crate yang cocok.</td></tr>}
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
        <span><b>{fmtInt(list.length)}</b> crate · <b>{fmtInt(total.pcs)}</b> pcs · <b>{fmtM3(total.m3)}</b> m³{jumlahUbah > 0 && <em className="dg-changed">{fmtInt(jumlahUbah)} diubah</em>}</span>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}><X size={16} /> Tutup</button>
          <button type="button" className="btn btn-primary" onClick={() => submit(false)} disabled={saving || !jumlahUbah}>
            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {jumlahUbah > 0 ? `${fmtInt(jumlahUbah)} perubahan` : 'perubahan'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Keluarkan crate (dipakai produksi): pilih crate / ketik nomornya, isi tanggal keluar, konfirmasi
// ---------------------------------------------------------------------------
export function KeluarCoreModal({ jenis, today, initialRows = [], onClose, onDone }) {
  const info = CORE_INFO[jenis];
  const [tanggal, setTanggal] = useState(today);
  const [list, setList] = useState(initialRows);
  const [nosText, setNosText] = useState('');
  const [finding, setFinding] = useState(false);
  const [notes, setNotes] = useState([]); // pesan hasil cari nomor
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useRegisterUnsaved(list.length > 0);

  const find = async (e) => {
    e.preventDefault();
    const nos = splitNosCore(nosText);
    if (!nos.length) return;
    setFinding(true);
    setErr('');
    try {
      const d = await apiJson(`/api/veneer-core/${jenis}/cek?nos=${encodeURIComponent(`${nos.join(';')};`)}`);
      const have = new Set(list.map((r) => r.id));
      const add = [];
      const msg = [];
      nos.forEach((no) => {
        const all = d.rows.filter((r) => normNoCore(r.no_crate) === no);
        const stok = all.filter((r) => r.status === 'Stok');
        if (!all.length) msg.push({ no, text: `tidak ditemukan di ${info.label}`, bad: true });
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

  const early = list.filter((r) => tanggal && r.tgl_masuk > tanggal);
  const pcs = list.reduce((a, r) => a + r.isi, 0);
  const m3 = list.reduce((a, r) => a + r.kubikasi, 0);

  const submit = async () => {
    if (!tanggal) return setErr('Tanggal keluar wajib diisi.');
    if (early.length) return setErr(`Tanggal keluar lebih awal dari tanggal masuk crate ${early.map((r) => r.no_crate).join(', ')}.`);
    setErr('');
    const ok = await confirmDialog({
      title: `Keluarkan ${fmtInt(list.length)} crate?`,
      message: `${list.slice(0, 10).map((r) => r.no_crate).join(', ')}${list.length > 10 ? '…' : ''} · ${fmtInt(pcs)} pcs · ${fmtM3(m3)} m³ dicatat keluar (sudah dipakai) tanggal ${fmtTanggal(tanggal)}.`,
      confirmText: 'Ya, keluarkan',
    });
    if (!ok) return undefined;
    setSaving(true);
    try {
      const d = await apiJson(`/api/veneer-core/${jenis}/keluar`, { method: 'POST', body: { ids: list.map((r) => r.id), tanggal } });
      toast.success('Tersimpan', d.message);
      onDone();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <ModalShell title={`Keluarkan crate ${info.label}`} onClose={onClose} busy={saving} className="pv-keluar-modal"
      desc="Crate yang sudah dipakai diberi tanggal keluar dan statusnya menjadi Out (tidak dihitung sebagai stok lagi).">
      <div className="pv-keluar-top">
        <div className="form-field">
          <label htmlFor="vk-tgl">Tanggal keluar</label>
          <input id="vk-tgl" type="date" className="input" max={today} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          <DateQuick value={tanggal} onPick={setTanggal} />
        </div>
        <form className="form-field pv-find" onSubmit={find}>
          <label htmlFor="vk-nos">Tambah lewat nomor crate</label>
          <div className="pv-find-row">
            <input id="vk-nos" className="input" value={nosText} onChange={(e) => setNosText(e.target.value)} placeholder={`mis. ${info.contoh}, pisahkan dengan koma`} />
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
            <thead><tr><th>Nomor Crate</th><th>Tgl Masuk</th><th>Supplier</th>{jenis === 'jadi' && <th>Grade</th>}<th>Ukuran</th><th className="num">Tebal</th><th className="num">Isi (pcs)</th><th className="num">m³</th><th className="u-act-col">Aksi</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className={early.includes(r) ? 'pv-row-err' : ''}>
                  <td data-label="Nomor Crate"><b>{r.no_crate}</b></td>
                  <td data-label="Tgl Masuk">{fmtTanggal(r.tgl_masuk)}</td>
                  <td data-label="Supplier">{r.nama || '-'}</td>
                  {jenis === 'jadi' && <td data-label="Grade">{r.grade}</td>}
                  <td data-label="Ukuran">{ukuranTeks(r.ukuran)}</td>
                  <td data-label="Tebal" className="num">{fmtTebal(r.tebal)}</td>
                  <td data-label="Isi (pcs)" className="num">{fmtInt(r.isi)}</td>
                  <td data-label="m³" className="num">{fmtM3(r.kubikasi)}</td>
                  <td data-label="Aksi" className="u-act-col">
                    <button type="button" className="btn btn-sm u-del" onClick={() => setList((p) => p.filter((x) => x.id !== r.id))}><X size={14} /> Hapus dari daftar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {err && <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
      <div className="pv-add-foot">
        <span><b>{fmtInt(list.length)}</b> crate · <b>{fmtInt(pcs)}</b> pcs · <b>{fmtM3(m3)}</b> m³</span>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Batal</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || !list.length}>
            {saving ? <Loader2 size={16} className="spin" /> : <Truck size={16} />} Keluarkan {list.length || ''} crate
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Kelola Supplier (sheet "Setup"): tambah supplier + kodenya, ganti kode / nama, hapus (kalau belum dipakai).
// ---------------------------------------------------------------------------
export function SupplierModal({ jenis, suppliers, onClose, onChanged }) {
  const info = CORE_INFO[jenis];
  const url = `/api/veneer-core/${jenis}/suppliers`;
  const [edit, setEdit] = useState({}); // id -> { kode, nama }
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const [ukuran, setUkuran] = useState(info.ukuran[0]);
  const [nama, setNama] = useState('');
  const [kodeSendiri, setKodeSendiri] = useState(null); // null = pakai nomor berikutnya
  const kode = kodeSendiri ?? kodeBerikut(suppliers, jenis, ukuran);

  const run = async (id, fn) => {
    setBusy(id);
    setErr('');
    try {
      const d = await fn();
      if (d) { toast.success('Tersimpan', d.message); await onChanged(); }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const add = (e) => {
    e.preventDefault();
    run('new', async () => {
      const d = await apiJson(url, { method: 'POST', body: { kode, nama, ukuran } });
      setNama('');
      setKodeSendiri(null);
      return d;
    });
  };
  const simpan = (s) => run(s.id, async () => {
    const d = await apiJson(`${url}/${s.id}`, { method: 'PUT', body: { kode: s.kode, nama: s.nama, ...edit[s.id] } });
    setEdit((p) => { const x = { ...p }; delete x[s.id]; return x; });
    return d;
  });
  const hapus = (s) => run(s.id, async () => {
    const ok = await confirmDialog({ title: 'Hapus supplier?', message: `${s.kode} ${s.nama} dihapus dari daftar supplier ${info.label}.`, confirmText: 'Hapus', danger: true });
    return ok ? apiJson(`${url}/${s.id}`, { method: 'DELETE' }) : null;
  });

  return (
    <ModalShell title={`Supplier ${info.label}`} onClose={onClose} busy={false} className="pv-grade-modal vc-sup-modal"
      desc="Daftar ini yang muncul di pilihan kode & nama supplier. Satu kode = satu supplier untuk satu ukuran. Supplier yang sudah dipakai crate tidak bisa dihapus, tapi kode dan namanya bisa diganti.">
      <form className="vc-sup-add" onSubmit={add} noValidate>
        {info.ukuran.length > 1 && (
          <div className="form-field">
            <label htmlFor="vs-ukuran">Ukuran</label>
            <select id="vs-ukuran" className="input" value={ukuran} onChange={(e) => { setUkuran(e.target.value); setKodeSendiri(null); }}>
              {info.ukuran.map((u) => <option key={u} value={u}>{ukuranTeks(u)}</option>)}
            </select>
          </div>
        )}
        <div className="form-field">
          <label htmlFor="vs-kode">Kode supplier</label>
          <input id="vs-kode" className="input" value={kode} maxLength={20} onChange={(e) => { setErr(''); setKodeSendiri(e.target.value.toUpperCase().replace(/\s/g, '')); }} />
        </div>
        <div className="form-field vc-sup-nama">
          <label htmlFor="vs-nama">Nama supplier baru</label>
          <input id="vs-nama" className="input" value={nama} maxLength={80} placeholder="mis. MAKMUR SANTOSA, UD" onChange={(e) => { setErr(''); setNama(e.target.value.toUpperCase()); }} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy === 'new' || !nama.trim() || !kode}>
          {busy === 'new' ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Tambah supplier
        </button>
      </form>
      {err && <div className="alert alert-error" role="alert" style={{ marginBottom: 10 }}>{err}</div>}
      <div className="pv-grade-list">
        {suppliers.map((s) => {
          const v = { kode: s.kode, nama: s.nama, ...edit[s.id] };
          const set = (f) => (e) => setEdit((p) => ({ ...p, [s.id]: { ...v, [f]: e.target.value.toUpperCase() } }));
          const berubah = v.kode.trim() !== s.kode || v.nama.trim() !== s.nama;
          return (
            <div key={s.id} className="pv-grade-row vc-sup-row">
              <input className="input" value={v.kode} maxLength={20} onChange={set('kode')} aria-label={`Kode ${s.nama}`} />
              <input className="input" value={v.nama} maxLength={80} onChange={set('nama')} aria-label={`Nama supplier ${s.kode}`} />
              <small className="pv-grade-use">{ukuranTeks(s.ukuran)} · {s.dipakai ? `${fmtInt(s.dipakai)} crate` : 'belum dipakai'}</small>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === s.id || !berubah || !v.kode.trim() || !v.nama.trim()} onClick={() => simpan(s)}>
                {busy === s.id ? <Loader2 size={14} className="spin" /> : <Pencil size={14} />} Simpan
              </button>
              <button type="button" className="btn btn-sm u-del" disabled={busy === s.id || s.dipakai > 0} onClick={() => hapus(s)} title={s.dipakai > 0 ? 'Masih dipakai crate' : 'Hapus supplier'}>
                <Trash2 size={14} /> Hapus
              </button>
            </div>
          );
        })}
        {suppliers.length === 0 && <p className="u-muted">Belum ada supplier.</p>}
      </div>
    </ModalShell>
  );
}
