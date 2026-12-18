const pool = require('../config/db');
const { hrdPerms } = require('../config/roles');
const { logAktivitas, logAktivitasSafe } = require('../utils/gudangAktivitas');
const { Tolak, waktuMs } = require('../utils/simpanBanyak');
const { todayYmd } = require('../utils/stokLog');
const { buildHrdXlsx } = require('../utils/hrdExport');
const {
  DEPARTEMEN, DEPT_IDS, namaDept, BORONGAN, BORONGAN_IDS, MASA, STATUS, BISA_DIBAYAR, menit, hitungJam, upahHarian, pcsBorongan,
  semuaPengaturan, cfgBulan, rekap, ringkasan, jumlahkan, harian,
} = require('../utils/hrd');
const { ambilBuku, akhirBuku, kunciTanggal, pastikanBuka } = require('../utils/hrdBuku');

// ---------------------------------------------------------------------------
// HRD: input kehadiran per departemen, data karyawan, rekap upah, laporan, dan pengaturan.
// Hak akses: hrdPerms (config/roles.js). Perhitungan: utils/hrd.js.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BULAN_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const JAM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_ROWS = 2000;
const JK = ['L', 'P'];
const KELOMPOK = ['A', 'B', 'NS'];
const nameOf = (u) => u.full_name || u.username;
const deny = (res, msg = 'Anda tidak punya akses untuk aksi ini.') => res.status(403).json({ message: msg });
const bad = (res, message, extra = {}) => res.status(400).json({ message, ...extra });
const validDate = (v) => {
  if (!DATE_RE.test(v || '')) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const fail = (res, e, label, message) => {
  if (e instanceof Tolak) return res.status(e.status).json(e.body);
  console.error(`hrd ${label} error:`, e);
  return res.status(500).json({ message });
};
const teks = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

async function transaksi(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Input kehadiran per tanggal
// ---------------------------------------------------------------------------
// Daftar karyawan untuk satu departemen & tanggal = yang sudah tercatat di departemen itu pada tanggal itu
// + karyawan aktif departemen itu yang belum tercatat di mana pun. terakhir_* = jam kerja terakhir (untuk isi cepat).
// Karyawan borongan (line) tetap diabsen di departemennya; hanya upahnya yang dihitung per pcs (halaman Borongan).
const HARI_SQL = `
  SELECT k.id, k.nik, k.nama, k.jk, k.kelompok, k.borongan AS line, k.masa AS masa_karyawan, COALESCE(h.jabatan, k.jabatan) AS jabatan, h.status,
         to_char(h.masuk, 'HH24:MI') AS masuk, to_char(h.pulang, 'HH24:MI') AS pulang,
         h.updated_at AS ver, h.updated_by_name AS oleh,
         to_char(l.masuk, 'HH24:MI') AS terakhir_masuk, to_char(l.pulang, 'HH24:MI') AS terakhir_pulang
    FROM hrd_karyawan k
    LEFT JOIN hrd_kehadiran h ON h.karyawan_id = k.id AND h.tanggal = $2
    LEFT JOIN LATERAL (
      SELECT masuk, pulang FROM hrd_kehadiran x
       WHERE x.karyawan_id = k.id AND x.status = 'H' AND x.tanggal < $2
       ORDER BY x.tanggal DESC LIMIT 1) l ON TRUE
   WHERE h.departemen = $1
      OR (h.id IS NULL AND k.departemen = $1
          AND (k.tgl_masuk IS NULL OR k.tgl_masuk <= $2) AND (k.tgl_keluar IS NULL OR k.tgl_keluar >= $2))
   ORDER BY length(k.nik), k.nik`;
const deptOk = (d) => DEPT_IDS.includes(d);

// GET /api/hrd/hari?dept=&tanggal=
const getHari = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canView) return deny(res);
  const { dept, tanggal } = req.query;
  if (!deptOk(dept)) return bad(res, 'Departemen tidak dikenal.');
  if (!validDate(tanggal)) return bad(res, 'Tanggal tidak valid.');
  try {
    const [q, list, kunci] = await Promise.all([pool.query(HARI_SQL, [dept, tanggal]), semuaPengaturan(), kunciTanggal(pool, tanggal)]);
    return res.json({ tanggal, dept, rows: q.rows, cfg: cfgBulan(list, tanggal.slice(0, 7)), kunci, permissions: perms, today: todayYmd() });
  } catch (e) {
    return fail(res, e, 'hari', 'Gagal memuat kehadiran.');
  }
};

