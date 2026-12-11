import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

// Kolom password dengan tombol lihat/sembunyikan dan peringatan Caps Lock.
export default function PasswordInput({ id, value, onChange, placeholder, autoComplete = 'current-password', autoFocus, invalid, icon = true, name }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const checkCaps = (e) => setCaps(!!e.getModifierState?.('CapsLock'));
  return (
    <div>
      <div className={`field-wrap ${invalid ? 'is-invalid' : ''}`}>
        {icon && <Lock size={16} className="field-icon" />}
        <input
          id={id}
          name={name}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          onKeyDown={checkCaps}
          onKeyUp={checkCaps}
          onBlur={() => setCaps(false)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-invalid={invalid || undefined}
          spellCheck={false}
        />
        <button
          type="button"
          className="field-btn"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}
          title={show ? 'Sembunyikan password' : 'Tampilkan password'}
          tabIndex={-1}
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {caps && <div className="field-hint warn">Caps Lock sedang aktif</div>}
    </div>
  );
}

// Kekuatan password sederhana: 0–4
export function passwordStrength(pw) {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s += 1;
  if (pw.length >= 12) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s += 1;
  else if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) s += 0.5;
  return Math.min(4, Math.floor(s));
}

const LABELS = ['Terlalu pendek', 'Lemah', 'Cukup', 'Kuat', 'Sangat kuat'];

export function StrengthMeter({ value }) {
  if (!value) return null;
  const s = value.length < 8 ? 0 : Math.max(1, passwordStrength(value));
  return (
    <div className={`strength s${s}`} aria-live="polite">
      <div className="strength-bars">
        {[1, 2, 3, 4].map((i) => <span key={i} className={i <= s ? 'on' : ''} />)}
      </div>
      <small>{LABELS[s]}</small>
    </div>
  );
}
