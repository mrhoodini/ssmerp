import { useEffect, useRef, useState } from 'react';
import {
  Palette, Sun, Moon, MonitorSmartphone, Paintbrush, Pipette, Check, CheckCircle2, CloudOff, Loader2, RotateCcw, X,
} from 'lucide-react';
import { PALETTES, THEME_OPEN_EVENT, colorsOf, isDark, previewColors, resetTheme, setTheme, useTheme } from '../lib/theme';

const MODE_OPTIONS = [
  { id: 'light', label: 'Terang', icon: Sun },
  { id: 'dark', label: 'Gelap', icon: Moon },
  { id: 'auto', label: 'Otomatis', icon: MonitorSmartphone },
];

// Bagian yang bisa diwarnai sendiri + beberapa warna yang tinggal diketuk
const PARTS = [
  {
    key: 'accent', label: 'Warna utama', hint: 'Tombol, tautan, dan menu yang aktif',
    dots: ['#178a43', '#2563eb', '#0d857c', '#7c3aed', '#d6246e', '#c8282b', '#cf5208', '#eab308'],
  },
  {
    key: 'sidebar', label: 'Menu samping', hint: 'Latar menu di kiri (di HP: menu ☰)',
    dots: ['#0b2619', '#0f2444', '#0a2c2d', '#23143f', '#3a0f26', '#2c1c10', '#1c2430', '#ffffff'],
  },
  {
    key: 'bg', label: 'Latar halaman', hint: 'Nuansa warna di belakang kartu',
    dots: ['#f3f6f4', '#e8f0fd', '#e4f4f2', '#efe9fd', '#fde7f0', '#fdecdf', '#f7efdf', '#ffffff'],
  },
];

// Contoh kecil: menu samping, latar, kartu, dan tombol
function Mini({ palette, dark }) {
  const c = previewColors(palette, dark);
  return (
    <span className="th-mini" style={{ background: c.bg }} aria-hidden="true">
      <i className="th-mini-side" style={{ background: c.side }}><b style={{ background: c.accent }} /></i>
      <i className="th-mini-card" style={{ background: c.card, borderColor: c.line }}>
        <b style={{ background: c.text }} />
        <em style={{ background: c.accent }} />
      </i>
    </span>
  );
}

function SaveStatus({ status }) {
  if (status === 'saving') return <span className="th-status"><Loader2 size={15} className="spin" /> Menyimpan…</span>;
  if (status === 'local') {
    return (
      <span className="th-status warn">
        <CloudOff size={15} /> Tersimpan di perangkat ini dulu. Masuk ke akun saat server tersambung.
      </span>
    );
  }
  return <span className="th-status ok"><CheckCircle2 size={15} /> Tersimpan di akun Anda. HP dan PC ikut sama.</span>;
}