// PUT /api/hrd/hari { dept, tanggal, rows: [{ id, status | null, masuk, pulang, ver }] }
// Hanya baris yang berubah yang dikirim. status null = catatan hari itu dihapus (kembali "belum diisi").
const saveHari = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canEdit) return deny(res);
  const { dept, tanggal, rows } = req.body || {};
  if (!deptOk(dept)) return bad(res, 'Departemen tidak dikenal.');
  if (!validDate(tanggal)) return bad(res, 'Tanggal tidak valid.');
  if (tanggal > todayYmd()) return bad(res, 'Tanggal tidak boleh setelah hari ini.');
  if (!Array.isArray(rows) || rows.length === 0) return bad(res, 'Belum ada perubahan untuk disimpan.');
  if (rows.length > MAX_ROWS) return bad(res, `Maksimal ${MAX_ROWS} karyawan sekali simpan.`);
  const ids = rows.map((r) => Number(r?.id));
  if (ids.some((x) => !Number.isInteger(x)) || new Set(ids).size !== ids.length) return bad(res, 'Data karyawan tidak valid.');

  try {
    const hasil = await transaksi(async (db) => {
      await pastikanBuka(db, tanggal);
      // Kunci karyawan yang diubah: dua orang yang menyimpan bersamaan bergantian, yang kedua diperiksa ulang versinya
      await db.query('SELECT id FROM hrd_karyawan WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [ids]);
      const now = new Map((await db.query(HARI_SQL, [dept, tanggal])).rows.map((r) => [r.id, r]));
      const sudahAda = [...now.values()].some((r) => r.status);
      const simpan = [];
      const hapus = [];
      rows.forEach((r) => {
        const cur = now.get(Number(r.id));
        if (!cur) throw new Tolak(409, { message: 'Daftar karyawan sudah berubah (pindah departemen / keluar). Muat ulang data lalu coba lagi.', stale: true });
        if (waktuMs(cur.ver) !== waktuMs(r.ver)) {
          throw new Tolak(409, { message: `Kehadiran ${cur.nama} sudah diubah ${cur.oleh ? `oleh ${cur.oleh}` : 'orang lain'} setelah halaman ini dibuka. Muat ulang data lalu periksa lagi.`, stale: true });
        }
        if (r.status === null || r.status === '') {
          if (cur.status) hapus.push(cur.id);
          return;
        }
        const tolak = (m) => { throw new Tolak(400, { message: `${cur.nama} (${cur.nik}): ${m}`, id: cur.id }); };
        if (!STATUS.includes(r.status)) tolak('status tidak dikenal.');
        let masuk = null;
        let pulang = null;
        if (r.status === 'H') {
          if (!JAM_RE.test(r.masuk || '') || !JAM_RE.test(r.pulang || '')) tolak('jam masuk dan jam pulang wajib diisi (contoh 07:30).');
          if (r.masuk === r.pulang) tolak('jam masuk dan jam pulang tidak boleh sama.');
          masuk = r.masuk;
          pulang = r.pulang;
        }
        if (!cur.status && !perms.canCreate) tolak('role Anda hanya bisa mengoreksi kehadiran yang sudah diisi.');
        simpan.push({ id: cur.id, jabatan: cur.jabatan, status: r.status, masuk, pulang });
      });
      if (hapus.length) await db.query('DELETE FROM hrd_kehadiran WHERE tanggal = $1 AND karyawan_id = ANY($2::int[])', [tanggal, hapus]);
      if (simpan.length) {
        const kolom = (k) => simpan.map((x) => x[k]);
        await db.query(
          `INSERT INTO hrd_kehadiran (tanggal, karyawan_id, departemen, jabatan, masa, status, masuk, pulang, created_by, created_by_name, updated_by, updated_by_name)
           SELECT $1::date, v.id, $2::text, v.jabatan, (SELECT masa FROM hrd_karyawan WHERE id = v.id), v.status, v.masuk::time, v.pulang::time, $3::int, $4::text, $3::int, $4::text
             FROM unnest($5::int[], $6::text[], $7::text[], $8::text[], $9::text[]) AS v(id, jabatan, status, masuk, pulang)
           ON CONFLICT (karyawan_id, tanggal) DO UPDATE
             SET status = EXCLUDED.status, masuk = EXCLUDED.masuk, pulang = EXCLUDED.pulang, updated_at = NOW(),
                 updated_by = EXCLUDED.updated_by, updated_by_name = EXCLUDED.updated_by_name`,
          [tanggal, dept, req.user.id, nameOf(req.user), kolom('id'), kolom('jabatan'), kolom('status'), kolom('masuk'), kolom('pulang')]
        );
      }
      const n = simpan.length + hapus.length;
      if (n) await logAktivitas(db, req.user, { jenis: 'hrd', aksi: sudahAda ? 'edit' : 'input', tanggal, ref: dept, keterangan: namaDept(dept), jumlah: n });
      return n;
    });
    return res.json({ message: `Kehadiran ${hasil} karyawan disimpan.`, jumlah: hasil });
  } catch (e) {
    return fail(res, e, 'simpan hari', 'Gagal menyimpan kehadiran. Tidak ada yang berubah.');
  }
};

