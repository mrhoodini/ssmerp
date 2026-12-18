// ---------------------------------------------------------------------------
// Export Excel Laporan Stok Ply & Veneer — susunan sheet SAMA dengan Excel
// "Monitoring Aging & Jumlah Stok Warehouse Plywood / Veneer":
//   1. Ringkasan Stok & Aging  2. Data Stok  3. Master Grade
// Export "semua" = 6 sheet (tiap sheet diberi akhiran Plywood / Veneer).
// Tambahan di luar Excel aslinya: Stok Awal & Stok Akhir di sheet Ringkasan, dan Data Stok yang disusun per hari ke kanan.
// Angka ditulis sebagai nilai (bukan rumus, kecuali baris TOTAL di Data Stok), dihitung dengan rumus yang sama di utils/plyVeneer.js
// pada tanggal posisi (asOf).
// ---------------------------------------------------------------------------
const { createWorkbook, ref } = require('./xlsx');
const { AGING_CATS, ASAL, TUJUAN, enrich, posisiCrate, dayNum } = require('./plyVeneer');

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

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tglPanjang = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
};
// "1 - 17 Desember 2026" (satu bulan) atau "1 Januari 2026 - 17 Desember 2026"
const rentang = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))} - ${tglPanjang(b)}` : `${tglPanjang(a)} - ${tglPanjang(b)}`);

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

  // Stok awal & stok akhir (B–E)
  const mt = part.mutasi;
  span(8, 1, 4, `STOK AWAL & STOK AKHIR (${rentang(mt.from, mt.to)})`, head);
  ['Keterangan', 'Jumlah Crate', 'Total Isi (pcs)', 'Total Kubikasi (m³)'].forEach((h, i) => sh.set(9, 1 + i, h, th));
  [['Stok Awal', mt.awal], ['Penerimaan', mt.masuk], ['Pengeluaran', mt.keluar], ['STOK AKHIR', mt.akhir]].forEach(([label, v], i) => {
    const spec = i === 3 ? tot : cell(i % 2 ? ALT : WHITE);
    sh.set(10 + i, 1, label, { ...spec, h: 'left' });
    sh.set(10 + i, 2, v.crate, { ...spec, h: 'right', numFmt: F_INT });
    sh.set(10 + i, 3, v.pcs, { ...spec, h: 'right', numFmt: F_INT });
    sh.set(10 + i, 4, v.m3, { ...spec, h: 'right', numFmt: F_M3 });
  });

  // Rekap stok aktif per grade (B–E)
  span(15, 1, 4, 'REKAPITULASI STOK AKTIF PER GRADE', head);
  ['Grade', 'Jumlah Crate', 'Total Isi (pcs)', 'Total Kubikasi (m³)'].forEach((h, i) => sh.set(16, 1 + i, h, th));
  let r = 17;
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

// Data Stok: satu blok per HARI berjajar ke kanan, dan SEMUA kolom ada di dalam tiap blok hari (permintaan user).
// Tanggal hanya ada di judul blok: tidak ada kolom Tgl Produksi / Tgl Keluar.
//   - satu crate = satu baris yang sama di semua hari; Nomor Crate dibekukan di kiri
//   - blok hari terisi selama crate ada di gudang (termasuk hari masuk & hari keluarnya), selain itu kosong
//   - di tiap hari: Stok Awal + Penerimaan - Pengeluaran = Stok Akhir, dan Stok Akhir = Stok Awal hari berikutnya
//   - Status, Aging & Kategori dihitung pada hari itu
// Crate yang sudah keluar sebelum periode tidak ikut (tidak ada isinya di hari mana pun).
// Baris TOTAL di atas memakai SUBTOTAL: kalau difilter (mis. satu grade), totalnya ikut menghitung yang tampil saja.
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const C_MASUK = '2F7D4F';
const C_KELUAR = 'B4541F';
const MAKS_KOLOM = 16384; // batas Excel
const MAKS_SEL = 1000000; // di atas ini file terlalu berat dibuka
const ymdOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const bulanBerikut = (ymd) => {
  const [y, m] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};
function sheetDataStok(wb, part, name) {
  const sh = wb.addSheet(name);
  const ply = part.jenis === 'plywood'; // Jenis Kayu & Asal hanya untuk Plywood (Veneer selalu dari produksi)
  const PCS0 = '#,##0;-#,##0;"-"';
  const M30 = '#,##0.000;-#,##0.000;"-"';
  const isi = { color: INK, border: true, h: 'center' };
  // Angka hanya diisi kalau cocok (ada di stok awal hari itu, masuk hari itu, dst.), selain itu 0 (tampil "-")
  const pasangan = (judul, warna, cocok, tint) => ['isi', 'kubikasi'].map((k, i) => {
    const biasa = { ...isi, h: 'right', numFmt: i ? M30 : PCS0 };
    const terisi = tint ? { ...biasa, fill: tint } : biasa;
    return { judul, warna, sub: i ? 'M³' : 'Pcs', w: i ? 10.5 : 9.5, total: biasa.numFmt, v: (x, p) => (cocok(p) ? x[k] : 0), s: (x, p) => (cocok(p) ? terisi : biasa) };
  });
  const gaya = (s) => { const spec = { ...isi, ...s }; return () => spec; };
  const stok = { ...isi, fill: 'E8F4E8', color: '1A5D1F' };
  const out = { ...isi, fill: 'F0F2F4', color: '5E6267' };
  // Kolom di tiap blok hari. x = crate pada hari itu (enrich), p = posisinya di hari itu
  // part.kolom = kolom depan milik jenis lain (Veneer Core, lihat veneerCoreExport.js): jenis itu tidak punya kolom Keluar Untuk
  const cols = [
    ...(part.kolom ? part.kolom(gaya) : [
      { judul: 'Tebal (mm)', w: 8, v: (x) => x.tebal, s: gaya({ numFmt: '#,##0.0#' }) },
      { judul: 'Grade', w: 13, v: (x) => x.grade, s: gaya() },
      { judul: 'Isi (pcs)', w: 9, v: (x) => x.isi, s: gaya({ numFmt: F_INT }) },
      { judul: 'Kubikasi (m³)', w: 10, v: (x) => x.kubikasi, s: gaya({ numFmt: F_M3 }) },
    ]),
    ...pasangan('STOK AWAL', null, (p) => p.awal),
    ...pasangan('PENERIMAAN', C_MASUK, (p) => p.tglMasuk, 'E6F4EA'),
    ...pasangan('PENGELUARAN', C_KELUAR, (p) => p.tglKeluar, 'FCEBDD'),
    ...pasangan('STOK AKHIR', null, (p) => p.akhir),
    { judul: 'Status', w: 8, v: (x, p) => (p.akhir ? 'Stok' : 'Out'), s: (x, p) => (p.akhir ? stok : out) },
    { judul: 'Aging (Hari)', w: 8, v: (x) => (x.aging === null ? '' : x.aging), s: gaya({ numFmt: F_INT }) },
    { judul: 'Kategori Aging', w: 13.5, v: (x) => x.kategori, s: gaya() },
    { judul: 'Keterangan', w: 17, v: (x) => x.keterangan || '', s: gaya({ h: 'left' }) },
    ...(ply ? [{ judul: 'Jenis Kayu', w: 10, v: (x) => x.jenis_kayu || '', s: gaya() }, { judul: 'Asal', w: 10, v: (x) => ASAL.plywood[x.asal] || '', s: gaya() }] : []),
    ...(part.kolom ? [] : [{ judul: 'Keluar Untuk', w: 11, v: (x, p) => (p.akhir ? '' : TUJUAN[part.jenis][x.tujuan_keluar] || ''), s: gaya() }]),
  ];

  // Periode yang terlalu panjang untuk satu sheet: mulai dari bulan yang lebih baru (dicatat di judul)
  const { to } = part.mutasi;
  let { from } = part.mutasi;
  const muat = () => {
    const a = dayNum(from);
    const z = dayNum(to);
    if (2 + (z - a + 1) * cols.length > MAKS_KOLOM) return false;
    const hariCrate = part.rows.reduce((s, r) => {
      if (!posisiCrate(r, from, to)) return s;
      const m = r.stok_awal || r.tgl_produksi;
      return s + Math.max(1, Math.min(z, r.tgl_keluar ? dayNum(r.tgl_keluar) : z) - Math.max(a, m ? dayNum(m) : a) + 1);
    }, 0);
    return hariCrate * cols.length <= MAKS_SEL;
  };
  while (bulanBerikut(from) <= to && !muat()) from = bulanBerikut(from);

  const rows = part.rows.filter((r) => posisiCrate(r, from, to));
  const hari0 = dayNum(from);
  const nHari = dayNum(to) - hari0 + 1;
  const R_JUDUL = 1; // baris judul: 1 (hari & tanggal), 2 (nama kolom), 3 (Pcs / M³)
  const R_TOTAL = 4;
  const R_DATA = 5;
  const rEnd = R_DATA + rows.length - 1;
  const th = (fill) => ({ bold: true, color: WHITE, fill, border: true, h: 'center', wrap: true });
  const tot = { bold: true, color: NAVY, fill: TOT, border: true };
  const blok = (r1, c1, r2, c2, v, spec) => {
    for (let r = r1; r <= r2; r += 1) for (let c = c1; c <= c2; c += 1) sh.style(r, c, spec);
    sh.set(r1, c1, v, spec);
    if (r2 > r1 || c2 > c1) sh.merge(r1, c1, r2, c2);
  };

  const dipotong = from === part.mutasi.from ? '' : '  (periode yang dipilih terlalu panjang untuk rincian per hari, hanya bagian terakhirnya yang ditampilkan)';
  sh.set(0, 0, `DATA STOK ${part.label.toUpperCase()}  |  ${rentang(from, to)}${dipotong}`, { bold: true, size: 13, color: NAVY, h: 'left' });
  sh.height(0, 24);
  [[R_JUDUL, 20], [R_JUDUL + 1, 18], [R_JUDUL + 2, 18], [R_TOTAL, 20]].forEach(([r, h]) => sh.height(r, h));

  // Kiri (dibekukan): nomor crate saja
  const noCrate = (v) => (/^\d+$/.test(v) && v.length < 15 ? Number(v) : v);
  sh.width(0, 6).width(1, 14.63);
  blok(R_JUDUL, 0, R_JUDUL + 2, 0, 'No', th(NAVY));
  blok(R_JUDUL, 1, R_JUDUL + 2, 1, 'Nomor Crate', th(NAVY));
  sh.style(R_TOTAL, 0, tot);
  sh.set(R_TOTAL, 1, 'TOTAL', { ...tot, h: 'left' });
  rows.forEach((r, i) => {
    sh.set(R_DATA + i, 0, i + 1, { ...isi, numFmt: F_INT });
    sh.set(R_DATA + i, 1, noCrate(r.no_crate), { ...isi, bold: true });
  });

  // Per hari, ke kanan
  const tanpaPanah = [0];
  for (let d = 0; d < nHari; d += 1) {
    const tgl = ymdOf(hari0 + d);
    const c0 = 2 + d * cols.length;
    const warna = d % 2 ? NAVY2 : NAVY;
    const jumlah = cols.map(() => 0);
    rows.forEach((r, i) => {
      const p = posisiCrate(r, tgl, tgl);
      if (!p) return; // belum masuk / sudah keluar
      const x = enrich(r, tgl);
      cols.forEach((k, j) => {
        const v = k.v(x, p);
        sh.set(R_DATA + i, c0 + j, v, k.s(x, p));
        if (k.total) jumlah[j] += v;
      });
    });
    blok(R_JUDUL, c0, R_JUDUL, c0 + cols.length - 1, `${HARI[new Date(`${tgl}T00:00:00Z`).getUTCDay()]}, ${tglPanjang(tgl)}`, { ...th(warna), size: 12 });
    cols.forEach((k, j) => {
      const c = c0 + j;
      sh.width(c, k.w);
      if (!k.sub) blok(R_JUDUL + 1, c, R_JUDUL + 2, c, k.judul, th(warna));
      else {
        if (k.sub === 'Pcs') blok(R_JUDUL + 1, c, R_JUDUL + 1, c + 1, k.judul, th(k.warna || warna));
        sh.set(R_JUDUL + 2, c, k.sub, th(k.warna || warna));
      }
      if (!k.total) sh.style(R_TOTAL, c, tot);
      else {
        tanpaPanah.push(c); // panah filter di kolom angka menutupi totalnya
        sh.set(R_TOTAL, c, rows.length ? { f: `SUBTOTAL(109,${ref(R_DATA, c)}:${ref(rEnd, c)})`, v: jumlah[j] } : 0, { ...tot, h: 'right', numFmt: k.total });
      }
    });
  }
  sh.freezeAt(R_DATA, 2); // judul, TOTAL, dan Nomor Crate tetap terlihat saat digeser
  sh.printWide(nHari, R_TOTAL, 1); // cetak: ± 1 hari per halaman
  if (rows.length) sh.autoFilter(R_TOTAL, 0, rEnd, 1 + nHari * cols.length, tanpaPanah);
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
    sheetDataStok(wb, part, `Data Stok${suf}`);
    sheetMasterGrade(wb, part, `Master Grade${suf}`);
  });
  return wb.toBuffer();
}

module.exports = { buildPlyVeneerXlsx, sheetDataStok, rentang, tglPanjang, WARNA: { NAVY, NAVY2, CARD, MUTED, INK, TOT, ALT, WHITE, C_MASUK, C_KELUAR }, F_INT, F_M3 };
