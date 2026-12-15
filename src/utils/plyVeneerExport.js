// ---------------------------------------------------------------------------
// Export Excel Laporan Stok Ply & Veneer — susunan sheet SAMA dengan Excel
// "Monitoring Aging & Jumlah Stok Warehouse Plywood / Veneer":
//   1. Ringkasan Stok & Aging  2. Data Stok  3. Master Grade
// Export "semua" = 6 sheet (tiap sheet diberi akhiran Plywood / Veneer).
// Angka ditulis sebagai nilai (bukan rumus), dihitung dengan rumus yang sama di utils/plyVeneer.js
// pada tanggal posisi (asOf).
// ---------------------------------------------------------------------------
const { createWorkbook } = require('./xlsx');
const { AGING_CATS, enrich, existsAt, dayNum } = require('./plyVeneer');

const NAVY = '1D3A5E';
const NAVY2 = '2A4B7E';
const CARD = 'EFF4F9';
const MUTED = '52647C';
const INK = '181C1F';
const TOT = 'EBF0F9';
const ALT = 'F9FBFD';
const WHITE = 'FFFFFF';

const F_INT = '#,##0';
const F_M3 = '#,##0.000';
const F_DATE = 'dd/mm/yyyy';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tglPanjang = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
};
// 'YYYY-MM-DD' -> nomor seri tanggal Excel (1970-01-01 = 25569)
const serial = (ymd) => (ymd ? dayNum(ymd) + 25569 : '');

const CAPTION = {
  plywood: { pcs: 'Pcs Plywood Siap Jual', out: 'Crate Selesai / Terkirim' },
  veneer: { pcs: 'Pcs Veneer Siap Pakai & Jual', out: 'Crate Selesai / Terpakai' },
};

