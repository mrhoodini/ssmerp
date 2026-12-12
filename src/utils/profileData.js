const pool = require('../config/db');
const { rolesOf } = require('../config/roles');

// ---------------------------------------------------------------------------
// Data halaman profil satu user: info akun, riwayat input terakhir, dan jumlah input bulan ini.
// Dipakai untuk "Profil Saya" (GET /api/auth/me) dan untuk admin / owner yang membuka profil
// user lain (GET /api/users/:id/profile).
// ---------------------------------------------------------------------------

// Status kehadiran (sama dengan daftar Manajemen User)
const PRESENCE_SQL = `
  CASE
    WHEN last_seen_at IS NULL
      OR last_seen_at < NOW() - INTERVAL '2 minutes'
      OR (logged_out_at IS NOT NULL AND logged_out_at >= last_seen_at) THEN 'offline'
    WHEN last_active_at IS NOT NULL AND last_active_at >= NOW() - INTERVAL '2 minutes' THEN 'online'
    ELSE 'idle'
  END`;

// Kolom aktivitas saat ini (halaman, sedang mengerjakan apa) untuk Manajemen User & profil
const LIVE_COLS = 'current_path, current_doing, current_dirty, current_since';

// "/input-produksi?edit=12" -> tanggal & shift laporan yang sedang diedit (supaya admin tahu laporan yang mana)
async function attachLiveRefs(rows) {
  const want = { produksi: new Set(), wip: new Set() };
  const refOf = (path) => {
    const m = /^\/(input-produksi|wip)\?(?:.*&)?edit=(\d+)/.exec(path || '');
    return m ? { type: m[1] === 'wip' ? 'wip' : 'produksi', id: Number(m[2]) } : null;
  };
  rows.forEach((r) => { const ref = refOf(r.current_path); if (ref) want[ref.type].add(ref.id); });
  const found = {};
  for (const [type, table] of [['produksi', 'produksi_harian'], ['wip', 'wip_harian']]) {
    if (!want[type].size) continue;
    const q = await pool.query(
      `SELECT id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, shift FROM ${table} WHERE id = ANY($1::int[])`,
      [[...want[type]]]
    );
    q.rows.forEach((x) => { found[`${type}:${x.id}`] = { type, tanggal: x.tanggal, shift: x.shift || null }; });
  }
  rows.forEach((r) => {
    const ref = refOf(r.current_path);
    r.current_ref = ref ? found[`${ref.type}:${ref.id}`] || null : null;
  });
  return rows;
}

async function buildProfile(userId) {
  const u = await pool.query(
    `SELECT id, username, full_name, role, roles, is_active, created_at, last_login_at, password_changed_at, avatar,
            last_seen_at, last_active_at, ${LIVE_COLS}, ${PRESENCE_SQL} AS presence
       FROM users WHERE id = $1`,
    [userId]
  );
  if (!u.rows[0]) return null;
  await attachLiveRefs(u.rows);

  // Riwayat input produksi / WIP milik user ini (dibuat atau terakhir diubah olehnya)
  const recent = await pool.query(
    `SELECT * FROM (
       SELECT 'produksi' AS jenis, id, tanggal::text AS tanggal, shift,
              created_at, updated_at, (created_by = $1) AS dibuat
       FROM (SELECT p.*, ROW_NUMBER() OVER (PARTITION BY tanggal, shift ORDER BY id DESC) AS rn
             FROM produksi_harian p) p
       WHERE rn = 1 AND (created_by = $1 OR updated_by = $1)
       UNION ALL
       SELECT 'wip' AS jenis, id, tanggal::text AS tanggal, shift,
              created_at, updated_at, (created_by = $1) AS dibuat
       FROM (SELECT w.*, ROW_NUMBER() OVER (PARTITION BY tanggal ORDER BY id DESC) AS rn
             FROM wip_harian w) w
       WHERE rn = 1 AND (created_by = $1 OR updated_by = $1)
     ) x
     ORDER BY COALESCE(updated_at, created_at) DESC NULLS LAST
     LIMIT 8`,
    [userId]
  );

  // Riwayat halaman gudang (Transaksi Masuk / Keluar, isi harga, Master Gudang) dari catatan aktivitas
  const recentGudang = await pool.query(
    `SELECT id, jenis, aksi, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, ref, keterangan, jumlah, waktu
       FROM gudang_aktivitas WHERE user_id = $1
      ORDER BY waktu DESC LIMIT 8`,
    [userId]
  );

  const stats = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM produksi_harian WHERE (created_by = $1 OR updated_by = $1)
          AND COALESCE(updated_at, created_at) >= date_trunc('month', NOW()))::int AS produksi_bulan_ini,
       (SELECT COUNT(*) FROM wip_harian WHERE (created_by = $1 OR updated_by = $1)
          AND COALESCE(updated_at, created_at) >= date_trunc('month', NOW()))::int AS wip_bulan_ini,
       (SELECT COUNT(*) FROM transaksi_masuk WHERE created_by = $1
          AND created_at >= date_trunc('month', NOW()))::int AS masuk_bulan_ini,
       (SELECT COUNT(*) FROM transaksi_keluar WHERE created_by = $1
          AND created_at >= date_trunc('month', NOW()))::int AS keluar_bulan_ini,
       (SELECT COALESCE(SUM(jumlah), 0) FROM gudang_aktivitas WHERE user_id = $1 AND jenis = 'masuk' AND aksi = 'harga'
          AND waktu >= date_trunc('month', NOW()))::int AS harga_bulan_ini,
       (SELECT COALESCE(SUM(jumlah), 0) FROM gudang_aktivitas WHERE user_id = $1 AND jenis IN ('master', 'kode')
          AND waktu >= date_trunc('month', NOW()))::int AS master_bulan_ini`,
    [userId]
  );

  const user = u.rows[0];
  user.roles = rolesOf(user);
  user.role = user.roles[0];
  return { user, recent: recent.rows, recent_gudang: recentGudang.rows, stats: stats.rows[0] };
}

module.exports = { buildProfile, PRESENCE_SQL, LIVE_COLS, attachLiveRefs };
