// Tema tampilan: mode (Terang / Gelap / Otomatis) + warna (bawaan SSM, siap pakai, atau buatan sendiri).
//
// Cara kerja: warna di App.css & halaman ditulis sebagai var(--token, warna-asli).
//  - "Terang + Hijau SSM" tidak mengisi token apa pun -> tampil persis seperti warna aslinya.
//  - Tema lain: isi token dihitung di file ini, lalu ditulis ke <style id="ssm-theme">.
// Hasil hitungan ikut disimpan di perangkat supaya public/theme-init.js bisa memasangnya sebelum
// halaman digambar (tidak ada kedipan putih, termasuk di halaman login).
// Pilihan user disimpan di akunnya (users.theme), jadi HP dan PC memakai tema yang sama.
import { useSyncExternalStore } from 'react';
import { apiJson, getSessionUser } from './api';

const KEY = 'ssmerp_theme';
const STYLE_ID = 'ssm-theme';
const MODES = ['light', 'dark', 'auto'];
const HEX = /^#[0-9a-f]{6}$/i;

// Warna siap pakai. accent = tombol & menu aktif, sidebar = menu samping, bg = nuansa latar halaman.
export const PALETTES = [
  { id: 'ssm', name: 'Hijau SSM', accent: '#178a43', sidebar: '#0b2619', bg: '#f3f6f4' },
  { id: 'biru', name: 'Biru', accent: '#2563eb', sidebar: '#0f2444', bg: '#f1f5fc' },
  { id: 'toska', name: 'Toska', accent: '#0d857c', sidebar: '#0a2c2d', bg: '#eff7f6' },
  { id: 'ungu', name: 'Ungu', accent: '#7c3aed', sidebar: '#23143f', bg: '#f6f3fd' },
  { id: 'pink', name: 'Merah Muda', accent: '#d6246e', sidebar: '#3a0f26', bg: '#fdf2f7' },
  { id: 'merah', name: 'Merah', accent: '#c8282b', sidebar: '#350f11', bg: '#fcf3f2' },
  { id: 'oranye', name: 'Oranye', accent: '#cf5208', sidebar: '#37190a', bg: '#fdf5ef' },
  { id: 'kayu', name: 'Cokelat Kayu', accent: '#8a5a2b', sidebar: '#2c1c10', bg: '#f9f4ec' },
  { id: 'abu', name: 'Abu-abu', accent: '#475569', sidebar: '#1c2430', bg: '#f4f5f7' },
];
const SSM = PALETTES[0];

// Warna tiap menu (sama dengan [data-mod] di App.css): [warna pekat, warna terang, rgb].
// Menu baru yang belum ada di sini tetap terbaca di mode Gelap lewat aturan umum di theme.css.
const MODS = {
  dash: ['#15803d', '#4ade80', '#22c55e'], prod: ['#1d4ed8', '#60a5fa', '#3b82f6'], wip: ['#b45309', '#fbbf24', '#f59e0b'],
  lap: ['#6d28d9', '#a78bfa', '#8b5cf6'], prof: ['#0e7490', '#22d3ee', '#06b6d4'], user: ['#be123c', '#fb7185', '#f43f5e'],
  gud: ['#a21caf', '#e879f9', '#d946ef'], gin: ['#047857', '#34d399', '#10b981'], gout: ['#c2410c', '#fb923c', '#f97316'],
  glap: ['#4338ca', '#818cf8', '#6366f1'], ply: ['#92400e', '#f59e0b', '#d97706'], ven: ['#3f6212', '#84cc16', '#65a30d'],
  plap: ['#1d3a5e', '#7fa8de', '#3f6fb5'], log: ['#78350f', '#e0913f', '#b45309'], lgap: ['#115e59', '#2dd4bf', '#0d9488'],
  tema: ['#be185d', '#f472b6', '#ec4899'], vco: ['#7e22ce', '#c084fc', '#a855f7'],
  hfb: ['#0369a1', '#38bdf8', '#0ea5e9'], hcr: ['#7e22ce', '#c084fc', '#a855f7'], hpl: ['#a16207', '#facc15', '#ca8a04'],
  hsp: ['#0f766e', '#2dd4bf', '#14b8a6'], hbr: ['#b45309', '#fbbf24', '#d97706'], hlap: ['#9f1239', '#fb7185', '#e11d48'], hset: ['#475569', '#94a3b8', '#64748b'],
};
// Warna arti (hijau = baik, merah = bahaya, dst.) untuk mode Gelap: [dasar, tulisan]
const HUES = {
  green: ['#22c55e', '#86efac'], red: ['#ef4444', '#fca5a5'], amber: ['#f59e0b', '#fcd34d'], orange: ['#f97316', '#fdba74'],
  blue: ['#3b82f6', '#93c5fd'], purple: ['#8b5cf6', '#c4b5fd'], pink: ['#d946ef', '#f0abfc'], teal: ['#14b8a6', '#5eead4'],
  indigo: ['#6366f1', '#a5b4fc'],
};

