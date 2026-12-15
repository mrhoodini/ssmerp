// ---------------------------------------------------------------------------
// Export Excel Laporan Stok Log — satu sheet per bulan, susunan sama dengan Excel "SSM Stok Log 2026":
//   judul "LAPORAN STOCK LOG HARIAN {BULAN} {TAHUN}", kolom TANGGAL | MASUK | KELUAR | JUAL | STOCK,
//   baris SALDO AWAL, satu baris per pergerakan, baris Total, Diameter Rata-rata, dan kolom tanda tangan.
// Ditambah sheet "STOK & AGING": No Induk yang masih ada stok di akhir periode, umur sejak tgl masuk, jenis kayu, panjang.
// (Sejak Desember 2026 label "P.260" dihapus: panjang log sekarang dicatat per No Induk.)
// Angka ditulis sebagai nilai (bukan rumus), dihitung di utils/stokLog.js.
// ---------------------------------------------------------------------------
const { createWorkbook } = require('./xlsx');
const { ledger, agingStok, todayYmd } = require('./stokLog');

const NAVY = '1D3A5E';
const NAVY2 = '2A4B7E';
const INK = '181C1F';
const MUTED = '52647C';
const TOT = 'EBF0F9';
const ALT = 'F9FBFD';
const WHITE = 'FFFFFF';
const F_INT = '#,##0';
const F_VOL = '#,##0.000';
const F_DATE = 'dd/mm/yyyy';
const BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];

const serial = (ymd) => Math.round(new Date(`${ymd}T00:00:00Z`).getTime() / 86400000) + 25569;
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();

