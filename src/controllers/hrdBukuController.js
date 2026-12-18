const pool = require('../config/db');
const { hrdPerms } = require('../config/roles');
const { logAktivitas } = require('../utils/gudangAktivitas');
const { Tolak } = require('../utils/simpanBanyak');
const { todayYmd } = require('../utils/stokLog');
const { fmtTgl, namaBuku, daftarBuku, ambilBuku, kunciSemua, hitungBuku, perluDicek, jumlahkan } = require('../utils/hrdBuku');

// ---------------------------------------------------------------------------
// Buka & tutup buku gaji (lihat utils/hrdBuku.js). Buka / tutup: hrd, admin, owner. Buka lagi yang sudah ditutup: hanya admin.
// ---------------------------------------------------------------------------
const MAX_MUNDUR = 366; // hari
const MAX_MAJU = 60;
const nameOf = (u) => u.full_name || u.username;
const geser = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const tolak = (status, message, extra = {}) => { throw new Tolak(status, { message, ...extra }); };

// Pembungkus semua handler: cek hak akses, transaksi, lalu jawaban error yang seragam
const aksi = (hak, label, fn) => async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms[hak]) return res.status(403).json({ message: 'Anda tidak punya akses untuk aksi ini.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client, req, perms);
    await client.query('COMMIT');
    return res.json(out);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Tolak) return res.status(e.status).json(e.body);
    if (e.code === '23505') return res.status(409).json({ message: 'Masih ada buku yang dibuka. Muat ulang halaman.', stale: true });
    console.error(`hrd buku ${label} error:`, e);
    return res.status(500).json({ message: `Gagal ${label}. Tidak ada yang berubah.` });
  } finally {
    client.release();
  }
};
const idOf = (req) => { const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1 || id > 2147483647) tolak(400, 'Buku tidak valid.'); return id; };
const bukuOf = async (db, req) => (await ambilBuku(idOf(req), db)) || tolak(404, 'Buku tidak ditemukan. Muat ulang halaman.', { stale: true });
const catat = (db, user, kode, b) => logAktivitas(db, user, { jenis: 'hrd', aksi: kode, tanggal: b.mulai, ref: String(b.id), keterangan: namaBuku(b) });

// Tanggal tutup terakhir dari buku lain: buku baru harus mulai sesudahnya
const akhirSebelumnya = (rows, id = 0) => rows.filter((b) => b.id !== id && b.selesai).reduce((a, b) => (b.selesai > a ? b.selesai : a), '');
function cekMulai(mulai, rows, id) {
  if (!validDate(mulai)) tolak(400, 'Tanggal buka buku tidak valid.', { field: 'mulai' });
  const today = todayYmd();
  const akhir = akhirSebelumnya(rows, id);
  if (akhir && mulai <= akhir) tolak(400, `Tanggal buka buku harus setelah ${fmtTgl(akhir)} (tanggal tutup buku sebelumnya).`, { field: 'mulai' });
  if (mulai < geser(today, -MAX_MUNDUR) || mulai > geser(today, MAX_MAJU)) tolak(400, 'Tanggal buka buku terlalu jauh dari hari ini. Periksa lagi tahunnya.', { field: 'mulai' });
}

// GET /api/hrd/buku — semua buku (terbaru dulu) + tanggal setelah tutup buku terakhir yang sudah ada kehadirannya
const listBuku = aksi('canView', 'memuat daftar buku', async (db, req, perms) => {
  const rows = await daftarBuku(db);
  const akhir = akhirSebelumnya(rows);
  const isi = await db.query(
    "SELECT DISTINCT to_char(tanggal, 'YYYY-MM-DD') AS t FROM hrd_kehadiran WHERE $1::date IS NULL OR tanggal > $1::date ORDER BY 1", [akhir || null]
  );
  return { rows, tanggalIsi: isi.rows.map((x) => x.t), akhirSebelumnya: akhir || null, permissions: perms, today: todayYmd() };
});

// POST /api/hrd/buku { mulai }
const bukaBuku = aksi('canEdit', 'membuka buku', async (db, req) => {
  await kunciSemua(db);
  const rows = await daftarBuku(db);
  const masih = rows.find((b) => !b.selesai);
  if (masih) tolak(409, `Buku yang mulai ${fmtTgl(masih.mulai)} masih dibuka. Tutup dulu sebelum membuka buku baru.`, { stale: true });
  const { mulai } = req.body || {};
  cekMulai(mulai, rows);
  const r = await db.query('INSERT INTO hrd_buku (mulai, dibuka_oleh) VALUES ($1, $2) RETURNING id', [mulai, nameOf(req.user)]);
  await catat(db, req.user, 'buku_buka', { id: r.rows[0].id, mulai, selesai: null });
  return { message: `Buku dibuka mulai ${fmtTgl(mulai)}.`, id: r.rows[0].id };
});

