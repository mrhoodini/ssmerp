const pool = require('../config/db');

// ---------------------------------------------------------------------------
// Aktivitas terbaru (lonceng di kanan atas): siapa menginput / mengubah laporan apa.
// Hanya MEMBACA kolom audit yang sudah ada (created_at/by, updated_at/by) di
// produksi_harian & wip_harian — tidak menyentuh data atau perhitungan apa pun.
// Edit menimpa baris yang sama, jadi per laporan yang tercatat: input awal + edit terakhir.
// Laporan yang sudah dihapus tidak muncul lagi.
// ---------------------------------------------------------------------------
const LIMIT = 20;

const getActivity = async (req, res) => {
  try {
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

    // Nama & foto profil terkini dari pelaku (sekali per orang, bukan per baris)
    const ids = [...new Set(r.rows.map((x) => x.user_id).filter((x) => Number.isInteger(x)))];
    const actors = {};
    if (ids.length) {
      const u = await pool.query('SELECT id, full_name, username, avatar FROM users WHERE id = ANY($1::int[])', [ids]);
      u.rows.forEach((x) => {
        actors[x.id] = { name: x.full_name || x.username, avatar: x.avatar || null };
      });
    }

    const items = r.rows.map((x) => ({
      key: `${x.jenis}-${x.id}-${x.aksi}`,
      jenis: x.jenis,
      id: x.id,
      tanggal: x.tanggal,
      shift: x.shift,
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