// [{ y, m, from, to }] bulan-bulan yang tersentuh rentang
function monthsOf(from, to) {
  const out = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4));
  const em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) {
    const a = `${y}-${pad(m)}-01`;
    const b = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
    out.push({ y, m, from: a < from ? from : a, to: b > to ? to : b });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

function sheetBulan(wb, mo, lap) {
  const hasJual = lap.total.jualRows > 0;
  const sh = wb.addSheet(`${BULAN[mo.m - 1]} ${mo.y}`);
  // kolom: A tanggal | B-D masuk | E-G keluar | [H-J jual] | stock
  const cJ = 7;
  const cS = hasJual ? 10 : 7;
  const lastCol = cS + 1;
  [13, 11, 8, 10, 11, 8, 10].forEach((w, c) => sh.width(c, w));
  if (hasJual) [11, 8, 10].forEach((w, i) => sh.width(cJ + i, w));
  sh.width(cS, 10);
  sh.width(cS + 1, 12);

  const span = (r, c1, c2, v, spec) => {
    sh.set(r, c1, v, spec);
    for (let c = c1 + 1; c <= c2; c += 1) sh.style(r, c, spec);
    if (c2 > c1) sh.merge(r, c1, r, c2);
  };
  span(1, 0, lastCol, 'CV. SINAR SENGON MAS', { bold: true, size: 14, color: NAVY, h: 'center' });
  span(2, 0, lastCol, 'Kecombron, Bedagas, Kecamatan Pengadegan, Kabupaten Purbalingga', { size: 9, color: MUTED, h: 'center' });
  span(4, 0, lastCol, `LAPORAN STOCK LOG HARIAN ${BULAN[mo.m - 1]} ${mo.y}`, { bold: true, size: 12, color: NAVY, h: 'center' });

  const head = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center' };
  const sub = { bold: true, color: WHITE, fill: NAVY2, border: true, h: 'center' };
  sh.set(6, 0, 'TANGGAL', head); sh.style(7, 0, head); sh.merge(6, 0, 7, 0);
  span(6, 1, 3, 'MASUK', head);
  span(6, 4, 6, 'KELUAR', head);
  if (hasJual) span(6, cJ, cJ + 2, 'JUAL', head);
  span(6, cS, cS + 1, 'STOCK', head);
  const subs = ['No Induk', 'PCS', 'VOLUME', 'No Induk', 'PCS', 'VOLUME'];
  if (hasJual) subs.push('No Induk', 'PCS', 'VOLUME');
  subs.push('PCS', 'VOLUME');
  subs.forEach((t, i) => sh.set(7, 1 + i, t, sub));
  sh.height(6, 18);

  const cell = (fill, extra) => ({ color: INK, fill, border: true, ...extra });
  const saldo = { bold: true, color: NAVY, fill: TOT, border: true };
  let r = 8;
  sh.set(r, 0, 'SALDO AWAL', { ...saldo, h: 'left' });
  for (let c = 1; c < cS; c += 1) sh.style(r, c, saldo);
  sh.set(r, cS, lap.awal.pcs, { ...saldo, h: 'right', numFmt: F_INT });
  sh.set(r, cS + 1, lap.awal.volume, { ...saldo, h: 'right', numFmt: F_VOL });
  r += 1;

  lap.rows.forEach((e, i) => {
    const f = i % 2 ? ALT : WHITE;
    sh.set(r, 0, serial(e.tgl), cell(f, { h: 'center', numFmt: F_DATE }));
    for (let c = 1; c < cS; c += 1) sh.style(r, c, cell(f, {}));
    const base = e.t === 'masuk' ? 1 : e.t === 'keluar' ? 4 : cJ;
    const noVal = e.no !== null && e.no !== undefined && /^\d+$/.test(String(e.no)) ? Number(e.no) : e.no || '';
    sh.set(r, base, noVal, cell(f, { h: 'center' }));
    sh.set(r, base + 1, e.pcs, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, base + 2, e.volume, cell(f, { h: 'right', numFmt: F_VOL }));
    sh.set(r, cS, e.stokPcs, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, cS + 1, e.stokVol, cell(f, { h: 'right', numFmt: F_VOL }));
    r += 1;
  });

  const tot = { bold: true, color: NAVY, fill: TOT, border: true };
  sh.set(r, 0, 'Total', { ...tot, h: 'left' });
  for (let c = 1; c <= lastCol; c += 1) sh.style(r, c, tot);
  sh.set(r, 2, lap.total.masukPcs, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(r, 3, lap.total.masukVol, { ...tot, h: 'right', numFmt: F_VOL });
  sh.set(r, 5, lap.total.keluarPcs, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(r, 6, lap.total.keluarVol, { ...tot, h: 'right', numFmt: F_VOL });
  if (hasJual) {
    sh.set(r, cJ + 1, lap.total.jualPcs, { ...tot, h: 'right', numFmt: F_INT });
    sh.set(r, cJ + 2, lap.total.jualVol, { ...tot, h: 'right', numFmt: F_VOL });
  }
  sh.set(r, cS, lap.akhir.pcs, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(r, cS + 1, lap.akhir.volume, { ...tot, h: 'right', numFmt: F_VOL });
  r += 1;
  sh.set(r, cS - 2 < 4 ? 4 : cS - 2, `Diameter Rata-rata ${BULAN[mo.m - 1]}`, { bold: true, size: 9, color: MUTED });
  sh.set(r, lastCol, lap.diameter === null ? '-' : Math.round(lap.diameter * 100) / 100, { bold: true, color: NAVY, h: 'right', numFmt: '0.00' });

  // Kolom tanda tangan (sama dengan Excel)
  r += 3;
  const sig = [
    [0, 2, 'Disetujui', 'Yanto Suharyanto', 'General Manager'],
    [3, 6, 'Diketahui', 'Aolan Sumi Rosyadi', 'Core & Log Handling Mgr'],
    [7, lastCol, 'Dibuat', 'Kisnoto', 'Staff logyard'],
  ];
  sig.forEach(([c1, c2, a, b, c]) => {
    span(r, c1, c2, a, { bold: true, h: 'center' });
    span(r + 3, c1, c2, b, { bold: true, h: 'center' });
    span(r + 4, c1, c2, c, { size: 9, color: MUTED, h: 'center' });
  });
  sh.freezeAt(8, 0);
  sh.portrait();
}

const AGING_FILL = { '0 - 30 Hari': 'E8F6EC', '31 - 60 Hari': 'EEF4FF', '61 - 90 Hari': 'FFF7E6', '> 90 Hari': 'FEF0F0' };
const fmtTgl = (ymd) => { const [y, m, d] = ymd.split('-'); return `${Number(d)} ${BULAN[Number(m) - 1].charAt(0)}${BULAN[Number(m) - 1].slice(1, 3).toLowerCase()} ${y}`; };

// Sheet "STOK & AGING": rekap per kategori umur dan per jenis kayu, lalu daftar No Induk yang masih ada stok
function sheetAging(wb, ag) {
  const sh = wb.addSheet('STOK & AGING');
  [13, 11, 14, 10, 22, 18, 9, 11, 10, 15].forEach((w, c) => sh.width(c, w));
  const lastCol = 9;
  const span = (r, c1, c2, v, spec) => {
    sh.set(r, c1, v, spec);
    for (let c = c1 + 1; c <= c2; c += 1) sh.style(r, c, spec);
    if (c2 > c1) sh.merge(r, c1, r, c2);
  };
  span(1, 0, lastCol, 'CV. SINAR SENGON MAS', { bold: true, size: 14, color: NAVY, h: 'center' });
  span(2, 0, lastCol, 'Kecombron, Bedagas, Kecamatan Pengadegan, Kabupaten Purbalingga', { size: 9, color: MUTED, h: 'center' });
  span(4, 0, lastCol, `STOK LOG & AGING PER ${fmtTgl(ag.asOf).toUpperCase()}`, { bold: true, size: 12, color: NAVY, h: 'center' });
  span(5, 0, lastCol, 'Umur = hari sejak tanggal masuk. Hanya No Induk yang masih ada sisa stok (saldo awal Januari tidak punya No Induk).', { size: 9, color: MUTED, h: 'center' });

  const head = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center', v: 'center', wrap: true };
  const tot = { bold: true, color: NAVY, fill: TOT, border: true, h: 'right' };
  const cell = (fill, extra) => ({ color: INK, fill, border: true, ...extra });

  // Rekap per kategori aging (kiri) dan per jenis kayu (kanan)
  let r = 7;
  ['KATEGORI UMUR', 'KETERANGAN', 'NO INDUK', 'PCS', 'VOLUME (m³)'].forEach((t, c) => sh.set(r, c, t, head));
  ['JENIS KAYU', 'NO INDUK', 'PCS', 'VOLUME (m³)'].forEach((t, c) => sh.set(r, 6 + c, t, head));
  sh.height(r, 20);
  const n = Math.max(ag.perAging.length, ag.perJenis.length);
  for (let i = 0; i < n; i += 1) {
    const a = ag.perAging[i];
    const j = ag.perJenis[i];
    if (a) {
      const f = AGING_FILL[a.kategori] || WHITE;
      sh.set(r + 1 + i, 0, a.kategori, cell(f, { bold: true }));
      sh.set(r + 1 + i, 1, a.desc, cell(WHITE, { size: 9 }));
      sh.set(r + 1 + i, 2, a.no, cell(WHITE, { h: 'right', numFmt: F_INT }));
      sh.set(r + 1 + i, 3, a.pcs, cell(WHITE, { h: 'right', numFmt: F_INT }));
      sh.set(r + 1 + i, 4, a.volume, cell(WHITE, { h: 'right', numFmt: F_VOL }));
    }
    if (j) {
      sh.set(r + 1 + i, 6, j.jenis, cell(WHITE, { bold: true }));
      sh.set(r + 1 + i, 7, j.no, cell(WHITE, { h: 'right', numFmt: F_INT }));
      sh.set(r + 1 + i, 8, j.pcs, cell(WHITE, { h: 'right', numFmt: F_INT }));
      sh.set(r + 1 + i, 9, j.volume, cell(WHITE, { h: 'right', numFmt: F_VOL }));
    }
  }
  const rt = r + 1 + ag.perAging.length;
  sh.set(rt, 0, 'TOTAL', { ...tot, h: 'left' }); sh.style(rt, 1, tot);
  sh.set(rt, 2, ag.total.no, { ...tot, numFmt: F_INT });
  sh.set(rt, 3, ag.total.pcs, { ...tot, numFmt: F_INT });
  sh.set(rt, 4, ag.total.volume, { ...tot, numFmt: F_VOL });
  const rj = r + 1 + ag.perJenis.length;
  sh.set(rj, 6, 'TOTAL', { ...tot, h: 'left' });
  sh.set(rj, 7, ag.total.no, { ...tot, numFmt: F_INT });
  sh.set(rj, 8, ag.total.pcs, { ...tot, numFmt: F_INT });
  sh.set(rj, 9, ag.total.volume, { ...tot, numFmt: F_VOL });
  r = Math.max(rt, rj) + 1;
  sh.set(r, 0, 'Rata-rata umur', { size: 9, color: MUTED });
  sh.set(r, 2, ag.rataUmur === null ? '-' : `${ag.rataUmur} hari`, { bold: true, color: NAVY });
  sh.set(r, 3, 'Umur tertua', { size: 9, color: MUTED });
  sh.set(r, 4, ag.umurMax === null ? '-' : `${ag.umurMax} hari`, { bold: true, color: NAVY });
  sh.set(r, 6, 'Stok > 60 hari', { size: 9, color: MUTED });
  sh.set(r, 7, `${ag.kritis} No Induk`, { bold: true, color: ag.kritis ? 'B91C1C' : NAVY });

  // Daftar No Induk yang masih ada stok (umur tertua dulu)
  r += 2;
  const cols = ['TGL MASUK', 'NO INDUK', 'JENIS KAYU', 'PANJANG (cm)', 'SUPPLIER', 'ALAMAT', 'PCS', 'VOLUME (m³)', 'UMUR (HARI)', 'KATEGORI UMUR'];
  const top = r;
  cols.forEach((t, c) => sh.set(r, c, t, head));
  sh.height(r, 20);
  r += 1;
  [...ag.rows].sort((a, b) => (b.umur ?? -1) - (a.umur ?? -1) || a.id - b.id).forEach((x, i) => {
    const f = i % 2 ? ALT : WHITE;
    sh.set(r, 0, serial(x.tgl), cell(f, { h: 'center', numFmt: F_DATE }));
    sh.set(r, 1, /^\d+$/.test(String(x.no_induk || '')) ? Number(x.no_induk) : x.no_induk || '', cell(f, { h: 'center' }));
    sh.set(r, 2, x.jenis_kayu || '-', cell(f, {}));
    sh.set(r, 3, x.panjang ?? '', cell(f, { h: 'center', numFmt: Number.isInteger(Number(x.panjang)) ? '0' : '0.0' }));
    sh.set(r, 4, x.supplier || '', cell(f, {}));
    sh.set(r, 5, x.alamat || '', cell(f, {}));
    sh.set(r, 6, x.pcs, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, 7, x.volume, cell(f, { h: 'right', numFmt: F_VOL }));
    sh.set(r, 8, x.umur ?? '', cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, 9, x.kategori || '-', cell(AGING_FILL[x.kategori] || f, { h: 'center', bold: true }));
    r += 1;
  });
  sh.set(r, 0, 'TOTAL', { ...tot, h: 'left' });
  for (let c = 1; c <= lastCol; c += 1) sh.style(r, c, tot);
  sh.set(r, 6, ag.total.pcs, { ...tot, numFmt: F_INT });
  sh.set(r, 7, ag.total.volume, { ...tot, numFmt: F_VOL });
  sh.freezeAt(top + 1, 0);
}

async function buildStokLogXlsx(db, from, to) {
  const wb = createWorkbook();
  for (const mo of monthsOf(from, to)) {
    const lap = await ledger(db, mo.from, mo.to);
    sheetBulan(wb, mo, lap);
  }
  const today = todayYmd();
  sheetAging(wb, await agingStok(db, to < today ? to : today));
  return wb.toBuffer();
}

module.exports = { buildStokLogXlsx, monthsOf };