function Panel({ onClose }) {
  const { theme, status } = useTheme();
  const dark = isDark(theme);
  const current = colorsOf(theme);
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Warna pilihan: semua menu ikut warnanya. Hijau SSM: tiap menu punya warna sendiri (bawaan).
  const pickPalette = (id) => setTheme({ palette: id, satu: id !== 'ssm' });
  // Pertama kali: mulai dari warna yang sedang dipakai, jadi tinggal diubah sedikit-sedikit
  const pickCustom = () => {
    const custom = theme.custom || { accent: current.accent, sidebar: current.sidebar, bg: current.bg };
    setTheme({ palette: 'custom', custom, satu: theme.palette === 'custom' ? theme.satu : true });
  };
  const setColor = (key, value) => setTheme({ custom: { ...theme.custom, [key]: value } });
  const isCustom = theme.palette === 'custom';

  return (
    <div className="th-wrap" role="presentation" onMouseDown={onClose}>
      <div className="th-panel" role="dialog" aria-modal="true" aria-labelledby="th-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="th-head">
          <span className="th-head-ico"><Palette size={18} /></span>
          <div>
            <h3 id="th-title">Tema Tampilan</h3>
            <p>Ketuk pilihan, tampilan langsung berubah.</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}><X size={14} /> Tutup</button>
        </div>

        <div className="th-body">
          <h4>Mode</h4>
          <div className="th-modes" role="radiogroup" aria-label="Mode tampilan">
            {MODE_OPTIONS.map((m) => {
              const Icon = m.icon;
              const on = theme.mode === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} className={`th-mode ${on ? 'on' : ''}`} onClick={() => setTheme({ mode: m.id })}>
                  {m.id === 'auto'
                    ? <span className="th-half"><Mini palette={current} dark={false} /><Mini palette={current} dark /></span>
                    : <Mini palette={current} dark={m.id === 'dark'} />}
                  <span className="th-name"><Icon size={15} /> {m.label}</span>
                  {on && <span className="th-tick"><Check size={12} /></span>}
                </button>
              );
            })}
          </div>
          {theme.mode === 'auto' && (
            <p className="th-note">Ikut pengaturan HP / PC masing-masing. Sekarang perangkat ini memakai mode {dark ? 'gelap' : 'terang'}.</p>
          )}

          <h4>Warna</h4>
          <div className="th-colors" role="radiogroup" aria-label="Warna tampilan">
            {PALETTES.map((p) => {
              const on = theme.palette === p.id;
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} className={`th-color ${on ? 'on' : ''}`} onClick={() => pickPalette(p.id)}>
                  <Mini palette={p} dark={dark} />
                  <span className="th-name">{p.name}</span>
                  {on && <span className="th-tick"><Check size={12} /></span>}
                </button>
              );
            })}
            <button type="button" role="radio" aria-checked={isCustom} className={`th-color th-own ${isCustom ? 'on' : ''}`} onClick={pickCustom}>
              {theme.custom
                ? <Mini palette={theme.custom} dark={dark} />
                : <span className="th-mini th-rainbow" aria-hidden="true"><Paintbrush size={17} /></span>}
              <span className="th-name">Buat Sendiri</span>
              {isCustom && <span className="th-tick"><Check size={12} /></span>}
            </button>
          </div>

          {isCustom && (
            <div className="th-custom">
              <h4><Paintbrush size={15} /> Warna buatan sendiri</h4>
              {PARTS.map((part) => {
                const value = theme.custom[part.key];
                return (
                  <div key={part.key} className="th-part">
                    <div className="th-part-top">
                      <span className="th-now" style={{ background: value }} aria-hidden="true" />
                      <div><b>{part.label}</b><small>{part.hint}</small></div>
                      <label className="btn btn-secondary btn-sm th-pick">
                        <Pipette size={14} /> Pilih warna
                        <input type="color" value={value} aria-label={`Pilih ${part.label}`} onChange={(e) => setColor(part.key, e.target.value)} />
                      </label>
                    </div>
                    <div className="th-dots">
                      {part.dots.map((d) => (
                        <button
                          key={d} type="button" className={`th-dot ${d === value ? 'on' : ''}`} style={{ background: d }}
                          title={`Pakai warna ${d}`} aria-label={`${part.label}: ${d}`} aria-pressed={d === value} onClick={() => setColor(part.key, d)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="th-note">
                {dark
                  ? 'Di mode Gelap, menu samping dan latar dibuat lebih gelap supaya tulisan tetap jelas.'
                  : 'Latar dibuat muda dan warna tulisan menyesuaikan sendiri, supaya tetap jelas dibaca.'}
              </p>
            </div>
          )}

          <label className="th-switch">
            <input type="checkbox" role="switch" checked={!theme.satu} onChange={(e) => setTheme({ satu: !e.target.checked })} />
            <span className="th-knob" aria-hidden="true" />
            <span>
              <b>Tiap menu beda warna</b>
              <small>Matikan supaya semua menu ikut warna utama.</small>
            </span>
          </label>
        </div>

        <div className="th-foot">
          <SaveStatus status={status} />
          <div className="th-foot-btns">
            <button type="button" className="btn btn-secondary" onClick={resetTheme}><RotateCcw size={15} /> Kembali ke bawaan</button>
            <button ref={closeRef} type="button" className="btn btn-primary" onClick={onClose}><Check size={16} /> Selesai</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Dipasang sekali di App; dibuka lewat openTheme()
export default function ThemePanel() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(THEME_OPEN_EVENT, show);
    return () => window.removeEventListener(THEME_OPEN_EVENT, show);
  }, []);
  const [close] = useState(() => () => setOpen(false));
  return open ? <Panel onClose={close} /> : null;
}