// GET /api/hrd/kalender?dept=&bulan=YYYY-MM — jumlah kehadiran yang sudah diisi per tanggal (penanda hari terisi / kosong)
const getKalender = async (req, res) => {
  if (!hrdPerms(req.user).canView) return deny(res);
  const { dept, bulan } = req.query;
  if (!deptOk(dept) || !BULAN_RE.test(bulan || '')) return bad(res, 'Departemen atau bulan tidak valid.');
  try {
    const q = await pool.query(
      `SELECT to_char(h.tanggal, 'YYYY-MM-DD') AS tanggal, COUNT(*)::int AS terisi, COUNT(*) FILTER (WHERE h.status = 'H')::int AS hadir
         FROM hrd_kehadiran h
        WHERE h.departemen = $1 AND h.tanggal >= $2::date AND h.tanggal < $2::date + INTERVAL '1 month'
        GROUP BY 1 ORDER BY 1`,
      [dept, `${bulan}-01`]
    );
    return res.json({ rows: q.rows });
  } catch (e) {
    return fail(res, e, 'kalender', 'Gagal memuat kalender.');
  }
};

// ---------------------------------------------------------------------------
// Data karyawan
// ---------------------------------------------------------------------------
const listKaryawan = async (req, res) => {
  if (!hrdPerms(req.user).canView) return deny(res);
  const { dept } = req.query;
  if (!deptOk(dept)) return bad(res, 'Departemen tidak dikenal.');
  try {
    const q = await pool.query(
      `SELECT k.id, k.nik, k.nama, k.departemen, k.jabatan, k.jk, k.kelompok, k.borongan, k.masa, to_char(k.tgl_masuk, 'YYYY-MM-DD') AS tgl_masuk, to_char(k.tgl_keluar, 'YYYY-MM-DD') AS tgl_keluar,
              (k.tgl_keluar IS NULL OR k.tgl_keluar >= CURRENT_DATE) AS aktif,
              EXISTS (SELECT 1 FROM hrd_kehadiran h WHERE h.karyawan_id = k.id) AS ada_kehadiran
         FROM hrd_karyawan k WHERE k.departemen = $1 ORDER BY length(k.nik), k.nik`,
      [dept]
    );
    return res.json({ rows: q.rows, permissions: hrdPerms(req.user) });
  } catch (e) {
    return fail(res, e, 'karyawan', 'Gagal memuat data karyawan.');
  }
};

function bacaKaryawan(b) {
  const v = {
    nik: teks(b?.nik).toUpperCase(), nama: teks(b?.nama), jabatan: teks(b?.jabatan), departemen: b?.departemen,
    tgl_masuk: b?.tgl_masuk || null, tgl_keluar: b?.tgl_keluar || null,
    jk: teks(b?.jk).toUpperCase() || null, kelompok: teks(b?.kelompok).toUpperCase() || null,
    borongan: teks(b?.borongan).toLowerCase() || null, masa: teks(b?.masa).toLowerCase() || 'tetap',
  };
  const t = (message, field) => { throw new Tolak(400, { message, field }); };
  if (!v.nik || v.nik.length > 30) t('NIK wajib diisi (maksimal 30 karakter).', 'nik');
  if (!v.nama || v.nama.length > 120) t('Nama karyawan wajib diisi.', 'nama');
  if (!v.jabatan || v.jabatan.length > 80) t('Jabatan / line wajib diisi.', 'jabatan');
  if (!DEPT_IDS.includes(v.departemen)) t('Departemen wajib dipilih.', 'departemen');
  if (v.jk && !JK.includes(v.jk)) t('Jenis kelamin harus L atau P.', 'jk');
  if (v.kelompok && !KELOMPOK.includes(v.kelompok)) t('Kelompok harus A, B, atau NS.', 'kelompok');
  if (v.borongan && !BORONGAN_IDS.includes(v.borongan)) t('Bagian borongan tidak dikenal.', 'borongan');
  if (!MASA.includes(v.masa)) t('Status karyawan harus Tetap atau Training.', 'masa');
  if (v.tgl_masuk && !validDate(v.tgl_masuk)) t('Tanggal mulai kerja tidak valid.', 'tgl_masuk');
  if (v.tgl_keluar && !validDate(v.tgl_keluar)) t('Tanggal terakhir kerja tidak valid.', 'tgl_keluar');
  if (v.tgl_masuk && v.tgl_keluar && v.tgl_keluar < v.tgl_masuk) t('Tanggal terakhir kerja tidak boleh sebelum tanggal mulai kerja.', 'tgl_keluar');
  return v;
}
const cekNik = async (nik, id = 0) => {
  const r = await pool.query('SELECT nama, departemen FROM hrd_karyawan WHERE upper(nik) = $1 AND id <> $2', [nik, id]);
  if (r.rowCount) throw new Tolak(409, { message: `NIK ${nik} sudah dipakai ${r.rows[0].nama} (${namaDept(r.rows[0].departemen)}).`, field: 'nik' });
};

const addKaryawan = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  try {
    const v = bacaKaryawan(req.body);
    await cekNik(v.nik);
    await pool.query(
      'INSERT INTO hrd_karyawan (nik, nama, departemen, jabatan, tgl_masuk, tgl_keluar, jk, kelompok, borongan, masa, created_by, created_by_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
      [v.nik, v.nama, v.departemen, v.jabatan, v.tgl_masuk, v.tgl_keluar, v.jk, v.kelompok, v.borongan, v.masa, req.user.id, nameOf(req.user)]
    );
    await logAktivitasSafe(req.user, { jenis: 'hrd', aksi: 'karyawan_tambah', ref: v.departemen, keterangan: v.nama });
    return res.status(201).json({ message: `${v.nama} ditambahkan ke ${namaDept(v.departemen)}.` });
  } catch (e) {
    return fail(res, e, 'tambah karyawan', 'Gagal menambah karyawan.');
  }
};