// PUT /api/hrd/buku/:id { mulai } — memperbaiki tanggal buka buku yang sedang dibuka
const ubahMulai = aksi('canEdit', 'mengubah tanggal buka buku', async (db, req) => {
  await kunciSemua(db);
  const b = await bukuOf(db, req);
  if (b.selesai) tolak(409, 'Hanya buku yang sedang dibuka yang bisa diubah tanggal bukanya.', { stale: true });
  const { mulai } = req.body || {};
  cekMulai(mulai, await daftarBuku(db), b.id);
  await db.query('UPDATE hrd_buku SET mulai = $1 WHERE id = $2', [mulai, b.id]);
  await catat(db, req.user, 'buku_ubah', { ...b, mulai });
  return { message: `Buku sekarang mulai ${fmtTgl(mulai)}.` };
});

// Tanggal tutup yang dipakai. Buku yang dibuka lagi untuk koreksi (sesudahnya sudah ada buku lain) memakai tanggal tutupnya yang lama.
function cekSelesai(b, selesai) {
  if (b.tutup) tolak(409, 'Buku ini sudah ditutup.', { stale: true });
  if (b.selesai) return b.selesai;
  if (!validDate(selesai)) tolak(400, 'Pilih tanggal tutup buku.', { field: 'selesai' });
  if (selesai < b.mulai) tolak(400, `Tanggal tutup buku tidak boleh sebelum tanggal buka (${fmtTgl(b.mulai)}).`, { field: 'selesai' });
  if (selesai > todayYmd()) tolak(400, 'Tanggal tutup buku tidak boleh setelah hari ini.', { field: 'selesai' });
  if (geser(b.mulai, MAX_MUNDUR) < selesai) tolak(400, 'Satu buku maksimal satu tahun.', { field: 'selesai' });
  return selesai;
}

// GET /api/hrd/buku/:id/cek?selesai= — total gaji kalau buku ditutup pada tanggal itu
const cekTutup = aksi('canEdit', 'menghitung gaji buku ini', async (db, req) => {
  const b = await bukuOf(db, req);
  const selesai = cekSelesai(b, req.query.selesai);
  const hasil = await hitungBuku(db, b.mulai, selesai);
  return { mulai: b.mulai, selesai, total: jumlahkan(hasil.perOrang), ...(await perluDicek(db, b.mulai, selesai, hasil)) };
});

// POST /api/hrd/buku/:id/tutup { selesai, total } — total = angka yang dilihat di layar; kalau sementara itu berubah, diminta cek lagi
const tutupBuku = aksi('canEdit', 'menutup buku', async (db, req) => {
  await kunciSemua(db);
  const b = await bukuOf(db, req);
  const selesai = cekSelesai(b, req.body?.selesai);
  const hasil = await hitungBuku(db, b.mulai, selesai);
  const t = jumlahkan(hasil.perOrang);
  if (Number(req.body?.total) !== t.total) tolak(409, 'Total gaji berubah karena ada data yang baru disimpan. Periksa lagi angkanya, lalu tutup buku.', { hitungUlang: true });
  await db.query(
    'UPDATE hrd_buku SET selesai = $1, ditutup_at = NOW(), ditutup_oleh = $2, karyawan = $3, total = $4, hasil = $5 WHERE id = $6',
    [selesai, nameOf(req.user), t.karyawan, t.total, JSON.stringify(hasil), b.id]
  );
  await catat(db, req.user, 'buku_tutup', { ...b, selesai });
  return { message: `Buku ${namaBuku({ ...b, selesai })} ditutup.` };
});

// POST /api/hrd/buku/:id/buka-lagi — hanya admin. Buku terakhir dibuka seperti semula (tanggal tutup dipilih lagi nanti);
// buku yang lebih lama hanya dibuka kuncinya, tanggal tutupnya tetap.
const bukaLagi = aksi('canBukaLagi', 'membuka lagi buku', async (db, req) => {
  await kunciSemua(db);
  const b = await bukuOf(db, req);
  if (!b.tutup) tolak(409, 'Buku ini belum ditutup.', { stale: true });
  const terakhir = !(await daftarBuku(db)).some((x) => x.mulai > b.mulai);
  await db.query(
    `UPDATE hrd_buku SET ditutup_at = NULL, ditutup_oleh = NULL, karyawan = NULL, total = NULL, hasil = NULL${terakhir ? ', selesai = NULL' : ''} WHERE id = $1`, [b.id]
  );
  await catat(db, req.user, 'buku_lagi', b);
  return { message: `Buku ${namaBuku(b)} dibuka lagi. Setelah dikoreksi, tutup lagi bukunya.` };
});

module.exports = { listBuku, bukaBuku, ubahMulai, cekTutup, tutupBuku, bukaLagi };
