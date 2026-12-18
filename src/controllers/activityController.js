const pool = require('../config/db');
const { hasAnyRole, transaksiPerms, masterPerms, plyVeneerPerms, logPerms, hrdPerms } = require('../config/roles');

// ---------------------------------------------------------------------------
// Aktivitas terbaru (lonceng di kanan atas): siapa menginput / mengubah laporan apa.
// Hanya MEMBACA kolom audit yang sudah ada (created_at/by, updated_at/by) di
// produksi_harian & wip_harian — tidak menyentuh data atau perhitungan apa pun.
// Edit menimpa baris yang sama, jadi per laporan yang tercatat: input awal + edit terakhir.
// Laporan yang sudah dihapus tidak muncul lagi.
//
// Ditambah aktivitas halaman gudang (tabel gudang_aktivitas): Transaksi Masuk / Keluar (input, edit,
// isi harga oleh finance, hapus) dan Master Gudang / Kode & Detail. Tiap user hanya melihat aktivitas
// halaman yang boleh ia buka (mis. "mengisi harga" hanya untuk role yang boleh melihat harga).
// ---------------------------------------------------------------------------
const LIMIT = 20;

async function produksiEvents() {
  const r = await pool.query(
    `WITH rows AS (
       (SELECT 'produksi' AS jenis, id, tanggal::text AS tanggal, shift,
               created_at, updated_at, created_by, created_by_name, updated_by, updated_by_name
          FROM produksi_harian
         ORDER BY GREATEST(created_at, COALESCE(updated_at, created_at)) DESC NULLS LAST
         LIMIT 60)
       UNION ALL
       (SELECT 'wip' AS jenis, id, tanggal::text AS tanggal, shift,
               created_at, updated_at, created_by, created_by_name, updated_by, updated_by_name
          FROM wip_harian
         ORDER BY GREATEST(created_at, COALESCE(updated_at, created_at)) DESC NULLS LAST
         LIMIT 60)
     ),
     ev AS (
       SELECT jenis, id, tanggal, shift, 'input' AS aksi, created_at AS waktu,
              created_by AS user_id, created_by_name AS nama
         FROM rows WHERE created_at IS NOT NULL
       UNION ALL
       SELECT jenis, id, tanggal, shift, 'edit' AS aksi, updated_at AS waktu,
              updated_by AS user_id, updated_by_name AS nama
         FROM rows
        WHERE updated_at IS NOT NULL AND created_at IS NOT NULL
          AND updated_at > created_at + INTERVAL '5 seconds'
     )
     SELECT * FROM ev ORDER BY waktu DESC LIMIT $1`,
    [LIMIT]
  );
  return r.rows.map((x) => ({ ...x, key: `${x.jenis}-${x.id}-${x.aksi}` }));
}

async function gudangEvents(user) {
  const t = transaksiPerms(user);
  const m = masterPerms(user);
  const pv = plyVeneerPerms(user);
  const lg = logPerms(user);
  const hr = hrdPerms(user);
  const r = await pool.query(
    `SELECT id, jenis, aksi, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, ref, keterangan, jumlah,
            waktu, user_id, user_name AS nama
       FROM gudang_aktivitas
      WHERE (jenis = 'masuk' AND aksi <> 'harga' AND $1::boolean)
         OR (jenis = 'masuk' AND aksi = 'harga' AND $2::boolean)
         OR (jenis = 'keluar' AND $3::boolean)
         OR (jenis IN ('master', 'kode') AND aksi <> 'harga' AND $4::boolean)
         OR (jenis = 'master' AND aksi = 'harga' AND $5::boolean)
         OR (jenis IN ('plywood', 'veneer', 'core_basah', 'core_kering', 'core_jadi') AND $7::boolean)
         OR (jenis = 'log' AND $8::boolean)
         OR (jenis = 'hrd' AND $9::boolean)
      ORDER BY waktu DESC
      LIMIT $6`,
    [t.masuk.canView, t.masuk.viewHarga, t.keluar.canView, m.canView, m.canViewHarga, LIMIT, pv.laporan, lg.laporan, hr.canView]
  );
  return r.rows.map((x) => ({ ...x, key: `g-${x.id}` }));
}

const getActivity = async (req, res) => {
  try {
    const canProduksi = hasAnyRole(req.user, 'owner', 'manager', 'produksi', 'viewer');
    const [prod, gud] = await Promise.all([canProduksi ? produksiEvents() : [], gudangEvents(req.user)]);
    const rows = [...prod, ...gud]
      .sort((a, b) => new Date(b.waktu) - new Date(a.waktu))
      .slice(0, LIMIT);

    // Nama & foto profil terkini dari pelaku (sekali per orang, bukan per baris)
    const ids = [...new Set(rows.map((x) => x.user_id).filter((x) => Number.isInteger(x)))];
    const actors = {};
    if (ids.length) {
      const u = await pool.query('SELECT id, full_name, username, avatar FROM users WHERE id = ANY($1::int[])', [ids]);
      u.rows.forEach((x) => {
        actors[x.id] = { name: x.full_name || x.username, avatar: x.avatar || null };
      });
    }

    const items = rows.map((x) => ({
      key: x.key,
      jenis: x.jenis,
      id: x.id,
      tanggal: x.tanggal,
      shift: x.shift ?? null,
      ref: x.ref ?? null,
      keterangan: x.keterangan ?? null,
      jumlah: x.jumlah ?? null,
      aksi: x.aksi,
      waktu: x.waktu,
      userId: x.user_id ?? null,
      nama: (x.user_id && actors[x.user_id]?.name) || x.nama || null,
    }));

    return res.json({ items, actors });
  } catch (err) {
    console.error('getActivity error:', err);
    return res.status(500).json({ message: 'Gagal memuat aktivitas terbaru.' });
  }
};

module.exports = { getActivity };
