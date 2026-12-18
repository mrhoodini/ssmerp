// Gambar maskot "Groot" si kayu (pixel-art). 1 huruf = 1 piksel, "." = kosong.
// Si kayu: kotak 20 x 23 piksel (bagian lain seperti pemukul & uap boleh keluar dari kotak).
// Pohon: 20 x 28 piksel. Burung pelatuk: 10 x 7 piksel. Si kayu kecil (tamu): 10 x 11 piksel.

export const S = 2; // 1 piksel gambar = 2 px layar (si kayu 40 x 46 px, muat di bar atas)
export const W = 20 * S;
export const H = 23 * S;
export const PH = 28 * S; // tinggi gambar pohon
export const BW = 10 * S; // burung
export const BH = 7 * S;

export const PAL = {
  o: '#3a2312', // garis tepi
  w: '#ecca8f', // permukaan potongan kayu
  r: '#c7965a', // lingkar tahun
  d: '#6e4421', // kulit kayu gelap
  b: '#8f5b2c', // kulit kayu
  l: '#b07740', // kilap kulit kayu
  k: '#1c110a', // mata & alis
  e: '#ffffff', // kilau mata / putih
  p: '#e98b74', // pipi
  m: '#4a2210', // mulut
  t: '#fff7ea', // gigi
  v: '#e0262b', // merah (tanda marah, hati, jambul burung, jahitan bola)
  S: '#aab2ba', // uap
  G: '#7d8894', // abu-abu (huruf Z, sisi gelap tabung, tuts papan ketik)
  g: '#b9c2cc', // tabung jetpack
  s: '#d8432b', // garis merah jetpack
  n: '#4b5563', // corong jetpack, paruh & kaki burung
  B: '#e2ad69', // pemukul
  h: '#8a3f1d', // pegangan pemukul
  y: '#ffd84a', // kuning (api, bintang, kilau)
  f: '#ff8f1f', // api oranye
  R: '#e2461d', // api merah
  c: '#8ccdf7', // keringat
  C: '#e8f6ff', // kilau keringat
  u: '#7a5634', // tanah
  U: '#5b3d22', // tanah gelap
  q: '#5f9a3c', // batang tunas
  L: '#55b04a', // daun
  D: '#2f7d32', // daun gelap
  H: '#9bdc72', // kilap daun
};

// Ubah baris huruf jadi satu <path> per warna (sedikit elemen = ringan digambar)
export function px(rows, x0 = 0, y0 = 0) {
  const out = {};
  rows.forEach((row, j) => {
    let i = 0;
    while (i < row.length) {
      const ch = row[i];
      if (ch === '.') { i += 1; continue; }
      let n = 1;
      while (row[i + n] === ch) n += 1;
      if (!out[ch]) out[ch] = [];
      out[ch].push(`M${x0 + i} ${y0 + j}h${n}v1h-${n}z`);
      i += n;
    }
  });
  return out;
}
const mirror = (rows) => rows.map((r) => r.padEnd(20, '.').split('').reverse().join(''));
const join = (...parts) => {
  const out = {};
  parts.forEach((p) => Object.entries(p).forEach(([c, d]) => { out[c] = (out[c] || []).concat(d); }));
  return out;
};

// ---- Badan ----
const BODY_ROWS = [
  '......oooooooo......',
  '....oowwwwwwwwoo....',
  '...owwrrrrrrrrwwo...',
  '...owrwwrrrrwwrwo...',
  '...owwrrrrrrrrwwo...',
  '...oddwwwwwwwwddo...',
  '...olbddddddddbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...olbdbbbbbbbbdo...',
  '...olbdbbbbdbbbdo...',
  '...olbdbbbbdbbbdo...',
  '...olbbbbbbdbbbdo...',
  '...olbbbbbbbbbbdo...',
  '...oodbbbbbbbbdoo...',
  '.....oooooooooo.....',
];
export const BODY = px(BODY_ROWS);
export const TINT = px(BODY_ROWS.map((r) => r.replace(/[^.]/g, 'x'))).x.join(''); // siluet untuk rona merah
export const LEG_L = px(['......oo', '......oo', '.....ooo'], 0, 20);
export const LEG_R = px(['............oo', '............oo', '............ooo'], 0, 20);
export const ARM_L = px(['..o', '.oo', '.o'], 0, 11);
export const ARM_R = px(['.................o', '.................oo', '..................o'], 0, 11);

