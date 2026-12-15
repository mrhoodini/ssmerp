import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Save, Loader2, X, Trash2, Truck, AlertTriangle, Search, RotateCcw, MapPinPlus, CalendarDays, ChevronsDownUp, TreePine,
} from 'lucide-react';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { confirmDialog } from '../lib/confirm';
import { fmtTanggal } from '../lib/gudang';
import DateQuick from './DateQuick';
import { ModalShell } from './PlyVeneerModals';
import { saveNewDraft, clearNewDraft, useRegisterUnsaved, fmtDraftTime, guardClose } from '../lib/unsavedGuard';
import {
  fmtPcs, fmtVol, fmtRp, normNoInduk, splitNos, nextNoInduk, draftKeyLog, BANDS, hitungBands, rincianToBands, bandsToRincian, fixBands,
} from '../lib/stokLog';
import { PANJANG_DEFAULT } from '../lib/logJenis';
import LogEntry from './LogRincian';
import { AlamatModal } from './AlamatPicker';
import JenisKayuPicker from './JenisKayuPicker';

function dupMessage(dup) {
  const lines = [];
  if (dup?.inForm?.length) lines.push(`Dobel di isian ini: ${dup.inForm.join(', ')}.`);
  if (dup?.inDb?.length) {
    const nos = [...new Set(dup.inDb.map((d) => d.no))];
    lines.push(`Sudah pernah dicatat: ${nos.slice(0, 12).join(', ')}${nos.length > 12 ? '…' : ''}.`);
  }
  return `${lines.join(' ')} Tetap simpan?`;
}

// ---------------------------------------------------------------------------
// Tambah masuk: satu kartu = satu No Induk, sama seperti satu baris SSM Rekap Volume
// (Tgl, No Induk, Jenis kayu, Panjang, No Pol, Supplier, Alamat, lalu Btg / Qty / Price / Total per diameter)
// ---------------------------------------------------------------------------
let seq = 0;
const newRow = (base = {}) => ({
  key: (seq += 1), tgl: '', no_induk: '', jenis_kayu: '', panjang: PANJANG_DEFAULT, no_pol: '', supplier: '', alamat: '', grouping: '', keterangan: '',
  bayar_tgl: '', bayar_total: '', ...base, bands: fixBands(base.bands), // nama diameter lama (draft) -> 20 - 24
});
const rowBody = (r) => ({
  tgl: r.tgl, no_induk: r.no_induk, jenis_kayu: r.jenis_kayu, panjang: String(r.panjang ?? '').replace(',', '.'), no_pol: r.no_pol, supplier: r.supplier, alamat: r.alamat, grouping: r.grouping,
  keterangan: r.keterangan, bayar_tgl: r.bayar_tgl, bayar_total: r.bayar_total, rincian: bandsToRincian(r.bands),
});

