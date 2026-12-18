// ---------------------------------------------------------------------------
// Inventory Veneer Core (basah, kering, jadi) — acuan Excel "Laporan Mutasi Veneer SSM":
//   sheet "AGING STOK"  : satu baris per pallet (di sini: crate) -> yang diinput
//   sheet "Setup"       : kode & nama supplier
//   sheet "VENEER BASAH - KERING" dan bagian "Veneer Core Jadi" di "Veneer FB-CORE" : mutasi -> dihitung dari crate
// Rumus stok awal / penerimaan / pengeluaran / stok akhir & umur stok memakai utils/plyVeneer.js, bedanya:
//   - tanggalnya Tgl Masuk (bukan Tgl Produksi)
//   - panjang lembar ikut ukuran: 4X4 = 1220 x 1220, 4X8 = 1220 x 2440
//   - isi yang dihitung = isi aktual, bukan isi di invoice supplier
// ---------------------------------------------------------------------------
const PV = require('./plyVeneer');

const JENIS = ['basah', 'kering', 'jadi'];
const JENIS_LABEL = { basah: 'Core Basah', kering: 'Core Kering', jadi: 'Core Jadi' };
const PANJANG = { '4X4': 1220, '4X8': 2440 };
const UKURAN = { basah: ['4X4', '4X8'], kering: ['4X4', '4X8'], jadi: ['4X8'] };
const GRADE_JADI = ['Core Lokal', 'Core Ekspor', 'Core Jadi'];
const TEBAL = [1.8, 2.7]; // pilihan yang selalu muncul; tebal lain tetap bisa diketik

// Nomor crate "75 B11" = nomor 75, huruf jenis, bulan 11. "75b11" / "75 B 11" dirapikan jadi bentuk yang sama.
function normNo(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  const m = /^(\d+) ?([A-Z]{1,3}) ?(\d{1,4})?$/.exec(t);
  return m ? `${m[1]} ${m[2]}${m[3] || ''}` : t;
}
// Banyak nomor dalam satu teks (spasi / koma / titik koma / baris baru); "75 B11" tetap satu nomor
const splitNos = (text) => [...new Set((String(text || '').toUpperCase().match(/\d+ *[A-Z]{1,3}\d{0,4}(?!\w)|[^\s,;]+/g) || []).map(normNo).filter(Boolean))];

// Baris database -> bentuk yang dipakai rumus di utils/plyVeneer.js
const baca = (r) => ({ ...r, tgl_produksi: r.tgl_masuk, panjang: PANJANG[r.ukuran] });
const lengkapi = (r, asOf) => PV.enrich(baca(r), asOf);
const mutasi = (rows, from, to) => PV.mutasiStok(rows.map(baca), from, to);

// Ringkasan (total, umur stok, nomor dobel). Grade & jenis kayu tidak dipakai di sini.
function ringkas(rows, asOf) {
  const { perGrade, perKayu, ...s } = PV.summarize(rows.map((r) => ({ ...baca(r), grade: '' })), [], asOf);
  return s;
}

// Stok awal s/d stok akhir per kelompok. kunciOf(row) = teks kelompok, infoOf(row) = kolom yang ditampilkan.
// Kelompok tanpa stok & tanpa pergerakan di periode itu tidak ikut.
function mutasiPer(rows, from, to, kunciOf, infoOf) {
  const g = new Map();
  rows.forEach((r) => {
    const k = kunciOf(r);
    if (!g.has(k)) g.set(k, { info: infoOf(r), rows: [] });
    g.get(k).rows.push(r);
  });
  return [...g.values()]
    .map((x) => ({ ...x.info, ...mutasi(x.rows, from, to) }))
    .filter((x) => x.awal.crate || x.masuk.crate);
}
const banding = (a, b) => (typeof a === 'number' ? a - b : String(a).localeCompare(String(b), 'id', { numeric: true }));
const urut = (...kolom) => (a, b) => kolom.reduce((hasil, k) => hasil || banding(a[k], b[k]), 0);

// Per ukuran & tebal (Core Jadi: ditambah grade), dan per supplier & tebal
const perUkuran = (rows, from, to) => mutasiPer(rows, from, to, (r) => `${r.ukuran}|${Number(r.tebal)}|${r.grade || ''}`,
  (r) => ({ ukuran: r.ukuran, tebal: Number(r.tebal), grade: r.grade || '' })).sort(urut('ukuran', 'tebal', 'grade'));
const perSupplier = (rows, from, to) => mutasiPer(rows, from, to, (r) => `${r.supplier_id || ''}|${Number(r.tebal)}`,
  (r) => ({ kode: r.kode || '', nama: r.nama || 'Tanpa supplier', ukuran: r.ukuran, tebal: Number(r.tebal) })).sort(urut('kode', 'tebal'));

module.exports = { JENIS, JENIS_LABEL, PANJANG, UKURAN, GRADE_JADI, TEBAL, normNo, splitNos, baca, lengkapi, mutasi, ringkas, perUkuran, perSupplier };