// ---- Wajah ----
export const BLUSH = px(['.....pp......pp'], 0, 11);
export const BLUSH_BIG = px(['....ppp......ppp', '.....pp......pp'], 0, 11); // tersipu
export const EYES = px(['......ke....ke', '......kk....kk'], 0, 9);
export const EYES_SHUT = px(['......kk....kk'], 0, 10);
export const EYES_SLEEPY = px(['......dd....dd', '......kk....kk'], 0, 9); // setengah terpejam
export const EYES_OUCH = px(['......k......k', '.......k....k', '......k......k'], 0, 8); // > <
export const EYES_HAPPY = px(['.......k....k', '......k.k..k.k'], 0, 9); // ^ ^
export const EYES_DIZZY = px(['......k.k..k.k', '.......k....k', '......k.k..k.k'], 0, 8); // x x (pusing)
export const BROW_A = px(['......kk....kk'], 0, 8); // kesal
export const BROW_B = px(['.....k........k', '......kk....kk'], 0, 7); // marah
export const BROW_W = px(['.......k....k', '......k......k'], 0, 7); // cemas
export const SMILE = px(['........m..m', '.........mm'], 0, 11);
export const FLAT = px(['........mmmm'], 0, 12);
export const FROWN = px(['.........mm', '........m..m'], 0, 11);
export const GRIT = px(['........mttm', '........mmmm'], 0, 11);
export const WAVY = px(['........m.m', '.........m.m'], 0, 11);
export const MOUTH_O = px(['.........mm', '.........mm'], 0, 11);
export const HAPPY = px(['........mmmm', '.........mm'], 0, 11);
export const YAWN = px(['.........mm', '........mmmm', '........mmmm', '.........mm'], 0, 10);
export const SNORE = px(['.........mm'], 0, 12);
export const MOUTHS = [SMILE, FLAT, FROWN, GRIT]; // per tingkat marah: tenang, kesal, marah, murka

// ---- Tanda-tanda di sekitar kepala ----
export const VEIN = px(['v.v', '...', 'v.v'], 3, -3);
export const STEAM_A = px(['SS', 'SS'], 4, -5);
export const STEAM_B = px(['SS', 'SS'], 13, -6);
export const POW = px(['f.y.f', '.yyy.', 'yyRyy', '.yyy.', 'f.y.f'], -3, 1);
export const POW_TOP = px(['f.y.f', '.yyy.', 'yyRyy', '.yyy.', 'f.y.f'], 8, -7); // benjol: bola jatuh di kepala
export const EXCL = px(['vv', 'vv', 'vv', '..', 'vv'], 9, -10); // !
export const HEART = px(['.v.v.', 'vvvvv', '.vvv.', '..v..'], 7, -10);
export const SWEAT = px(['.c', 'cC', 'cc'], 16, 3);
export const ZZ_A = px(['GGG', '.G.', 'GGG'], 14, -4);
export const ZZ_B = px(['GGGG', '..G.', '.G..', 'GGGG'], 17, -9);
export const SPARKLE = px(['.y.', 'yey', '.y.'], 1, 3);
export const STAR = px(['.y.', 'yyy', '.y.'], 3, -5); // bintang pusing (berputar di atas kepala)

// ---- Jetpack ----
const TANK = ['.oo', 'ogg', 'ogG', 'oss', 'ogG', 'ogG', 'ooo', '.nn'];
export const TANKS = join(px(TANK, 0, 5), px(mirror(TANK), 0, 5));
const FL_A = ['.yy', '.fy', '.Rf', '..R'];
const FL_B = ['.yy', '.yf', '.fR', '.R'];
export const FLAME_A = join(px(FL_A, 0, 13), px(mirror(FL_A), 0, 13));
export const FLAME_B = join(px(FL_B, 0, 13), px(mirror(FL_B), 0, 13));

// ---- Pemukul ----
// Di tangan kanan (berputar di bahu: 17.5, 11)
export const BAT = px([
  '.................oo.',
  '................oBBo',
  '................oBBo',
  '................oBBo',
  '................oBBo',
  '.................oBo',
  '.................oBo',
  '.................oBo',
  '.................oBo',
  '.................oho',
  '.................ooo',
  '..................o',
  '..................o',
  '.................o',
  '.................o',
  '.................o',
], 0, -5);
// Berdiri di atas kepala (atraksi keseimbangan); ujung bawahnya di (10, 0)
export const BAT_HEAD = px(['.oo.', 'oBBo', 'oBBo', 'oBBo', 'oBBo', '.oBo', '.oBo', '.oBo', '.oBo', '.oBo', '.oho', '.ooo'], 8, -12);
// Ujung pemukul saat mengenai lonceng (putar 55°), dari pojok kiri atas gambar, dalam piksel gambar
const HIT_ANGLE = (55 * Math.PI) / 180;
export const TIP_X = 17.5 + 0.5 * Math.cos(HIT_ANGLE) + 13.5 * Math.sin(HIT_ANGLE);

