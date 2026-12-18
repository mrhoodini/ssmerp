// ---------------------------------------------------------------------------
// Export Excel Laporan Stok Veneer Core — format sama dengan export Plywood (utils/plyVeneerExport.js):
//   1. Ringkasan Stok & Aging : stok awal, penerimaan, pengeluaran, stok akhir per ukuran & tebal dan per supplier, lalu umur stok
//   2-4. Data Stok Basah / Kering / Jadi : satu baris per crate, satu blok per hari ke kanan
//   5. Daftar Supplier : sama dengan sheet "Setup"
// ---------------------------------------------------------------------------
const { createWorkbook } = require('./xlsx');
const { sheetDataStok, rentang, tglPanjang, WARNA, F_INT, F_M3 } = require('./plyVeneerExport');
const { baca } = require('./veneerCore');

const { NAVY, NAVY2, CARD, MUTED, INK, TOT, ALT, WHITE, C_MASUK, C_KELUAR } = WARNA;
const F_TEBAL = '#,##0.0#';
const ukuranTeks = (u) => u.replace('X', ' x ').toLowerCase(); // 4X8 -> 4 x 8
const PERGERAKAN = [['awal', 'STOK AWAL', NAVY2], ['masuk', 'PENERIMAAN', C_MASUK], ['keluar', 'PENGELUARAN', C_KELUAR], ['akhir', 'STOK AKHIR', NAVY2]];

// Kolom B-E = keterangan baris, F-Q = empat kelompok angka (Crate, Pcs, M³) yang sama lebarnya untuk semua tabel
const C0 = 5;
const C_AKHIR = C0 + 11;

