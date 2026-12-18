// ---------------------------------------------------------------------------
// Export Excel HRD — SATU sheet "Rekap Karyawan", urut NIK (bukan per departemen), susunan seperti sheet "DESEMBER" di
// Excel Absensi Harian: NIK, nama, JK, kelompok, departemen, jabatan, kode status per tanggal (kalau periodenya maksimal
// satu bulan), jumlah H / S / I / C / K (kecelakaan kerja) / A / Libur, jam, lalu upah. Export satu departemen = sheet yang sama, hanya
// karyawan departemen itu. Angka ditulis sebagai nilai (bukan rumus), dihitung di utils/hrd.js.
// ---------------------------------------------------------------------------
const pool = require('../config/db');
const { createWorkbook } = require('./xlsx');
const { namaDept, namaBorongan, semuaPengaturan, cfgBulan, rekap, jumlahkan } = require('./hrd');

const NAVY = '1D3A5E';
const INK = '181C1F';
const MUTED = '52647C';
const TOT = 'EBF0F9';
const ALT = 'F9FBFD';
const WHITE = 'FFFFFF';
const STATUS_FILL = { H: 'E8F6EC', S: 'FFF7E6', I: 'EEF4FF', C: 'F3EEFB', K: 'FDEBDD', A: 'FEF0F0', L: 'F0F2F4' };
const F_INT = '#,##0';
const F_JAM = '#,##0.00';
const MAX_HARI_GRID = 31; // kode status per tanggal hanya ikut kalau periodenya maksimal sebulan
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const ribuan = (n) => Math.round(n).toLocaleString('id-ID');
const fmtTgl = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
const fmtBulan = (ym) => { const [y, m] = ym.split('-').map(Number); return `${BULAN[m - 1]} ${y}`; };
function labelPeriode(from, to) {
  const akhir = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0)).toISOString().slice(0, 10);
  if (from.endsWith('-01') && to === akhir) return fmtBulan(from.slice(0, 7));
  return from === to ? fmtTgl(from) : `${fmtTgl(from)} - ${fmtTgl(to)}`;
}

const head = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center', v: 'center', wrap: true };
const tot = { bold: true, color: NAVY, fill: TOT, border: true, h: 'right' };
const cell = (i, extra) => ({ color: INK, fill: i % 2 ? ALT : WHITE, border: true, ...extra });

// Judul 3 baris + baris kepala tabel (baris ke-5)
function kepala(sh, cols, judul, sub) {
  const last = cols.length - 1;
  sh.set(0, 0, 'CV. SINAR SENGON MAS', { bold: true, size: 14, color: NAVY });
  sh.set(1, 0, judul, { bold: true, size: 12, color: NAVY });
  sh.set(2, 0, sub, { size: 9, color: MUTED });
  for (let r = 0; r < 3; r += 1) sh.merge(r, 0, r, last);
  cols.forEach(([t, w], c) => { sh.width(c, w); sh.set(4, c, t, head); });
  sh.height(4, 34);
}

