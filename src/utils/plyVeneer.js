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
//
// Crate dari tombol "Stok Awal" (kolom stok_awal terisi) dihitung ada sejak tanggal 1 bulan saat diinput, apa pun
// tanggal produksinya, dan masuk hitungan stok awal, bukan penerimaan.
// ---------------------------------------------------------------------------
const JENIS = ['plywood', 'veneer'];
const JENIS_LABEL = { plywood: 'Plywood', veneer: 'Veneer' };
const LEBAR_MM = 1220;
const PANJANG_MM = 2440;

// Asal crate saat masuk gudang, dan tujuan saat dikeluarkan (pilihannya beda per jenis). Veneer selalu dari produksi.
const ASAL = {
  plywood: { produksi: 'Produksi', rework: 'Rework', retur: 'Retur' },
  veneer: { produksi: 'Produksi' },
};
const TUJUAN = {
  plywood: { rework: 'Rework', alas: 'ALAS', jual: 'Jual' },
  veneer: { produksi: 'Produksi', jual: 'Jual' },
};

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

// panjang = 2440 (4x8) kecuali Veneer Core 4x4 (1220), lihat utils/veneerCore.js
function kubikasi(tebal, isi, panjang = PANJANG_MM) {
  const t = num(tebal);
  const q = num(isi);
  return (t * q * LEBAR_MM * panjang) / 1e9;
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
  if (row.tgl_produksi) aging = out ? dayNum(row.tgl_keluar) - dayNum(row.tgl_produksi) : Math.max(0, dayNum(asOf) - dayNum(row.tgl_produksi));
  return {
    ...row,
    tebal: num(row.tebal),
    isi: num(row.isi),
    kubikasi: kubikasi(row.tebal, row.isi, row.panjang),
    status: out ? 'Out' : 'Stok',
    aging,
    kategori: kategoriOf(aging),
  };
}

// Tanggal crate mulai dihitung; '' = Tgl Produksi kosong (dianggap sudah ada dari dulu)
const masukOf = (row) => row.stok_awal || row.tgl_produksi || '';
// Crate yang sudah ada pada tanggal asOf
const existsAt = (row, asOf) => masukOf(row) <= asOf;

// Tanggal 1 di bulan yang sama
const awalBulan = (ymd) => `${ymd.slice(0, 7)}-01`;

// Apakah satu crate termasuk stok awal / stok akhir periode from..to. null = belum masuk atau sudah keluar sebelum periode.
// Bukan stok awal = diterima di periode itu (tglMasuk); bukan stok akhir = dikeluarkan di periode itu (tglKeluar).
function posisiCrate(r, from, to) {
  const masuk = masukOf(r);
  if (masuk > to) return null;
  // Data lama ada yang tgl keluarnya sebelum tgl produksi -> dihitung keluar di hari masuknya
  const keluar = r.tgl_keluar && r.tgl_keluar < masuk ? masuk : r.tgl_keluar;
  if (keluar && keluar < from) return null;
  const awal = Boolean(r.stok_awal) || masuk < from;
  const akhir = !(keluar && keluar <= to);
  return { awal, akhir, tglMasuk: awal ? null : masuk, tglKeluar: akhir ? null : keluar };
}

// Stok awal & stok akhir periode from..to (from selalu tanggal 1, jadi stok awal = stok akhir bulan sebelumnya):
//   Stok Akhir = Stok Awal + Penerimaan - Pengeluaran   (= posisi stok per `to`)
// rows = semua crate satu jenis (mentah dari DB).
function mutasiStok(rows, from, to) {
  const h = { from, to };
  ['awal', 'masuk', 'keluar', 'akhir'].forEach((k) => { h[k] = { crate: 0, pcs: 0, m3: 0 }; });
  const tambah = (k, r) => { h[k].crate += 1; h[k].pcs += num(r.isi); h[k].m3 += kubikasi(r.tebal, r.isi, r.panjang); };
  rows.forEach((r) => {
    const p = posisiCrate(r, from, to);
    if (!p) return;
    tambah(p.awal ? 'awal' : 'masuk', r);
    tambah(p.akhir ? 'akhir' : 'keluar', r);
  });
  return h;
}

// Ringkasan Stok & Aging. rows = semua crate satu jenis (mentah dari DB), grades = daftar grade (urut),
// kayuList = nama jenis kayu (urut; kosong untuk Veneer).
function summarize(rows, grades, asOf = todayYmd(), kayuList = []) {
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

  // Per jenis kayu (Plywood saja)
  const kayu = [...kayuList];
  stok.forEach((r) => { if (r.jenis_kayu && !kayu.includes(r.jenis_kayu)) kayu.push(r.jenis_kayu); });
  const perKayu = kayuList.length
    ? [...kayu, ...(stok.some((r) => !r.jenis_kayu) ? [null] : [])].map((k) => {
      const g = stok.filter((r) => (r.jenis_kayu || null) === k);
      return { kayu: k || 'Belum diisi', crate: g.length, pcs: sum(g, 'isi'), m3: sum(g, 'kubikasi') };
    })
    : [];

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
    perKayu,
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
  JENIS, JENIS_LABEL, ASAL, TUJUAN, AGING_CATS, NO_TGL_CAT, LEBAR_MM, PANJANG_MM,
  kubikasi, kategoriOf, enrich, existsAt, summarize, posisiCrate, mutasiStok, awalBulan, todayYmd, dayNum,
};
