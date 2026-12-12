const pool = require('../config/db');

// ---------------------------------------------------------------------------
// Catatan aktivitas halaman gudang -> tampil di lonceng "Aktivitas Terbaru".
//
// Satu catatan per dokumen (No SJ / No PB) saat input. Edit / isi harga / hapus beruntun oleh orang
// yang sama pada tanggal yang sama dalam beberapa menit DIGABUNG jadi satu catatan (jumlah bertambah),
// supaya mengisi harga 20 baris tidak memenuhi lonceng dengan 20 notifikasi.
//
// Dipanggil dengan client transaksi yang sama dengan perubahan datanya bila ada, jadi catatan hanya
// tersimpan bila perubahannya berhasil.
// ---------------------------------------------------------------------------
const MERGE_MINUTES = 3;

const nameOf = (u) => (u && (u.full_name || u.username)) || null;

// mergeAnyRef: gabungkan walau ref berbeda (mis. mengubah beberapa barang Master Gudang berturut-turut)
async function logAktivitas(db, user, { jenis, aksi, tanggal = null, ref = null, keterangan = null, jumlah = 1, mergeAnyRef = false }) {
  const q = db || pool;
  const userId = Number.isInteger(user?.id) ? user.id : null;
  const merged = await q.query(
    `UPDATE gudang_aktivitas
        SET jumlah = jumlah + $1, waktu = NOW(), ref = $6, keterangan = $7, user_name = $8
      WHERE id = (
        SELECT id FROM gudang_aktivitas
         WHERE user_id IS NOT DISTINCT FROM $2 AND jenis = $3 AND aksi = $4
           AND tanggal IS NOT DISTINCT FROM $5::date
           AND ($9 OR ref IS NOT DISTINCT FROM $6)
           AND waktu > NOW() - make_interval(mins => $10)
         ORDER BY waktu DESC
         LIMIT 1)
      RETURNING id`,
    [jumlah, userId, jenis, aksi, tanggal, ref, keterangan, nameOf(user), mergeAnyRef, MERGE_MINUTES]
  );
  if (merged.rowCount) return;
  await q.query(
    `INSERT INTO gudang_aktivitas (jenis, aksi, tanggal, ref, keterangan, jumlah, user_id, user_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [jenis, aksi, tanggal, ref, keterangan, jumlah, userId, nameOf(user)]
  );
}

// Versi "jangan sampai menggagalkan simpan": dipakai di luar transaksi (Master Gudang)
async function logAktivitasSafe(user, entry) {
  try {
    await logAktivitas(null, user, entry);
  } catch (e) {
    console.error('Gagal mencatat aktivitas gudang:', e.message);
  }
}

module.exports = { logAktivitas, logAktivitasSafe };
