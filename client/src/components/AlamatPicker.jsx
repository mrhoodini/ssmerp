import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin, MapPinPlus, ChevronDown, X, Search, Loader2, Save, Check, AlertTriangle,
} from 'lucide-react';
import { toast } from '../lib/toast';
import {
  useAlamat, addAlamat, matchAlamat, findAlamat, normAlamat,
} from '../lib/logAlamat';

// Huruf yang cocok dengan kata kunci ditebalkan
function Hit({ nama, q }) {
  const k = normAlamat(q);
  if (!k) return nama;
  if (nama.startsWith(k)) return <><mark>{nama.slice(0, k.length)}</mark>{nama.slice(k.length)}</>;
  let done = false;
  return nama.split(' ').map((w, i) => {
    const hit = !done && w.startsWith(k);
    if (hit) done = true;
    return <span key={i}>{i > 0 ? ' ' : ''}{hit ? <><mark>{w.slice(0, k.length)}</mark>{w.slice(k.length)}</> : w}</span>;
  });
}

// ---------------------------------------------------------------------------
// Isian alamat: hanya bisa memilih dari daftar. Ketik sebagian ("banjar") -> muncul semua yang diawali itu,
// Enter = pilih yang disorot. Tidak ada di daftar -> tombol "Tambah alamat".
// ---------------------------------------------------------------------------
export default function AlamatPicker({ id, value, onChange, onAdd, invalid = false }) {
  const { list, err } = useAlamat();
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(0);
  const [hint, setHint] = useState('');
  const [up, setUp] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const uid = useId();
  const listId = `${uid}-list`;

  const options = useMemo(() => (typed ? matchAlamat(list, query) : list), [list, query, typed]);
  const open = focused;
  const exact = findAlamat(list, query);

  useEffect(() => { setHint(''); }, [value]);
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const pick = (nama) => {
    onChange(nama);
    setHint('');
    setFocused(false);
    setTyped(false);
    inputRef.current?.blur();
  };

  const onFocus = () => {
    setFocused(true);
    setTyped(false);
    setQuery(value || '');
    setHint('');
    // Kalau ruang di bawah sempit (mis. dekat bilah Simpan), daftar dibuka ke atas
    const r = inputRef.current?.getBoundingClientRect();
    if (r) setUp(window.innerHeight - r.bottom < 330 && r.top > window.innerHeight - r.bottom);
    const i = value ? list.findIndex((a) => a.nama === value) : 0;
    setActive(Math.max(i, 0));
    requestAnimationFrame(() => inputRef.current?.select());
  };

  const onBlur = () => {
    setFocused(false);
    setTyped(false);
    const q = normAlamat(query);
    if (!q) { if (value) onChange(''); return; }
    if (exact) { if (exact.nama !== value) onChange(exact.nama); return; }
    if (q !== normAlamat(value)) setHint(`"${q}" tidak ada di daftar. Pilih dari daftar atau klik "Tambah alamat".`);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[active]) pick(options[active].nama);
      else if (normAlamat(query)) onAdd?.(normAlamat(query));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setQuery(value || '');
      setTyped(false);
      inputRef.current?.blur();
    } else if (e.key === 'Tab' && typed && normAlamat(query) && options[active]) {
      onChange(options[active].nama);
    }
  };

  const shown = focused ? query : value || '';
  return (
    <div className={`al-pick ${open ? 'open' : ''} ${up ? 'up' : ''} ${invalid || hint ? 'bad' : ''}`}>
      <div className="al-field">
        <MapPin size={15} className="al-ico" aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          className="al-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Ketik untuk cari, mis. banjar"
          value={shown}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onChange={(e) => { setQuery(e.target.value.toUpperCase()); setTyped(true); setActive(0); setHint(''); }}
        />
        {value && !focused ? (
          <button type="button" className="al-clear" onClick={() => { onChange(''); inputRef.current?.focus(); }} aria-label="Kosongkan alamat" title="Kosongkan alamat"><X size={14} /></button>
        ) : (
          <ChevronDown size={15} className="al-caret" aria-hidden="true" />
        )}
      </div>

      {open && (
        <div className="al-pop" onMouseDown={(e) => e.preventDefault()}>
          {err && <div className="al-empty bad">{err}</div>}
          {!err && options.length > 0 && (
            <>
              <div className="al-pop-head">
                {typed && normAlamat(query) ? <>{options.length} alamat cocok · <kbd>Enter</kbd> pilih</> : <>{list.length} alamat terdaftar · ketik untuk mencari</>}
              </div>
              <ul ref={listRef} id={listId} role="listbox" className="al-list">
                {options.map((a, i) => (
                  <li
                    key={a.id}
                    id={`${listId}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={i === active}
                    className={`${i === active ? 'on' : ''} ${a.nama === value ? 'cur' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(a.nama)}
                  >
                    <span className="al-name">{typed ? <Hit nama={a.nama} q={query} /> : a.nama}</span>
                    {a.nama === value ? <Check size={14} className="al-check" /> : a.dipakai > 0 && <small>{a.dipakai.toLocaleString('id-ID')}×</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!err && options.length === 0 && (
            <div className="al-empty"><Search size={15} /> Tidak ada alamat yang diawali <b>"{normAlamat(query)}"</b>.</div>
          )}
          {onAdd && (
            <button type="button" className="al-add" onClick={() => onAdd(exact ? '' : normAlamat(typed ? query : ''))}>
              <MapPinPlus size={15} />
              {typed && normAlamat(query) && !exact ? <>Tambah alamat baru <b>"{normAlamat(query)}"</b></> : 'Tambah alamat baru'}
            </button>
          )}
        </div>
      )}
      {hint && !focused && <small className="al-hint"><AlertTriangle size={12} /> {hint}</small>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Daftar alamat + tambah alamat baru. Dibuka dari tombol "Tambah Alamat" atau dari isian alamat.
// Ditaruh di document.body supaya tampil di atas modal lain.
// ---------------------------------------------------------------------------
export function AlamatModal({ initial = '', onClose, onPicked = null }) {
  const { list } = useAlamat();
  const [nama, setNama] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [cari, setCari] = useState('');
  const n = normAlamat(nama);
  const same = findAlamat(list, n);
  const mirip = n.length >= 3 && !same ? matchAlamat(list, n.slice(0, 4)).slice(0, 6) : [];
  const shown = matchAlamat(list, cari);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const use = (x) => { if (onPicked) { onPicked(x); onClose(); } };

  const submit = async (e) => {
    e.preventDefault();
    if (n.length < 3) return setErr('Nama alamat minimal 3 huruf.');
    if (same) { if (onPicked) use(same.nama); else setErr(`Alamat ${same.nama} sudah ada di daftar.`); return undefined; }
    setSaving(true);
    setErr('');
    try {
      const r = await addAlamat(n);
      toast.success(r.baru ? 'Alamat ditambahkan' : 'Alamat sudah ada', r.nama);
      setNama('');
      if (onPicked) use(r.nama);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return createPortal(
    <div className="modal-backdrop al-backdrop" role="presentation" onMouseDown={() => !saving && onClose()}>
      <div className="modal-card al-modal" role="dialog" aria-modal="true" aria-label="Daftar alamat" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mg-modal-head">
          <div>
            <div className="modal-title">{onPicked ? 'Tambah Alamat' : 'Daftar Alamat Pemasok'}</div>
            <p className="modal-desc">Alamat di Input Stok Log hanya bisa dipilih dari daftar ini.</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={saving}><X size={14} /> Tutup</button>
        </div>

        <form className="al-new" onSubmit={submit}>
          <label htmlFor="al-new-input">Alamat baru</label>
          <div className="al-new-row">
            <input id="al-new-input" className="input" value={nama} maxLength={80} autoFocus placeholder="mis. BANJARNEGARA"
              onChange={(e) => { setErr(''); setNama(e.target.value.toUpperCase()); }} />
            <button type="submit" className="btn btn-primary" disabled={saving || n.length < 3 || (same && !onPicked)}>
              {saving ? <Loader2 size={15} className="spin" /> : same ? <Check size={15} /> : <Save size={15} />}
              {same ? (onPicked ? ' Pakai alamat ini' : ' Sudah ada') : ' Simpan alamat'}
            </button>
          </div>
          {same && <small className="al-note ok"><Check size={12} /> {same.nama} sudah ada di daftar.</small>}
          {mirip.length > 0 && (
            <div className="al-mirip">
              <small>Mungkin maksudnya:</small>
              {mirip.map((a) => (
                <button key={a.id} type="button" className="chip" onClick={() => (onPicked ? use(a.nama) : setNama(a.nama))}>{a.nama}</button>
              ))}
            </div>
          )}
          {err && <div className="alert alert-error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        </form>

        <div className="al-all">
          <div className="al-all-head">
            <b>{list.length} alamat terdaftar</b>
            <div className="field-wrap al-all-search">
              <Search size={14} className="field-icon" />
              <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari alamat" aria-label="Cari alamat" />
            </div>
          </div>
          <ul className="al-all-list">
            {shown.map((a) => (
              <li key={a.id}>
                {onPicked ? (
                  <button type="button" onClick={() => use(a.nama)}><span>{a.nama}</span><small>{a.dipakai ? `${a.dipakai.toLocaleString('id-ID')}× dipakai` : 'belum dipakai'}</small></button>
                ) : (
                  <div><span>{a.nama}</span><small>{a.dipakai ? `${a.dipakai.toLocaleString('id-ID')}× dipakai` : 'belum dipakai'}</small></div>
                )}
              </li>
            ))}
            {shown.length === 0 && <li className="al-all-none">Tidak ada yang cocok.</li>}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