function sheetRingkasan(wb, { parts, mutasi }, asOf) {
  const sh = wb.addSheet('Ringkasan Stok & Aging').hideGrid();
  [3, 13, 34, 9, 9, ...[0, 1, 2, 3].flatMap(() => [8, 11, 11])].forEach((w, c) => sh.width(c, w));
  const span = (r, c1, c2, v, spec) => {
    sh.set(r, c1, v, spec);
    for (let c = c1 + 1; c <= c2; c += 1) sh.style(r, c, spec);
    if (c2 > c1) sh.merge(r, c1, r, c2);
  };
  const th = (fill = NAVY2) => ({ bold: true, color: WHITE, fill, border: true, h: 'center', wrap: true });
  const cell = (fill, extra) => ({ color: INK, fill, border: true, ...extra });
  const tot = { bold: true, color: NAVY, fill: TOT, border: true };
  const akhir = { bold: true, color: WHITE, fill: NAVY, border: true };
  const angka = (r, i, v, spec) => {
    sh.set(r, C0 + i * 3, v.crate, { ...spec, h: 'right', numFmt: F_INT });
    sh.set(r, C0 + i * 3 + 1, v.pcs, { ...spec, h: 'right', numFmt: F_INT });
    sh.set(r, C0 + i * 3 + 2, v.m3, { ...spec, h: 'right', numFmt: F_M3 });
  };

  span(1, 1, C_AKHIR, 'SISTEM MONITORING AGING & JUMLAH STOK VENEER CORE SSM', { bold: true, size: 15, color: NAVY, h: 'center' });
  span(2, 1, C_AKHIR, `Core basah, kering, dan jadi — posisi per ${tglPanjang(asOf)}`, { size: 10, color: MUTED, h: 'center' });
  [[0, 6], [1, 24], [2, 16.5], [4, 19.5], [5, 28.5], [6, 16.5]].forEach(([r, h]) => sh.height(r, h));
  const out = parts.reduce((a, p) => a + p.summary.totalCrateOut, 0);
  const card = { fill: CARD, border: true, h: 'center' };
  [
    [1, 2, 'TOTAL CRATE STOK', mutasi.akhir.crate, F_INT, 'Crate Aktif di Gudang'],
    [3, 7, 'TOTAL PCS STOK', mutasi.akhir.pcs, F_INT, 'Pcs Core Siap Pakai'],
    [8, 12, 'TOTAL KUBIKASI STOK', mutasi.akhir.m3, F_M3, 'm³ Total Volume Stok'],
    [13, C_AKHIR, 'TOTAL CRATE OUT', out, F_INT, 'Crate Terpakai'],
  ].forEach(([c1, c2, label, val, fmt, cap]) => {
    span(4, c1, c2, label, { ...card, bold: true, size: 9, color: MUTED });
    span(5, c1, c2, val, { ...card, bold: true, size: 20, color: NAVY, numFmt: fmt });
    span(6, c1, c2, cap, { ...card, size: 9, color: MUTED });
  });

  let r = 8;
  // Judul tabel + dua baris judul kolom; kelompok = [judul, warna] x 4
  const kepala = (judul, kolom, kelompok) => {
    span(r, 1, C_AKHIR, judul, { ...th(NAVY), size: 12 });
    sh.height(r, 22);
    kolom.forEach((k, i) => {
      const c2 = i === kolom.length - 1 ? C0 - 1 : 1 + i; // kolom terakhir melebar sampai sebelum angka
      for (let c = 1 + i; c <= c2; c += 1) { sh.style(r + 1, c, th()); sh.style(r + 2, c, th()); }
      sh.set(r + 1, 1 + i, k, th());
      sh.merge(r + 1, 1 + i, r + 2, c2);
    });
    kelompok.forEach(([teks, warna], i) => {
      span(r + 1, C0 + i * 3, C0 + i * 3 + 2, teks, th(warna));
      ['Crate', 'Pcs', 'M³'].forEach((t, j) => sh.set(r + 2, C0 + i * 3 + j, t, th(warna)));
    });
    r += 3;
  };
  // Tabel mutasi: baris per jenis, subtotal per jenis, lalu total
  const tabel = (judul, kolom, barisOf, kiriOf) => {
    kepala(`${judul} (${rentang(mutasi.from, mutasi.to)})`, kolom, PERGERAKAN.map(([, teks, warna]) => [teks, warna]));
    parts.forEach((p) => {
      barisOf(p).forEach((b, i) => {
        const f = i % 2 ? ALT : WHITE;
        kiriOf(p, b).forEach((v, c) => sh.set(r, 1 + c, v, cell(f, { h: c < 2 ? 'left' : 'center', ...(typeof v === 'number' ? { numFmt: F_TEBAL } : {}) })));
        PERGERAKAN.forEach(([k], j) => angka(r, j, b[k], cell(f)));
        r += 1;
      });
      span(r, 1, C0 - 1, `Total ${p.label}`, { ...tot, h: 'left' });
      PERGERAKAN.forEach(([k], j) => angka(r, j, p.mutasi[k], tot));
      r += 1;
    });
    span(r, 1, C0 - 1, 'TOTAL VENEER CORE', { ...akhir, h: 'left' });
    PERGERAKAN.forEach(([k], j) => angka(r, j, mutasi[k], akhir));
    r += 2;
  };

  tabel('STOK AWAL & STOK AKHIR PER UKURAN', ['Jenis', 'Grade', 'Ukuran', 'Tebal (mm)'], (p) => p.perUkuran, (p, b) => [p.label, b.grade || '-', ukuranTeks(b.ukuran), b.tebal]);
  tabel('STOK AWAL & STOK AKHIR PER SUPPLIER', ['Kode Supplier', 'Nama Supplier', 'Ukuran', 'Tebal (mm)'], (p) => p.perSupplier, (p, b) => [b.kode || '-', b.nama, ukuranTeks(b.ukuran), b.tebal]);

  // Umur stok: satu kelompok angka per jenis, yang terakhir gabungan
  kepala('AGING STOK AKTIF', ['Kategori Aging', 'Keterangan'], [...parts.map((p) => [p.label.toUpperCase(), NAVY2]), ['TOTAL', NAVY2]]);
  parts[0].summary.perAging.forEach((a, i) => {
    const f = i % 2 ? ALT : WHITE;
    const per = parts.map((p) => p.summary.perAging[i]);
    sh.set(r, 1, a.kategori, cell(f, { h: 'left', bold: true }));
    span(r, 2, C0 - 1, a.desc, cell(f, { h: 'left', color: MUTED }));
    const jumlah = (k) => per.reduce((s, x) => s + x[k], 0);
    [...per, { crate: jumlah('crate'), pcs: jumlah('pcs'), m3: jumlah('m3') }].forEach((v, j) => angka(r, j, v, cell(f)));
    r += 1;
  });
  span(r, 1, C0 - 1, 'TOTAL', { ...tot, h: 'left' });
  [...parts.map((p) => p.mutasi.akhir), mutasi.akhir].forEach((v, j) => angka(r, j, v, tot));
  r += 1;
  // Status per jenis (kolom TOTAL tidak diisi: rata-rata & nomor dobel dibaca per jenis)
  const hari = (v) => (v === null ? '-' : `${v} Hari`);
  [
    ['Rata-rata Umur Stok Aktif', (s) => hari(s.rataUmur)],
    ['Umur Stok Tertua (Maks)', (s) => hari(s.umurTertua)],
    ['Peringatan Duplikasi Crate', (s) => (s.duplikat.length ? `⚠️ ${s.duplikat.length} nomor: ${s.duplikat.slice(0, 2).map((d) => d.no).join(', ')}${s.duplikat.length > 2 ? '…' : ''}` : '✓ Tidak Ada')],
  ].forEach(([label, isi], i) => {
    const f = i % 2 ? ALT : WHITE;
    span(r, 1, C0 - 1, label, cell(f, { h: 'left', color: MUTED }));
    parts.forEach((p, j) => span(r, C0 + j * 3, C0 + j * 3 + 2, isi(p.summary), cell(f, { bold: true, h: 'center' })));
    span(r, C0 + 9, C_AKHIR, '', cell(f));
    r += 1;
  });
  r += 1;
  span(r, 1, C_AKHIR, `Catatan: Data dari SSMERP (Input Stok Veneer Core). Pcs & m³ memakai isi aktual. m³ = tebal x 1220 x panjang x pcs (4 x 4 = 1220, 4 x 8 = 2440).`, { size: 8, color: MUTED, h: 'center', border: true });
}

