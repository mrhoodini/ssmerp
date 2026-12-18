import { useEffect, useRef, useState } from 'react';
import { BELL_HIT, BELL_NEW, useMaskotOn } from '../lib/maskot';
import { subscribeToasts } from '../lib/toast';
import { isServerOnline, onNetChange } from '../lib/net';
import * as A from '../lib/maskotArt';
import '../styles/maskot.css';

// Maskot "Groot": potongan kayu gelondongan bergaya pixel-art yang tinggal di ruang kosong bar atas
// (antara judul halaman dan lonceng), sambil membawa pemukul. Bawaan: tidak tampil (lihat lib/maskot.js).
//
// Diam (acak, pelan): jalan, melirik, melambai, melompat, latihan memukul, menyeimbangkan pemukul di kepala,
//   bersin serbuk kayu, duduk di tepi bar (±15-23 detik), didatangi burung pelatuk (diusir dengan pemukul),
//   menguap & meregang, menggosok pemukul, home run (bola kembali & membentur kepalanya), api unggun (lalu
//   sadar dirinya kayu & memadamkannya), didatangi si kayu kecil (melambai & tos dengan pemukul).
//   Api unggun & si kayu kecil butuh ruang kosong di sampingnya (tidak muncul di bar atas HP yang sempit).
//   2 menit tanpa aktivitas (klik, mengetik, pindah halaman) -> tidur (Zzz), walau mouse bergerak atau tab ditinggal.
//   Saat tidur hanya klik / sentuhan yang membangunkan; pindah halaman & mengetik tidak. Lonceng bergoyang sendiri
//   & toast tidak membangunkan. Saat user beraktivitas ia tetap melakukan gerakan diam seperti biasa.
// Sangat langka (1 : 2000 tiap memilih kegiatan, hanya saat tenang & 10 menit tidak dipukul): berubah jadi kayu
//   emas berlian yang halus (tidak berpiksel) selama 1 jam, tetap walau halaman dimuat ulang (disimpan di browser).
// Waktu: pagi (05-07) mengantuk, setelah 17.00 lebih sering menguap.
// Interaksi: mata mengikuti mouse; disorot -> tersipu & melambai; klik = dipukul (makin marah, tenang lagi
//   1 tingkat tiap 8 detik); klik 2x cepat saat tenang = salto (interaksi ramah, lihat FRIENDLY);
//   diseret -> jetpack, dilepas -> terbang kembali. Pukulan ke-8: meledak, tumbuh lagi jadi pohon (±1 menit),
//   pohon berubah jadi si kayu lagi.
// Aplikasi: data tersimpan (toast berhasil) -> bersorak; toast gagal -> berkeringat; server terputus ->
//   bersembunyi di balik pemukul; pindah halaman -> kaget; aktivitas baru di lonceng -> memukul lonceng 3x.
// Hemat: jalan memakai transisi CSS (GPU); hitungan per frame hanya saat terbang / diseret; saat diam tidak ada
// animasi yang berjalan, dan semuanya berhenti saat tab tidak dibuka.

const { S, W, H, PH, BW, BH, PAL } = A;

const STAGE_AT = [9000, 19000, 30000, 41000, 51000]; // ms setelah benih muncul -> tahap 1..5
const SHAKE_AT = 56800;
const REBORN_AT = 57500; // + ledakan ±1,5 detik = si kayu kembali ±1 menit setelah pukulan ke-8
const TINTS = [0, 0, 0, 0.08, 0.14, 0.22, 0.3, 0.4, 0.4]; // rona merah per tingkat marah
// Tidur 2 menit setelah aktivitas terakhir (klik / sentuh maskot, mengetik, pindah halaman).
// Gerakan mouse tidak dihitung, dan waktu tetap berjalan saat tab / aplikasi ditinggal.
const SLEEP_AFTER = 120000;
const COOL_EVERY = 8000; // marah turun 1 tingkat tiap 8 detik tanpa pukulan
const DOUBLE_TAP_MS = 260;

// Lama tiap gerakan sederhana (ms). Gerakan bertahap (duduk, burung, home run, api unggun, tamu) ada di fungsinya.
const ACT_MS = {
  look: 2600, wave: 2000, hop: 1200, practice: 4200, balance: 5200, sneeze: 2800, stretch: 3600, polish: 4600,
  cheer: 1400, flinch: 1800, surprise: 650, spin: 900, wake: 600,
};
// Kegiatan acak saat diam: [nama, bobot, hanya saat tenang]
const IDLE = [
  ['walk', 28], ['look', 8], ['stand', 10], ['practice', 5], ['sneeze', 3],
  ['wave', 4, true], ['hop', 3, true], ['balance', 4, true], ['sit', 6, true], ['bird', 3, true],
  ['stretch', 4, true], ['polish', 4, true], ['homerun', 3, true], ['camp', 2, true], ['kid', 2, true],
];
// Interaksi ramah: gerakan user -> gerakan maskot. Tambah baris di sini untuk interaksi baru.
const FRIENDLY = { doubleTap: 'spin', hover: 'wave' };
// Ruang kosong (px) yang dibutuhkan di samping maskot
const CAMP_ROOM = 24;
const KID_ROOM = 58;

// Kayu emas berlian: sangat langka, bertahan 1 jam (disimpan di browser, jadi tetap walau dimuat ulang)
const GOLD_KEY = 'ssmerp_maskot_gold';
const GOLD_MS = 60 * 60 * 1000;
const GOLD_CHANCE = 1 / 2000;
const GOLD_CALM_MS = 10 * 60 * 1000; // hanya kalau tidak dipukul 10 menit terakhir
const goldUntil = () => { try { return Number(localStorage.getItem(GOLD_KEY)) || 0; } catch { return 0; } };
const goldNow = () => goldUntil() > Date.now();

const NOT_TEXT = new Set(['checkbox', 'radio', 'range', 'file', 'color', 'button', 'submit', 'reset', 'image', 'hidden']);
const editable = (t) => !!t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !NOT_TEXT.has(t.type)));

const HAPPY_ACTS = new Set(['cheer', 'spin', 'hr-yay', 'camp-warm', 'kid-wave', 'kid-five', 'kid-love', 'kid-bye', 'gold-pose']);
const SHOCK_ACTS = new Set(['surprise', 'wake', 'camp-oops', 'kid-see', 'gold-charge']);
const SPARK = 'M0 -2.2L.45 -.45 2.2 0 .45 .45 0 2.2-.45 .45-2.2 0-.45-.45z'; // kilau bintang 4 sudut (halus)

const daypartOf = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 7) return 'pagi';
  if (h >= 7 && h < 17) return 'kerja';
  return 'sore';
};

function Layer({ d }) {
  return Object.entries(d).map(([c, parts]) => <path key={c} fill={PAL[c]} d={parts.join('')} />);
}
// Sama seperti Layer, tapi sebagai teks (untuk benda sementara yang dibuat langsung di halaman)
const paths = (d) => Object.entries(d).map(([c, ps]) => `<path fill="${PAL[c]}" d="${ps.join('')}"/>`).join('');
const svgText = (vb, w, h, inner) => `<svg viewBox="${vb}" width="${w}" height="${h}" shape-rendering="crispEdges">${inner}</svg>`;