const updateKaryawan = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, 'Karyawan tidak valid.');
  try {
    const v = bacaKaryawan(req.body);
    await cekNik(v.nik, id);
    const r = await pool.query(
      `UPDATE hrd_karyawan SET nik = $1, nama = $2, departemen = $3, jabatan = $4, tgl_masuk = $5, tgl_keluar = $6, jk = $7, kelompok = $8, borongan = $9, masa = $10,
              updated_at = NOW(), updated_by = $11, updated_by_name = $12 WHERE id = $13`,
      [v.nik, v.nama, v.departemen, v.jabatan, v.tgl_masuk, v.tgl_keluar, v.jk, v.kelompok, v.borongan, v.masa, req.user.id, nameOf(req.user), id]
    );
    if (!r.rowCount) return res.status(404).json({ message: 'Karyawan tidak ditemukan.' });
    await logAktivitasSafe(req.user, { jenis: 'hrd', aksi: 'karyawan_edit', ref: v.departemen, keterangan: v.nama });
    return res.json({ message: `Data ${v.nama} disimpan.` });
  } catch (e) {
    return fail(res, e, 'ubah karyawan', 'Gagal menyimpan data karyawan.');
  }
};

const deleteKaryawan = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, 'Karyawan tidak valid.');
  try {
    const r = await pool.query(
      'DELETE FROM hrd_karyawan k WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM hrd_kehadiran WHERE karyawan_id = k.id) RETURNING nama, departemen',
      [id]
    );
    if (!r.rowCount) {
      return res.status(409).json({ message: 'Karyawan yang sudah punya catatan kehadiran tidak bisa dihapus. Isi "Tanggal terakhir kerja" lewat tombol Edit supaya tidak muncul lagi di daftar.' });
    }
    await logAktivitasSafe(req.user, { jenis: 'hrd', aksi: 'karyawan_hapus', ref: r.rows[0].departemen, keterangan: r.rows[0].nama });
    return res.json({ message: `${r.rows[0].nama} dihapus.` });
  } catch (e) {
    return fail(res, e, 'hapus karyawan', 'Gagal menghapus karyawan.');
  }
};

// ---------------------------------------------------------------------------
// Rekap & laporan
// ---------------------------------------------------------------------------
function rangeOf(req, res) {
  const { from, to } = req.query;
  if (!validDate(from) || !validDate(to) || from > to) { bad(res, 'Periode tidak valid.'); return null; }
  if ((new Date(to) - new Date(from)) / 86400000 > 366) { bad(res, 'Periode maksimal satu tahun.'); return null; }
  const dept = req.query.dept || null;
  if (dept && !deptOk(dept)) { bad(res, 'Departemen tidak dikenal.'); return null; }
  return { from, to, dept };
}
// Periode laporan: ?buku=ID (satu buku gaji) atau ?from=&to= (tanggal bebas). hasil = angka tersimpan kalau bukunya sudah ditutup.
async function periodeOf(req, res) {
  if (!req.query.buku) return rangeOf(req, res);
  const id = Number(req.query.buku);
  const dept = req.query.dept || null;
  if (dept && !deptOk(dept)) { bad(res, 'Departemen tidak dikenal.'); return null; }
  const b = Number.isInteger(id) && id > 0 && id <= 2147483647 ? await ambilBuku(id) : null;
  if (!b) { res.status(404).json({ message: 'Buku tidak ditemukan. Muat ulang halaman.' }); return null; }
  return { from: b.mulai, to: akhirBuku(b), dept, buku: b.id, hasil: b.tutup ? b.hasil : null };
}
const denganUpahHarian = (c) => ({ ...c, upah_harian: upahHarian(c), upah_harian_training: upahHarian({ ...c, umk: c.umk_training }) });

// GET /api/hrd/rekap?dept=&from=&to= — tabel rekap per karyawan (tabel atas tiap sheet departemen)
const getRekap = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canView) return deny(res);
  try {
    const rg = await periodeOf(req, res);
    if (!rg) return undefined;
    const h = rg.hasil;
    const rows = h ? h.perDept.filter((r) => !rg.dept || r.departemen === rg.dept) : await rekap(rg.from, rg.to, rg.dept);
    const list = h ? h.cfgs : await semuaPengaturan();
    return res.json({ from: rg.from, to: rg.to, rows, total: jumlahkan(rows), cfg: denganUpahHarian(cfgBulan(list, rg.to.slice(0, 7))), permissions: perms });
  } catch (e) {
    return fail(res, e, 'rekap', 'Gagal memuat rekap.');
  }
};