const hariDalam = (from, to) => {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

// hasil = angka tersimpan dari buku gaji yang sudah ditutup (lihat utils/hrdBuku.js); kosong = dihitung sekarang
async function buildHrdXlsx(from, to, dept = null, hasil = null) {
  const wb = createWorkbook();
  const list = hasil ? hasil.cfgs : await semuaPengaturan();
  const cfg = cfgBulan(list, to.slice(0, 7));
  // Tanpa departemen: satu baris per karyawan (semua departemen digabung). Dengan departemen: hanya hari kerja di departemen itu.
  const rows = hasil ? (dept ? hasil.perDept.filter((r) => r.departemen === dept) : hasil.perOrang) : await rekap(from, to, dept, pool, { perOrang: !dept });

  const hari = (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000 < MAX_HARI_GRID ? hariDalam(from, to) : [];
  const kode = new Map(); // "id|tanggal" -> status
  if (hari.length) {
    const q = await pool.query(
      `SELECT karyawan_id AS id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, status FROM hrd_kehadiran
        WHERE tanggal BETWEEN $1 AND $2 AND ($3::text IS NULL OR departemen = $3)`,
      [from, to, dept]
    );
    q.rows.forEach((x) => kode.set(`${x.id}|${x.tanggal}`, x.status));
  }

  const sh = wb.addSheet('Rekap Karyawan');
  const awal = [['No', 5], ['NIK', 9], ['Nama Karyawan', 26], ['JK', 5], ['Kelompok', 9], ['Departemen', 14], ['Jabatan / Line', 24], ['Bagian Borongan', 15], ['Status', 9]];
  const akhir = [['Hadir (H)', 8], ['Sakit (S)', 8], ['Izin (I)', 8], ['Cuti (C)', 8], ['Kecelakaan Kerja (K)', 12], ['Alpa (A)', 8], ['Libur (L)', 8], ['Total Jam Normatif', 11], ['Total Jam Lembur', 11],
    ['Hari Dibayar', 9], ['Upah Basis UMK (Rp)', 15], ['Potongan Alpa (Rp)', 13], ['Upah Lembur Flat (Rp)', 15], ['Total Pcs Borongan', 12], ['Upah Borongan (Rp)', 15], ['Total Upah Diterima (Rp)', 17]];
  const cols = [...awal, ...hari.map((t) => [String(Number(t.slice(8))), 4]), ...akhir];
  const g0 = awal.length; // kolom pertama tanggal
  const a0 = g0 + hari.length; // kolom pertama angka rekap
  kepala(sh, cols, `REKAP KEHADIRAN & UPAH KARYAWAN${dept ? ` - DEPARTEMEN ${namaDept(dept).toUpperCase()}` : ''} (URUT NIK)`,
    `Periode ${labelPeriode(from, to)}  |  Upah basis = UMK Rp ${ribuan(cfg.umk)} (training Rp ${ribuan(cfg.umk_training)}) : ${cfg.hari_pembagi} hari x hari dibayar  |  Lembur Rp ${ribuan(cfg.tarif_lembur)} / jam`);
  // hari Minggu diberi warna lain di judul tanggal
  hari.forEach((t, i) => { if (new Date(`${t}T00:00:00Z`).getUTCDay() === 0) sh.set(4, g0 + i, String(Number(t.slice(8))), { ...head, fill: 'A33A3A' }); });

  const angka = (d) => [d.n.H, d.n.S, d.n.I, d.n.C, d.n.K, d.n.A, d.n.L].map((v) => [v, F_INT])
    .concat([[d.normatif, F_JAM], [d.lembur, F_JAM], [d.dibayar, F_INT], [d.pokok, F_INT], [d.potongan, F_INT], [d.upahLembur, F_INT], [d.pcs, F_JAM], [d.upahBorongan, F_INT], [d.total, F_INT]]);
  rows.forEach((x, i) => {
    const r = 5 + i;
    sh.set(r, 0, i + 1, cell(i, { h: 'center' }));
    sh.set(r, 1, x.nik, cell(i, { h: 'center' }));
    sh.set(r, 2, x.nama, cell(i, {}));
    sh.set(r, 3, x.jk || '', cell(i, { h: 'center' }));
    sh.set(r, 4, x.kelompok || '', cell(i, { h: 'center' }));
    sh.set(r, 5, namaDept(x.departemen), cell(i, {}));
    sh.set(r, 6, x.pindah ? `${x.jabatan} (sudah pindah)` : x.jabatan, cell(i, {}));
    sh.set(r, 7, x.borongan ? namaBorongan(x.borongan) : '', cell(i, {}));
    sh.set(r, 8, x.masa === 'training' ? 'Training' : 'Tetap', cell(i, { h: 'center' }));
    hari.forEach((t, k) => {
      const s = kode.get(`${x.id}|${t}`);
      sh.set(r, g0 + k, s || '', cell(i, { h: 'center', ...(s ? { bold: true, fill: STATUS_FILL[s] } : {}) }));
    });
    angka(x).forEach(([v, nf], k) => sh.set(r, a0 + k, v, cell(i, { h: 'right', numFmt: nf })));
  });
  const r = 5 + rows.length;
  const t = jumlahkan(rows);
  sh.set(r, 0, `TOTAL ${fmtN(rows.length)} KARYAWAN`, { ...tot, h: 'left' });
  for (let c = 1; c < a0; c += 1) sh.style(r, c, tot);
  sh.merge(r, 0, r, a0 - 1);
  angka(t).forEach(([v, nf], k) => sh.set(r, a0 + k, v, { ...tot, numFmt: nf }));
  sh.freezeAt(5, 3);
  if (rows.length) sh.autoFilter(4, 0, 4 + rows.length, cols.length - 1);
  return wb.toBuffer();
}

const fmtN = (n) => Math.round(n).toLocaleString('id-ID');

module.exports = { buildHrdXlsx };