export function AddMasukModal({ meta, userId, onClose, onSaved }) {
  const draftKey = draftKeyLog(userId);
  const [draftRows] = useState(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null');
      return Array.isArray(d?.rows) && d.rows.some((r) => r.no_induk) ? d : null;
    } catch {
      return null;
    }
  });
  const [restored, setRestored] = useState(draftRows ? draftRows.savedTs || true : false);
  const [rows, setRows] = useState(() => (draftRows ? draftRows.rows.map((r) => newRow(r)) : [newRow({ tgl: meta.today })]));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState({ msg: '', row: -1 });
  const [known, setKnown] = useState({});
  // Kartu yang sedang terbuka (yang lain diringkas supaya isian panjang tetap mudah dibaca)
  const [openKeys, setOpenKeys] = useState(() => new Set([rows[rows.length - 1].key]));
  const [alamatReq, setAlamatReq] = useState(null); // { initial, apply }
  const listRef = useRef(null);
  const toggleOpen = (key) => setOpenKeys((p) => { const n = new Set(p); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const focusCard = (key) => {
    setOpenKeys((p) => new Set([...p, key]));
    setTimeout(() => listRef.current?.querySelector(`[data-key="${key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  // Kartu dihitung terisi kalau ada isian selain No Induk otomatis (+1) dan harga yang disalin
  const used = (r) => Object.values(r.bands).some((x) => x.btg || x.qty)
    || [r.no_pol, r.jenis_kayu, r.supplier, r.alamat, r.keterangan, r.bayar_total].some((x) => String(x || '').trim())
    || (normNoInduk(r.no_induk) && normNoInduk(r.no_induk) !== r.autoNo);
  const dirty = rows.some(used);
  useRegisterUnsaved(dirty);

  useEffect(() => {
    const t = setTimeout(() => {
      if (dirty) saveNewDraft(draftKey, { form: { nos: rows.map((r) => r.no_induk).join('') }, rows: rows.map(({ key, ...r }) => r) });
      else clearNewDraft(draftKey);
    }, 400);
    return () => clearTimeout(t);
  }, [rows, dirty, draftKey]);

  const nosKey = [...new Set(rows.map((r) => normNoInduk(r.no_induk)).filter(Boolean))].join(',');
  useEffect(() => {
    if (!nosKey) { setKnown({}); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      apiJson(`/api/log/cek?nos=${encodeURIComponent(nosKey)}`)
        .then((d) => {
          if (!alive) return;
          const m = {};
          d.rows.forEach((x) => { const k = normNoInduk(x.no_induk); m[k] = [...(m[k] || []), x]; });
          setKnown(m);
        })
        .catch(() => {});
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [nosKey]);

  const counts = useMemo(() => {
    const c = {};
    rows.forEach((r) => { const k = normNoInduk(r.no_induk); if (k) c[k] = (c[k] || 0) + 1; });
    return c;
  }, [rows]);

  const setRow = (i, v) => { setErr({ msg: '', row: -1 }); setRows((p) => p.map((r, idx) => (idx === i ? { ...v, key: r.key } : r))); };
  // No Induk baru meniru tanggal dan harga (Price) yang terakhir, No Induk +1. Kartu sebelumnya diringkas.
  const addRow = () => {
    const last = rows[rows.length - 1] || {};
    const bands = {};
    Object.entries(last.bands || {}).forEach(([b, x]) => { if (x.price) bands[b] = { price: x.price }; });
    const no = nextNoInduk(last.no_induk);
    const r = newRow({ tgl: last.tgl || meta.today, no_induk: no, autoNo: no, bands, panjang: last.panjang || PANJANG_DEFAULT });
    setRows((p) => [...p, r]);
    setOpenKeys(new Set([r.key]));
    setTimeout(() => {
      const el = listRef.current?.querySelector(`[data-key="${r.key}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.querySelector('input[id$="-no"]')?.focus({ preventScroll: true });
    }, 60);
  };
  const setAllDates = (d) => setRows((p) => p.map((r) => ({ ...r, tgl: d })));
  const removeRow = async (i) => {
    const r = rows[i];
    if (used(r)) {
      const ok = await confirmDialog({ title: 'Hapus kartu ini?', message: `Isian No Induk ${r.no_induk || 'ini'} dihapus dari daftar (belum tersimpan).`, confirmText: 'Hapus', danger: true });
      if (!ok) return;
    }
    if (rows.length === 1) { const n = newRow({ tgl: meta.today }); setRows([n]); setOpenKeys(new Set([n.key])); return; }
    setRows((p) => p.filter((_, idx) => idx !== i));
  };

  const discard = async () => {
    const ok = await confirmDialog({ title: 'Buang isian?', message: 'Semua No Induk yang belum disimpan akan dihapus.', confirmText: 'Buang isian', danger: true });
    if (!ok) return;
    clearNewDraft(draftKey);
    const n = newRow({ tgl: meta.today });
    setRows([n]);
    setOpenKeys(new Set([n.key]));
    setRestored(false);
  };

  const filled = rows.filter(used);
  const sum = filled.reduce((a, r) => { const h = hitungBands(r.bands); return { btg: a.btg + h.btg, qty: a.qty + h.qty, net: a.net + h.net }; }, { btg: 0, qty: 0, net: 0 });
  const allDate = rows.every((r) => r.tgl === rows[0].tgl) ? rows[0].tgl : '';

  const check = () => {
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (!used(r)) continue;
      const bad = (msg) => ({ msg: `No Induk ke-${i + 1}: ${msg}`, row: i });
      if (!normNoInduk(r.no_induk)) return bad('No Induk wajib diisi.');
      if (!r.tgl) return bad('tanggal wajib diisi.');
      if (r.tgl > meta.today) return bad('tanggal tidak boleh setelah hari ini.');
      if (!r.jenis_kayu) return bad('jenis kayu belum dipilih.');
      if (!(Number(String(r.panjang).replace(',', '.')) > 0)) return bad('panjang log (cm) wajib diisi, mis. 260.');
      const h = hitungBands(r.bands);
      if (!(h.btg > 0) || !(h.qty > 0)) return bad('isi Btg dan Qty minimal satu diameter.');
      for (const b of BANDS) {
        const p = h.per[b];
        if ((p.btg > 0) !== (p.qty > 0)) return bad(`diameter ${b}: Btg dan Qty harus diisi dua-duanya.`);
      }
    }
    return null;
  };

  const submit = async (confirmDuplicate = false) => {
    const problem = check();
    if (problem) { setErr(problem); focusCard(rows[problem.row].key); return; }
    if (!filled.length) { setErr({ msg: 'Belum ada No Induk yang diisi.', row: -1 }); return; }
    setSaving(true);
    try {
      const d = await apiJson('/api/log/masuk', { method: 'POST', body: { confirmDuplicate, rows: filled.map(rowBody) } });
      clearNewDraft(draftKey);
      toast.success('Tersimpan', d.message);
      onSaved();
    } catch (e) {
      if (e.status === 409 && e.data?.duplicate && !confirmDuplicate) {
        setSaving(false);
        const ok = await confirmDialog({ title: 'No Induk dobel', message: dupMessage(e.data.duplicate), confirmText: 'Tetap simpan' });
        if (ok) await submit(true);
        return;
      }
      setErr({ msg: e.message, row: -1 });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Tambah Masuk Log" onClose={onClose} busy={saving} className="pv-add-modal lg-add-modal">
      <p className="modal-desc">
        Satu kartu = satu No Induk, sama seperti satu baris di SSM Rekap Volume. Isi Price atau Total per diameter, yang satunya
        terhitung otomatis; PPh 22 dan Net Payment juga otomatis. Isian tersimpan otomatis di browser ini sampai disimpan.
      </p>
      {restored && (
        <div className="draft-restored-banner pv-restored">
          <RotateCcw size={15} /> <span>Isian yang belum disimpan{fmtDraftTime(restored)} dipulihkan. Periksa dulu sebelum disimpan.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={discard}><Trash2 size={14} /> Buang isian</button>
        </div>
      )}

      <div className="lg-toolbar">
        <div className="lg-toolbar-date">
          <label htmlFor="lg-all-date"><CalendarDays size={15} /> Tanggal masuk semua No Induk</label>
          <div className="lg-toolbar-date-row">
            <input id="lg-all-date" type="date" className="input" max={meta.today} value={allDate} onChange={(e) => setAllDates(e.target.value)} />
            <DateQuick value={allDate} onPick={setAllDates} />
          </div>
        </div>
        <div className="lg-toolbar-actions">
          {rows.length > 1 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenKeys(new Set())}><ChevronsDownUp size={14} /> Ringkas semua</button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAlamatReq({ initial: '', apply: null })}><MapPinPlus size={14} /> Tambah Alamat</button>
        </div>
      </div>

      <div className="lg-entries" ref={listRef}>
        {rows.map((r, i) => {
          const k = normNoInduk(r.no_induk);
          const old = k ? known[k] : null;
          const warn = k && counts[k] > 1 ? 'No Induk ini dobel di isian ini.' : old ? `No Induk ini sudah pernah dicatat (${old.map((x) => fmtTanggal(x.tgl)).join(', ')}).` : '';
          return (
            <div key={r.key} data-key={r.key} className="lg-entry-slot">
              <LogEntry
                v={r}
                onChange={(v) => setRow(i, v)}
                today={meta.today}
                index={i}
                warn={warn}
                error={err.row === i}
                autoFocus={i === 0 && !restored}
                open={openKeys.has(r.key)}
                onToggle={rows.length > 1 ? () => toggleOpen(r.key) : null}
                onRemove={rows.length > 1 || used(r) ? () => removeRow(i) : null}
                onAddAlamat={(initial, apply) => setAlamatReq({ initial, apply })}
                harga={meta.harga}
              />
            </div>
          );
        })}
        <button type="button" className="lg-add-card" onClick={addRow}>
          <span className="lg-add-card-ico"><Plus size={18} /></span>
          <span><b>Tambah No Induk berikutnya</b><small>Tanggal, panjang, dan harga ikut No Induk terakhir · No Induk otomatis +1</small></span>
        </button>
      </div>

      <div className="lg-foot">
        {err.msg && <div className="alert alert-error" role="alert">{err.msg}</div>}
        <div className="lg-foot-row">
          <div className="lg-foot-sum">
            <span><b>{fmtPcs(filled.length)}</b> No Induk</span>
            <span><b>{fmtPcs(sum.btg)}</b> btg</span>
            <span><b>{fmtVol(sum.qty)}</b> m³</span>
            <span>Net <b>Rp {fmtRp(sum.net)}</b></span>
          </div>
          <div className="lg-foot-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Tutup</button>
            <button type="button" className="btn btn-primary" onClick={() => submit(false)} disabled={saving || !filled.length}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {filled.length > 0 ? `${filled.length} No Induk` : ''}
            </button>
          </div>
        </div>
      </div>
      {alamatReq && <AlamatModal initial={alamatReq.initial} onPicked={alamatReq.apply} onClose={() => setAlamatReq(null)} />}
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Edit per tanggal: semua No Induk satu tanggal dalam satu layar. Yang dikirim hanya kolom yang diubah, jadi mengisi
// jenis kayu / memperbaiki tanggal tidak menyentuh pcs, volume, dan harga. Semua tersimpan sekaligus atau tidak sama sekali.
// ---------------------------------------------------------------------------
const rowToForm = (row) => newRow({
  tgl: row.tgl, no_induk: row.no_induk || '', jenis_kayu: row.jenis_kayu || '', panjang: String(row.panjang || PANJANG_DEFAULT),
  no_pol: row.no_pol || '', supplier: row.supplier || '', alamat: row.alamat || '', grouping: row.grouping || '', keterangan: row.keterangan || '',
  bayar_tgl: row.bayar_tgl || '', bayar_total: row.bayar_total ? String(row.bayar_total) : '', bands: rincianToBands(row.rincian),
});
// Kolom yang berbeda dari data tersimpan: { kolom: nilai } (kosong = tidak ada perubahan)
function bedaLog(awal, v) {
  const x = rowBody(awal);
  const y = rowBody(v);
  return Object.fromEntries(Object.keys(y).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])).map((k) => [k, y[k]]));
}