// GET /api/hrd/laporan?from=&to= — ringkasan payroll per departemen + kehadiran per tanggal + rekap semua karyawan
// (rows = satu baris per karyawan, urut NIK, semua departemen digabung)
const getLaporan = async (req, res) => {
  if (!hrdPerms(req.user).canView) return deny(res);
  try {
    const rg = await periodeOf(req, res);
    if (!rg) return undefined;
    const h = rg.hasil;
    const [perDept, rows, hari, list] = h ? [h.perDept, h.perOrang, h.harian, h.cfgs]
      : await Promise.all([rekap(rg.from, rg.to), rekap(rg.from, rg.to, null, pool, { perOrang: true }), harian(rg.from, rg.to), semuaPengaturan()]);
    const a = cfgBulan(list, rg.from.slice(0, 7));
    const b = cfgBulan(list, rg.to.slice(0, 7));
    // Angka total = jumlah baris per karyawan (yang dibayarkan), supaya sama dengan total di tabel Per Karyawan
    return res.json({ from: rg.from, to: rg.to, ...ringkasan(perDept), total: jumlahkan(rows), harian: hari, rows, borongan: BORONGAN.map((b) => ({ ...b, ...jumlahkan(rows.filter((r) => r.borongan === b.id)) })), cfg: denganUpahHarian(b), cfgBerubah: a.bulan !== b.bulan, departemen: DEPARTEMEN });
  } catch (e) {
    return fail(res, e, 'laporan', 'Gagal memuat laporan HRD.');
  }
};

// GET /api/hrd/karyawan/:id/rincian?from=&to= — catatan harian satu karyawan (pengganti mencari di tabel log Excel)
const getRincian = async (req, res) => {
  if (!hrdPerms(req.user).canView) return deny(res);
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, 'Karyawan tidak valid.');
  try {
    const rg = await periodeOf(req, res);
    if (!rg) return undefined;
    const [q, list, pc] = await Promise.all([
      pool.query(
        `SELECT to_char(tanggal, 'YYYY-MM-DD') AS tanggal, departemen, status, to_char(masuk, 'HH24:MI') AS masuk, to_char(pulang, 'HH24:MI') AS pulang
           FROM hrd_kehadiran WHERE karyawan_id = $1 AND tanggal BETWEEN $2 AND $3 ORDER BY tanggal`,
        [id, rg.from, rg.to]
      ),
      rg.hasil ? rg.hasil.cfgs : semuaPengaturan(),
      rg.hasil ? rg.hasil.pcs.filter((x) => x.id === id) : pcsBorongan(pool, rg.from, rg.to, { id }),
    ]);
    const pcMap = new Map(pc.map((x) => [x.tanggal, x]));
    const rows = q.rows.map((r) => {
      const cfg = cfgBulan(list, r.tanggal.slice(0, 7));
      const b = pcMap.get(r.tanggal);
      if (b) { // karyawan borongan: hari Hadir dibayar dari pcs
        const harga = BORONGAN.find((x) => x.id === b.line)?.harga;
        return { ...r, nama_dept: namaDept(r.departemen), durasi: 0, normatif: 0, lembur: 0, upahLembur: 0, line: b.line, meja: b.meja, pcs: Math.round(b.pcs * 100) / 100, upahBorongan: Math.round(b.pcs * cfg[harga]) };
      }
      const j = hitungJam(r.status, r.masuk, r.pulang, cfg);
      return { ...r, nama_dept: namaDept(r.departemen), ...j, upahLembur: Math.round(j.lembur * cfg.tarif_lembur) };
    });
    return res.json({ rows });
  } catch (e) {
    return fail(res, e, 'rincian', 'Gagal memuat rincian kehadiran.');
  }
};

