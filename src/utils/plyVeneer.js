// ---------------------------------------------------------------------------
// Rumus Inventory Ply & Veneer — sama dengan kolom otomatis sheet "Data Stok" di Excel
// "Monitoring Aging & Jumlah Stok Warehouse Plywood / Veneer":
//   Kubikasi (m³)  = Tebal (mm) × Isi (pcs) × 1220 × 2440 ÷ 1.000.000.000
//   Status         = "Out" kalau Tgl Keluar terisi, selain itu "Stok"
//   Aging (Hari)   = Tgl Keluar − Tgl Produksi (sudah keluar) atau Hari ini − Tgl Produksi (masih stok)
//   Kategori Aging = 0 - 30 / 31 - 60 / 61 - 90 / > 90 Hari
// Dan sheet "Ringkasan Stok & Aging" (rekap stok aktif per grade & per kategori aging, rata-rata umur,
// umur tertua, porsi stok kritis > 60 hari, peringatan duplikasi crate).
//
// "Posisi per tanggal" (asOf): crate dihitung ada kalau Tgl Produksi <= tanggal itu (atau kosong), dan
// berstatus Out kalau Tgl Keluar <= tanggal itu. Dengan tanggal = hari ini hasilnya sama persis dengan Excel.
// ---------------------------------------------------------------------------
const JENIS = ['plywood', 'veneer'];
const JENIS_LABEL = { plywood: 'Plywood', veneer: 'Veneer' };
const LEBAR_MM = 1220;
const PANJANG_MM = 2440;

const AGING_CATS = [
  { key: '0 - 30 Hari', max: 30, desc: 'Fast Moving / Stok Baru' },
  { key: '31 - 60 Hari', max: 60, desc: 'Normal / Sedang Berjalan' },
  { key: '61 - 90 Hari', max: 90, desc: 'Slow Moving / Perlu Dipantau' },
  { key: '> 90 Hari', max: Infinity, desc: 'Critical / Prioritas Kirim' },
];
const NO_TGL_CAT = 'Tanpa Tgl Produksi';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function kubikasi(tebal, isi) {
  const t = num(tebal);
  const q = num(isi);
  return (t * q * LEBAR_MM * PANJANG_MM) / 1e9;
}

// 'YYYY-MM-DD' -> nomor hari (UTC, tanpa pengaruh zona waktu)
const dayNum = (ymd) => {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

const kategoriOf = (aging) => {
  if (aging === null || aging === undefined) return '';
  return AGING_CATS.find((c) => aging <= c.max).key;
};

// Tanggal lokal server hari ini (YYYY-MM-DD)
function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Lengkapi satu baris crate dengan kolom otomatis, dilihat dari tanggal asOf
function enrich(row, asOf = todayYmd()) {
  const out = Boolean(row.tgl_keluar) && row.tgl_keluar <= asOf;
  let aging = null;
  if (row.tgl_produksi) aging = (out ? dayNum(row.tgl_keluar) : dayNum(asOf)) - dayNum(row.tgl_produksi);
  return {
    ...row,
    tebal: num(row.tebal),
    isi: num(row.isi),
    kubikasi: kubikasi(row.tebal, row.isi),
    status: out ? 'Out' : 'Stok',
    aging,
    kategori: kategoriOf(aging),
  };
}

// Crate yang sudah ada pada tanggal asOf (Tgl Produksi kosong dianggap sudah ada)
const existsAt = (row, asOf) => !row.tgl_produksi || row.tgl_produksi <= asOf;

// Ringkasan Stok & Aging. rows = semua crate satu jenis (mentah dari DB), grades = daftar grade (urut).
function summarize(rows, grades, asOf = todayYmd()) {
  const list = rows.filter((r) => existsAt(r, asOf)).map((r) => enrich(r, asOf));
  const stok = list.filter((r) => r.status === 'Stok');
  const sum = (arr, k) => arr.reduce((a, r) => a + r[k], 0);

  // Per grade: urutan Master Grade, lalu grade lain yang masih dipakai stok (kalau ada)
  const names = grades.map((g) => g.nama);
  const lower = new Set(names.map((n) => n.toLowerCase()));
  stok.forEach((r) => {
    if (!lower.has(String(r.grade).toLowerCase())) {
      names.push(r.grade);
      lower.add(String(r.grade).toLowerCase());
    }
  });
  const perGrade = names.map((nama) => {
    const g = stok.filter((r) => String(r.grade).toLowerCase() === nama.toLowerCase());
    return { grade: nama, crate: g.length, pcs: sum(g, 'isi'), m3: sum(g, 'kubikasi') };
  });

  const perAging = AGING_CATS.map((c) => {
    const g = stok.filter((r) => r.kategori === c.key);
    return { kategori: c.key, desc: c.desc, crate: g.length, pcs: sum(g, 'isi'), m3: sum(g, 'kubikasi') };
  });
  const noTgl = stok.filter((r) => r.aging === null);
  if (noTgl.length) {
    perAging.push({ kategori: NO_TGL_CAT, desc: 'Tgl produksi belum diisi', crate: noTgl.length, pcs: sum(noTgl, 'isi'), m3: sum(noTgl, 'kubikasi') });
  }

  const ages = stok.filter((r) => r.aging !== null).map((r) => r.aging);
  const kritis = stok.filter((r) => r.aging !== null && r.aging > 60).length;

  // Duplikasi nomor crate di stok aktif (nomor sama masih tercatat di gudang lebih dari sekali)
  const byNo = new Map();
  stok.forEach((r) => {
    const k = String(r.no_crate).trim().toUpperCase();
    byNo.set(k, [...(byNo.get(k) || []), r.id]);
  });
  const duplikat = [...byNo.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([no, ids]) => ({ no, jumlah: ids.length, ids }))
    .sort((a, b) => b.jumlah - a.jumlah || a.no.localeCompare(b.no, 'id', { numeric: true }));

  return {
    asOf,
    totalCrateStok: stok.length,
    totalPcsStok: sum(stok, 'isi'),
    totalM3Stok: sum(stok, 'kubikasi'),
    totalCrateOut: list.length - stok.length,
    perGrade,
    perAging,
    rataUmur: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
    umurTertua: ages.length ? Math.max(...ages) : null,
    kritisCrate: kritis,
    kritisPct: kritis / Math.max(1, stok.length),
    duplikat,
    tanpaTglStok: noTgl.length,
  };
}

module.exports = {
  JENIS, JENIS_LABEL, AGING_CATS, NO_TGL_CAT, LEBAR_MM, PANJANG_MM,
  kubikasi, kategoriOf, enrich, existsAt, summarize, todayYmd, dayNum,
};