export function EditHariLogModal({ meta, hari, onClose, onSaved }) {
  const [items, setItems] = useState(null); // [{ row, awal, v }]
  const [openIds, setOpenIds] = useState(() => new Set());
  const [cari, setCari] = useState('');
  const [tglBaru, setTglBaru] = useState('');
  const [jenisBaru, setJenisBaru] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState({ msg: '', id: null });
  const [alamatReq, setAlamatReq] = useState(null);
  const listRef = useRef(null);

  useEffect(() => {
    let alive = true;
    apiJson(`/api/log/masuk?${hari.qs}`)
      .then((d) => {
        if (!alive) return;
        setItems(d.rows.map((row) => { const awal = rowToForm(row); return { row, awal, v: awal }; }));
        if (d.rows.length === 1) setOpenIds(new Set([d.rows[0].id])); // satu No Induk saja -> langsung lengkap
      })
      .catch((e) => { if (alive) setErr({ msg: e.message, id: null }); });
    return () => { alive = false; };
  }, [hari.qs]);

  const list = useMemo(() => items || [], [items]);
  const ubah = useMemo(() => new Map(list.map((x) => [x.row.id, bedaLog(x.awal, x.v)]).filter(([, d]) => Object.keys(d).length)), [list]);
  useRegisterUnsaved(ubah.size > 0);
  const close = () => guardClose(ubah.size > 0 && !saving, onClose);
  const clearErr = () => setErr((p) => (p.msg ? { msg: '', id: null } : p));
  // v boleh berupa fungsi (v lama -> v baru), dipakai isi sekaligus
  const setV = (ids, fn) => { clearErr(); setItems((p) => p.map((x) => (ids.has(x.row.id) ? { ...x, v: fn(x) } : x))); };
  const toggleOpen = (id) => setOpenIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const k = normNoInduk(cari);
  const tampil = k ? list.filter((x) => [x.row.no_induk, x.v.no_induk, x.v.supplier, x.v.no_pol].some((t) => normNoInduk(t).includes(k))) : list;
  const kosong = tampil.filter((x) => !x.v.jenis_kayu);
  const idsOf = (xs) => new Set(xs.map((x) => x.row.id));
  const isiJenis = (xs) => setV(idsOf(xs), (x) => ({ ...x.v, jenis_kayu: jenisBaru }));
  const sum = list.reduce((s, x) => {
    const h = hitungBands(x.v.bands);
    const lama = !x.row.rincian?.length && !h.btg && !h.qty; // data lama tanpa rincian: pakai pcs & volume tercatat
    return { btg: s.btg + (lama ? x.row.pcs : h.btg), qty: s.qty + (lama ? x.row.volume : h.qty), net: s.net + h.net };
  }, { btg: 0, qty: 0, net: 0 });

  const showErr = (msg, id = null) => {
    setErr({ msg, id });
    if (id === null) return;
    setCari('');
    setTimeout(() => listRef.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };
  const salah = ({ row, v }, d) => {
    if (!normNoInduk(v.no_induk) && row.no_induk) return 'No Induk wajib diisi.';
    if (!v.tgl) return 'tanggal masuk wajib diisi.';
    if (v.tgl > meta.today) return 'tanggal masuk tidak boleh setelah hari ini.';
    if (!v.jenis_kayu && row.jenis_kayu) return 'jenis kayu belum dipilih.';
    if (!(Number(String(v.panjang).replace(',', '.')) > 0)) return 'panjang log (cm) wajib diisi, mis. 260.';
    if (!d.rincian) return '';
    const h = hitungBands(v.bands);
    if (!(h.btg > 0) || !(h.qty > 0)) return 'isi Btg dan Qty minimal satu diameter.';
    const b = BANDS.find((x) => (h.per[x].btg > 0) !== (h.per[x].qty > 0));
    return b ? `diameter ${b}: Btg dan Qty harus diisi dua-duanya.` : '';
  };

  const submit = async (confirmDuplicate = false) => {
    const kirim = list.filter((x) => ubah.has(x.row.id));
    for (const x of kirim) {
      const d = ubah.get(x.row.id);
      const msg = salah(x, d);
      if (msg) {
        if (d.rincian) setOpenIds((p) => new Set([...p, x.row.id]));
        showErr(`No Induk ${x.row.no_induk || '-'}: ${msg}`, x.row.id);
        return;
      }
    }
    setSaving(true);
    try {
      const rows = kirim.map((x) => ({ id: x.row.id, seen: x.row.updated_at || null, ...ubah.get(x.row.id) }));
      const d = await apiJson('/api/log/masuk-hari', { method: 'PUT', body: { confirmDuplicate, rows } });
      toast.success('Tersimpan', d.message);
      onSaved();
    } catch (ex) {
      if (ex.status === 409 && ex.data?.duplicate && !confirmDuplicate) {
        setSaving(false);
        const ok = await confirmDialog({ title: 'No Induk dobel', message: dupMessage(ex.data.duplicate), confirmText: 'Tetap simpan' });
        if (ok) await submit(true);
        return;
      }
      showErr(ex.message, ex.data?.id ?? null);
    } finally {
      setSaving(false);
    }
  };

  const catatan = ({ row }) => {
    const out = row.keluar_pcs + row.jual_pcs;
    if (!row.rincian?.length) return `Belum punya rincian diameter (tercatat ${fmtPcs(row.pcs)} pcs, ${fmtVol(row.volume)} m³). Isi dari SSM Rekap Volume, atau biarkan kosong.`;
    return out > 0 ? `Sudah keluar / dijual ${fmtPcs(out)} pcs. Total Btg dan Qty tidak boleh di bawah jumlah itu.` : '';
  };

  return (
    <ModalShell title={`Edit log ${hari.perKeluar ? 'yang keluar / jual' : 'masuk'} — ${hari.tanggal ? fmtTanggal(hari.tanggal) : 'tanpa tanggal'}`} onClose={close} busy={saving} className="pv-add-modal lg-add-modal">
      {hari.disaring && <p className="pv-inline-alert"><AlertTriangle size={15} /> Hanya No Induk yang cocok dengan filter di halaman yang tampil. Hapus filter untuk mengedit semua No Induk tanggal ini.</p>}
      {!items && !err.msg && <div className="u-skel">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 70 }} />)}</div>}
      {items && (
        <>
          <div className="dg-bulk">
            {list.length > 10 && (
              <div className="form-field">
                <label htmlFor="lh-cari">Cari di tanggal ini</label>
                <input id="lh-cari" className="input" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="No Induk / supplier / no pol" />
              </div>
            )}
            <div className="form-field">
              <label htmlFor="lh-jenis">Jenis kayu sama? Isi sekaligus</label>
              <div className="dg-bulk-row">
                <JenisKayuPicker id="lh-jenis" ringkas value={jenisBaru} onChange={setJenisBaru} />
                {kosong.length > 0 && kosong.length < tampil.length && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => isiJenis(kosong)} disabled={!jenisBaru}><TreePine size={14} /> Isi {kosong.length} yang kosong</button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => isiJenis(tampil)} disabled={!jenisBaru || !tampil.length}><TreePine size={14} /> {kosong.length === tampil.length ? 'Isi' : 'Ganti'} semua {tampil.length}</button>
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="lh-tgl">Tgl masuk salah semua? Ganti sekaligus</label>
              <div className="dg-bulk-row">
                <input id="lh-tgl" type="date" className="input" max={meta.today} value={tglBaru} onChange={(e) => setTglBaru(e.target.value)} />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setV(idsOf(tampil), (x) => ({ ...x.v, tgl: tglBaru }))} disabled={!tglBaru || tglBaru > meta.today || !tampil.length}>
                  <CalendarDays size={14} /> Ganti {tampil.length} No Induk
                </button>
              </div>
            </div>
          </div>
          <div className="lg-entries" ref={listRef}>
            {tampil.map((x, i) => {
              const { id } = x.row;
              return (
                <div key={id} data-id={id} className="lg-entry-slot">
                  <LogEntry harian index={i} v={x.v} today={meta.today} harga={meta.harga} jenisWajib={Boolean(x.row.jenis_kayu)} error={err.id === id}
                    onChange={(v) => setV(new Set([id]), () => v)} open={openIds.has(id)} onToggle={() => toggleOpen(id)} warn={openIds.has(id) ? catatan(x) : ''}
                    diubah={ubah.has(id)} onUndo={() => setV(new Set([id]), () => x.awal)} onAddAlamat={(initial, apply) => setAlamatReq({ initial, apply })} />
                </div>
              );
            })}
            {tampil.length === 0 && <p className="u-muted" style={{ textAlign: 'center', padding: 18 }}>Tidak ada No Induk yang cocok.</p>}
          </div>
        </>
      )}
      <div className="lg-foot">
        {err.msg && <div className="alert alert-error" role="alert">{err.msg}</div>}
        <div className="lg-foot-row">
          <div className="lg-foot-sum">
            <span><b>{fmtPcs(list.length)}</b> No Induk</span>
            <span><b>{fmtPcs(sum.btg)}</b> btg</span>
            <span><b>{fmtVol(sum.qty)}</b> m³</span>
            <span>Net <b>Rp {fmtRp(sum.net)}</b></span>
            {ubah.size > 0 && <em className="dg-changed">{fmtPcs(ubah.size)} diubah</em>}
          </div>
          <div className="lg-foot-actions">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}><X size={16} /> Tutup</button>
            <button type="button" className="btn btn-primary" onClick={() => submit(false)} disabled={saving || !ubah.size}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan {ubah.size > 0 ? `${ubah.size} perubahan` : 'perubahan'}
            </button>
          </div>
        </div>
      </div>
      {alamatReq && <AlamatModal initial={alamatReq.initial} onPicked={alamatReq.apply} onClose={() => setAlamatReq(null)} />}
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Keluar / Jual / Keluar & Jual
//   Keluar saja / Jual saja  -> semua sisa pcs No Induk itu otomatis diambil
//   Keluar & Jual            -> role mengisi pcs Keluar dan pcs Jual (jumlahnya harus sama dengan sisa)
// ---------------------------------------------------------------------------
const MODES = [
  ['keluar', 'Keluar saja', 'Semua pcs No Induk ini dikeluarkan (dipakai).'],
  ['jual', 'Jual saja', 'Semua pcs No Induk ini dijual.'],
  ['both', 'Keluar & Jual', 'Sebagian dikeluarkan, sebagian dijual — isi pcs masing-masing.'],
];