// GET /api/hrd/export?from=&to=[&dept=]
const exportLaporan = async (req, res) => {
  if (!hrdPerms(req.user).canView) return deny(res);
  try {
    const rg = await periodeOf(req, res);
    if (!rg) return undefined;
    const buffer = await buildHrdXlsx(rg.from, rg.to, rg.dept, rg.hasil);
    const awal = rg.dept ? `Kehadiran-Upah-${namaDept(rg.dept).replace(/[^A-Za-z]+/g, '-')}` : 'Laporan-HRD';
    const name = `${awal}-${rg.from === rg.to ? rg.from : `${rg.from}_${rg.to}`}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
    return res.send(buffer);
  } catch (e) {
    return fail(res, e, 'export', 'Gagal membuat file Excel.');
  }
};

// ---------------------------------------------------------------------------
// Borongan: total pcs (Boiler Borongan, Press Core) atau pcs per meja + penempatan karyawan (Repair Face Back, Repair Core)
// ---------------------------------------------------------------------------
const verBorongan = async (db, tanggal, line) => {
  const q = await db.query(
    `SELECT COUNT(*)::int AS n, MAX(t) AS t FROM (
       SELECT updated_at AS t FROM hrd_borongan_pcs WHERE tanggal = $1 AND line = $2
       UNION ALL SELECT updated_at FROM hrd_borongan_meja WHERE tanggal = $1 AND line = $2
       UNION ALL SELECT updated_at FROM hrd_borongan_tugas WHERE tanggal = $1 AND line = $2) x`,
    [tanggal, line]
  );
  return `${q.rows[0].n}|${q.rows[0].t ? new Date(q.rows[0].t).getTime() : 0}`;
};

// GET /api/hrd/borongan?tanggal= — semua bagian borongan pada satu tanggal
const getBorongan = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canView) return deny(res);
  const { tanggal } = req.query;
  if (!validDate(tanggal)) return bad(res, 'Tanggal tidak valid.');
  try {
    const [orang, pcs, meja, tugas, list, kunci] = await Promise.all([
      pool.query(
        `SELECT k.id, k.nik, k.nama, k.borongan AS line, k.departemen, k.masa, k.jabatan, h.status
           FROM hrd_karyawan k LEFT JOIN hrd_kehadiran h ON h.karyawan_id = k.id AND h.tanggal = $1
          WHERE k.borongan IS NOT NULL AND (h.id IS NOT NULL OR ((k.tgl_masuk IS NULL OR k.tgl_masuk <= $1) AND (k.tgl_keluar IS NULL OR k.tgl_keluar >= $1)))
          ORDER BY length(k.nik), k.nik`,
        [tanggal]
      ),
      pool.query('SELECT line, pcs::float8 AS pcs FROM hrd_borongan_pcs WHERE tanggal = $1', [tanggal]),
      pool.query('SELECT line, meja, pcs::float8 AS pcs FROM hrd_borongan_meja WHERE tanggal = $1 ORDER BY meja', [tanggal]),
      pool.query('SELECT karyawan_id, meja FROM hrd_borongan_tugas WHERE tanggal = $1', [tanggal]),
      semuaPengaturan(),
      kunciTanggal(pool, tanggal),
    ]);
    const cfg = cfgBulan(list, tanggal.slice(0, 7));
    const tg = new Map(tugas.rows.map((t) => [t.karyawan_id, t.meja]));
    const lines = {};
    for (const b of BORONGAN) {
      lines[b.id] = {
        ver: await verBorongan(pool, tanggal, b.id),
        pcs: pcs.rows.find((p) => p.line === b.id)?.pcs ?? null,
        mejas: meja.rows.filter((m) => m.line === b.id).map((m) => ({ meja: m.meja, pcs: m.pcs })),
        orang: orang.rows.filter((o) => o.line === b.id).map((o) => ({ ...o, line: undefined, meja: tg.get(o.id) ?? null })),
      };
    }
    return res.json({ tanggal, lines, kunci, harga: Object.fromEntries(BORONGAN.map((b) => [b.id, cfg[b.harga]])), permissions: perms, today: todayYmd() });
  } catch (e) {
    return fail(res, e, 'borongan', 'Gagal memuat data borongan.');
  }
};

// PUT /api/hrd/borongan { tanggal, line, ver, pcs, mejas: [{ meja, pcs }], tugas: [{ id, meja }] } — mengganti data bagian itu pada tanggal itu
const saveBorongan = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canEdit) return deny(res);
  const { tanggal, line, ver } = req.body || {};
  if (!validDate(tanggal)) return bad(res, 'Tanggal tidak valid.');
  if (tanggal > todayYmd()) return bad(res, 'Tanggal tidak boleh setelah hari ini.');
  if (!BORONGAN_IDS.includes(line)) return bad(res, 'Bagian borongan tidak dikenal.');
  const meja = line === 'repair_fb' || line === 'repair_core';
  const angka = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const total = angka(req.body.pcs);
  const mejas = meja && Array.isArray(req.body.mejas) ? req.body.mejas.map((m) => ({ meja: Number(m?.meja), pcs: angka(m?.pcs) })) : [];
  const tugas = meja && Array.isArray(req.body.tugas) ? req.body.tugas.map((t) => ({ id: Number(t?.id), meja: Number(t?.meja) })) : [];
  if (!meja && total !== null && (!Number.isFinite(total) || total < 0 || total > 1e8)) return bad(res, 'Total pcs tidak valid.');
  if (mejas.some((m) => !Number.isInteger(m.meja) || m.meja < 1 || m.meja > 999 || m.pcs === null || !Number.isFinite(m.pcs) || m.pcs < 0 || m.pcs > 1e8)) return bad(res, 'Nomor meja dan total pcs tiap meja wajib diisi dengan benar.');
  if (new Set(mejas.map((m) => m.meja)).size !== mejas.length) return bad(res, 'Nomor meja tidak boleh sama.');
  if (mejas.length > 300 || tugas.length > 2000) return bad(res, 'Data terlalu banyak.');
  if (tugas.some((t) => !Number.isInteger(t.id) || !mejas.some((m) => m.meja === t.meja))) return bad(res, 'Karyawan ditempatkan di meja yang belum ditambahkan.');
  if (new Set(tugas.map((t) => t.id)).size !== tugas.length) return bad(res, 'Satu karyawan hanya boleh di satu meja.');
  try {
    const n = await transaksi(async (db) => {
      await pastikanBuka(db, tanggal);
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hrd_borongan_${line}_${tanggal}`]);
      if ((await verBorongan(db, tanggal, line)) !== String(ver ?? '')) {
        throw new Tolak(409, { message: `Data ${BORONGAN.find((b) => b.id === line).nama} tanggal ini sudah diubah orang lain. Muat ulang data lalu periksa lagi.`, stale: true });
      }
      if (tugas.length) {
        const ok = await db.query(
          `SELECT k.id FROM hrd_karyawan k JOIN hrd_kehadiran h ON h.karyawan_id = k.id AND h.tanggal = $1 AND h.status = 'H'
            WHERE k.borongan = $2 AND k.id = ANY($3::int[])`,
          [tanggal, line, tugas.map((t) => t.id)]
        );
        if (ok.rowCount !== tugas.length) throw new Tolak(400, { message: 'Hanya karyawan yang Hadir di bagian ini pada tanggal tersebut yang bisa ditempatkan di meja. Muat ulang data lalu coba lagi.', stale: true });
      }
      const oleh = [req.user.id, nameOf(req.user)];
      await db.query('DELETE FROM hrd_borongan_tugas WHERE tanggal = $1 AND line = $2', [tanggal, line]);
      await db.query('DELETE FROM hrd_borongan_meja WHERE tanggal = $1 AND line = $2', [tanggal, line]);
      await db.query('DELETE FROM hrd_borongan_pcs WHERE tanggal = $1 AND line = $2', [tanggal, line]);
      if (!meja && total !== null) await db.query('INSERT INTO hrd_borongan_pcs (tanggal, line, pcs, updated_by, updated_by_name) VALUES ($1, $2, $3, $4, $5)', [tanggal, line, total, ...oleh]);
      if (mejas.length) {
        await db.query(
          `INSERT INTO hrd_borongan_meja (tanggal, line, meja, pcs, updated_by, updated_by_name)
           SELECT $1::date, $2::text, v.meja, v.pcs, $3::int, $4::text FROM unnest($5::int[], $6::numeric[]) AS v(meja, pcs)`,
          [tanggal, line, ...oleh, mejas.map((m) => m.meja), mejas.map((m) => m.pcs)]
        );
      }
      if (tugas.length) {
        await db.query(
          `INSERT INTO hrd_borongan_tugas (tanggal, karyawan_id, line, meja, updated_by, updated_by_name)
           SELECT $1::date, v.id, $2::text, v.meja, $3::int, $4::text FROM unnest($5::int[], $6::int[]) AS v(id, meja)
           ON CONFLICT (tanggal, karyawan_id) DO UPDATE SET line = EXCLUDED.line, meja = EXCLUDED.meja, updated_at = NOW(), updated_by = EXCLUDED.updated_by, updated_by_name = EXCLUDED.updated_by_name`,
          [tanggal, line, ...oleh, tugas.map((t) => t.id), tugas.map((t) => t.meja)]
        );
      }
      await logAktivitas(db, req.user, { jenis: 'hrd', aksi: 'borongan', tanggal, ref: line, keterangan: BORONGAN.find((b) => b.id === line).nama, jumlah: Math.max(1, meja ? tugas.length : 1) });
      return meja ? mejas.length : total !== null ? 1 : 0;
    });
    return res.json({ message: `${BORONGAN.find((b) => b.id === line).nama} tanggal ${tanggal} disimpan.`, jumlah: n, ver: await verBorongan(pool, tanggal, line) });
  } catch (e) {
    return fail(res, e, 'simpan borongan', 'Gagal menyimpan data borongan. Tidak ada yang berubah.');
  }
};