// ---------------------------------------------------------------------------
// Hitung warna (OKLCH: terang-gelap & kejenuhan yang sesuai penglihatan mata)
// ---------------------------------------------------------------------------
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
const triplet = (hex) => rgbOf(hex).join(', ');

function toLch(hex) {
  const [r, g, b] = rgbOf(hex).map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function lch(L, c, h) {
  // Warna di luar kemampuan layar: kurangi kejenuhannya sampai muat
  for (let k = Math.max(0, c); ; k *= 0.94) {
    const a = k * Math.cos(h);
    const b = k * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (k < 0.002 || rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return hexOf(rgb.map((v) => toGamma(clamp(v, 0, 1)) * 255));
  }
}

const luminance = (hex) => {
  const [r, g, b] = rgbOf(hex).map((v) => toLinear(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const mix = (a, b, p) => {
  const y = rgbOf(b);
  return hexOf(rgbOf(a).map((v, i) => v * p + y[i] * (1 - p)));
};
// Geser terang-gelapnya sampai cukup kontras dengan latarnya (jenis warnanya tetap)
function readable(hex, bg, min) {
  const { l, c, h } = toLch(hex);
  const dir = contrast('#ffffff', bg) >= contrast('#000000', bg) ? 1 : -1;
  let out = hex;
  for (let i = 1; i <= 50 && contrast(out, bg) < min; i += 1) out = lch(clamp(l + dir * 0.02 * i, 0, 1), c, h);
  return out;
}

// ---------------------------------------------------------------------------
// Susun isi token
// ---------------------------------------------------------------------------
export function colorsOf(theme) {
  if (theme.palette === 'custom' && theme.custom) return theme.custom;
  return PALETTES.find((p) => p.id === theme.palette) || SSM;
}

function lightTokens(p) {
  const a = toLch(p.accent);
  const bg = toLch(p.bg);
  const tintK = clamp(bg.c / 0.01, 0, 1); // latar abu-abu / putih -> tanpa nuansa
  const N = (l, c) => lch(l, c * tintK, bg.h);
  const solid = lch(clamp(a.l, 0.12, 0.87), a.c, a.h);
  const soft = lch(0.967, Math.min(a.c * 0.13, 0.022), a.h);
  const hover = lch(a.l < 0.3 ? a.l + 0.08 : Math.min(a.l, 0.87) - 0.06, a.c * 0.97, a.h);
  const page = lch(clamp(bg.l, 0.935, 0.995), Math.min(bg.c, 0.035), bg.h);
  const muted = readable(N(0.55, 0.02), page, 4.5);
  return {
    surface: '#ffffff',
    solid,
    onSolid: contrast('#ffffff', solid) >= 3.4 ? '#ffffff' : lch(0.22, Math.min(a.c * 0.3, 0.04), a.h),
    txBrand: readable(solid, soft, 4.6),
    vars: {
      bg: page,
      'surface-2': N(0.983, 0.004), 'bg-soft': N(0.984, 0.004), 'bg-mute': N(0.964, 0.007), 'bg-track': N(0.926, 0.012),
      border: N(0.925, 0.012), 'border-strong': N(0.885, 0.015),
      'bd-soft': N(0.957, 0.007), bd: N(0.925, 0.012), 'bd-strong': N(0.872, 0.015),
      text: N(0.245, 0.02), 'text-2': N(0.395, 0.022), muted,
      'tx-ink': N(0.245, 0.02), 'tx-2': N(0.395, 0.022), 'tx-mute': muted, 'tx-faint': readable(N(0.64, 0.018), page, 3.1), 'tx-off': N(0.8, 0.012),
      scroll: N(0.85, 0.014), 'scroll-2': N(0.75, 0.018),
      'brand-950': lch(0.21, Math.min(a.c * 0.4, 0.06), a.h), 'brand-900': lch(0.26, Math.min(a.c * 0.5, 0.075), a.h),
      'brand-800': lch(0.39, Math.min(a.c * 0.8, 0.12), a.h), 'brand-700': hover, 'brand-600': solid,
      'brand-500': lch(Math.min(a.l + 0.07, 0.88), a.c, a.h),
      'brand-100': lch(0.937, Math.min(a.c * 0.26, 0.045), a.h), 'brand-50': soft,
      'bg-brand': lch(0.96, Math.min(a.c * 0.16, 0.026), a.h), 'bd-brand': lch(0.865, Math.min(a.c * 0.45, 0.07), a.h),
      'tx-brand-ink': lch(0.36, Math.min(a.c * 0.8, 0.12), a.h),
      'select-bg': lch(0.89, Math.min(a.c * 0.4, 0.07), a.h),
      'head-bg': lch(0.27, Math.min(a.c * 0.5, 0.07), a.h), 'head-bg-2': lch(0.38, Math.min(a.c * 0.75, 0.11), a.h),
      'ch-brand': readable(solid, '#ffffff', 3), 'ch-leaf': lch(0.38, Math.min(a.c * 0.8, 0.12), a.h),
      'avatar-1': lch(clamp(a.l + 0.04, 0.5, 0.6), a.c, a.h), 'avatar-2': lch(0.38, Math.min(a.c * 0.8, 0.12), a.h),
    },
  };
}

function darkTokens(p) {
  const a = toLch(p.accent);
  const bg = toLch(p.bg);
  const c = clamp(bg.c * 2.2, 0, 0.03);
  const N = (l, k = 1) => lch(l, c * k, bg.h);
  const surface = N(0.228);
  const tint = (hex, part) => mix(hex, surface, part);
  const solid = lch(clamp(a.l, 0.52, 0.82), a.c, a.h);
  const onSolid = contrast('#ffffff', solid) >= 3.4 ? '#ffffff' : lch(0.2, Math.min(a.c * 0.3, 0.04), a.h);
  const bright = lch(clamp(a.l + 0.08, 0.6, 0.86), a.c, a.h); // dasar warna muda di atas kartu gelap
  const vars = {
    bg: N(0.183, 0.9), surface, 'surface-2': N(0.262), 'bg-soft': N(0.25), 'bg-mute': N(0.285), 'bg-track': N(0.335), 'bg-raise': N(0.33),
    border: N(0.325, 1.1), 'border-strong': N(0.41, 1.2), 'bd-soft': N(0.29), bd: N(0.325, 1.1), 'bd-strong': N(0.42, 1.2),
    text: N(0.935, 0.5), 'text-2': N(0.85, 0.7), muted: N(0.715, 0.9),
    'tx-ink': N(0.95, 0.4), 'tx-2': N(0.85, 0.7), 'tx-mute': N(0.715, 0.9), 'tx-faint': N(0.665, 0.9), 'tx-off': N(0.48, 0.9),
    scroll: N(0.4, 1.2), 'scroll-2': N(0.5, 1.2),
    'brand-950': lch(0.2, Math.min(a.c * 0.4, 0.05), a.h), 'brand-900': lch(0.27, Math.min(a.c * 0.5, 0.07), a.h),
    'brand-800': lch(0.39, Math.min(a.c * 0.8, 0.12), a.h), 'brand-600': solid,
    'brand-700': lch(clamp(a.l, 0.52, 0.82) + (onSolid === '#ffffff' ? -0.05 : 0.05), a.c, a.h), // saat disorot
    'brand-500': lch(clamp(a.l + 0.08, 0.6, 0.88), a.c, a.h),
    'brand-100': tint(bright, 0.26), 'brand-50': tint(bright, 0.16), 'bg-brand': tint(bright, 0.13), 'bd-brand': tint(bright, 0.45),
    'tx-brand-ink': lch(0.87, Math.min(a.c * 0.6, 0.09), a.h),
    'select-bg': tint(bright, 0.5),
    'head-bg': lch(0.33, Math.min(a.c * 0.5, 0.06), a.h), 'head-bg-2': lch(0.42, Math.min(a.c * 0.7, 0.09), a.h),
    'avatar-1': lch(clamp(a.l + 0.04, 0.5, 0.6), a.c, a.h), 'avatar-2': lch(0.38, Math.min(a.c * 0.8, 0.12), a.h),
    'danger-bg': tint('#ef4444', 0.15), 'warn-bg': tint('#f59e0b', 0.14), 'info-bg': tint('#3b82f6', 0.17),
    'tx-navy': '#a9c4e8',
    'bar-bg': `rgba(${triplet(surface)}, 0.92)`, 'bar-bg-2': `rgba(${triplet(surface)}, 0.97)`,
    backdrop: 'rgba(0, 0, 0, 0.62)', veil: 'rgba(255, 255, 255, 0.1)',
    'shadow-sm': '0 1px 2px rgba(0, 0, 0, 0.3)', shadow: '0 1px 3px rgba(0, 0, 0, 0.35), 0 6px 16px rgba(0, 0, 0, 0.25)',
    'shadow-lg': '0 18px 48px rgba(0, 0, 0, 0.6)',
    // Grafik: versi sedikit lebih terang supaya jelas di atas kartu gelap
    'ch-brand': readable(solid, surface, 5), 'flow-tx': N(0.2, 0.9), 'ch-leaf': lch(0.84, Math.min(a.c * 0.6, 0.09), a.h),
    'ch-green': '#34c26a', 'ch-red': '#f26d6d', 'ch-amber': '#e8963a', 'ch-blue': '#5f97f7', 'ch-wood': '#cf9460', 'ch-teal': '#2fb9ab',
    'ch-purple': '#a685f7', 'ch-grid': N(0.31), 'ch-track': N(0.345),
  };
  for (const [name, [base, text]] of Object.entries(HUES)) {
    vars[`bg-${name}`] = tint(base, 0.25);
    vars[`bg-${name}-soft`] = tint(base, 0.14);
    vars[`bd-${name}`] = tint(base, 0.48);
    vars[`tx-${name}`] = text;
  }
  return {
    surface,
    solid,
    onSolid,
    txBrand: readable(lch(clamp(a.l + 0.14, 0.72, 0.86), Math.min(a.c, 0.17), a.h), vars['surface-2'], 6),
    vars,
  };
}

// Menu samping: tulisan & ikon ikut menyesuaikan kalau warna pilihannya terang
function sideTokens(p, dark) {
  const s = toLch(p.sidebar);
  const l = dark ? Math.min(s.l, 0.34) : s.l;
  const mid = lch(l, s.c, s.h);
  const onLight = contrast('#ffffff', mid) < 4.5;
  const step = onLight ? 0.02 : 0.045;
  const glow = triplet(p.accent);
  const text = (lightL, darkL, c) => readable(lch(onLight ? darkL : lightL, Math.min(s.c * 0.6, c), s.h), mid, 4.6);
  return {
    plain: l > 0.38, // latar cerah: ikon menu satu warna, karena warna tiap menu tidak kelihatan jelas
    mid,
    vars: {
      'side-1': lch(clamp(l + step, 0, 1), s.c, s.h), 'side-2': mid, 'side-3': lch(clamp(l - step, 0, 1), s.c, s.h),
      'side-glow': glow, 'side-glow-2': glow, 'side-veil': onLight ? '0, 0, 0' : '255, 255, 255',
      'side-tray': onLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(0, 0, 0, 0.18)',
      'side-tx-on': onLight ? lch(0.15, Math.min(s.c * 0.5, 0.03), s.h) : '#ffffff',
      'side-tx': text(0.82, 0.34, 0.03), 'side-tx-dim': text(0.72, 0.46, 0.035),
    },
  };
}

const rule = (sel, vars) => {
  const body = Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(';');
  return body ? `${sel}{${body}}` : '';
};

// Hasil akhir satu tampilan: isi <style>, penanda menu samping, dan warna bar browser di HP
const memo = new Map();
export function themeView(theme, dark) {
  const key = `${dark}|${JSON.stringify(theme)}`;
  if (!memo.has(key)) {
    if (memo.size > 8) memo.clear();
    memo.set(key, buildView(theme, dark));
  }
  return memo.get(key);
}
function buildView(theme, dark) {
  const base = theme.palette === 'ssm';
  const p = colorsOf(theme);
  const t = dark ? darkTokens(p) : lightTokens(p);
  const side = base ? null : sideTokens(p, dark);
  const vars = dark || !base ? { ...t.vars } : {};
  if (dark || !base) {
    const a = toLch(p.accent);
    Object.assign(vars, {
      'on-brand': t.onSolid, 'tx-brand': t.txBrand, 'brand-rgb': triplet(t.solid),
      ring: `0 0 0 3px rgba(${triplet(t.vars['brand-500'])}, ${dark ? 0.3 : 0.2})`,
    });
    if (base) {
      // Warna SSM: spanduk, login & foto inisial tetap hijau aslinya
      for (const k of ['brand-950', 'brand-900', 'brand-800', 'avatar-1', 'avatar-2']) delete vars[k];
    } else {
      Object.assign(vars, side.vars, {
        'hero-glow': triplet(t.vars['brand-500']), 'hero-tx': lch(0.89, Math.min(a.c * 0.3, 0.035), a.h),
        'hero-tx-dim': lch(0.74, Math.min(a.c * 0.4, 0.06), a.h), 'hero-ico': lch(0.83, Math.min(a.c * 0.8, 0.12), a.h),
      });
    }
  }
  const out = [rule(':root:root', vars)];
  if (theme.satu) {
    // Semua menu ikut warna utama
    out.push(rule(':root:root [data-mod]', {
      mod: 'var(--brand-600)', 'mod-2': 'var(--brand-500)', 'mod-soft': 'var(--brand-50)',
      'mod-tx': 'var(--tx-brand, var(--brand-700))', 'on-mod': 'var(--on-brand, #fff)',
      'mod-rgb': triplet(t.solid), 'mod-light': readable(t.solid, side ? side.mid : SSM.sidebar, 5),
    }));
  } else if (dark) {
    for (const [id, [strong, light, rgb]] of Object.entries(MODS)) {
      const m = toLch(strong);
      out.push(rule(`:root:root [data-mod="${id}"]`, {
        mod: lch(clamp(m.l, 0.5, 0.62), m.c, m.h), 'mod-tx': readable(light, t.vars['surface-2'], 6.2), 'mod-soft': mix(rgb, t.surface, 0.17),
      }));
    }
  }
  const css = out.join('');
  // Hanya untuk layar: kertas tetap putih dengan tulisan gelap walau dicetak dari mode Gelap
  return { css: css && `@media screen{${css}}`, side: side?.plain ? 'plain' : '', bar: dark || !base ? t.surface : '' };
}

// Contoh kecil di pilihan tema
export function previewColors(palette, dark) {
  const t = dark ? darkTokens(palette) : lightTokens(palette);
  return {
    bg: t.vars.bg, card: t.surface, line: t.vars.border, text: t.vars['tx-faint'], accent: t.solid,
    side: dark ? lch(Math.min(toLch(palette.sidebar).l, 0.34), toLch(palette.sidebar).c, toLch(palette.sidebar).h) : palette.sidebar,
  };
}

// ---------------------------------------------------------------------------
// Simpan & pasang
// ---------------------------------------------------------------------------
const DEFAULT_THEME = { mode: 'light', palette: 'ssm', satu: false, custom: null };

// Data dari perangkat / server selalu dibersihkan dulu (isi rusak -> bawaan)
export function cleanTheme(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const c = o.custom && typeof o.custom === 'object' ? o.custom : {};
  const custom = [c.accent, c.sidebar, c.bg].every((v) => HEX.test(v || ''))
    ? { accent: c.accent.toLowerCase(), sidebar: c.sidebar.toLowerCase(), bg: c.bg.toLowerCase() } : null;
  const known = PALETTES.some((p) => p.id === o.palette) || (o.palette === 'custom' && custom);
  return { mode: MODES.includes(o.mode) ? o.mode : 'light', palette: known ? o.palette : 'ssm', satu: o.satu === true, custom };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
export const isDark = (theme) => theme.mode === 'dark' || (theme.mode === 'auto' && systemDark.matches);

let theme = DEFAULT_THEME;
let owner = null; // id user pemilik tema yang tersimpan di perangkat ini
let pending = false; // ada perubahan yang belum sampai ke akun
let status = 'saved'; // saved | saving | local
let snapshot = { theme, status };
const listeners = new Set();

function emit() {
  snapshot = { theme, status };
  listeners.forEach((fn) => fn());
}

function readLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    theme = cleanTheme(d?.theme);
    owner = d?.owner ?? null;
    pending = d?.pending === true;
    status = pending ? 'local' : 'saved';
  } catch { /* isi rusak: pakai bawaan */ }
}

function writeLocal() {
  const view = {};
  if (theme.mode !== 'dark') view.light = themeView(theme, false);
  if (theme.mode !== 'light') view.dark = themeView(theme, true);
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme, owner, pending, view }));
  } catch { /* penyimpanan browser penuh: tema tetap berlaku sampai halaman ditutup */ }
}

