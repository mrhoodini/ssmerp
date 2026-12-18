// Helper Inventory Veneer Core (aturan sama dengan src/utils/veneerCore.js di server).
export const CORE_JENIS = ['basah', 'kering', 'jadi'];
export const CORE_INFO = {
  basah: { label: 'Core Basah', huruf: 'B', contoh: '75 B12', ukuran: ['4X4', '4X8'] },
  kering: { label: 'Core Kering', huruf: 'K', contoh: '75 K12', ukuran: ['4X4', '4X8'] },
  jadi: { label: 'Core Jadi', huruf: 'J', contoh: '75', ukuran: ['4X8'] }, // selalu 4x8
};
export const GRADE_JADI = ['Core Lokal', 'Core Ekspor', 'Core Jadi'];
export const PANJANG = { '4X4': 1220, '4X8': 2440 };
export const ukuranTeks = (u) => String(u || '').replace('X', ' x '); // 4X8 -> 4 x 8

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
// Kubikasi (m³) = Tebal × Isi aktual × 1220 × panjang (4x4 = 1220, 4x8 = 2440) ÷ 1.000.000.000
export const kubikasiCore = (tebal, isi, ukuran) => (num(tebal) * num(isi) * 1220 * (PANJANG[ukuran] || 0)) / 1e9;

// Nomor crate "75 B11" = nomor 75, huruf jenis, bulan 11. "75b11" dirapikan jadi bentuk yang sama.
export function normNoCore(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  const m = /^(\d+) ?([A-Z]{1,3}) ?(\d{1,4})?$/.exec(t);
  return m ? `${m[1]} ${m[2]}${m[3] || ''}` : t;
}
export const splitNosCore = (text) => [...new Set((String(text || '').toUpperCase().match(/\d+ *[A-Z]{1,3}\d{0,4}(?!\w)|[^\s,;]+/g) || []).map(normNoCore).filter(Boolean))];
// Nomor berikutnya: "75 B11" -> "76 B11"
export function nextNoCore(prev) {
  const m = /^(\d+)(\D.*)?$/.exec(normNoCore(prev));
  return m ? `${String(Number(m[1]) + 1).padStart(m[1].length, '0')}${m[2] || ''}` : '';
}

// ---------------------------------------------------------------------------
// Supplier: kode <-> nama + ukuran. Satu kode = satu supplier untuk satu ukuran, jadi mengisi salah satunya
// langsung mengisi yang lain. Supplier yang punya kode 4x4 dan 4x8: kodenya mengikuti ukuran yang dipilih.
// ---------------------------------------------------------------------------
export function pilihSupplier(suppliers, row, kolom, nilai) {
  if (kolom === 'kode') {
    const s = suppliers.find((x) => x.kode === nilai);
    return s ? { kode: s.kode, nama: s.nama, ukuran: s.ukuran } : { kode: '', nama: '' };
  }
  if (kolom === 'nama') {
    const punya = suppliers.filter((x) => x.nama === nilai);
    const s = punya.find((x) => x.ukuran === row.ukuran) || (new Set(punya.map((x) => x.ukuran)).size === 1 ? punya[0] : null);
    return s ? { kode: s.kode, nama: s.nama, ukuran: s.ukuran } : { kode: '', nama: nilai, ukuran: nilai ? '' : row.ukuran };
  }
  const s = suppliers.find((x) => x.nama === row.nama && x.ukuran === nilai);
  return { ukuran: nilai, kode: s ? s.kode : '' };
}
export const namaUnik = (suppliers) => [...new Set(suppliers.map((s) => s.nama))].sort((a, b) => a.localeCompare(b, 'id'));
// Kenapa kode masih kosong padahal nama sudah dipilih (kosong = tidak ada masalah)
export const masalahKode = (suppliers, row) => {
  if (row.kode || !row.nama) return '';
  return row.ukuran ? `${row.nama} belum punya kode ${ukuranTeks(row.ukuran)}` : 'Pilih ukuran dulu';
};

// Kode supplier berikutnya untuk jenis & ukuran ini: B4X4020 -> B4X4021
export function kodeBerikut(suppliers, jenis, ukuran) {
  const awalan = `${CORE_INFO[jenis].huruf}${ukuran}`;
  const nomor = suppliers.map((s) => (s.kode.startsWith(awalan) ? Number(s.kode.slice(awalan.length)) : 0)).filter((n) => Number.isInteger(n));
  return `${awalan}${String(Math.max(0, ...nomor) + 1).padStart(3, '0')}`;
}

// Draft Tambah Crate / Stok Awal yang belum disimpan (awalan sama dengan Ply & Veneer supaya ikut dirapikan lib/unsavedGuard.js)
export const draftCore = (jenis, userId, awal = false) => `ssmerp_draft_plyveneer_core_${awal ? 'awal_' : ''}${jenis}_u${userId || 'x'}_`;