// Kayu emas: tepi piksel dihaluskan, warna diubah jadi emas, lalu diberi kilap logam yang bergerak pelan
function GoldDefs() {
  return (
    <defs>
      <filter id="mk-gold" filterUnits="userSpaceOnUse" x="-14" y="-16" width="48" height="44" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.42" result="soft" />
        <feComponentTransfer in="soft" result="shape">
          <feFuncA type="linear" slope="7" intercept="-2.6" />
        </feComponentTransfer>
        <feColorMatrix in="shape" type="matrix" values="0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0 0 0 1 0" result="lum" />
        <feComponentTransfer in="lum" result="metal">
          <feFuncR type="table" tableValues="0.32 0.72 0.98 1 1" />
          <feFuncG type="table" tableValues="0.17 0.45 0.76 0.92 1" />
          <feFuncB type="table" tableValues="0.03 0.07 0.2 0.45 0.9" />
        </feComponentTransfer>
        <feGaussianBlur in="shape" stdDeviation="0.9" result="bump" />
        <feSpecularLighting in="bump" surfaceScale="2.5" specularConstant="1.1" specularExponent="14" lightingColor="#fff3c4" result="spec">
          <fePointLight x="-6" y="-4" z="12">
            <animate attributeName="x" values="-6;26;26" keyTimes="0;0.4;1" dur="4.5s" repeatCount="indefinite" />
          </fePointLight>
        </feSpecularLighting>
        <feComposite in="spec" in2="shape" operator="in" result="shine" />
        <feComposite in="metal" in2="shine" operator="arithmetic" k1="0" k2="1" k3="0.7" k4="0" />
      </filter>
      <linearGradient id="mk-dia-g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.45" stopColor="#c8efff" />
        <stop offset="0.75" stopColor="#93d0ff" />
        <stop offset="1" stopColor="#e3d3ff" />
      </linearGradient>
    </defs>
  );
}
// Potongan atas kayu emas = berlian
function Diamond() {
  return (
    <g className="mk-dia">
      <ellipse cx="10" cy="3" rx="5.9" ry="2.15" fill="url(#mk-dia-g)" stroke="#6fa9d8" strokeWidth="0.3" />
      <path d="M7.3 2.3h5.4l1 .7-1 .7H7.3l-1-.7z" fill="#ffffff" fillOpacity="0.85" stroke="#a8d6f2" strokeWidth="0.15" />
      <path d="M4.2 3h2.1M13.7 3h2.1M10 .85v1.45M10 3.7v1.45M5.6 1.7l1.7.6M14.4 1.7l-1.7.6M5.6 4.3l1.7-.6M14.4 4.3l-1.7-.6" stroke="#86bfe8" strokeWidth="0.18" fill="none" />
      <g transform="translate(12.6 1.6) scale(0.45)"><path className="mk-glint" d={SPARK} fill="#ffffff" /></g>
    </g>
  );
}

// Wajah kayu emas: digambar halus (bukan piksel yang dikaburkan) dan diberi jarak, supaya mata tidak pernah
// menyatu dengan mulut. Mata melirik lebih sedikit saat emas (lihat --eye di CSS).
const GOLD_EYE_STEP = 0.6;
const stroke = (d, color = PAL.k, w = 0.55) => (
  <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
);
const pair = (draw) => <>{draw(7, 'l')}{draw(13, 'r')}</>; // x tengah mata kiri & kanan
const GOLD_FACE = new Map()
  // Mata
  .set(A.EYES, pair((x, k) => (
    <g key={k}>
      <ellipse cx={x} cy="10" rx="0.95" ry="1.05" fill={PAL.k} />
      <circle cx={x + 0.38} cy="9.55" r="0.36" fill={PAL.e} />
    </g>
  )))
  .set(A.EYES_SHUT, pair((x, k) => <g key={k}>{stroke(`M${x - 0.85} 10.2Q${x} 11 ${x + 0.85} 10.2`)}</g>))
  .set(A.EYES_SLEEPY, pair((x, k) => (
    <g key={k}>
      <path d={`M${x - 0.95} 10A0.95 1.05 0 0 0 ${x + 0.95} 10Z`} fill={PAL.k} />
      <circle cx={x + 0.4} cy="10.4" r="0.24" fill={PAL.e} />
      {stroke(`M${x - 1.05} 9.95H${x + 1.05}`, PAL.d, 0.45)}
    </g>
  )))
  .set(A.EYES_OUCH, <>{stroke('M6.2 8.4L7.6 9.5L6.2 10.6', PAL.k, 0.6)}{stroke('M13.8 8.4L12.4 9.5L13.8 10.6', PAL.k, 0.6)}</>)
  .set(A.EYES_HAPPY, <>{stroke('M6.3 10.6Q7.5 8.7 8.7 10.6', PAL.k, 0.6)}{stroke('M11.3 10.6Q12.5 8.7 13.7 10.6', PAL.k, 0.6)}</>)
  .set(A.EYES_DIZZY, <>{stroke('M6.4 8.4L8.6 10.6M8.6 8.4L6.4 10.6')}{stroke('M11.4 8.4L13.6 10.6M13.6 8.4L11.4 10.6')}</>)
  // Alis
  .set(A.BROW_A, stroke('M6.1 8.2H7.9M12.1 8.2H13.9'))
  .set(A.BROW_B, stroke('M5.4 7.3L7.9 8.4M14.6 7.3L12.1 8.4', PAL.k, 0.6))
  .set(A.BROW_W, stroke('M6.1 8.4L7.9 7.4M13.9 8.4L12.1 7.4'))
  // Mulut (bagian atasnya paling tinggi di y 12,4; mata yang melirik ke bawah paling rendah di y 11,65)
  .set(A.SMILE, stroke('M8.7 12.7Q10 14.3 11.3 12.7', PAL.m, 0.6))
  .set(A.FLAT, stroke('M8.7 13.1H11.3', PAL.m, 0.6))
  .set(A.FROWN, stroke('M8.7 13.7Q10 12.3 11.3 13.7', PAL.m, 0.6))
  .set(A.GRIT, <><rect x="8.3" y="12.4" width="3.4" height="1.7" rx="0.55" fill={PAL.m} /><rect x="8.85" y="12.75" width="2.3" height="0.62" rx="0.2" fill={PAL.t} /></>)
  .set(A.WAVY, stroke('M8.5 13.1Q9 12.5 9.5 13.1T10.5 13.1T11.5 13.1', PAL.m))
  .set(A.MOUTH_O, <ellipse cx="10" cy="13.3" rx="0.8" ry="0.9" fill={PAL.m} />)
  .set(A.HAPPY, <path d="M8.4 12.55H11.6Q11.55 14.4 10 14.4Q8.45 14.4 8.4 12.55Z" fill={PAL.m} />)
  .set(A.YAWN, <ellipse cx="10" cy="13.4" rx="1.1" ry="1.35" fill={PAL.m} />)
  .set(A.SNORE, <ellipse cx="10" cy="13.1" rx="0.65" ry="0.45" fill={PAL.m} />)
  // Pipi
  .set(A.BLUSH, <><ellipse cx="6" cy="11.7" rx="1" ry="0.5" fill={PAL.p} /><ellipse cx="14" cy="11.7" rx="1" ry="0.5" fill={PAL.p} /></>)
  .set(A.BLUSH_BIG, <><ellipse cx="5.8" cy="12" rx="1.35" ry="0.75" fill={PAL.p} /><ellipse cx="14.2" cy="12" rx="1.35" ry="0.75" fill={PAL.p} /></>);

export default function Maskot({ path }) {
  const on = useMaskotOn();
  return on ? <MaskotBody path={path} /> : null;
}