function sheetRingkasan(wb, part, asOf, name) {
  const sh = wb.addSheet(name).hideGrid();
  const s = part.summary;
  // Kolom & tinggi baris mengikuti Excel aslinya
  [3.25, 20.13, 13.88, 14.5, 17, 3.88, 17.63, 13.25, 14.5, 17].forEach((w, c) => sh.width(c, w));
  [[0, 6], [1, 24], [2, 16.5], [4, 19.5], [5, 28.5], [6, 16.5], [8, 24], [9, 21]].forEach(([r, h]) => sh.height(r, h));

  const span = (r, c1, c2, v, spec) => {
    sh.set(r, c1, v, spec);
    for (let c = c1 + 1; c <= c2; c += 1) sh.style(r, c, spec);
    if (c2 > c1) sh.merge(r, c1, r, c2);
  };

  span(1, 1, 9, `SISTEM MONITORING AGING & JUMLAH STOK WAREHOUSE ${part.label.toUpperCase()} SSM`, { bold: true, size: 15, color: NAVY, h: 'center' });
  span(2, 1, 9, `Dashboard Rekapitulasi Inventori Kayu & Analisis Umur Stok Aktif — posisi per ${tglPanjang(asOf)}`, { size: 10, color: MUTED, h: 'center' });

  // Kartu angka (baris 5–7)
  const cards = [
    [1, 2, 'TOTAL CRATE STOK', s.totalCrateStok, F_INT, 'Crate Aktif di Gudang'],
    [3, 4, 'TOTAL PCS STOK', s.totalPcsStok, F_INT, CAPTION[part.jenis].pcs],
    [6, 7, 'TOTAL KUBIKASI STOK', s.totalM3Stok, F_M3, 'm³ Total Volume Stok'],
    [8, 9, 'TOTAL CRATE OUT', s.totalCrateOut, F_INT, CAPTION[part.jenis].out],
  ];
  const card = { fill: CARD, border: true, h: 'center' };
  cards.forEach(([c1, c2, label, val, fmt, cap]) => {
    span(4, c1, c2, label, { ...card, bold: true, size: 9, color: MUTED });
    span(5, c1, c2, val, { ...card, bold: true, size: 20, color: NAVY, numFmt: fmt });
    span(6, c1, c2, cap, { ...card, size: 9, color: MUTED });
  });

  const head = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center' };
  const th = { bold: true, color: WHITE, fill: NAVY2, border: true, h: 'left', wrap: true };
  const cell = (fill, extra) => ({ color: INK, fill, border: true, ...extra });
  const tot = { bold: true, color: NAVY, fill: TOT, border: true };

  // Rekap stok aktif per grade (B–E)
  span(8, 1, 4, 'REKAPITULASI STOK AKTIF PER GRADE', head);
  ['Grade', 'Jumlah Crate', 'Total Isi (pcs)', 'Total Kubikasi (m³)'].forEach((h, i) => sh.set(9, 1 + i, h, th));
  let r = 10;
  s.perGrade.forEach((g, i) => {
    const f = i % 2 ? ALT : WHITE;
    sh.set(r, 1, g.grade, cell(f, { h: 'left' }));
    sh.set(r, 2, g.crate, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, 3, g.pcs, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(r, 4, g.m3, cell(f, { h: 'right', numFmt: F_M3 }));
    r += 1;
  });
  sh.set(r, 1, 'TOTAL', { ...tot, h: 'left' });
  sh.set(r, 2, s.totalCrateStok, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(r, 3, s.totalPcsStok, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(r, 4, s.totalM3Stok, { ...tot, h: 'right', numFmt: F_M3 });

  // Rekap aging stok aktif (G–J)
  span(8, 6, 9, 'REKAPITULASI AGING STOK AKTIF', head);
  ['Kategori Aging', 'Jumlah Crate', 'Total Isi (pcs)', 'Total Kubikasi (m³)'].forEach((h, i) => sh.set(9, 6 + i, h, th));
  let a = 10;
  s.perAging.forEach((g, i) => {
    const f = i % 2 ? ALT : WHITE;
    sh.set(a, 6, g.kategori, cell(f, { h: 'left' }));
    sh.set(a, 7, g.crate, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(a, 8, g.pcs, cell(f, { h: 'right', numFmt: F_INT }));
    sh.set(a, 9, g.m3, cell(f, { h: 'right', numFmt: F_M3 }));
    a += 1;
  });
  sh.set(a, 6, 'TOTAL', { ...tot, h: 'left' });
  sh.set(a, 7, s.totalCrateStok, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(a, 8, s.totalPcsStok, { ...tot, h: 'right', numFmt: F_INT });
  sh.set(a, 9, s.totalM3Stok, { ...tot, h: 'right', numFmt: F_M3 });

  // Ringkasan status inventori
  let b = a + 2;
  span(b, 6, 9, 'RINGKASAN STATUS INVENTORI', { ...head, size: 9 });
  const dup = s.duplikat.length
    ? `⚠️ ${s.duplikat.length} nomor dobel: ${s.duplikat.slice(0, 4).map((d) => d.no).join(', ')}${s.duplikat.length > 4 ? '…' : ''}`
    : '✓ Tidak Ada Duplikat';
  [
    ['Rata-rata Umur Stok Aktif', s.rataUmur === null ? '-' : `${s.rataUmur} Hari`],
    ['Umur Stok Tertua (Maks)', s.umurTertua === null ? '-' : `${s.umurTertua} Hari`],
    ['Porsi Stok Kritis (>60 Hari)', `${(s.kritisPct * 100).toFixed(1)}%`],
    ['Peringatan Duplikasi Crate', dup],
  ].forEach(([label, val], i) => {
    const f = i % 2 ? ALT : WHITE;
    b += 1;
    span(b, 6, 7, label, cell(f, { size: 9, color: MUTED, h: 'left' }));
    span(b, 8, 9, val, cell(f, { bold: true, h: 'center', wrap: true }));
  });

  // Panduan kategori aging
  b += 2;
  span(b, 6, 9, 'PANDUAN KATEGORI AGING', { ...head, size: 9, fill: MUTED });
  AGING_CATS.forEach((c, i) => {
    const f = i % 2 ? ALT : WHITE;
    b += 1;
    span(b, 6, 7, c.key, cell(f, { bold: true, size: 9, color: NAVY, h: 'center' }));
    span(b, 8, 9, c.desc, cell(f, { size: 9, color: MUTED, h: 'left' }));
  });
  b += 1;
  span(b, 6, 9, `Catatan: Data dari SSMERP (Inventory Ply & Veneer), posisi per ${tglPanjang(asOf)}`, { size: 8, color: MUTED, h: 'center', border: true });
  sh.portrait();
}

function sheetDataStok(wb, part, asOf, name) {
  const sh = wb.addSheet(name);
  const heads = ['No', 'Nomor Crate', 'Tgl Produksi', 'Tebal (mm)', 'Grade', 'Isi (pcs)', 'Kubikasi (m³)', 'Tgl Keluar', 'Status', 'Aging (Hari)', 'Kategori Aging', 'Keterangan'];
  [7, 14.63, 15.13, 12.63, 17.63, 12, 15.75, 15.13, 12, 13.25, 17, 26].forEach((w, c) => sh.width(c, w));
  const th = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center', wrap: true };
  heads.forEach((h, c) => sh.set(0, c, h, th));
  sh.height(0, 25.5);
  const base = { color: INK, border: true, h: 'center' };
  let r = 1;
  part.rows.filter((x) => existsAt(x, asOf)).forEach((raw) => {
    const x = enrich(raw, asOf);
    const keluar = x.status === 'Out' ? x.tgl_keluar : null; // keluar setelah tanggal posisi belum terjadi
    const st = x.status === 'Stok' ? { fill: 'E8F4E8', color: '1A5D1F' } : { fill: 'F0F2F4', color: '5E6267' };
    const noVal = /^\d+$/.test(x.no_crate) && x.no_crate.length < 15 ? Number(x.no_crate) : x.no_crate;
    sh.set(r, 0, r, { ...base, numFmt: F_INT });
    sh.set(r, 1, noVal, base);
    sh.set(r, 2, serial(x.tgl_produksi), { ...base, numFmt: F_DATE });
    sh.set(r, 3, x.tebal, { ...base, numFmt: '#,##0.0#' });
    sh.set(r, 4, x.grade, base);
    sh.set(r, 5, x.isi, { ...base, numFmt: F_INT });
    sh.set(r, 6, x.kubikasi, { ...base, numFmt: F_M3 });
    sh.set(r, 7, serial(keluar), { ...base, numFmt: F_DATE });
    sh.set(r, 8, x.status, { ...base, ...st });
    sh.set(r, 9, x.aging === null ? '' : x.aging, { ...base, numFmt: F_INT });
    sh.set(r, 10, x.kategori, base);
    sh.set(r, 11, x.keterangan || '', { ...base, h: 'left' });
    r += 1;
  });
  sh.freezeAt(1, 0);
  if (r > 1) sh.autoFilter(0, 0, r - 1, heads.length - 1);
}

function sheetMasterGrade(wb, part, name) {
  const sh = wb.addSheet(name);
  sh.width(0, 24);
  sh.set(0, 0, 'Daftar Grade', { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center' });
  sh.height(0, 25.5);
  part.grades.forEach((g, i) => sh.set(i + 1, 0, g.nama, { color: INK, fill: WHITE, border: true, h: 'left' }));
}

function buildPlyVeneerXlsx(parts, asOf) {
  const wb = createWorkbook();
  const many = parts.length > 1;
  // Per jenis berurutan: Ringkasan, Data Stok, Master Grade (sama dengan isi satu file Excel aslinya)
  parts.forEach((part) => {
    const suf = many ? ` ${part.label}` : '';
    sheetRingkasan(wb, part, asOf, `Ringkasan Stok & Aging${suf}`);
    sheetDataStok(wb, part, asOf, `Data Stok${suf}`);
    sheetMasterGrade(wb, part, `Master Grade${suf}`);
  });
  return wb.toBuffer();
}

module.exports = { buildPlyVeneerXlsx };
