// ---------------------------------------------------------------------------
// Buku gaji HRD: satu buku = satu masa bayar (tanggal buka s/d tanggal tutup, dipilih sendiri). Gaji dihitung per buku.
//  - selesai kosong = buku yang sedang dibuka (hanya boleh satu). Tanggal di antara dua buku (libur) tidak masuk buku mana pun.
//  - ditutup_at terisi = sudah ditutup: kehadiran & borongan di tanggal itu dikunci, dan hasil hitungannya disimpan di kolom hasil,
//    jadi gaji yang sudah dibayar tidak berubah walau UMK, harga, atau data karyawan diubah kemudian.
//  - selesai terisi tapi ditutup_at kosong = dibuka lagi oleh admin untuk koreksi, sementara buku sesudahnya sudah berjalan.
// Selama belum pernah ada buku, tidak ada tanggal yang dikunci (halaman berjalan seperti sebelum ada buku).
// ---------------------------------------------------------------------------
const pool = require('../config/db');
const { Tolak } = require('./simpanBanyak');
const { todayYmd } = require('./stokLog');
const { DEPT_IDS, BORONGAN, semuaPengaturan, rekap, harian, pcsBorongan, jumlahkan } = require('./hrd');

const KUNCI = "hashtext('hrd_buku')";
const COLS = `id, to_char(mulai, 'YYYY-MM-DD') AS mulai, to_char(selesai, 'YYYY-MM-DD') AS selesai, ditutup_at IS NOT NULL AS tutup,
  dibuka_at, dibuka_oleh, ditutup_at, ditutup_oleh, karyawan, total::float8 AS total`;
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtTgl = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
const namaBuku = (b) => `${fmtTgl(b.mulai)} - ${b.selesai ? fmtTgl(b.selesai) : 'sekarang'}`;

const daftarBuku = async (db = pool) => (await db.query(`SELECT ${COLS} FROM hrd_buku ORDER BY mulai DESC`)).rows;
const ambilBuku = async (id, db = pool) => (await db.query(`SELECT ${COLS}, hasil FROM hrd_buku WHERE id = $1`, [id])).rows[0] || null;
// Batas akhir buku untuk dihitung: tanggal tutup, atau hari ini untuk buku yang masih dibuka
const akhirBuku = (b) => { const t = todayYmd(); return b.selesai || (t > b.mulai ? t : b.mulai); };

// null = tanggal boleh diisi, selain itu { jenis: 'tutup' | 'luar', pesan }
async function kunciTanggal(db, tanggal) {
  const rows = await daftarBuku(db);
  if (!rows.length) return null;
  const b = rows.find((x) => x.mulai <= tanggal && (!x.selesai || x.selesai >= tanggal));
  if (!b) return { jenis: 'luar', pesan: `${fmtTgl(tanggal)} tidak masuk buku gaji mana pun, jadi belum bisa diisi.` };
  if (b.tutup) return { jenis: 'tutup', pesan: `${fmtTgl(tanggal)} ada di buku ${namaBuku(b)} yang sudah ditutup, jadi tidak bisa diubah.` };
  return null;
}
// Dipakai di dalam transaksi simpan kehadiran / borongan: buku tidak bisa ditutup sebelum transaksi ini selesai
async function pastikanBuka(db, tanggal) {
  await db.query(`SELECT pg_advisory_xact_lock_shared(${KUNCI})`);
  const k = await kunciTanggal(db, tanggal);
  if (k) throw new Tolak(409, { message: k.pesan, stale: true });
}
const kunciSemua = (db) => db.query(`SELECT pg_advisory_xact_lock(${KUNCI})`);

// Semua angka laporan satu masa bayar. Bentuknya sama untuk buku yang masih dibuka (dihitung) dan yang sudah ditutup (disimpan).
async function hitungBuku(db, from, to) {
  return {
    perDept: await rekap(from, to, null, db),
    perOrang: await rekap(from, to, null, db, { perOrang: true }),
    harian: await harian(from, to, null, db),
    cfgs: await semuaPengaturan(db),
    pcs: await pcsBorongan(db, from, to),
  };
}

// Yang perlu dicek sebelum buku ditutup: hari kerja tanpa kehadiran, dan karyawan borongan Hadir yang pcs-nya masih 0
async function perluDicek(db, from, to, hasil) {
  const q = await db.query("SELECT DISTINCT to_char(tanggal, 'YYYY-MM-DD') AS t, departemen AS d FROM hrd_kehadiran WHERE tanggal BETWEEN $1 AND $2", [from, to]);
  const ada = new Set(q.rows.map((x) => `${x.t}|${x.d}`));
  const kosong = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) {
    const tgl = new Date(t).toISOString().slice(0, 10);
    const dept = DEPT_IDS.filter((d) => !ada.has(`${tgl}|${d}`));
    if (new Date(t).getUTCDay() !== 0 && dept.length) kosong.push({ tanggal: tgl, dept });
  }
  const borongan = BORONGAN.map((b) => {
    const nol = hasil.pcs.filter((x) => x.line === b.id && !(x.pcs > 0));
    return { line: b.id, tanggal: [...new Set(nol.map((x) => x.tanggal))].sort() };
  }).filter((b) => b.tanggal.length);
  return { kosong, borongan };
}

module.exports = { COLS, fmtTgl, namaBuku, daftarBuku, ambilBuku, akhirBuku, kunciTanggal, pastikanBuka, kunciSemua, hitungBuku, perluDicek, jumlahkan };