// ---------------------------------------------------------------------------
// Pengaturan
// ---------------------------------------------------------------------------
const umkDaerah = async () => {
  const r = await pool.query("SELECT nilai FROM hrd_setting WHERE kunci = 'umk_daerah'");
  try {
    return JSON.parse(r.rows[0]?.nilai || '[]');
  } catch {
    return [];
  }
};

const getPengaturan = async (req, res) => {
  const perms = hrdPerms(req.user);
  if (!perms.canView) return deny(res);
  try {
    const [list, umk] = await Promise.all([semuaPengaturan(), umkDaerah()]);
    const bulan = todayYmd().slice(0, 7);
    return res.json({ rows: list.map(denganUpahHarian), bulanIni: bulan, berlaku: cfgBulan(list, bulan).bulan, umkDaerah: umk, permissions: perms });
  } catch (e) {
    return fail(res, e, 'pengaturan', 'Gagal memuat pengaturan.');
  }
};

// PUT /api/hrd/pengaturan { bulan, umk, hari_pembagi, jam_masuk, jam_pulang, tarif_lembur, potongan_alpa, lembur_malam, dibayar }
const savePengaturan = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  const b = req.body || {};
  if (!BULAN_RE.test(b.bulan || '')) return bad(res, 'Pilih bulan mulai berlaku.', { field: 'bulan' });
  const angka = (k, label, min, max) => {
    const n = Number(b[k]);
    if (b[k] === '' || b[k] === null || b[k] === undefined || !Number.isFinite(n) || n < min || n > max) {
      throw new Tolak(400, { message: `${label} tidak valid.`, field: k });
    }
    return n;
  };
  try {
    const umk = Math.round(angka('umk', 'UMK', 1, 1e9));
    const pembagi = angka('hari_pembagi', 'Hari kerja pembagi (1 - 31)', 1, 31);
    const tarif = angka('tarif_lembur', 'Tarif lembur per jam', 0, 1e8);
    const potongan = angka('potongan_alpa', 'Potongan per hari alpa', 0, 1e8);
    if (!JAM_RE.test(b.jam_masuk || '')) return bad(res, 'Jam masuk normatif tidak valid.', { field: 'jam_masuk' });
    if (!JAM_RE.test(b.jam_pulang || '')) return bad(res, 'Jam pulang normatif tidak valid.', { field: 'jam_pulang' });
    if (menit(b.jam_pulang) <= menit(b.jam_masuk)) return bad(res, 'Jam pulang normatif harus setelah jam masuk normatif.', { field: 'jam_pulang' });
    const umkTraining = b.umk_training === '' || b.umk_training === null || b.umk_training === undefined ? null : Math.round(angka('umk_training', 'UMK acuan training', 1, 1e9));
    const harga = BORONGAN.map((x) => angka(x.harga, `Harga ${x.nama} per pcs`, 0, 1e6));
    const dibayar = BISA_DIBAYAR.filter((s) => Array.isArray(b.dibayar) && b.dibayar.includes(s));
    await pool.query(
      `INSERT INTO hrd_pengaturan (berlaku, umk, hari_pembagi, jam_masuk, jam_pulang, tarif_lembur, potongan_alpa, lembur_malam, dibayar, umk_training, h_boiler, h_press_core, h_repair_fb, h_repair_core, updated_by, updated_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (berlaku) DO UPDATE SET umk = EXCLUDED.umk, hari_pembagi = EXCLUDED.hari_pembagi, jam_masuk = EXCLUDED.jam_masuk,
         jam_pulang = EXCLUDED.jam_pulang, tarif_lembur = EXCLUDED.tarif_lembur, potongan_alpa = EXCLUDED.potongan_alpa, lembur_malam = EXCLUDED.lembur_malam,
         dibayar = EXCLUDED.dibayar, umk_training = EXCLUDED.umk_training,
         h_boiler = EXCLUDED.h_boiler, h_press_core = EXCLUDED.h_press_core, h_repair_fb = EXCLUDED.h_repair_fb, h_repair_core = EXCLUDED.h_repair_core, updated_at = NOW(), updated_by = EXCLUDED.updated_by, updated_by_name = EXCLUDED.updated_by_name`,
      [`${b.bulan}-01`, umk, pembagi, b.jam_masuk, b.jam_pulang, tarif, potongan, b.lembur_malam !== false, dibayar, umkTraining, ...harga, req.user.id, nameOf(req.user)]
    );
    await logAktivitasSafe(req.user, { jenis: 'hrd', aksi: 'pengaturan', tanggal: `${b.bulan}-01` });
    return res.json({ message: 'Pengaturan HRD disimpan.' });
  } catch (e) {
    return fail(res, e, 'simpan pengaturan', 'Gagal menyimpan pengaturan.');
  }
};

