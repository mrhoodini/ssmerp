import { useEffect, useRef, useState } from 'react';

// Evaluasi ekspresi sederhana tanpa eval(): angka dengan "+" (tambah) dan, bila diizinkan lewat `ops`, "-" (kurang).
// Dihitung dari kiri ke kanan. Contoh: "100+200+160" -> 460, "500-40+10" -> 470 (ops "+-").
// Operator di ujung diabaikan ("100+" -> 100). Mengembalikan null bila bukan ekspresi yang valid.
export function evalCalc(raw, ops = '+') {
  const allowMinus = ops.includes('-');
  const src = String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/[−–]/g, '-')
    .replace(/,/g, '.')
    .replace(/[+\-.]+$/, '');
  const valid = allowMinus
    ? /^\d*\.?\d+(?:[+-]\d*\.?\d+)*$/.test(src)
    : /^\d*\.?\d+(?:\+\d*\.?\d+)*$/.test(src);
  if (!valid) return null;
  const parts = src.match(allowMinus ? /[+-]?\d*\.?\d+/g : /\+?\d*\.?\d+/g);
  let total = 0;
  parts.forEach((t) => { total += Number(t); });
  if (!Number.isFinite(total)) return null;
  return Math.round(total * 1e6) / 1e6;
}

const isExpr = (t) => /[+-]/.test(String(t).replace(/^-/, ''));

const btn = {
  minWidth: '34px',
  height: '30px',
  border: '1px solid var(--bd-strong, #9ca3af)',
  borderRadius: '6px',
  background: 'var(--surface, #fff)',
  fontSize: '16px',
  fontWeight: 700,
  cursor: 'pointer',
  lineHeight: 1,
};

// Input angka yang bisa diketik "100+200+160" atau "5x20" — hasilnya otomatis dijumlah (saat ketik & saat keluar kolom).
// `value` / `onValue` selalu berupa string angka biasa, jadi sisa aplikasi (simpan, hitung M³, draft) tidak berubah.
export default function CalcInput({ value, onValue, className, style, placeholder, ops = '+', 'aria-label': ariaLabel }) {
  const [text, setText] = useState(String(value ?? ''));
  const [focused, setFocused] = useState(false);
  const ref = useRef(null);

  // Selama tidak sedang diketik, tampilkan nilai dari luar (mis. data dimuat / draft dipulihkan)
  useEffect(() => {
    if (!focused) setText(String(value ?? ''));
  }, [value, focused]);

  const push = (t) => {
    setText(t);
    if (t.trim() === '') { onValue(''); return; }
    const r = evalCalc(t, ops);
    if (r !== null) onValue(String(r));
  };

  const append = (op) => {
    const t = text.replace(/[+-]+$/, '');
    if (t === '') return;
    push(`${t}${op}`);
    ref.current?.focus();
  };

  const result = isExpr(text) ? evalCalc(text, ops) : null;

  return (
    <div style={{ position: 'relative' }}>
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={text}
        className={className}
        style={style}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const r = evalCalc(text, ops);
          if (r !== null) { setText(String(r)); onValue(String(r)); }
          else if (text.trim() !== '') setText(String(value ?? ''));
        }}
        onChange={(e) => push(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      />
      {focused && (
        <div
          style={{
            position: 'absolute', left: 0, top: '100%', zIndex: 20, marginTop: '2px',
            display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 6px',
            background: 'var(--surface, #ffffff)', border: '1px solid var(--bd-strong, #d1d5db)', borderRadius: '8px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.12)', whiteSpace: 'nowrap',
          }}
        >
          <button type="button" style={btn} title="Tambah" onMouseDown={(e) => e.preventDefault()} onClick={() => append('+')}>+</button>
          {ops.includes('-') && (
            <button type="button" style={btn} title="Kurang" onMouseDown={(e) => e.preventDefault()} onClick={() => append('-')}>−</button>
          )}
          {result !== null && (
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--tx-brand, #178A43)' }}>= {result.toLocaleString('id-ID', { maximumFractionDigits: 6 })}</span>
          )}
        </div>
      )}
    </div>
  );
}