function paint() {
  const dark = isDark(theme);
  const v = themeView(theme, dark);
  const root = document.documentElement;
  root.setAttribute('data-switching', ''); // semua warna berganti serentak, tanpa memudar satu-satu
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (v.side) root.setAttribute('data-side', v.side);
  else root.removeAttribute('data-side');
  let st = document.getElementById(STYLE_ID);
  if (!st) {
    st = document.createElement('style');
    st.id = STYLE_ID;
    document.head.appendChild(st);
  }
  if (st.textContent !== v.css) st.textContent = v.css;
  let bar = document.querySelector('meta[name="theme-color"]');
  if (v.bar) {
    if (!bar) {
      bar = document.createElement('meta');
      bar.name = 'theme-color';
      document.head.appendChild(bar);
    }
    bar.content = v.bar;
  } else bar?.remove();
  void root.offsetHeight; // pasang warna barunya dulu, baru animasi dinyalakan lagi
  root.removeAttribute('data-switching');
}

let timer = null;
let busy = false;
async function push() {
  timer = null;
  const user = getSessionUser();
  if (!user?.id || busy) return;
  busy = true;
  const sent = theme;
  try {
    await apiJson('/api/auth/me/theme', { method: 'PUT', body: { theme: same(sent, DEFAULT_THEME) ? null : sent } });
    if (sent === theme) {
      pending = false;
      status = 'saved';
      writeLocal();
    }
  } catch {
    status = 'local'; // server belum terhubung: tema tetap berlaku di perangkat ini, dikirim lagi nanti
  } finally {
    busy = false;
  }
  if (sent !== theme) push(); // sempat diubah lagi saat mengirim
  else emit();
}

