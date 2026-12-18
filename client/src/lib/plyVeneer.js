// Helper Inventory Ply & Veneer (rumus sama dengan src/utils/plyVeneer.js di server).
export const JENIS_INFO = {
  plywood: {
    label: 'Plywood',
    page: '/stok-plywood',
    title: 'Input Stok Plywood',
    desc: 'Catat crate Plywood yang masuk gudang dan isi tanggal keluarnya saat crate dikirim. Kubikasi, status, dan umur stok dihitung otomatis.',
    keluarWord: 'terkirim',
  },
  veneer: {
    label: 'Veneer F/B',
    page: '/stok-veneer',
    title: 'Input Stok Veneer F/B',
    desc: 'Catat crate Veneer face / back yang masuk dari produksi dan isi tanggal keluarnya saat crate dipakai produksi / dijual. Kubikasi, status, dan umur stok dihitung otomatis.',
    keluarWord: 'terpakai',
  },
};

// Asal crate saat masuk, dan tujuan saat dikeluarkan (sama dengan server: src/utils/plyVeneer.js).
// Veneer selalu dari produksi -> tidak ada pilihan asal.
export const ASAL = {
  plywood: { produksi: 'Produksi', rework: 'Rework', retur: 'Retur' },
  veneer: null,
};
export const TUJUAN = {
  plywood: { rework: 'Rework', alas: 'ALAS', jual: 'Jual' },
  veneer: { produksi: 'Produksi', jual: 'Jual' },
};

export const AGING_CATS = [
  { key: '0 - 30 Hari', max: 30, desc: 'Fast Moving / Stok Baru', cls: 'ag-1', filter: '0-30' },
  { key: '31 - 60 Hari', max: 60, desc: 'Normal / Sedang Berjalan', cls: 'ag-2', filter: '31-60' },
  { key: '61 - 90 Hari', max: 90, desc: 'Slow Moving / Perlu Dipantau', cls: 'ag-3', filter: '61-90' },
  { key: '> 90 Hari', max: Infinity, desc: 'Critical / Prioritas Kirim', cls: 'ag-4', filter: '90+' },
];
export const agingClass = (kategori) => (AGING_CATS.find((c) => c.key === kategori) || { cls: 'ag-0' }).cls;

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

// Kubikasi (m³) = Tebal × Isi × 1220 × 2440 ÷ 1.000.000.000
export const kubikasi = (tebal, isi) => (num(tebal) * num(isi) * 1220 * 2440) / 1e9;

export const fmtInt = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 0 }));
export const fmtM3 = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
export const fmtTebal = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 }));

// Nomor crate: huruf besar, spasi rapi (sama dengan server)
export const normNo = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();

// Pecah teks berisi banyak nomor crate (dipisah spasi, koma, titik koma, atau baris baru).
// Nomor berakhiran huruf seperti "26927 R" tetap satu nomor.
export function splitCrateNos(text) {
  const m = String(text || '').toUpperCase().match(/\d+ +[A-Z]{1,3}(?![\w])|[^\s,;]+/g) || [];
  return [...new Set(m.map(normNo).filter(Boolean))];
}

// Nomor crate berikutnya: "26546" -> "26547", "26927 R" -> "26928 R"; selain itu kosong
export function nextCrateNo(prev) {
  const m = /^(\D*?)(\d+)(\D*)$/.exec(normNo(prev));
  if (!m) return '';
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return `${m[1]}${n}${m[3]}`;
}

// Draft "Tambah crate" / "Stok Awal" yang belum disimpan (per jenis & user)
export const draftKeyFor = (jenis, userId, awal = false) => `ssmerp_draft_plyveneer_${awal ? 'awal_' : ''}${jenis}_u${userId || 'x'}_`;