export function PindahModal({ today, initialRows = [], onClose, onDone }) {
  const [mode, setMode] = useState('keluar');
  const [tanggal, setTanggal] = useState(today);
  const [items, setItems] = useState(() => initialRows.map((r) => ({ row: r, kp: '', jp: '' })));
  const [find, setFind] = useState('');
  const [finding, setFinding] = useState(false);
  const [notes, setNotes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useRegisterUnsaved(items.length > 0 && !saving);

  const addByNumber = async () => {
    const nos = splitNos(find);
    if (!nos.length) return;
    setFinding(true);
    setErr('');
    try {
      const d = await apiJson(`/api/log/cek?nos=${encodeURIComponent(nos.join(','))}`);
      const out = [];
      const have = new Set(items.map((x) => x.row.id));
      const add = [];
      nos.forEach((no) => {
        const hit = d.rows.filter((x) => normNoInduk(x.no_induk) === no);
        if (!hit.length) { out.push({ bad: true, text: `${no}: tidak ditemukan` }); return; }
        const open = hit.filter((x) => x.sisa_pcs > 0.005 || x.sisa_vol > 0.0005);
        if (!open.length) { out.push({ bad: true, text: `${no}: sudah keluar` }); return; }
        if (open.length > 1) out.push({ text: `${no}: ada ${open.length} baris, semuanya ditambahkan` });
        open.forEach((x) => { if (!have.has(x.id)) { add.push({ row: x, kp: '', jp: '' }); have.add(x.id); } });
      });
      setItems((p) => [...p, ...add]);
      setNotes(out);
      setFind('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setFinding(false);
    }
  };

  const setItem = (id, f, v) => { setErr(''); setItems((p) => p.map((x) => (x.row.id === id ? { ...x, [f]: v } : x))); };
  const setKeluar = (id, v) => setItems((p) => p.map((x) => {
    if (x.row.id !== id) return x;
    const kp = v.replace(/\D/g, '');
    const rest = Math.round((x.row.sisa_pcs - Number(kp || 0)) * 100) / 100;
    return { ...x, kp, jp: kp === '' ? '' : String(Math.max(rest, 0)) };
  }));
  const remove = (id) => setItems((p) => p.filter((x) => x.row.id !== id));

  const totalPcs = items.reduce((a, x) => a + x.row.sisa_pcs, 0);
  const totalVol = items.reduce((a, x) => a + x.row.sisa_vol, 0);

  const submit = async () => {
    if (!items.length) return setErr('Belum ada No Induk yang dipilih.');
    if (!tanggal) return setErr('Tanggal wajib diisi.');
    for (const x of items) {
      if (x.row.tgl > tanggal) return setErr(`Tanggal tidak boleh sebelum tanggal masuk No Induk ${x.row.no_induk} (${fmtTanggal(x.row.tgl)}).`);
      if (mode === 'both') {
        const kp = Number(x.kp); const jp = Number(x.jp);
        if (x.kp === '' || x.jp === '') return setErr(`No Induk ${x.row.no_induk}: isi pcs Keluar dan pcs Jual.`);
        if (Math.abs(kp + jp - x.row.sisa_pcs) > 0.005) return setErr(`No Induk ${x.row.no_induk}: Keluar (${fmtPcs(kp)}) + Jual (${fmtPcs(jp)}) harus sama dengan ${fmtPcs(x.row.sisa_pcs)} pcs.`);
      }
    }
    setSaving(true);
    try {
      const d = await apiJson('/api/log/pindah', {
        method: 'POST',
        body: { mode, tanggal, items: items.map((x) => ({ id: x.row.id, keluar_pcs: Number(x.kp), jual_pcs: Number(x.jp) })) },
      });
      toast.success('Tersimpan', d.message);
      onDone();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Keluar / Jual No Induk" desc="Pilih jenisnya dulu, lalu tanggal dan No Induk yang dikeluarkan atau dijual." onClose={onClose} busy={saving} className="pv-keluar-modal lg-pindah-modal">
      <div className="lg-modes" role="radiogroup" aria-label="Jenis pengeluaran">
        {MODES.map(([id, label, hint]) => (
          <label key={id} className={`lg-mode ${mode === id ? 'on' : ''}`}>
            <input type="radio" name="lg-mode" checked={mode === id} onChange={() => { setMode(id); setErr(''); }} />
            <b>{label}</b><small>{hint}</small>
          </label>
        ))}
      </div>
      <div className="pv-keluar-top">
        <div className="form-field">
          <label htmlFor="lg-p-tgl">Tanggal</label>
          <input id="lg-p-tgl" type="date" className="input" max={today} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          <DateQuick value={tanggal} onPick={setTanggal} />
        </div>
        <div className="form-field">
          <label htmlFor="lg-p-find">Tambah lewat No Induk</label>
          <div className="pv-find-row">
            <input id="lg-p-find" className="input" value={find} placeholder="Ketik / tempel No Induk, pisahkan spasi atau koma"
              onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addByNumber(); } }} />
            <button type="button" className="btn btn-secondary" onClick={addByNumber} disabled={finding || !find.trim()}>
              {finding ? <Loader2 size={15} className="spin" /> : <Search size={15} />} Cari &amp; tambahkan
            </button>
          </div>
        </div>
      </div>
      {notes.length > 0 && <ul className="pv-find-notes">{notes.map((n, i) => <li key={i} className={n.bad ? 'bad' : ''}>{n.text}</li>)}</ul>}

      <div className="pv-keluar-list">
        <table className="pv-add-table lg-pindah-table">
          <thead>
            <tr>
              <th>No Induk</th><th>Tgl Masuk</th><th className="num">Sisa Pcs</th><th className="num">Sisa m³</th>
              {mode === 'both' && <><th>Pcs Keluar</th><th>Pcs Jual</th></>}
              <th />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={mode === 'both' ? 7 : 5} className="u-muted" style={{ textAlign: 'center', padding: 18 }}>Belum ada No Induk. Pilih di tabel atau cari lewat nomor di atas.</td></tr>}
            {items.map((x) => (
              <tr key={x.row.id}>
                <td data-label="No Induk"><b>{x.row.no_induk || '-'}</b></td>
                <td data-label="Tgl Masuk">{fmtTanggal(x.row.tgl)}</td>
                <td data-label="Sisa Pcs" className="num">{fmtPcs(x.row.sisa_pcs)}</td>
                <td data-label="Sisa m³" className="num">{fmtVol(x.row.sisa_vol)}</td>
                {mode === 'both' && (
                  <>
                    <td data-label="Pcs Keluar"><input className="input" inputMode="numeric" value={x.kp} onChange={(e) => setKeluar(x.row.id, e.target.value)} aria-label={`Pcs keluar ${x.row.no_induk}`} /></td>
                    <td data-label="Pcs Jual"><input className="input" inputMode="numeric" value={x.jp} onChange={(e) => setItem(x.row.id, 'jp', e.target.value.replace(/\D/g, ''))} aria-label={`Pcs jual ${x.row.no_induk}`} /></td>
                  </>
                )}
                <td className="pv-row-del"><button type="button" className="btn btn-sm u-del" onClick={() => remove(x.row.id)}><Trash2 size={14} /> Hapus dari daftar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lg-foot">
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="lg-foot-row">
          <div className="lg-foot-sum">
            <span><b>{fmtPcs(items.length)}</b> No Induk</span>
            <span><b>{fmtPcs(totalPcs)}</b> pcs</span>
            <span><b>{fmtVol(totalVol)}</b> m³</span>
          </div>
          <div className="lg-foot-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Batal</button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || !items.length}>
              {saving ? <Loader2 size={16} className="spin" /> : <Truck size={16} />}
              {mode === 'keluar' ? ' Keluarkan' : mode === 'jual' ? ' Jual' : ' Simpan Keluar & Jual'} {items.length > 0 ? `${items.length} No Induk` : ''}
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Saldo awal (hanya Admin)
// ---------------------------------------------------------------------------
export function SaldoModal({ saldo, onClose, onSaved }) {
  const [v, setV] = useState({ tgl: saldo.tgl, pcs: String(saldo.pcs), volume: String(saldo.volume) });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const d = await apiJson('/api/log/saldo', { method: 'PUT', body: { tgl: v.tgl, pcs: v.pcs.replace(',', '.'), volume: v.volume.replace(',', '.') } });
      toast.success('Tersimpan', d.message);
      onSaved();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <ModalShell title="Saldo Awal Stock Log" desc="Stok log di awal pencatatan. Semua stok di Laporan dihitung dari angka ini." onClose={onClose} busy={saving} wide={false}>
      <form onSubmit={submit}>
        <div className="mg-form-grid">
          <div className="form-field mg-wide"><label htmlFor="sa-tgl">Berlaku mulai tanggal</label>
            <input id="sa-tgl" type="date" className="input" value={v.tgl} onChange={(e) => { setErr(''); setV({ ...v, tgl: e.target.value }); }} /></div>
          <div className="form-field"><label htmlFor="sa-pcs">Pcs</label>
            <input id="sa-pcs" className="input" inputMode="decimal" value={v.pcs} onChange={(e) => { setErr(''); setV({ ...v, pcs: e.target.value.replace(/[^\d.,]/g, '') }); }} /></div>
          <div className="form-field"><label htmlFor="sa-vol">Volume (m³)</label>
            <input id="sa-vol" className="input" inputMode="decimal" value={v.volume} onChange={(e) => { setErr(''); setV({ ...v, volume: e.target.value.replace(/[^\d.,]/g, '') }); }} /></div>
        </div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}><X size={16} /> Batal</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Simpan</button>
        </div>
      </form>
    </ModalShell>
  );
}