// Ubah tema: langsung tampil, lalu disimpan ke akun
export function setTheme(patch) {
  theme = cleanTheme({ ...theme, ...patch });
  owner = getSessionUser()?.id ?? null;
  pending = true;
  status = 'saving';
  paint();
  writeLocal();
  emit();
  clearTimeout(timer);
  timer = setTimeout(push, 500);
}
export const resetTheme = () => setTheme({ ...DEFAULT_THEME, custom: theme.custom });

// Ambil tema dari akun: setelah login, saat aplikasi dibuka, dan saat kembali ke tab ini
let lastSync = 0;
export async function syncTheme() {
  const user = getSessionUser();
  if (!user?.id || busy || timer) return;
  lastSync = Date.now();
  if (pending && owner === user.id) {
    push();
    return;
  }
  try {
    const d = await apiJson('/api/auth/me/theme');
    if (timer || busy || getSessionUser()?.id !== user.id) return; // sempat diubah / ganti user saat menunggu
    const next = cleanTheme(d.theme);
    const changed = !same(next, theme);
    if (changed || owner !== user.id || pending) {
      theme = next;
      owner = user.id;
      pending = false;
      status = 'saved';
      if (changed) paint();
      writeLocal();
      emit();
    }
  } catch { /* tidak terhubung: pakai tema yang tersimpan di perangkat ini */ }
}

// Dipanggil sekali saat aplikasi dibuka
export function startTheme() {
  readLocal();
  paint();
  emit();
  systemDark.addEventListener?.('change', () => { if (theme.mode === 'auto') { paint(); emit(); } });
  // Diubah di tab lain pada perangkat yang sama
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) { readLocal(); paint(); emit(); }
  });
  window.addEventListener('online', syncTheme); // jaringan kembali: kirim perubahan yang tertunda
  // Diubah di perangkat lain (mis. di PC): ikut berubah saat HP dibuka lagi
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastSync > 60_000) syncTheme();
  });
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useTheme = () => useSyncExternalStore(subscribe, () => snapshot);

// Nama tema yang sedang dipakai, mis. "Gelap · Biru"
export function themeLabel(t) {
  const mode = { light: 'Terang', dark: 'Gelap', auto: 'Otomatis' }[t.mode];
  return `${mode} · ${t.palette === 'custom' ? 'Buatan sendiri' : colorsOf(t).name}`;
}

// Buka panel tema dari mana saja (menu samping, menu akun, halaman Profil)
export const THEME_OPEN_EVENT = 'ssm-open-theme';
export const openTheme = () => window.dispatchEvent(new Event(THEME_OPEN_EVENT));