// ---- Bola (home run): 4 x 4 piksel ----
export const BALL = px(['.oo.', 'oeeo', 'oevo', '.oo.']);

// ---- Api unggun: 8 x 10 piksel (api 2 bingkai bergantian + kayu bakar) ----
export const FIRE_A = px(['...R....', '..Rf.R..', '..fyRf..', '.Rfyyf..', '.fyyyfR.', '.fyeyyf.', '..fyyf..']);
export const FIRE_B = px(['....R...', '..R.fR..', '..fRyf..', '..fyyfR.', '.Rfyyyf.', '.fyyeyf.', '..fyyf..']);
export const FIRE_LOGS = px(['ob....bo', '.obbbbo.', 'obddddbo', '.oooooo.'], 0, 6);

// ---- Si kayu kecil (tamu): 10 x 11 piksel ----
export const KID_BODY = px([
  '..oooooo..',
  '.owwrrwwo.',
  '.owrwwrwo.',
  '.oddwwddo.',
  '.olbbbbdo.',
  '.olkbbkdo.',
  '.opbmmbpo.',
  '.olbbbbdo.',
  '..oooooo..',
]);
export const KID_LEG_L = px(['...o', '..oo'], 0, 9);
export const KID_LEG_R = px(['......o', '......oo'], 0, 9);
export const KID_ARM_L = px(['o', 'o'], 0, 5);
export const KID_ARM_R = px(['o', 'o'], 9, 5);

// ---- Burung pelatuk (menghadap kiri) ----
export const BIRD = px([
  '...vv.....',
  '..vkkk....',
  'nnkekk....',
  '...kkkkk..',
  '...kekekk.',
  '....kkkkkk',
  '.....n.n..',
]);
export const BIRD_WING = px(['......kk', '.....kek'], 0, 1); // sayap terangkat (terbang)

// ---- Tumbuh lagi: 0 benih, 1 tunas, 2 bibit, 3 pohon muda, 4 pohon remaja, 5 pohon besar ----
const GROUND = ['.......uuuuuu.......', '.....uUuuuuuuUu.....'];
const grid = () => Array.from({ length: 28 }, () => Array(20).fill('.'));
const draw = (g, rows, y0) => rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') g[y0 + j][i] = ch; }));
const toPx = (g) => px(g.map((r) => r.join('')));

function sprout(stage) {
  const g = grid();
  if (stage === 0) draw(g, ['.........oo.........', '........olbo........'], 24);
  if (stage === 1) draw(g, ['.......LL.LL........', '........LqL.........', '.........q..........', '.........q..........'], 22);
  if (stage === 2) {
    draw(g, [
      '.........H..........',
      '.........qLLL.......',
      '.........q.LL.......',
      '......LLLq..........',
      '.......LLq..........',
      '.........q..........',
      '.........q..........',
      '.........q..........',
      '.........q..........',
    ], 17);
  }
  draw(g, GROUND, 26);
  return toPx(g);
}

function tree(tw, top, bot, rx, face) {
  const g = grid();
  const cy = (top + bot + 1) / 2;
  const ry = (bot - top + 1) / 2;
  const inC = (x, y) => y >= top && y <= bot && ((x + 0.5 - 10) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  const x0 = 10 - tw / 2;
  const x1 = 9 + tw / 2;
  for (let y = bot - 2; y <= 25; y += 1) {
    for (let x = x0; x <= x1; x += 1) g[y][x] = tw >= 4 && (x === x0 || x === x1) ? 'o' : (x - x0) % 3 === 1 ? 'd' : 'b';
  }
  if (tw >= 4) { g[25][x0 - 1] = 'o'; g[25][x1 + 1] = 'o'; }
  for (let y = top; y <= bot; y += 1) {
    for (let x = 0; x < 20; x += 1) {
      if (!inC(x, y)) continue;
      const edge = !inC(x - 1, y) || !inC(x + 1, y) || !inC(x, y - 1) || !inC(x, y + 1);
      const dx = (x + 0.5 - 10) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (edge) g[y][x] = 'D';
      else if (dx + dy < -0.7 && (x + y) % 2 === 0) g[y][x] = 'H';
      else g[y][x] = (x * 7 + y * 3) % 11 === 0 ? 'D' : 'L';
    }
  }
  if (face) { g[22][x0 + 1] = 'k'; g[22][x1 - 1] = 'k'; } // mata tertidur: sebentar lagi jadi si kayu
  draw(g, GROUND, 26);
  return toPx(g);
}
export const PLANT = [sprout(0), sprout(1), sprout(2), tree(2, 9, 17, 4.6), tree(4, 4, 18, 6.6), tree(6, 0, 19, 9.6, true)];
