// Helper HRD (Kehadiran per departemen, Laporan HRD, Pengaturan HRD).
// hitungJam & upahPerHari sama dengan src/utils/hrd.js di server — di sini hanya untuk tampilan langsung saat mengetik.
export const DEPTS = [
  { id: 'veneer_fb', nama: 'Veneer F/B', path: '/hrd/veneer-fb', mod: 'hfb' },
  { id: 'veneer_core', nama: 'Veneer Core', path: '/hrd/veneer-core', mod: 'hcr' },
  { id: 'plywood', nama: 'Plywood', path: '/hrd/plywood', mod: 'hpl' },
  { id: 'supporting', nama: 'Supporting', path: '/hrd/supporting', mod: 'hsp' },
];
export const deptOf = (id) => DEPTS.find((d) => d.id === id) || null;

// Bagian borongan: upahnya per pcs (bukan UMK per hari). Mereka tetap diabsen di departemennya.
export const BORONGAN = [
  { id: 'boiler', nama: 'Boiler Borongan', pendek: 'Boiler', meja: false, harga: 'h_boiler' },
  { id: 'press_core', nama: 'Press Core', pendek: 'Press Core', meja: false, harga: 'h_press_core' },
  { id: 'repair_fb', nama: 'Repair Face Back', pendek: 'Repair F/B', meja: true, harga: 'h_repair_fb' },
  { id: 'repair_core', nama: 'Repair Core', pendek: 'Repair Core', meja: true, harga: 'h_repair_core' },
];
export const namaBorongan = (id) => BORONGAN.find((b) => b.id === id)?.nama || '';
export const BORONGAN_PATH = '/hrd/borongan';
export const MASA = [{ id: 'tetap', nama: 'Karyawan Tetap' }, { id: 'training', nama: 'Training' }];
export const namaDept = (id) => deptOf(id)?.nama || id || '-';

// pendek = nama singkat untuk tombol / saringan di halaman input supaya baris tidak melebar (Kecelakaan Kerja -> Kecelakaan)
export const STATUS = [
  { id: 'H', nama: 'Hadir', pendek: 'Hadir' }, { id: 'S', nama: 'Sakit', pendek: 'Sakit' }, { id: 'I', nama: 'Izin', pendek: 'Izin' },
  { id: 'C', nama: 'Cuti', pendek: 'Cuti' }, { id: 'K', nama: 'Kecelakaan Kerja', pendek: 'Kecelakaan' }, { id: 'A', nama: 'Alpa', pendek: 'Alpa' }, { id: 'L', nama: 'Libur', pendek: 'Libur' },
];
export const STATUS_NAMA = Object.fromEntries(STATUS.map((s) => [s.id, s.nama]));
export const KELOMPOK = ['A', 'B', 'NS'];

const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const nfJam = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const fmtN = (v) => nf0.format(Number(v) || 0);
export const fmtJam = (v) => nfJam.format(Number(v) || 0);
export const fmtRp = (v) => `Rp ${nf0.format(Math.round(Number(v) || 0))}`;

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const hariKe = (ymd) => new Date(`${ymd}T00:00:00`).getDay();
export const namaHari = (ymd) => HARI[hariKe(ymd)];
export const hariPendek = (ymd) => HARI[hariKe(ymd)].slice(0, 3);
export const isMinggu = (ymd) => hariKe(ymd) === 0;
export const fmtBulan = (ym) => { const [y, m] = String(ym).split('-').map(Number); return `${BULAN[m - 1]} ${y}`; };

const menit = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// "7.30", "730", "0730", "7" -> "07:30" / "07:00". Kosong -> ''. Tidak terbaca -> null.
export function bacaJam(text) {
  const t = String(text ?? '').trim();
  if (!t) return '';
  const pisah = /^(\d{1,2})\s*[:.,\s]\s*(\d{1,2})$/.exec(t);
  let j;
  let m;
  if (pisah) { j = Number(pisah[1]); m = pisah[2].length === 1 ? Number(pisah[2]) * 10 : Number(pisah[2]); }
  else if (/^\d{1,2}$/.test(t)) { j = Number(t); m = 0; }
  else if (/^\d{3,4}$/.test(t)) { j = Number(t.slice(0, -2)); m = Number(t.slice(-2)); }
  else return null;
  if (j === 24 && m === 0) j = 0;
  if (j > 23 || m > 59) return null;
  return `${String(j).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Satu hari kerja -> jam (durasi, normatif, lembur). lintas = pulang keesokan harinya, malam = shift malam.
export function hitungJam(status, masuk, pulang, cfg) {
  const nol = { durasi: 0, normatif: 0, lembur: 0, lintas: false, malam: false };
  const m = menit(bacaJam(masuk));
  let p = menit(bacaJam(pulang));
  if (status !== 'H' || !cfg || m === null || p === null || m === p) return nol;
  const jm = menit(cfg.jam_masuk);
  const jp = menit(cfg.jam_pulang);
  const lintas = p < m;
  if (lintas) p += 1440;
  const durasi = p - m;
  const malam = m >= jp;
  const normatif = malam ? Math.min(durasi, jp - jm) : Math.max(0, Math.min(p, jp) - Math.max(m, jm));
  const lembur = malam ? (cfg.lembur_malam ? durasi - normatif : 0) : Math.max(0, p - jp);
  return { durasi: r2(durasi / 60), normatif: r2(normatif / 60), lembur: r2(lembur / 60), lintas, malam };
}

export const upahPerHari = (cfg) => (cfg && cfg.hari_pembagi > 0 ? cfg.umk / cfg.hari_pembagi : 0);
export const sic = (n) => n.S + n.I + n.C;

// Isian kehadiran yang belum disimpan, per departemen & tanggal
export const draftPrefixHrd = (dept, userId) => `ssmerp_draft_hrd_${dept}_u${userId || 'x'}_`;

// Jumlah kolom rekap beberapa karyawan
export function jumlahkan(rows) {
  const t = { karyawan: new Set(rows.map((r) => r.id)).size, n: { H: 0, S: 0, I: 0, C: 0, K: 0, A: 0, L: 0 }, normatif: 0, lembur: 0, dibayar: 0, pokok: 0, potongan: 0, upahLembur: 0, pcs: 0, upahBorongan: 0, total: 0 };
  rows.forEach((r) => {
    Object.keys(t.n).forEach((s) => { t.n[s] += r.n[s]; });
    ['normatif', 'lembur', 'dibayar', 'pokok', 'potongan', 'upahLembur', 'pcs', 'upahBorongan', 'total'].forEach((f) => { t[f] += r[f]; });
  });
  return t;
}
