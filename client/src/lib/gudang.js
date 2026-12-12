// Helper kecil untuk halaman Inventory SPBP (transaksi & laporan gudang).
import { API_BASE } from './api';

export const toYmd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function fmtTanggal(ymd) {
  if (!ymd) return '-';
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
export const fmtNum = (v, max = 4) =>
  v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: max });
// Rupiah: "Rp 25.000" (minus: "-Rp 1.500")
export const fmtRp = (v) => {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  return `${n < 0 ? '-' : ''}Rp ${Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
};
export const fmtWaktu = (v) => {
  const d = new Date(v);
  return !v || Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};

// Unduh file dari API (butuh header Authorization -> otomatis lewat authFetch)
export async function downloadFile(path, fallbackName) {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const msg = (await res.json().catch(() => ({}))).message;
    throw new Error(msg || `Gagal membuat file Excel (HTTP ${res.status}).`);
  }
  const m = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') || '');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Pencarian barang lewat KODE atau NAMA: ketik salah satu, yang lain terisi otomatis.
export function makeItemIndex(items) {
  const byKode = new Map();
  const byNama = new Map();
  items.forEach((i) => {
    byKode.set(i.kode_barang.toUpperCase(), i);
    const k = i.nama_barang.trim().toLowerCase();
    byNama.set(k, [...(byNama.get(k) || []), i]);
  });
  return {
    byKode,
    byKodeOf: (v) => byKode.get(String(v || '').trim().toUpperCase()) || null,
    // nama persis dipakai >1 barang -> ambigu (user harus pilih kodenya)
    byNamaOf: (v) => { const m = byNama.get(String(v || '').trim().toLowerCase()) || []; return { item: m.length === 1 ? m[0] : null, ambiguous: m.length > 1, matches: m }; },
  };
}