const deletePengaturan = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  const { bulan } = req.params;
  if (!BULAN_RE.test(bulan)) return bad(res, 'Bulan tidak valid.');
  try {
    const r = await pool.query('DELETE FROM hrd_pengaturan WHERE berlaku = $1 AND (SELECT COUNT(*) FROM hrd_pengaturan) > 1', [`${bulan}-01`]);
    if (!r.rowCount) return res.status(409).json({ message: 'Pengaturan ini tidak bisa dihapus (harus ada minimal satu pengaturan).' });
    await logAktivitasSafe(req.user, { jenis: 'hrd', aksi: 'pengaturan', tanggal: `${bulan}-01` });
    return res.json({ message: 'Pengaturan dihapus.' });
  } catch (e) {
    return fail(res, e, 'hapus pengaturan', 'Gagal menghapus pengaturan.');
  }
};

// PUT /api/hrd/umk-daerah { rows: [{ nama, umk }] } — daftar acuan UMK per kabupaten / kota
const saveUmkDaerah = async (req, res) => {
  if (!hrdPerms(req.user).canEdit) return deny(res);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || rows.length > 100) return bad(res, 'Daftar UMK tidak valid.');
  const out = rows.map((r) => ({ nama: teks(r?.nama).slice(0, 80), umk: Math.round(Number(r?.umk)) }));
  if (out.some((r) => !r.nama || !(r.umk > 0) || r.umk > 1e9)) return bad(res, 'Nama kabupaten / kota dan nominal UMK wajib diisi semua.');
  try {
    await pool.query(
      "INSERT INTO hrd_setting (kunci, nilai) VALUES ('umk_daerah', $1) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai",
      [JSON.stringify(out)]
    );
    return res.json({ message: 'Daftar UMK disimpan.', rows: out });
  } catch (e) {
    return fail(res, e, 'umk daerah', 'Gagal menyimpan daftar UMK.');
  }
};

module.exports = {
  getHari, saveHari, getBorongan, saveBorongan, getKalender, listKaryawan, addKaryawan, updateKaryawan, deleteKaryawan, getRincian,
  getRekap, getLaporan, exportLaporan, getPengaturan, savePengaturan, deletePengaturan, saveUmkDaerah,
};