function MaskotBody({ path }) {
  const el = useRef(null);
  const plantEl = useRef(null);
  const birdEl = useRef(null);
  const api = useRef(null);
  const [mode, setMode] = useState('idle'); // idle | walk | sleep | drag | fly | hit | charge | gone
  const [pose, setPose] = useState(''); // saat diseret: hang | jet
  const [act, setAct] = useState(''); // gerakan yang sedang tampil (lihat ACT_MS & fungsi gerakan bertahap)
  const [side, setSide] = useState(''); // 'l' = gerakan dicerminkan (api unggun / tamu ada di kirinya)
  const [blink, setBlink] = useState(false);
  const [face, setFace] = useState(0); // arah jalan: -1 kiri, 1 kanan
  const [lookX, setLookX] = useState(0); // mata mengikuti mouse
  const [lookY, setLookY] = useState(0);
  const [hover, setHover] = useState(false);
  const [anger, setAnger] = useState(0); // 0..7, pukulan ke-8 = meledak
  const [worry, setWorry] = useState(() => !isServerOnline());
  const [daypart, setDaypart] = useState(daypartOf);
  const [gold, setGold] = useState(goldNow);
  const [phase, setPhase] = useState('alive'); // alive | gone | grow
  const [stage, setStage] = useState(0);
  const [plantShake, setPlantShake] = useState(false);
  const [bird, setBird] = useState(''); // '' | fly | perch | peck
  const [hitN, setHitN] = useState(0);

  useEffect(() => {
    const node = el.current;
    const plant = plantEl.current;
    const birdNode = birdEl.current;
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const p = { x: 0, y: 0 };
    let cur = 'idle';
    let acting = ''; // gerakan yang sedang berjalan
    let life = 'alive';
    let mad = 0;
    let worried = !isServerOnline();
    let dayp = daypartOf();
    let lastWake = performance.now(); // terakhir dibangunkan (lihat SLEEP_AFTER)
    let lastHitAt = -1e9;
    let lastSpinAt = -1e9;
    let lookKey = '0,0';
    let birdOn = false;
    let gx = 0; // posisi pohon
    let raf = 0;
    let drag = null;
    let blinkT = 0;
    let resizeT = 0;
    let coolT = 0;
    let tapT = 0;
    const timers = new Set(); // gerak sehari-hari (dihentikan saat diseret / dipukul)
    const lifeTimers = new Set(); // meledak, tumbuh lagi, burung pergi (jalan terus)
    const bits = new Set(); // serpihan yang sedang terbang
    const props = new Set(); // benda milik gerakan (bola, api unggun, si kecil): hilang kalau gerakan dipotong
    document.documentElement.classList.add('has-maskot');

    const later = (fn, ms, set = timers) => {
      const t = setTimeout(() => { set.delete(t); fn(); }, ms);
      set.add(t);
    };
    const setM = (m) => { cur = m; setMode(m); };
    const put = () => { node.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0)`; };
    const vw = () => document.documentElement.clientWidth;
    const clampX = (x) => Math.min(Math.max(x, 0), Math.max(0, vw() - W));
    // Lantai = garis bawah bar atas
    const floor = () => {
      const t = document.querySelector('.topbar');
      return t ? t.getBoundingClientRect().bottom - 1 : 64;
    };
    const groundY = () => Math.max(0, floor() - H);
    // Ruang kosong di bar atas: dari ujung judul halaman sampai sebelum lonceng
    const range = () => {
      const left = document.querySelector('.topbar-left')?.getBoundingClientRect().right ?? 0;
      const bell = document.querySelector('[data-bell]')?.getBoundingClientRect();
      const right = bell?.width ? bell.left : (document.querySelector('.topbar-right')?.getBoundingClientRect().left ?? vw());
      const a = left + 8;
      const b = right - W - 6;
      if (b >= a) return [a, b];
      const mid = Math.max(0, (a + b) / 2);
      return [mid, mid];
    };
    const inRange = (x) => {
      const [a, b] = range();
      return Math.min(Math.max(x, a), b);
    };
    // Sisi yang punya cukup ruang kosong: 'r' kanan, 'l' kiri, '' tidak ada
    const pickSide = (need) => {
      const [a, b] = range();
      if (b - p.x >= need) return 'r';
      if (p.x - a >= need) return 'l';
      return '';
    };
    const refreshDay = () => {
      const d = daypartOf();
      if (d !== dayp) { dayp = d; setDaypart(d); }
    };

    // ---- Serpihan: ledakan, daun, serbuk kayu, konfeti, asap, percikan ----
    const spawn = (cls, x, y, [w, h], css, [x1, y1, x2, y2, r], d) => {
      const b = document.createElement('div');
      b.className = cls;
      const X = (dx) => `${Math.round(x + dx - w / 2)}px`;
      const Y = (dy) => `${Math.round(y + dy - h / 2)}px`;
      b.style.cssText = `width:${w}px;height:${h}px;${css}--x0:${X(0)};--y0:${Y(0)};--x1:${X(x1)};--y1:${Y(y1)};`
        + `--x2:${X(x2)};--y2:${Y(y2)};--r:${Math.round(r)}deg;--d:${Math.round(d)}ms`;
      const done = () => { b.remove(); bits.delete(b); };
      b.addEventListener('animationend', done);
      setTimeout(done, d + 300); // cadangan kalau tab disembunyikan saat beranimasi
      bits.add(b);
      document.body.appendChild(b);
    };
    const scatter = (cx, cy, colors, n, up, fall, dur, size = [2, 4]) => {
      for (let i = 0; i < n; i += 1) {
        const ang = (i % 4 === 0 ? 1 : -1) * Math.PI * (0.06 + Math.random() * 0.88);
        const dist = up * (0.5 + Math.random());
        const x1 = Math.cos(ang) * dist;
        const y1 = Math.sin(ang) * dist;
        const sz = S * (size[0] + Math.floor(Math.random() * (size[1] - size[0] + 1)));
        spawn('mk-bit', cx, cy, [sz, sz], `background:${colors[i % colors.length]};`,
          [x1, y1, x1 * 1.6, y1 + fall * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 720], dur * (0.8 + Math.random() * 0.5));
      }
    };
    const puff = (cx, cy, n, cls = 'mk-smoke') => {
      for (let i = 0; i < n; i += 1) {
        const o = i - (n - 1) / 2;
        spawn(cls, cx + o * 9, cy, [22, 22], '', [0, 0, o * 20, -30 - Math.abs(o) * 8, 0], 850 + i * 110);
      }
    };
    const sawdust = () => { // bersin: semburan serbuk kayu ke kanan depan
      if (rm.matches) return;
      const cx = p.x + 11 * S;
      const cy = p.y + 12 * S;
      for (let i = 0; i < 12; i += 1) {
        const ang = (-40 + Math.random() * 90) * (Math.PI / 180);
        const dist = 14 + Math.random() * 30;
        const sz = S * (1 + Math.floor(Math.random() * 2));
        spawn('mk-bit', cx, cy, [sz, sz], `background:${[PAL.w, PAL.r, PAL.l][i % 3]};`,
          [Math.cos(ang) * dist, Math.sin(ang) * dist, Math.cos(ang) * dist * 1.3, Math.sin(ang) * dist + 30 + Math.random() * 25, (Math.random() - 0.5) * 360], 650 + Math.random() * 300);
      }
      spawn('mk-smoke mk-dust', cx + 10, cy, [16, 16], '', [0, 0, 18, -6, 0], 700);
    };
    const confetti = () => { // bersorak
      if (rm.matches) return;
      const cx = p.x + W / 2;
      const cy = p.y;
      const colors = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#facc15'];
      for (let i = 0; i < 12; i += 1) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const dist = 22 + Math.random() * 34;
        const dx = Math.cos(ang) * dist;
        const dy = Math.sin(ang) * dist;
        spawn('mk-bit', cx, cy, [S * 1.5, S * 2.5], `background:${colors[i % colors.length]};`,
          [dx, dy, dx * 1.5, dy + 70 + Math.random() * 40, (Math.random() - 0.5) * 900], 1000 + Math.random() * 400);
      }
    };
    const chips = (x, y) => { // burung mematuk: serpihan kecil
      if (rm.matches) return;
      for (let i = 0; i < 3; i += 1) {
        const dx = (Math.random() - 0.5) * 20;
        spawn('mk-bit', x, y, [S, S], `background:${[PAL.w, PAL.l, PAL.r][i]};`, [dx, -8 - Math.random() * 8, dx * 1.4, 10, 180], 500);
      }
    };
    // Percikan naik (api, kilau emas)
    const sparks = (x, y, n = 6, colors = [PAL.y, PAL.f, '#fff3b0'], rise = 24) => {
      if (rm.matches) return;
      for (let i = 0; i < n; i += 1) {
        const dx = (Math.random() - 0.5) * 26;
        spawn('mk-bit', x, y, [S, S], `background:${colors[i % colors.length]};`,
          [dx * 0.6, -rise * (0.4 + Math.random() * 0.4), dx, -rise * (0.9 + Math.random() * 0.6), 0], 600 + Math.random() * 400);
      }
    };
    const twinkle = (x, y, size = 14, d = 700) => spawn('mk-twinkle', x, y, [size, size], '', [0, 0, 0, 0, 0], d);
    const FX = { sneeze: [[1850, sawdust]], cheer: [[0, confetti], [550, confetti]] };

    // ---- Benda sementara milik gerakan ----
    const prop = (cls, html, w, h, x, y) => {
      const d = document.createElement('div');
      d.className = `mk-prop ${cls}`;
      d.style.cssText = `width:${w}px;height:${h}px;transform:translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      d.innerHTML = html;
      document.body.appendChild(d);
      props.add(d);
      return d;
    };
    const dropProp = (d) => { d.remove(); props.delete(d); };
    const clearProps = () => {
      props.forEach((d) => {
        if (d.dataset.puff) { const [x, y] = d.dataset.puff.split(',').map(Number); puff(x, y, 2); } // api dipadamkan
        if (d.classList.contains('mk-kid')) { d.classList.add('leave'); setTimeout(() => d.remove(), 450); }
        else d.remove();
      });
      props.clear();
    };

    // ---- Burung pelatuk: hinggap agak lama, mematuk 3 kali, lalu diusir dengan pemukul ----
    const birdAway = () => {
      if (!birdOn) return;
      birdOn = false;
      setBird('fly');
      birdNode.style.transition = 'transform 1.1s cubic-bezier(0.5, 0, 0.8, 0.4)';
      birdNode.style.transform = `translate3d(-60px, ${Math.round(p.y - 120)}px, 0)`;
      later(() => setBird(''), 1150, lifeTimers);
    };
    const birdVisit = () => {
      if (rm.matches) { idle(); return; }
      const bx = Math.round(p.x + 7);
      const by = Math.max(0, Math.round(p.y - 14)); // kaki di atas kepala
      birdOn = true;
      acting = 'bird';
      setAct('bird');
      birdNode.style.transition = 'none';
      birdNode.style.transform = `translate3d(${vw() + 20}px, ${by - 70}px, 0)`;
      void birdNode.offsetWidth; // pasang posisi awal dulu, baru terbang
      setBird('fly');
      birdNode.style.transition = 'transform 1.6s cubic-bezier(0.2, 0.7, 0.3, 1)';
      birdNode.style.transform = `translate3d(${bx}px, ${by}px, 0)`;
      later(() => setBird('perch'), 1600);
      const peck = (ms) => {
        later(() => setBird('peck'), ms);
        [100, 400, 700].forEach((d) => later(() => chips(bx + 2, by + BH), ms + d));
        later(() => setBird('perch'), ms + 950);
      };
      peck(2400);
      later(() => setAct('bird-mad'), 3500); // mulai kesal
      peck(4300);
      peck(6000);
      later(() => setAct('swat'), 7100); // diusir dengan pemukul
      later(birdAway, 7350);
      later(() => { acting = ''; setAct(''); idle(); }, 8000);
    };

    // Hentikan jalan (transisi CSS) tepat di posisinya sekarang
    const freeze = () => {
      if (!node.style.transition) return;
      const m = new DOMMatrixReadOnly(getComputedStyle(node).transform);
      p.x = m.m41;
      p.y = m.m42;
      node.style.transition = '';
      put();
    };
    const stopAll = () => {
      timers.forEach(clearTimeout);
      timers.clear();
      cancelAnimationFrame(raf);
      raf = 0;
      freeze();
      acting = '';
      setAct('');
      setSide('');
      birdAway();
      clearProps();
    };
    // Berhenti dari keadaan apa pun yang biasa (jalan / tidur / gerakan) dan siap melakukan hal lain
    const interrupt = () => {
      const was = cur;
      stopAll();
      if (was === 'walk' || was === 'sleep') setFace(0);
      if (was === 'walk' || was === 'sleep') setM('idle');
    };

    // ---- Diam & kegiatan acak ----
    const idle = (delay) => {
      if (rm.matches || document.hidden || life !== 'alive') return;
      later(pick, delay ?? 2500 + Math.random() * 5000);
    };
    const play = (a, then) => {
      acting = a;
      setAct(a);
      (FX[a] || []).forEach(([ms, fn]) => later(fn, ms));
      later(() => { acting = ''; setAct(''); (then || idle)(); }, ACT_MS[a]);
    };
    // Gerakan bertahap: steps = [[ms, tampilan, fungsi]]; tampilan '' = tidak berubah
    const run = (name, steps, total, then) => {
      acting = name;
      steps.forEach(([ms, a, fn]) => later(() => { if (a) setAct(a); if (fn) fn(); }, ms));
      later(() => { acting = ''; setAct(''); setSide(''); (then || idle)(); }, total);
    };
    const walkTo = (x) => {
      const dist = Math.abs(x - p.x);
      if (dist < 4) { idle(); return; }
      const dur = dist / 32; // 32 px/detik
      setFace(x < p.x ? -1 : 1);
      setM('walk');
      node.style.transition = `transform ${dur.toFixed(2)}s linear`;
      p.x = x;
      put();
      later(() => {
        node.style.transition = '';
        setFace(0);
        setM('idle');
        idle();
      }, dur * 1000);
    };
    const walkRandom = () => {
      const [a, b] = range();
      if (b - a < 8) { idle(); return; }
      const dir = p.x - a < 60 ? 1 : b - p.x < 60 ? -1 : Math.random() < 0.5 ? -1 : 1;
      walkTo(Math.min(b, Math.max(a, p.x + dir * (60 + Math.random() * 180))));
    };
    const sleep = () => { setFace(0); setM('sleep'); };
    const sleepDue = () => !worried && mad === 0 && !drag && performance.now() - lastWake > SLEEP_AFTER;

    // Duduk di tepi bar: turun pelan, duduk ±15-23 detik, lalu berdiri lagi
    const sit = () => {
      const d = 14000 + Math.random() * 9000;
      run('sit', [[0, 'sit'], [d, 'situp']], d + 650);
    };

    // Home run: lempar bola, pukul, bola terbang jauh, ditunggu... lalu jatuh tepat di kepalanya
    const homeRun = () => {
      const sx = p.x;
      const sy = p.y;
      const BS = 4 * S; // bola 8 x 8 px
      const T = ([x, y], k = 1) => `translate3d(${Math.round(x - BS / 2)}px, ${Math.round(y - BS / 2)}px, 0) scale(${k})`;
      const hand = [sx + 1.5 * S, sy + 13.5 * S];
      const top = [sx + 3 * S, sy - 13 * S];
      const hit = [sx + 5 * S, sy + 3 * S];
      const tb = document.querySelector('.topbar')?.getBoundingClientRect();
      const far = [Math.max(12, (tb?.left ?? 0) + 18), 8];
      const mid = [(hit[0] + far[0]) / 2, -4];
      const head = [sx + 9 * S, sy - 2 * S];
      const ball = prop('mk-ball', svgText('0 0 4 4', BS, BS, paths(A.BALL)), BS, BS, 0, 0);
      ball.style.transform = T(hand);
      ball.style.opacity = '0';
      const fly = (frames, ms, easing = 'linear') => ball.animate(frames, { duration: ms, easing, fill: 'forwards' });
      run('homerun', [
        [0, 'hr-toss'],
        [250, '', () => {
          ball.style.opacity = '1';
          fly([
            { transform: T(hand), easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
            { transform: T(top), offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.85, 0.4)' },
            { transform: T(hit) },
          ], 1300);
        }],
        [1300, 'hr-swing'],
        [1550, '', () => {
          twinkle(hit[0], hit[1], 18, 350);
          sparks(hit[0], hit[1], 4, [PAL.y, '#ffffff'], 16);
          fly([{ transform: T(hit) }, { transform: T(mid, 0.6), offset: 0.45 }, { transform: T(far, 0.3) }], 2000, 'cubic-bezier(0.15, 0.7, 0.35, 1)');
        }],
        [1800, 'hr-watch'],
        [3550, '', () => { twinkle(far[0], far[1], 14, 800); ball.style.visibility = 'hidden'; }],
        [4300, 'hr-yay'],
        [5400, 'hr-wait'],
        [6400, '', () => {
          ball.style.visibility = '';
          fly([{ transform: T([head[0] - 30, -14], 0.35) }, { transform: T(head) }], 900, 'cubic-bezier(0.55, 0, 0.9, 0.5)');
        }],
        [7300, 'hr-bonk', () => {
          fly([
            { transform: T(head), opacity: 1 },
            { transform: T([head[0] + 24, head[1] - 22]), offset: 0.35, opacity: 1 },
            { transform: T([head[0] + 50, floor() + 30]), opacity: 0 },
          ], 900);
        }],
        [7800, 'hr-dizzy'],
        [8300, '', () => dropProp(ball)],
      ], 10000);
    };

    // Api unggun: menyalakan api, duduk menghangatkan diri... lalu sadar dirinya kayu, panik, memadamkannya
    const camp = () => {
      const sd = pickSide(CAMP_ROOM);
      if (!sd) { idle(); return; }
      const FW = 8 * S;
      const FH = 10 * S;
      const fx = sd === 'r' ? p.x + W + 2 : p.x - 2 - FW;
      const fy = floor() - FH;
      const fc = [fx + FW / 2, fy + FH * 0.55];
      let fire = null;
      const setF = (st) => { if (fire) fire.className = `mk-prop mk-fire ${st}`; };
      if (sd === 'l') setSide('l');
      run('camp', [
        [0, 'camp-build'],
        [450, '', () => {
          fire = prop('mk-fire', svgText('0 0 8 10', FW, FH,
            `<g class="mf-flame"><g class="mf-a">${paths(A.FIRE_A)}</g><g class="mf-b">${paths(A.FIRE_B)}</g></g>`
            + `<g class="mf-logs">${paths(A.FIRE_LOGS)}</g>`), FW, FH, fx, fy);
        }],
        [900, 'camp-light', () => sparks(fc[0], fc[1], 4)],
        [1250, '', () => { sparks(fc[0], fc[1], 5); setF('small'); if (fire) fire.dataset.puff = fc.join(','); }],
        [1700, 'camp-warm', () => setF('on')],
        [2700, '', () => sparks(fc[0], fc[1] - 6, 3)],
        [4000, '', () => sparks(fc[0], fc[1] - 6, 3)],
        [5300, '', () => sparks(fc[0], fc[1] - 6, 3)],
        [6200, 'camp-oops'],
        [7300, 'camp-panic'],
        [8300, 'camp-stomp'],
        [8660, '', () => { setF('small'); puff(fc[0], fc[1], 1); }],
        [9260, '', () => { setF('tiny'); puff(fc[0], fc[1], 1); }],
        [9860, '', () => { setF('out'); if (fire) delete fire.dataset.puff; puff(fc[0], fc[1] - 4, 3); }],
        [10300, 'camp-phew'],
        [10900, '', () => { if (fire) dropProp(fire); }],
      ], 11800);
    };

    // Tamu: si kayu kecil datang, saling melambai, tos dengan pemukul, lalu pulang
    const kidVisit = () => {
      const sd = pickSide(KID_ROOM);
      if (!sd) { idle(); return; }
      const [a, b] = range();
      const KW = 10 * S;
      const KH = 11 * S;
      const ky = floor() - KH;
      const stop = sd === 'r' ? p.x + 33 * S : p.x - 23 * S;
      const start = sd === 'r'
        ? Math.max(stop + 12, Math.min(stop + 90, b + W - KW))
        : Math.min(stop - 12, Math.max(stop - 90, a - 8));
      const contact = [sd === 'r' ? p.x + 33.5 * S : p.x - 13.5 * S, p.y + 11 * S]; // ujung pemukul saat tos
      const near = sd === 'r' ? 'l' : 'r'; // tangan si kecil yang menghadap Groot
      const kid = prop(`mk-kid walk from-${sd}`, svgText('0 0 10 11', KW, KH,
        `<g class="kb-leg-l">${paths(A.KID_LEG_L)}</g><g class="kb-leg-r">${paths(A.KID_LEG_R)}</g>${paths(A.KID_BODY)}`
        + `<g class="kb-arm-l${near === 'l' ? ' kb-near' : ''}" style="transform-origin:0.5px 5px">${paths(A.KID_ARM_L)}</g>`
        + `<g class="kb-arm-r${near === 'r' ? ' kb-near' : ''}" style="transform-origin:9.5px 5px">${paths(A.KID_ARM_R)}</g>`), KW, KH, start, ky);
      const setK = (st) => { kid.className = `mk-prop mk-kid from-${sd} ${st}`; };
      const goTo = (x, ms) => {
        kid.style.transition = `transform ${Math.round(ms)}ms linear, opacity 0.4s`;
        kid.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(ky)}px, 0)`;
      };
      const walkIn = Math.max(900, (Math.abs(start - stop) / 30) * 1000);
      const walkOut = walkIn * 1.2;
      void kid.offsetWidth;
      goTo(stop, walkIn);
      if (sd === 'l') setSide('l');
      const t = walkIn;
      run('kid', [
        [0, 'kid-see'],
        [700, 'kid-look'],
        [t, 'kid-wave', () => setK('wave')],
        [t + 1800, 'kid-five', () => setK('five')],
        [t + 2220, '', () => { twinkle(contact[0], contact[1], 18, 450); sparks(contact[0], contact[1], 5, [PAL.y, '#ffffff', '#ffd1dc'], 16); }],
        [t + 3000, 'kid-love', () => setK('happy')],
        [t + 4300, 'kid-bye', () => { setK('walk bye'); goTo(start, walkOut); }],
        [t + 4300 + walkOut - 450, '', () => kid.classList.add('leave')],
        [t + 4300 + walkOut, '', () => dropProp(kid)],
      ], t + 4300 + walkOut + 200);
    };

    // Sangat langka: berubah jadi kayu emas berlian selama 1 jam
    const goldUp = () => {
      const c = () => [p.x + W / 2, p.y + H / 2];
      const glitter = ['#fff7c2', PAL.y, '#ffffff'];
      run('gold', [
        [0, 'gold-charge', () => sparks(...c(), 8, glitter, 30)],
        [700, '', () => sparks(...c(), 8, glitter, 30)],
        [1400, 'gold-pose', () => {
          const [x, y] = c();
          spawn('mk-flash mk-flash-gold', x, y, [110, 110], '', [0, 0, 0, 0, 0], 600);
          scatter(x, y, [...glitter, '#ffe27a'], 14, 50, 60, 1200, [1, 2]);
          [0, 1, 2].forEach((i) => twinkle(x + (i - 1) * 22, y - 18 - (i % 2) * 10, 12, 700));
          try { localStorage.setItem(GOLD_KEY, String(Date.now() + GOLD_MS)); } catch { /* abaikan */ }
          setGold(true);
        }],
      ], 4000, afterAct);
    };

    const start = (id) => {
      if (id === 'walk') walkRandom();
      else if (id === 'stand') idle();
      else if (id === 'bird') birdVisit();
      else if (id === 'sit') sit();
      else if (id === 'homerun') homeRun();
      else if (id === 'camp') camp();
      else if (id === 'kid') kidVisit();
      else if (id === 'gold') goldUp();
      else play(id);
    };
    const pick = () => {
      if (cur !== 'idle' || acting) return;
      refreshDay();
      if (sleepDue()) { sleep(); return; }
      const calm = mad === 0 && !worried;
      if (calm && !goldNow() && performance.now() - lastHitAt > GOLD_CALM_MS && Math.random() < GOLD_CHANCE) { goldUp(); return; }
      const opts = IDLE.filter(([id, , calmOnly]) => {
        if (worried) return id === 'look' || id === 'stand';
        if (calmOnly && !calm) return false;
        if (id === 'camp') return !!pickSide(CAMP_ROOM);
        if (id === 'kid') return !!pickSide(KID_ROOM);
        return true;
      });
      const weight = ([id, w]) => (id === 'stretch' && dayp !== 'kerja' ? w * 3 : w); // pagi & sore: sering menguap
      let r = Math.random() * opts.reduce((n, o) => n + weight(o), 0);
      const [id] = opts.find((o) => (r -= weight(o)) < 0) || ['stand'];
      start(id);
    };
    const blinkLoop = () => {
      blinkT = setTimeout(() => {
        if (!document.hidden && !rm.matches && life === 'alive' && cur !== 'sleep') {
          setBlink(true);
          setTimeout(() => setBlink(false), 140);
        }
        blinkLoop();
      }, 2500 + Math.random() * 3500);
    };

    // Reaksi dari luar (toast, pindah halaman): hentikan yang sedang dikerjakan lalu bereaksi.
    // Yang sedang tidur hanya ikut bereaksi kalau reaksinya membangunkan (wakes), mis. pindah halaman.
    const react = (a, then, wakes = false) => {
      if (life !== 'alive' || drag || !['idle', 'walk', 'sleep'].includes(cur)) return;
      if (cur === 'sleep' && !wakes) return;
      interrupt();
      setM('idle');
      play(a, then);
    };

    // ---- Terbang dengan jetpack ----
    const land = () => {
      setPose('');
      setM('idle');
      acting = 'land';
      setAct('land');
      later(() => { acting = ''; setAct(''); idle(); }, 300);
    };
    const flyTo = (tx, ty, arc, done) => {
      setM('fly');
      const sx = p.x;
      const sy = p.y;
      const dur = Math.min(1500, Math.max(500, Math.hypot(tx - sx, ty - sy) * 1.5));
      const t0 = performance.now();
      const step = (t) => {
        const u = Math.min(1, (t - t0) / dur);
        const k = u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2;
        p.x = sx + (tx - sx) * k;
        p.y = Math.max(0, sy + (ty - sy) * k - Math.sin(Math.PI * u) * arc);
        put();
        if (u < 1) { raf = requestAnimationFrame(step); return; }
        raf = 0;
        done();
      };
      raf = requestAnimationFrame(step);
    };
    // Kembali ke tempatnya di bar atas (setelah diseret / dipukul di udara)
    const settle = () => {
      const g = groundY();
      const tx = inRange(p.x);
      setPose('');
      if (rm.matches) { p.x = tx; p.y = g; put(); setM('idle'); return; }
      if (p.y > g + 2 || Math.abs(tx - p.x) > 2) { flyTo(tx, g, 18, land); return; }
      if (p.y < g - 2) {
        setM('idle');
        node.style.transition = 'transform 0.18s ease-in';
        p.y = g;
        put();
        later(() => { node.style.transition = ''; land(); }, 190);
        return;
      }
      land();
    };
    const afterAct = () => { if (Math.abs(p.y - groundY()) > 2) settle(); else idle(); };

    // ---- Lonceng: aktivitas baru -> pukul lonceng 3x ----
    const hitBell = () => {
      setM('hit');
      [242, 682, 1122].forEach((ms) => later(() => window.dispatchEvent(new Event(BELL_HIT)), ms));
      later(land, 1360);
    };
    const onBell = (e) => {
      // Sedang tidur: lonceng bergoyang sendiri
      if (rm.matches || drag || document.hidden || life !== 'alive' || cur === 'charge' || cur === 'sleep') return;
      const r = document.querySelector('[data-bell]')?.getBoundingClientRect();
      if (!r || !r.width) return;
      e.detail.handled = true;
      if (cur === 'fly' || cur === 'hit') return; // sudah dalam perjalanan
      interrupt();
      setPose('');
      setFace(0);
      flyTo(clampX(r.left + r.width * 0.3 - A.TIP_X * S), groundY(), 14, hitBell);
    };

    // ---- Dipukul (diklik), meledak, tumbuh lagi ----
    const cool = () => {
      if (life !== 'alive' || mad <= 0 || cur === 'charge') return;
      mad -= 1;
      setAnger(mad);
      if (mad > 0) coolT = setTimeout(cool, COOL_EVERY);
    };
    const boom = (cx, cy) => {
      spawn('mk-flash', cx, cy, [130, 130], '', [0, 0, 0, 0, 0], 450);
      scatter(cx, cy, [PAL.b, PAL.b, PAL.d, PAL.l, PAL.w, PAL.r, PAL.o], 20, 65, 200, 1100);
      spawn('mk-bit mk-bit-bat', cx + 12, cy - 8, [S * 2, S * 11], '', [34, -70, 80, 190, 900], 1300); // pemukulnya ikut terlempar
      puff(cx, cy, 4);
    };
    const placePlant = () => { plant.style.transform = `translate3d(${Math.round(gx)}px, ${Math.round(floor() - PH)}px, 0)`; };
    const reborn = () => {
      if (!rm.matches) {
        const cx = gx + W / 2;
        const top = floor() - PH;
        scatter(cx, top + PH * 0.35, [PAL.L, PAL.D, PAL.H], 16, 45, 110, 1400);
        puff(cx, top + PH * 0.6, 5);
      }
      setPlantShake(false);
      life = 'alive';
      setPhase('alive');
      p.x = gx;
      p.y = groundY();
      put();
      setM('idle');
      play('hop');
    };
    const grow = () => {
      life = 'grow';
      gx = inRange(p.x);
      placePlant();
      setStage(0);
      setPhase('grow');
      STAGE_AT.forEach((ms, i) => later(() => setStage(i + 1), ms, lifeTimers));
      later(() => setPlantShake(true), SHAKE_AT, lifeTimers);
      later(reborn, REBORN_AT, lifeTimers);
    };
    const explode = () => {
      stopAll();
      clearTimeout(coolT);
      setPose('');
      setFace(0);
      setM('charge');
      later(() => {
        if (!rm.matches) boom(p.x + W / 2, p.y + H * 0.55);
        life = 'gone';
        setPhase('gone');
        setM('gone');
        mad = 0;
        setAnger(0);
        later(grow, 900, lifeTimers);
      }, 560, lifeTimers);
    };
    const hitMe = () => {
      lastHitAt = performance.now();
      mad = Math.min(8, mad + 1);
      setAnger(mad);
      clearTimeout(coolT);
      if (mad >= 8) { explode(); return; }
      coolT = setTimeout(cool, COOL_EVERY);
      setM('idle');
      setHitN((n) => n + 1); // pukulan beruntun: animasi terpental diulang dari awal
      acting = 'ouch';
      setAct('ouch');
      later(() => {
        acting = '';
        setAct('');
        if (Math.abs(p.y - groundY()) > 2) settle();
        else idle(900);
      }, 420);
    };
    // Interaksi ramah (lihat FRIENDLY)
    const friendly = (gesture) => {
      const a = FRIENDLY[gesture];
      if (!a || life !== 'alive' || cur === 'charge') return;
      interrupt();
      setM('idle');
      play(a, afterAct);
    };
    // Klik 1x = pukul. Klik 2x cepat saat tenang (dan tidak baru saja dipukul / salto) = salto.
    // Klik beruntun setelah salto dihitung pukulan, jadi klik cepat terus-menerus tetap membuatnya marah.
    const onTap = () => {
      const now = performance.now();
      if (tapT) { clearTimeout(tapT); tapT = 0; lastSpinAt = now; friendly('doubleTap'); return; }
      const friendlyOk = mad === 0 && !worried && cur !== 'sleep' && now - lastHitAt > 2500 && now - lastSpinAt > 1500;
      if (!friendlyOk) { hitMe(); return; }
      tapT = setTimeout(() => { tapT = 0; hitMe(); }, DOUBLE_TAP_MS);
    };

    // ---- Diseret (mouse & layar sentuh) ----
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (life !== 'alive' || cur === 'charge') return;
      e.preventDefault();
      const asleep = cur === 'sleep';
      lastWake = performance.now(); // disentuh = dibangunkan
      interrupt();
      try { node.setPointerCapture(e.pointerId); } catch { /* abaikan */ }
      drag = {
        id: e.pointerId, ox: e.clientX - p.x, oy: e.clientY - p.y, sx: e.clientX, sy: e.clientY,
        lx: e.clientX, ly: e.clientY, lt: e.timeStamp, vx: 0, vy: 0, moved: false, pose: 'hang', still: 0, asleep,
      };
    };
    const move = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
        drag.moved = true;
        clearTimeout(tapT);
        tapT = 0;
        setM('drag');
        setPose('hang');
      }
      const dt = Math.max(1, e.timeStamp - drag.lt);
      drag.vx = drag.vx * 0.6 + ((e.clientX - drag.lx) / dt) * 0.4;
      drag.vy = drag.vy * 0.6 + ((e.clientY - drag.ly) / dt) * 0.4;
      drag.lx = e.clientX;
      drag.ly = e.clientY;
      drag.lt = e.timeStamp;
      p.x = clampX(e.clientX - drag.ox);
      p.y = Math.min(Math.max(0, e.clientY - drag.oy), window.innerHeight - H);
      put();
      if (rm.matches) return;
      // Bergerak -> jetpack menyala (berusaha terbang kembali ke atas); diam -> kaki menendang-nendang
      if (Math.hypot(drag.vx, drag.vy) > 0.12 && drag.pose !== 'jet') {
        drag.pose = 'jet';
        setPose('jet');
      }
      clearTimeout(drag.still);
      drag.still = setTimeout(() => {
        if (!drag) return;
        drag.pose = 'hang';
        drag.vx = 0;
        drag.vy = 0;
        setPose('hang');
      }, 220);
    };
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      clearTimeout(d.still);
      if (d.moved) settle();
      else if (d.asleep) play('wake'); // menyentuh yang sedang tidur hanya membangunkannya (bukan memukul)
      else onTap();
    };
    // Disorot mouse: tersipu & melambai (hanya mouse; HP tidak punya "sorot")
    const enter = (e) => {
      if (e.pointerType !== 'mouse' || life !== 'alive') return;
      setHover(true);
      if (cur === 'idle' && !acting && mad === 0 && !worried && !drag) friendly('hover');
    };
    const leave = () => setHover(false);

    // ---- Mengetik = aktivitas (menunda tidur), tapi tidak membangunkan yang sedang tidur. Mata mengikuti mouse ----
    const wasActive = () => { if (life === 'alive' && cur !== 'sleep') lastWake = performance.now(); };
    const onKey = () => wasActive();
    const onInput = (e) => { if (editable(e.target)) wasActive(); }; // papan ketik di layar HP kadang hanya mengirim "input"
    const onMove = (e) => {
      if (life !== 'alive' || cur === 'sleep' || e.pointerType === 'touch') return;
      const dx = e.clientX - (p.x + W / 2);
      const dy = e.clientY - (p.y + 10 * S);
      let lx = 0;
      let ly = 0;
      if (Math.abs(dx) < 300 && dy > -80 && dy < 220) {
        lx = dx < -14 ? -1 : dx > 14 ? 1 : 0;
        ly = dy > 30 ? 1 : 0;
      }
      const key = `${lx},${ly}`;
      if (key !== lookKey) {
        lookKey = key;
        setLookX(lx);
        setLookY(ly);
      }
    };

    // ---- Reaksi terhadap aplikasi ----
    let lastToast = 0;
    let firstToasts = true;
    const unsubToast = subscribeToasts((items) => {
      const fresh = items.filter((t) => t.id > lastToast);
      items.forEach((t) => { lastToast = Math.max(lastToast, t.id); });
      if (firstToasts) { firstToasts = false; return; }
      if (fresh.some((t) => t.type === 'error')) react('flinch');
      else if (fresh.some((t) => t.type === 'success') && mad < 3) react('cheer');
    });
    const unsubNet = onNetChange((ok) => {
      worried = !ok;
      setWorry(!ok);
      if (!ok) react('flinch');
    });
    api.current = { page: () => { if (cur === 'sleep') return; lastWake = performance.now(); react('surprise', undefined, true); } };
    // Hanya saat pengembangan (npm run dev): coba gerakan dari konsol, mis. __maskot.play('camp')
    if (import.meta.env.DEV) {
      window.__maskot = {
        play: (a) => { if (life === 'alive' && !drag) { interrupt(); setM('idle'); start(a); } },
        bird: () => window.__maskot?.play('bird'),
        sleep: () => { if (life === 'alive' && !drag) { interrupt(); sleep(); } },
        gold: (onOff = true) => {
          if (onOff) { window.__maskot?.play('gold'); return; }
          try { localStorage.removeItem(GOLD_KEY); } catch { /* abaikan */ }
          setGold(false);
        },
        at: (x) => { if (life === 'alive' && !drag) { interrupt(); p.x = inRange(x); p.y = groundY(); put(); idle(); } },
        state: () => ({ mode: cur, acting, mad, worried, dayp, life, gold: goldNow() }),
      };
    }

    // ---- Tab disembunyikan, ukuran layar / judul halaman berubah ----
    const onVis = () => {
      if (document.hidden) {
        if (cur === 'idle' || cur === 'walk') {
          const wasWalking = cur === 'walk';
          stopAll();
          if (wasWalking) { setFace(0); setM('idle'); }
        }
      } else if (cur === 'idle') {
        // Kembali ke tab: kalau sudah 2 menit sejak terakhir dibangunkan, ia sudah tertidur
        if (sleepDue()) sleep();
        else idle();
      }
    };
    const onResize = () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        if (life === 'grow') { gx = inRange(gx); placePlant(); return; }
        if (life !== 'alive' || !['idle', 'walk', 'sleep'].includes(cur)) return;
        const was = cur;
        stopAll();
        if (was === 'walk') { setFace(0); setM('idle'); }
        p.x = inRange(p.x);
        p.y = groundY();
        put();
        if (was !== 'sleep') idle();
      }, 150);
    };
    const onMotion = () => {
      if (!rm.matches) { idle(); return; }
      stopAll();
      setFace(0);
      setM('idle');
      p.y = groundY();
      put();
    };

    // Mulai di ujung kanan ruang kosong, dekat lonceng
    p.x = range()[1];
    p.y = groundY();
    put();
    birdNode.style.transform = 'translate3d(-100px, -100px, 0)';
    idle(1500);
    blinkLoop();

    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('pointerenter', enter);
    node.addEventListener('pointerleave', leave);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('keydown', onKey, { passive: true });
    window.addEventListener('input', onInput, { passive: true, capture: true });
    window.addEventListener('resize', onResize);
    window.addEventListener(BELL_NEW, onBell);
    document.addEventListener('visibilitychange', onVis);
    rm.addEventListener?.('change', onMotion);
    // Menu samping dibuka / ditutup, atau judul halaman berganti -> ruang kosong di bar atas berubah
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ['.topbar', '.topbar-left'].forEach((sel) => { const n = document.querySelector(sel); if (n) ro?.observe(n); });

    return () => {
      timers.forEach(clearTimeout);
      lifeTimers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      clearTimeout(blinkT);
      clearTimeout(resizeT);
      clearTimeout(coolT);
      clearTimeout(tapT);
      if (drag) clearTimeout(drag.still);
      bits.forEach((b) => b.remove());
      props.forEach((d) => d.remove());
      unsubToast();
      unsubNet();
      api.current = null;
      if (import.meta.env.DEV) delete window.__maskot;
      document.documentElement.classList.remove('has-maskot');
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
      node.removeEventListener('pointerenter', enter);
      node.removeEventListener('pointerleave', leave);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('input', onInput, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener(BELL_NEW, onBell);
      document.removeEventListener('visibilitychange', onVis);
      rm.removeEventListener?.('change', onMotion);
      ro?.disconnect();
    };
  }, []);

  // Kayu emas: kembali biasa setelah 1 jam; ikut berubah kalau tab lain berubah
  useEffect(() => {
    if (!gold) return undefined;
    let t = 0;
    const check = () => {
      const left = goldUntil() - Date.now();
      if (left <= 0) setGold(false);
      else t = setTimeout(check, Math.min(left + 100, 60000));
    };
    check();
    return () => clearTimeout(t);
  }, [gold]);
  useEffect(() => {
    const onStorage = (e) => { if (e.key === GOLD_KEY) setGold(goldNow()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Pindah halaman -> kaget
  const lastPath = useRef(path);
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    api.current?.page();
  }, [path]);

  // ---- Wajah sesuai keadaan ----
  const mood = anger >= 5 ? 3 : anger >= 3 ? 2 : anger >= 1 ? 1 : 0; // tenang, kesal, marah, murka
  const ouch = act === 'ouch' || act === 'hr-bonk';
  const dizzy = act === 'hr-dizzy';
  const happy = HAPPY_ACTS.has(act);
  const shocked = SHOCK_ACTS.has(act);
  const annoyed = act === 'bird-mad' || act === 'swat';
  const fierce = act === 'camp-stomp';
  const relief = act === 'camp-phew';
  const nervous = (worry || act === 'flinch' || act === 'camp-panic') && mode !== 'sleep';

  let eyes = A.EYES;
  if (ouch) eyes = A.EYES_OUCH;
  else if (dizzy) eyes = A.EYES_DIZZY;
  else if (mode === 'sleep' || act === 'sneeze' || act === 'stretch' || relief || blink) eyes = A.EYES_SHUT;
  else if (happy) eyes = A.EYES_HAPPY;
  else if (daypart === 'pagi' && mood === 0 && !nervous) eyes = A.EYES_SLEEPY;

  let brow = null;
  if (!ouch && !dizzy) {
    if (nervous) brow = A.BROW_W;
    else if (mood >= 2 || fierce) brow = A.BROW_B;
    else if (mood === 1 || annoyed) brow = A.BROW_A;
  }

  let mouth = A.MOUTHS[mood];
  if (ouch || mode === 'drag') mouth = A.MOUTH_O;
  else if (mode === 'hit') mouth = mood >= 2 ? A.GRIT : A.MOUTH_O;
  else if (mode === 'sleep') mouth = A.SNORE;
  else if (act === 'sneeze' || shocked || act === 'hr-watch') mouth = A.MOUTH_O;
  else if (act === 'stretch') mouth = A.YAWN;
  else if (dizzy) mouth = A.WAVY;
  else if (fierce) mouth = A.GRIT;
  else if (happy) mouth = A.HAPPY;
  else if (nervous) mouth = A.WAVY;
  else if (annoyed) mouth = A.FLAT;

  const cozy = act === 'camp-warm' || act === 'kid-wave' || act === 'kid-love';
  const blush = (hover && mood === 0 && !nervous) || cozy ? A.BLUSH_BIG : A.BLUSH;
  const sweat = nervous || act === 'camp-oops' || relief;
  const eyeX = face || lookX;
  const eyeY = mode === 'sleep' ? 0 : lookY;
  const goldF = gold ? 'url(#mk-gold)' : undefined;

  const cls = [
    'maskot',
    `m-${mode}`,
    pose && `p-${pose}`,
    act && `a-${act}`,
    anger >= 7 && 'ang-max',
    worry && 'worry',
    side === 'l' && 'flip',
    gold && 'is-gold',
    phase !== 'alive' && 'is-gone',
  ].filter(Boolean).join(' ');

  return (
    <>
      <div ref={el} className={cls} style={{ '--s': S, width: W, height: H }} title="Klik untuk memukul · Klik 2x untuk salto · Geser untuk memindahkan" aria-hidden="true">
        <span className="mk-shadow" />
        <div key={act === 'ouch' ? `h${hitN}` : 'n'} className="mk-sprite">
          <svg viewBox="0 0 20 23" width={W} height={H} shapeRendering={gold ? 'geometricPrecision' : 'crispEdges'}>
            {gold && <GoldDefs />}
            <g filter={goldF}>
              <g className="mk-jet">
                <Layer d={A.TANKS} />
                <g className="mk-fl-a"><Layer d={A.FLAME_A} /></g>
                <g className="mk-fl-b"><Layer d={A.FLAME_B} /></g>
              </g>
              <g className="mk-leg-l"><Layer d={A.LEG_L} /></g>
              <g className="mk-leg-r"><Layer d={A.LEG_R} /></g>
              <Layer d={A.BODY} />
              <path className="mk-tint" fill="#ff2a1a" style={{ opacity: TINTS[anger] || 0 }} d={A.TINT} />
            </g>
            {gold ? (
              <g className="mk-face-gold">
                {GOLD_FACE.get(blush)}
                <g className="mk-eyes" style={{ transform: `translate(${eyeX * GOLD_EYE_STEP}px, ${eyeY * GOLD_EYE_STEP}px)` }}>{GOLD_FACE.get(eyes)}</g>
                {brow && GOLD_FACE.get(brow)}
                {GOLD_FACE.get(mouth)}
              </g>
            ) : (
              <>
                <Layer d={blush} />
                <g className="mk-eyes" style={{ transform: `translate(${eyeX}px, ${eyeY}px)` }}><Layer d={eyes} /></g>
                {brow && <Layer d={brow} />}
                <Layer d={mouth} />
              </>
            )}
            <g filter={goldF}>
              <g className="mk-arm-l"><Layer d={A.ARM_L} /></g>
              <g className="mk-arm-r"><Layer d={A.ARM_R} /></g>
              <g className="mk-bat"><Layer d={A.BAT} /></g>
              {act === 'balance' && <g className="mk-bat-head"><Layer d={A.BAT_HEAD} /></g>}
            </g>
            {gold && <Diamond />}
            {anger >= 2 && <Layer d={A.VEIN} />}
            {mood === 3 && (
              <>
                <g className="mk-steam-a"><Layer d={A.STEAM_A} /></g>
                <g className="mk-steam-b"><Layer d={A.STEAM_B} /></g>
              </>
            )}
            {sweat && <g className="mk-sweat"><Layer d={A.SWEAT} /></g>}
            {shocked && <g className="mk-excl"><Layer d={A.EXCL} /></g>}
            {(act === 'spin' || act === 'kid-love') && <g className="mk-heart"><Layer d={A.HEART} /></g>}
            {mode === 'sleep' && (
              <>
                <g className="mk-z1"><Layer d={A.ZZ_A} /></g>
                <g className="mk-z2"><Layer d={A.ZZ_B} /></g>
              </>
            )}
            {act === 'polish' && <g className="mk-sparkle"><Layer d={A.SPARKLE} /></g>}
            {act === 'ouch' && <g className="mk-pow"><Layer d={A.POW} /></g>}
            {act === 'hr-bonk' && <g className="mk-pow-top"><Layer d={A.POW_TOP} /></g>}
            {dizzy && (
              <>
                <g className="mk-star-a"><Layer d={A.STAR} /></g>
                <g className="mk-star-b"><Layer d={A.STAR} /></g>
              </>
            )}
            {gold && [[-2, 4], [21, 7], [3, 21], [17, -3]].map(([x, y], i) => (
              <g key={i} transform={`translate(${x} ${y})`}><path className={`mk-gs mk-gs${i}`} d={SPARK} fill="#fffbe8" /></g>
            ))}
          </svg>
        </div>
      </div>
      <div ref={plantEl} className={`mk-plant ${phase === 'grow' ? 'on' : ''} ${plantShake ? 'shake' : ''}`} style={{ width: W, height: PH }} aria-hidden="true">
        <div className="mk-plant-sway">
          <svg key={stage} className="mk-grow" viewBox="0 0 20 28" width={W} height={PH} shapeRendering="crispEdges">
            <Layer d={A.PLANT[stage]} />
          </svg>
        </div>
      </div>
      <div ref={birdEl} className={`mk-bird ${bird ? `on ${bird}` : ''}`} style={{ width: BW, height: BH }} aria-hidden="true">
        <svg viewBox="0 0 10 7" width={BW} height={BH} shapeRendering="crispEdges">
          <Layer d={A.BIRD} />
          <g className="mk-wing"><Layer d={A.BIRD_WING} /></g>
        </svg>
      </div>
    </>
  );
}