// Kolom depan di tiap blok hari Data Stok (dilanjutkan stok awal s/d keterangan oleh sheetDataStok)
const kolomCore = (jadi) => (gaya) => [
  { judul: 'Kode Supplier', w: 11, v: (x) => x.kode || '', s: gaya() },
  { judul: 'Nama Supplier', w: 30, v: (x) => x.nama || '', s: gaya({ h: 'left' }) },
  ...(jadi ? [{ judul: 'Grade', w: 12, v: (x) => x.grade, s: gaya() }] : []),
  { judul: 'Ukuran', w: 8, v: (x) => ukuranTeks(x.ukuran), s: gaya() },
  { judul: 'Tebal (mm)', w: 8, v: (x) => x.tebal, s: gaya({ numFmt: F_TEBAL }) },
  ...(jadi ? [] : [{ judul: 'Isi Invoice (pcs)', w: 9, v: (x) => x.isi_invoice ?? '', s: gaya({ numFmt: F_INT }) }]),
  { judul: jadi ? 'Isi (pcs)' : 'Isi Aktual (pcs)', w: 9, v: (x) => x.isi, s: gaya({ numFmt: F_INT }) },
  { judul: 'Kubikasi (m³)', w: 10, v: (x) => x.kubikasi, s: gaya({ numFmt: F_M3 }) },
];

function sheetSupplier(wb, parts) {
  const sh = wb.addSheet('Daftar Supplier');
  const th = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center' };
  [['Kode', 12], ['Supplier', 38], ['Dimensi', 13], ['W', 8], ['L', 8], ['Jenis', 12]].forEach(([t, w], c) => { sh.width(c, w); sh.set(0, c, t, th); });
  sh.height(0, 22);
  let r = 1;
  parts.forEach((p) => p.suppliers.forEach((s) => {
    const isi = { color: INK, border: true, h: 'center' };
    [s.kode, s.nama, ukuranTeks(s.ukuran), 1220, s.ukuran === '4X4' ? 1220 : 2440, p.jenis.toUpperCase()].forEach((v, c) => sh.set(r, c, v, c === 1 ? { ...isi, h: 'left' } : isi));
    r += 1;
  }));
  sh.freezeAt(1, 0);
  if (r > 1) sh.autoFilter(0, 0, r - 1, 5);
  sh.portrait();
}

// data = { parts: [{ jenis, label, rows, suppliers, summary, mutasi, perUkuran, perSupplier }], mutasi }
function buildVeneerCoreXlsx(data, asOf) {
  const wb = createWorkbook();
  sheetRingkasan(wb, data, asOf);
  data.parts.forEach((p) => sheetDataStok(wb, { jenis: p.jenis, label: `Veneer ${p.label}`, rows: p.rows.map(baca), mutasi: p.mutasi, kolom: kolomCore(p.jenis === 'jadi') }, `Data Stok ${p.label}`));
  sheetSupplier(wb, data.parts);
  return wb.toBuffer();
}

module.exports = { buildVeneerCoreXlsx };
