const pool = require('../config/db');
const { plyVeneerPerms } = require('../config/roles');
const { logAktivitas, logAktivitasSafe } = require('../utils/gudangAktivitas');
const { Tolak, waktuMs } = require('../utils/simpanBanyak');
const { JENIS, JENIS_LABEL, ASAL, TUJUAN, enrich, summarize, mutasiStok, awalBulan, todayYmd } = require('../utils/plyVeneer');
const { buildPlyVeneerXlsx } = require('../utils/plyVeneerExport');

// ---------------------------------------------------------------------------
// Inventory Ply & Veneer: stok per crate Plywood / Veneer + Master Grade per jenis.
// Hak akses: plyVeneerPerms (config/roles.js). Kolom otomatis (kubikasi, status, aging, kategori)
// dihitung di utils/plyVeneer.js — tidak disimpan di database.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 300; // baris per simpan
const MAX_AWAL = 3000; // crate per Stok Awal (semua crate satu jenis diisi sekaligus)
const MAX_HARI = 2000; // crate per tanggal yang bisa dibuka / diedit sekaligus
const nameOf = (u) => u.full_name || u.username;

const SELECT_COLS = `id, jenis, no_crate, to_char(tgl_produksi, 'YYYY-MM-DD') AS tgl_produksi, tebal, grade, isi, jenis_kayu,
  to_char(tgl_keluar, 'YYYY-MM-DD') AS tgl_keluar, to_char(stok_awal, 'YYYY-MM-DD') AS stok_awal, asal, tujuan_keluar, keterangan, created_at, created_by_name, updated_at, updated_by_name`;

function jenisOf(req, res) {
  const jenis = String(req.params.jenis || req.query.jenis || '').toLowerCase();
  if (!JENIS.includes(jenis)) {
    res.status(400).json({ message: 'Jenis harus plywood atau veneer.' });
    return null;
  }
  return jenis;
}

function deny(res, msg = 'Anda tidak punya akses untuk aksi ini.') {
  return res.status(403).json({ message: msg });
}

const validDate = (v) => {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const normNo = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
// Banyak nomor crate dalam satu teks (spasi / koma / titik koma / baris baru). "26927 R" tetap satu nomor.
const splitNos = (text) => [...new Set((String(text || '').toUpperCase().match(/\d+ +[A-Z]{1,3}(?![\w])|[^\s,;]+/g) || []).map(normNo).filter(Boolean))];

async function masterList(db, table, jenis) {
  const r = await db.query(`SELECT id, nama, urutan FROM ${table} WHERE jenis = $1 ORDER BY urutan, id`, [jenis]);
  return r.rows;
}
const gradeList = (db, jenis) => masterList(db, 'ply_veneer_grade', jenis);
const kayuList = (db, jenis) => masterList(db, 'ply_veneer_kayu', jenis); // hanya Plywood; Veneer selalu kosong
const namaKayu = async (db, jenis) => (await kayuList(db, jenis)).map((k) => k.nama);

// Satu baris isian (tambah / edit) -> { values } atau { error }
function parseRow(raw, grades, { allowKeluar = false, kayu = [] } = {}) {
  const today = todayYmd();
  const no = normNo(raw.no_crate);
  if (!no) return { error: 'Nomor crate wajib diisi.' };
  if (no.length > 40) return { error: 'Nomor crate maksimal 40 karakter.' };
  const tgl = String(raw.tgl_produksi || '').trim();
  if (!validDate(tgl)) return { error: 'Tanggal produksi wajib diisi.' };
  if (tgl > today) return { error: 'Tanggal produksi tidak boleh setelah hari ini.' };
  const tebal = Number(String(raw.tebal ?? '').replace(',', '.'));
  if (!Number.isFinite(tebal) || tebal <= 0 || tebal > 100) return { error: 'Tebal (mm) harus angka lebih dari 0.' };
  const isi = Number(String(raw.isi ?? '').replace(',', '.'));
  if (!Number.isFinite(isi) || isi <= 0 || !Number.isInteger(isi) || isi > 10000000) return { error: 'Isi (pcs) harus bilangan bulat lebih dari 0.' };
  const grade = grades.find((g) => g.nama.toLowerCase() === String(raw.grade || '').trim().toLowerCase());
  if (!grade) return { error: 'Grade belum dipilih / tidak ada di Master Grade.' };
  let jenisKayu = null;
  if (kayu.length) {
    jenisKayu = kayu.find((k) => k.toLowerCase() === String(raw.jenis_kayu || '').trim().toLowerCase()) || null;
    if (!jenisKayu) return { error: `Jenis kayu belum dipilih (${kayu.join(' / ')}).` };
  }
  let keluar = null;
  if (allowKeluar && raw.tgl_keluar) {
    keluar = String(raw.tgl_keluar).trim();
    if (!validDate(keluar)) return { error: 'Tanggal keluar tidak valid.' };
    if (keluar > today) return { error: 'Tanggal keluar tidak boleh setelah hari ini.' };
    if (keluar < tgl) return { error: 'Tanggal keluar tidak boleh sebelum tanggal produksi.' };
  }
  const ket = String(raw.keterangan ?? '').trim().slice(0, 200) || null;
  return { values: { no_crate: no, tgl_produksi: tgl, tebal, grade: grade.nama, jenis_kayu: jenisKayu, isi, tgl_keluar: keluar, keterangan: ket } };
}

// Crate di stok (belum keluar) yang memakai nomor-nomor ini
async function stokDuplicates(db, jenis, nos) {
  if (!nos.length) return [];
  const r = await db.query(
    `SELECT id, upper(no_crate) AS no, to_char(tgl_produksi, 'YYYY-MM-DD') AS tgl_produksi, grade
       FROM ply_veneer_crate
      WHERE jenis = $1 AND tgl_keluar IS NULL AND upper(no_crate) = ANY($2::text[])`,
    [jenis, nos]
  );
  return r.rows;
}

const rangeText = (nos) => (nos.length === 1 ? nos[0] : `${nos[0]} … ${nos[nos.length - 1]}`);

// ---------------------------------------------------------------------------
// GET /api/ply-veneer/:jenis/meta — grade, hak akses, angka ringkas, isian umum (tebal & isi)
// ---------------------------------------------------------------------------
const getMeta = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const perms = plyVeneerPerms(req.user);
  if (!perms[jenis].canView) return deny(res);
  try {
    const [grades, kayu, kayuUsed, used, tebal, isi, counts, semua] = await Promise.all([
      gradeList(pool, jenis),
      kayuList(pool, jenis),
      pool.query(
        `SELECT lower(jenis_kayu) AS k, COUNT(*)::int AS dipakai, COUNT(*) FILTER (WHERE tgl_keluar IS NULL)::int AS stok
           FROM ply_veneer_crate WHERE jenis = $1 GROUP BY lower(jenis_kayu)`,
        [jenis]
      ),
      pool.query(
        `SELECT lower(grade) AS g, COUNT(*)::int AS dipakai, COUNT(*) FILTER (WHERE tgl_keluar IS NULL)::int AS stok
           FROM ply_veneer_crate WHERE jenis = $1 GROUP BY lower(grade)`,
        [jenis]
      ),
      pool.query(
        `SELECT tebal::float AS tebal, COUNT(*)::int AS n FROM ply_veneer_crate WHERE jenis = $1
          GROUP BY tebal ORDER BY tebal`,
        [jenis]
      ),
      // Isi paling sering per tebal + grade (untuk mengisi otomatis kolom Isi)
      pool.query(
        `SELECT DISTINCT ON (tebal, lower(grade)) tebal::float AS tebal, lower(grade) AS g, isi::float AS isi
           FROM (SELECT tebal, grade, isi, COUNT(*) AS n, MAX(id) AS last
                   FROM ply_veneer_crate WHERE jenis = $1 GROUP BY tebal, grade, isi) x
          ORDER BY tebal, lower(grade), n DESC, last DESC`,
        [jenis]
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE tgl_keluar IS NULL)::int AS stok, COUNT(*) FILTER (WHERE tgl_keluar IS NOT NULL)::int AS out,
                COALESCE(SUM(isi) FILTER (WHERE tgl_keluar IS NULL), 0)::float AS stok_pcs,
                COALESCE(SUM(tebal * isi * 1220 * 2440 / 1e9) FILTER (WHERE tgl_keluar IS NULL), 0)::float AS stok_m3,
                COUNT(*) FILTER (WHERE tgl_keluar IS NULL AND CURRENT_DATE - tgl_produksi > 60)::int AS stok_kritis
           FROM ply_veneer_crate WHERE jenis = $1`,
        [jenis]
      ),
      pool.query(`SELECT ${SELECT_COLS} FROM ply_veneer_crate WHERE jenis = $1`, [jenis]),
    ]);
    const today = todayYmd();
    const usage = Object.fromEntries(used.rows.map((r) => [r.g, r]));
    const pakaiKayu = Object.fromEntries(kayuUsed.rows.map((r) => [r.k, r]));
    return res.json({
      jenis,
      label: JENIS_LABEL[jenis],
      today,
      permissions: { ...perms[jenis], laporan: perms.laporan },
      grades: grades.map((g) => ({ ...g, dipakai: usage[g.nama.toLowerCase()]?.dipakai || 0, stok: usage[g.nama.toLowerCase()]?.stok || 0 })),
      kayu: kayu.map((k) => ({ ...k, dipakai: pakaiKayu[k.nama.toLowerCase()]?.dipakai || 0, stok: pakaiKayu[k.nama.toLowerCase()]?.stok || 0 })),
      jenisKayu: kayu.map((k) => k.nama),
      tebalList: tebal.rows,
      isiUmum: Object.fromEntries(isi.rows.map((r) => [`${r.tebal}|${r.g}`, r.isi])),
      counts: counts.rows[0],
      mutasi: mutasiStok(semua.rows, awalBulan(today), today), // stok awal & akhir bulan ini
    });
  } catch (e) {
    console.error('plyVeneer meta error:', e);
    return res.status(500).json({ message: 'Gagal memuat data.' });
  }
};

// ---------------------------------------------------------------------------
// GET /api/ply-veneer/:jenis/crates?status=stok|out|semua&grade=&tebal=&q=&sort=&page=&size=
// ---------------------------------------------------------------------------
const SORTS = {
  baru: 'id DESC',
  no: 'id ASC',
  crate: "NULLIF(regexp_replace(no_crate, '\\D', '', 'g'), '')::numeric NULLS LAST, no_crate, id",
  umur: 'tgl_produksi ASC NULLS FIRST, id ASC',
  produksi: 'tgl_produksi DESC NULLS LAST, id DESC',
  keluar: 'tgl_keluar DESC NULLS LAST, id DESC',
};

// Filter daftar crate dari query string (dipakai daftar crate dan daftar per tanggal) -> WHERE + params.
// Kolom tanggal: crate Out dikelompokkan per tanggal keluar, selain itu per tanggal produksi. tgl = YYYY-MM-DD atau "kosong".
function crateFilter(query, jenis) {
  const status = ['stok', 'out', 'semua'].includes(query.status) ? query.status : 'stok';
  const kolomTgl = status === 'out' ? 'tgl_keluar' : 'tgl_produksi';
  const where = ['jenis = $1'];
  const params = [jenis];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (status === 'stok') where.push('tgl_keluar IS NULL');
  if (status === 'out') where.push('tgl_keluar IS NOT NULL');
  const tgl = String(query.tgl || '');
  if (tgl === 'kosong') where.push(`${kolomTgl} IS NULL`);
  else if (validDate(tgl)) add(`${kolomTgl} = ?::date`, tgl);
  if (query.grade) add('lower(grade) = lower(?)', String(query.grade));
  if (query.kayu) add('lower(jenis_kayu) = lower(?)', String(query.kayu));
  if (query.asal && ASAL[jenis] && Object.hasOwn(ASAL[jenis], String(query.asal))) add('asal = ?', String(query.asal)); // diterima dari (Plywood)
  if (query.tujuan && Object.hasOwn(TUJUAN[jenis], String(query.tujuan))) add('tujuan_keluar = ?', String(query.tujuan)); // keluar untuk
  if (query.tebal) {
    const t = Number(query.tebal);
    if (Number.isFinite(t)) add('tebal = ?', t);
  }
  if (query.kategori) {
    // filter kategori aging (stok aktif, dihitung dari hari ini)
    const k = String(query.kategori);
    const map = { '0-30': 'CURRENT_DATE - tgl_produksi <= 30', '31-60': 'CURRENT_DATE - tgl_produksi BETWEEN 31 AND 60', '61-90': 'CURRENT_DATE - tgl_produksi BETWEEN 61 AND 90', '90+': 'CURRENT_DATE - tgl_produksi > 90', kosong: 'tgl_produksi IS NULL' };
    if (map[k]) where.push(`(tgl_keluar IS NULL AND ${map[k]})`);
  }
  const q = String(query.q || '').trim();
  if (q) {
    const many = splitNos(q);
    if (many.length > 1) {
      // beberapa nomor sekaligus (ditempel dari daftar): cocok persis
      add('upper(no_crate) = ANY(?::text[])', many);
    } else {
      params.push(q);
      const i = params.length;
      where.push(`(upper(no_crate) LIKE '%' || upper($${i}) || '%' OR keterangan ILIKE '%' || $${i} || '%')`);
    }
  }
  if (query.dup === '1') {
    where.push(`tgl_keluar IS NULL AND upper(no_crate) IN (
      SELECT upper(no_crate) FROM ply_veneer_crate WHERE jenis = $1 AND tgl_keluar IS NULL GROUP BY upper(no_crate) HAVING COUNT(*) > 1)`);
  }
  return { whereSql: where.join(' AND '), params, kolomTgl, satuHari: Boolean(tgl) };
}

// GET /api/ply-veneer/:jenis/hari?status=&...&sort=baru|lama|input&page=&size= — satu baris per tanggal (ringkasan)
const SORT_HARI = {
  baru: 'tanggal DESC NULLS LAST',
  lama: 'tanggal ASC NULLS FIRST',
  input: 'terakhir DESC',
};

const listHari = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!plyVeneerPerms(req.user)[jenis].canView) return deny(res);
  try {
    const { whereSql, params, kolomTgl } = crateFilter(req.query, jenis);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 10, 5), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const r = await pool.query(
      `SELECT to_char(${kolomTgl}, 'YYYY-MM-DD') AS tanggal, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE tgl_keluar IS NULL)::int AS stok,
              COALESCE(SUM(isi), 0)::float AS pcs, COALESCE(SUM(tebal * isi * 1220 * 2440 / 1e9), 0)::float AS m3, MAX(id) AS terakhir
         FROM ply_veneer_crate WHERE ${whereSql}
        GROUP BY ${kolomTgl} ORDER BY ${SORT_HARI[req.query.sort] || SORT_HARI.baru}`,
      params
    );
    const sum = (k) => r.rows.reduce((a, x) => a + x[k], 0);
    return res.json({
      days: r.rows.slice((page - 1) * size, page * size), totalHari: r.rowCount, total: sum('n'), totalPcs: sum('pcs'), totalM3: sum('m3'),
      page, size, today: todayYmd(),
    });
  } catch (e) {
    console.error('plyVeneer hari error:', e);
    return res.status(500).json({ message: 'Gagal memuat data per tanggal.' });
  }
};

const listCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const perms = plyVeneerPerms(req.user);
  if (!perms[jenis].canView) return deny(res);
  try {
    const { whereSql, params, satuHari } = crateFilter(req.query, jenis);
    const sort = SORTS[req.query.sort] ? req.query.sort : 'baru';
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 100, 10), satuHari ? MAX_HARI : 500);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    // "No" = urutan input (seperti nomor baris di sheet Data Stok)
    const base = `WITH numbered AS (SELECT *, ROW_NUMBER() OVER (ORDER BY id) AS no FROM ply_veneer_crate WHERE jenis = $1)`;
    const [rows, total] = await Promise.all([
      pool.query(
        `${base} SELECT no::int, ${SELECT_COLS} FROM numbered WHERE ${whereSql}
          ORDER BY ${SORTS[sort]} LIMIT ${size} OFFSET ${(page - 1) * size}`,
        params
      ),
      pool.query(
        `SELECT COUNT(*)::int AS n, COALESCE(SUM(isi), 0)::float AS pcs,
                COALESCE(SUM(tebal * isi * 1220 * 2440 / 1e9), 0)::float AS m3
           FROM ply_veneer_crate WHERE ${whereSql}`,
        params
      ),
    ]);
    const today = todayYmd();
    return res.json({
      rows: rows.rows.map((r) => enrich(r, today)),
      total: total.rows[0].n,
      totalPcs: total.rows[0].pcs,
      totalM3: total.rows[0].m3,
      page,
      size,
      today,
    });
  } catch (e) {
    console.error('plyVeneer list error:', e);
    return res.status(500).json({ message: 'Gagal memuat data crate.' });
  }
};

// GET /api/ply-veneer/:jenis/cek?nos=a,b,c — crate dengan nomor ini (stok & sudah keluar)
const cekCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!plyVeneerPerms(req.user)[jenis].canView) return deny(res);
  try {
    // Dipisah titik koma kalau ada (nomor bisa berisi spasi, mis. "26927 R"), selain itu seperti ketikan biasa
    const raw = String(req.query.nos || '');
    const nos = (raw.includes(';') ? [...new Set(raw.split(';').map(normNo).filter(Boolean))] : splitNos(raw)).slice(0, 500);
    if (!nos.length) return res.json({ rows: [] });
    const r = await pool.query(
      `SELECT ${SELECT_COLS} FROM ply_veneer_crate WHERE jenis = $1 AND upper(no_crate) = ANY($2::text[]) ORDER BY id`,
      [jenis, nos]
    );
    return res.json({ rows: r.rows.map((x) => enrich(x)) });
  } catch (e) {
    console.error('plyVeneer cek error:', e);
    return res.status(500).json({ message: 'Gagal memeriksa nomor crate.' });
  }
};

// Asal crate dari isian (satu untuk semua baris). Veneer selalu dari produksi. null = belum / salah dipilih
const PILIH_ASAL = 'Pilih dulu crate ini diterima dari mana: Produksi, Rework, atau Retur.';
function asalOf(req, jenis) {
  const asal = jenis === 'veneer' ? 'produksi' : String(req.body?.asal || '').toLowerCase();
  return Object.hasOwn(ASAL[jenis], asal) ? asal : null;
}

// ---------------------------------------------------------------------------
// POST /api/ply-veneer/:jenis/crates { asal, rows: [...], confirmDuplicate } — satu asal untuk semua baris (Veneer: selalu produksi)
// ---------------------------------------------------------------------------
const createCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!plyVeneerPerms(req.user)[jenis].canCreate) return deny(res, 'Role Anda tidak bisa menambah crate baru.');
  const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rawRows.length) return res.status(400).json({ message: 'Belum ada baris yang diisi.' });
  if (rawRows.length > MAX_ROWS) return res.status(400).json({ message: `Maksimal ${MAX_ROWS} crate per simpan.` });
  const asal = asalOf(req, jenis);
  if (!asal) return res.status(400).json({ message: PILIH_ASAL });
  const client = await pool.connect();
  try {
    const grades = await gradeList(client, jenis);
    const kayu = await namaKayu(client, jenis);
    const parsed = [];
    for (let i = 0; i < rawRows.length; i += 1) {
      const p = parseRow(rawRows[i], grades, { kayu });
      if (p.error) return res.status(400).json({ message: `Baris ${i + 1}: ${p.error}`, row: i });
      parsed.push(p.values);
    }
    // Nomor crate dobel: di isian ini sendiri atau sudah ada di stok gudang -> minta konfirmasi dulu
    const nos = parsed.map((p) => p.no_crate);
    const inForm = [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];
    const inStok = await stokDuplicates(client, jenis, [...new Set(nos)]);
    if ((inForm.length || inStok.length) && !req.body.confirmDuplicate) {
      return res.status(409).json({
        message: 'Ada nomor crate yang dobel.',
        duplicate: { inForm, inStok },
      });
    }
    await client.query('BEGIN');
    for (const v of parsed) {
      await client.query(
        `INSERT INTO ply_veneer_crate (jenis, no_crate, tgl_produksi, tebal, grade, isi, keterangan, jenis_kayu, created_by, created_by_name, asal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $10, $8, $9, $11)`,
        [jenis, v.no_crate, v.tgl_produksi, v.tebal, v.grade, v.isi, v.keterangan, req.user.id, nameOf(req.user), v.jenis_kayu, asal]
      );
    }
    await logAktivitas(client, req.user, {
      jenis, aksi: 'input', tanggal: parsed[0].tgl_produksi, ref: rangeText(nos), keterangan: `${parsed.length} crate dari ${ASAL[jenis][asal]}`, jumlah: parsed.length,
    });
    await client.query('COMMIT');
    return res.status(201).json({ message: `${parsed.length} crate ${JENIS_LABEL[jenis]} tersimpan.`, jumlah: parsed.length });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('plyVeneer create error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan crate. Tidak ada data yang tersimpan.' });
  } finally {
    client.release();
  }
};

// ---------------------------------------------------------------------------
// POST /api/ply-veneer/:jenis/stok-awal { asal, rows: [...], hapus, confirmDuplicate } — tombol "Stok Awal"
// SEMUA crate jenis ini (di gudang & sudah keluar) dihapus, lalu diganti dengan isian ini, dalam satu transaksi.
// hapus = jumlah crate yang dilihat user di konfirmasi; kalau sudah berbeda (ada yang menginput / menghapus) -> ditolak.
// Master Grade & Jenis Kayu tidak ikut dihapus.
// ---------------------------------------------------------------------------
const gantiStokAwal = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!plyVeneerPerms(req.user)[jenis].canStokAwal) return deny(res, 'Stok Awal hanya bisa dipakai oleh Admin atau user yang diberi role Stok Awal Ply & Veneer.');
  const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rawRows.length) return res.status(400).json({ message: 'Belum ada baris yang diisi.' });
  if (rawRows.length > MAX_AWAL) return res.status(400).json({ message: `Maksimal ${MAX_AWAL} crate untuk Stok Awal.` });
  const asal = asalOf(req, jenis);
  if (!asal) return res.status(400).json({ message: PILIH_ASAL });
  const client = await pool.connect();
  try {
    const grades = await gradeList(client, jenis);
    const kayu = await namaKayu(client, jenis);
    const parsed = [];
    for (let i = 0; i < rawRows.length; i += 1) {
      const p = parseRow(rawRows[i], grades, { kayu });
      if (p.error) return res.status(400).json({ message: `Baris ${i + 1}: ${p.error}`, row: i });
      parsed.push({ ...p.values, urut: i });
    }
    const nos = parsed.map((p) => p.no_crate);
    const inForm = [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];
    if (inForm.length && !req.body.confirmDuplicate) {
      return res.status(409).json({ message: 'Ada nomor crate yang dobel.', duplicate: { inForm, inStok: [] } });
    }
    await client.query('BEGIN');
    await client.query('LOCK TABLE ply_veneer_crate IN SHARE ROW EXCLUSIVE MODE'); // tidak ada crate lain yang masuk di tengah penggantian
    const ada = (await client.query('SELECT COUNT(*)::int AS n FROM ply_veneer_crate WHERE jenis = $1', [jenis])).rows[0].n;
    if (ada !== Number(req.body.hapus)) {
      throw new Tolak(409, { message: `Data crate baru saja berubah (sekarang ${ada} crate). Belum ada yang dihapus. Tekan Simpan lagi untuk memeriksa ulang.` });
    }
    await client.query('DELETE FROM ply_veneer_crate WHERE jenis = $1', [jenis]);
    await client.query(
      `INSERT INTO ply_veneer_crate (jenis, no_crate, tgl_produksi, tebal, grade, isi, keterangan, jenis_kayu, asal, stok_awal, created_by, created_by_name)
       SELECT $1, x.no_crate, x.tgl_produksi, x.tebal, x.grade, x.isi, x.keterangan, x.jenis_kayu, $3, $4::date, $5, $6
         FROM jsonb_to_recordset($2::jsonb) AS x(urut int, no_crate text, tgl_produksi date, tebal numeric, grade text, isi numeric, keterangan text, jenis_kayu text)
        ORDER BY x.urut`,
      [jenis, JSON.stringify(parsed), asal, awalBulan(todayYmd()), req.user.id, nameOf(req.user)]
    );
    await logAktivitas(client, req.user, { jenis, aksi: 'stok_awal', keterangan: `${ada} crate lama dihapus`, jumlah: parsed.length });
    await client.query('COMMIT');
    return res.status(201).json({ message: `Stok Awal ${JENIS_LABEL[jenis]} tersimpan: ${parsed.length} crate (${ada} crate lama dihapus).`, jumlah: parsed.length });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Tolak) return res.status(e.status).json(e.body);
    console.error('plyVeneer stok awal error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan Stok Awal. Tidak ada data yang dihapus atau berubah.' });
  } finally {
    client.release();
  }
};

// Simpan perubahan satu / banyak crate dalam satu transaksi: semua tersimpan, atau tidak ada yang berubah.
// row.seen = updated_at saat baris dibuka; kalau sudah diubah orang lain sejak itu -> ditolak, tidak ditimpa.
async function saveCrates(client, req, jenis, rows, confirmDuplicate) {
  const pm = plyVeneerPerms(req.user)[jenis];
  const ids = rows.map((r) => parseInt(r?.id, 10));
  if (ids.some((x) => !(x > 0)) || new Set(ids).size !== ids.length) throw new Tolak(400, { message: 'ID crate tidak valid.' });
  const cur = await client.query(`SELECT ${SELECT_COLS} FROM ply_veneer_crate WHERE jenis = $1 AND id = ANY($2::int[]) ORDER BY id FOR UPDATE`, [jenis, ids]);
  const byId = new Map(cur.rows.map((r) => [r.id, r]));
  const hilang = rows.find((r, i) => !byId.has(ids[i]));
  if (hilang) throw new Tolak(404, { message: `Crate ${normNo(hilang.no_crate) || ''} tidak ditemukan (mungkin sudah dihapus). Tutup lalu buka lagi.`, id: hilang.id });
  const grades = await gradeList(client, jenis);
  const kayu = await namaKayu(client, jenis);
  const cek = []; // nomor yang baru dipakai di stok -> dicek dobel
  const saved = [];
  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i];
    const id = ids[i];
    const old = byId.get(id);
    const label = rows.length > 1 ? `Crate ${old.no_crate}: ` : '';
    if (!(old.tgl_keluar ? pm.canEditOut : pm.canEdit)) {
      throw new Tolak(403, { message: old.tgl_keluar ? `${label}crate yang sudah keluar (Out) hanya bisa diubah oleh Manager / Owner / Admin.` : 'Anda tidak punya akses untuk aksi ini.', id });
    }
    if (raw.seen !== undefined && waktuMs(raw.seen) !== waktuMs(old.updated_at)) {
      throw new Tolak(409, { message: `Crate ${old.no_crate} baru saja diubah oleh ${old.updated_by_name || 'orang lain'}. Tutup lalu buka lagi supaya perubahannya tidak tertimpa.`, id });
    }
    // Data lama dari Excel boleh tanpa tgl produksi; tetap wajib diisi saat diedit
    const p = parseRow(raw, grades, { allowKeluar: true, kayu });
    if (p.error) throw new Tolak(400, { message: `${label}${p.error}`, id });
    const v = p.values;
    const asal = Object.hasOwn(ASAL[jenis], raw.asal || '') ? raw.asal : old.asal; // tidak dikirim / kosong -> tetap
    const tujuan = v.tgl_keluar ? old.tujuan_keluar : null; // kembali jadi stok -> tujuan dihapus
    if (!v.tgl_keluar && (v.no_crate !== normNo(old.no_crate) || old.tgl_keluar)) cek.push(v.no_crate);
    await client.query(
      `UPDATE ply_veneer_crate SET no_crate = $1, tgl_produksi = $2, tebal = $3, grade = $4, isi = $5, tgl_keluar = $6,
              keterangan = $7, updated_at = NOW(), updated_by = $8, updated_by_name = $9, jenis_kayu = $12, asal = $13, tujuan_keluar = $14
        WHERE id = $10 AND jenis = $11`,
      [v.no_crate, v.tgl_produksi, v.tebal, v.grade, v.isi, v.tgl_keluar, v.keterangan, req.user.id, nameOf(req.user), id, jenis, v.jenis_kayu, asal, tujuan]
    );
    saved.push({ old, v });
  }
  // Dicek setelah semua baris berubah, jadi menukar nomor dua crate tidak dianggap dobel
  if (cek.length && !confirmDuplicate) {
    const n = {};
    const pakai = await stokDuplicates(client, jenis, [...new Set(cek)]);
    pakai.forEach((x) => { n[x.no] = (n[x.no] || 0) + 1; });
    const dobel = pakai.filter((x) => n[x.no] > 1);
    if (dobel.length) throw new Tolak(409, { message: 'Nomor crate ini masih ada di stok.', duplicate: { inForm: [], inStok: dobel } });
  }
  const [{ old, v }] = saved;
  await logAktivitas(client, req.user, {
    jenis, aksi: 'edit', tanggal: v.tgl_produksi, ref: rangeText(saved.map((x) => x.v.no_crate)), jumlah: saved.length, mergeAnyRef: true,
    keterangan: saved.length > 1 ? `${saved.length} crate` : old.no_crate !== v.no_crate ? `dari ${old.no_crate}` : v.grade,
  });
}

// PUT /api/ply-veneer/:jenis/crates-hari { rows: [{ id, seen, ...isian }], confirmDuplicate } — edit per tanggal (hanya baris yang diubah)
// PUT /api/ply-veneer/:jenis/crates/:id { ...isian, confirmDuplicate } — satu crate
const updateCrates = (satu) => async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = plyVeneerPerms(req.user)[jenis];
  if (!pm.canEdit && !pm.canEditOut) return deny(res);
  const rows = satu ? [{ ...req.body, id: req.params.id }] : Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ message: 'Belum ada perubahan.' });
  if (rows.length > MAX_HARI) return res.status(400).json({ message: `Maksimal ${MAX_HARI} crate per simpan.` });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await saveCrates(client, req, jenis, rows, Boolean(req.body.confirmDuplicate));
    await client.query('COMMIT');
    if (!satu) return res.json({ message: `${rows.length} crate diperbarui.`, jumlah: rows.length });
    const r = await pool.query(`SELECT ${SELECT_COLS} FROM ply_veneer_crate WHERE id = $1`, [parseInt(req.params.id, 10)]);
    return res.json({ message: 'Crate diperbarui.', row: enrich(r.rows[0]) });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Tolak) return res.status(e.status).json(e.body);
    console.error('plyVeneer update error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan. Tidak ada data yang berubah.' });
  } finally {
    client.release();
  }
};

// DELETE /api/ply-veneer/:jenis/crates/:id
const deleteCrate = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = plyVeneerPerms(req.user)[jenis];
  if (!pm.canEdit && !pm.canEditOut) return deny(res);
  const id = parseInt(req.params.id, 10);
  try {
    if (!pm.canEditOut) {
      const chk = await pool.query('SELECT tgl_keluar FROM ply_veneer_crate WHERE id = $1 AND jenis = $2', [id, jenis]);
      if (chk.rowCount && chk.rows[0].tgl_keluar) return deny(res, 'Crate yang sudah keluar (Out) hanya bisa dihapus oleh Manager / Owner / Admin.');
    }
    const r = await pool.query(
      `DELETE FROM ply_veneer_crate WHERE id = $1 AND jenis = $2 RETURNING no_crate, grade, to_char(tgl_produksi, 'YYYY-MM-DD') AS tgl`,
      [id, jenis]
    );
    if (!r.rowCount) return res.status(404).json({ message: 'Crate tidak ditemukan (mungkin sudah dihapus).' });
    await logAktivitasSafe(req.user, { jenis, aksi: 'hapus', tanggal: r.rows[0].tgl, ref: r.rows[0].no_crate, keterangan: r.rows[0].grade, mergeAnyRef: true });
    return res.json({ message: `Crate ${r.rows[0].no_crate} dihapus.` });
  } catch (e) {
    console.error('plyVeneer delete error:', e);
    return res.status(500).json({ message: 'Gagal menghapus crate.' });
  }
};

// POST /api/ply-veneer/:jenis/keluar { ids: [...], tanggal, tujuan } — isi Tgl Keluar & tujuannya (lihat TUJUAN di utils/plyVeneer.js)
// POST /api/ply-veneer/:jenis/batal-keluar { ids: [...] } — kosongkan lagi Tgl Keluar (kembali jadi stok)
const setKeluar = (batal) => async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = plyVeneerPerms(req.user)[jenis];
  // Batal keluar = mengubah crate Out -> hanya Manager / Owner / Admin
  if (!(batal ? pm.canEditOut : pm.canEdit)) return deny(res, batal ? 'Batal keluar hanya bisa dilakukan oleh Manager / Owner / Admin.' : undefined);
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))];
  if (!ids.length) return res.status(400).json({ message: 'Belum ada crate yang dipilih.' });
  if (ids.length > 2000) return res.status(400).json({ message: 'Maksimal 2000 crate sekaligus.' });
  const tanggal = batal ? null : String(req.body?.tanggal || '').trim();
  if (!batal) {
    if (!validDate(tanggal)) return res.status(400).json({ message: 'Tanggal keluar wajib diisi.' });
    if (tanggal > todayYmd()) return res.status(400).json({ message: 'Tanggal keluar tidak boleh setelah hari ini.' });
  }
  const tujuan = batal ? null : String(req.body?.tujuan || '').toLowerCase();
  if (!batal && !Object.hasOwn(TUJUAN[jenis], tujuan)) {
    return res.status(400).json({ message: `Pilih dulu crate ini dikeluarkan untuk apa: ${Object.values(TUJUAN[jenis]).join(', ')}.` });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rows = await client.query(
      `SELECT id, no_crate, to_char(tgl_produksi, 'YYYY-MM-DD') AS tgl_produksi, to_char(tgl_keluar, 'YYYY-MM-DD') AS tgl_keluar
         FROM ply_veneer_crate WHERE jenis = $1 AND id = ANY($2::int[]) FOR UPDATE`,
      [jenis, ids]
    );
    if (rows.rowCount !== ids.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Sebagian crate sudah tidak ada (mungkin dihapus orang lain). Muat ulang lalu coba lagi.' });
    }
    if (!batal) {
      const already = rows.rows.filter((r) => r.tgl_keluar);
      if (already.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `Crate ${already.slice(0, 5).map((r) => r.no_crate).join(', ')}${already.length > 5 ? '…' : ''} sudah keluar sebelumnya.` });
      }
      const early = rows.rows.filter((r) => r.tgl_produksi && r.tgl_produksi > tanggal);
      if (early.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `Tanggal keluar lebih awal dari tanggal produksi crate ${early.slice(0, 5).map((r) => r.no_crate).join(', ')}.` });
      }
    }
    await client.query(
      `UPDATE ply_veneer_crate SET tgl_keluar = $1, updated_at = NOW(), updated_by = $2, updated_by_name = $3, tujuan_keluar = $6
        WHERE jenis = $4 AND id = ANY($5::int[])`,
      [tanggal, req.user.id, nameOf(req.user), jenis, ids, tujuan]
    );
    const nos = rows.rows.map((r) => r.no_crate);
    await logAktivitas(client, req.user, {
      jenis, aksi: batal ? 'batal' : 'keluar', tanggal: tanggal || rows.rows[0].tgl_keluar, ref: rangeText(nos), keterangan: batal ? `${ids.length} crate` : `${ids.length} crate ke ${TUJUAN[jenis][tujuan]}`, jumlah: ids.length,
    });
    await client.query('COMMIT');
    return res.json({ message: batal ? `${ids.length} crate dikembalikan ke stok.` : `${ids.length} crate dicatat keluar ke ${TUJUAN[jenis][tujuan]}.`, jumlah: ids.length });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('plyVeneer keluar error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan. Tidak ada data yang berubah.' });
  } finally {
    client.release();
  }
};

// ---------------------------------------------------------------------------
// Master Grade & Jenis Kayu (daftar nama yang bisa dikelola sendiri; isinya dipakai kolom di crate)
// ---------------------------------------------------------------------------
const MASTER = {
  grade: { table: 'ply_veneer_grade', kolom: 'grade', aksi: 'grade', Label: 'Grade', label: 'grade', jenis: JENIS, minimal: 0 },
  kayu: { table: 'ply_veneer_kayu', kolom: 'jenis_kayu', aksi: 'kayu', Label: 'Jenis kayu', label: 'jenis kayu', jenis: ['plywood'], minimal: 1 },
};
// jenis + hak ubah + master ini memang ada untuk jenis tsb
const jenisMaster = (req, res, m) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return null;
  if (!plyVeneerPerms(req.user)[jenis].canEdit) { deny(res); return null; }
  if (!m.jenis.includes(jenis)) { res.status(400).json({ message: `${m.Label} tidak dipakai di ${JENIS_LABEL[jenis]}.` }); return null; }
  return jenis;
};
const cleanGrade = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

const createMaster = (m) => async (req, res) => {
  const jenis = jenisMaster(req, res, m);
  if (!jenis) return undefined;
  const nama = cleanGrade(req.body?.nama);
  if (!nama) return res.status(400).json({ message: `Nama ${m.label} wajib diisi.` });
  if (nama.length > 40) return res.status(400).json({ message: `Nama ${m.label} maksimal 40 karakter.` });
  try {
    const r = await pool.query(
      `INSERT INTO ${m.table} (jenis, nama, urutan)
       VALUES ($1, $2, COALESCE((SELECT MAX(urutan) FROM ${m.table} WHERE jenis = $1), 0) + 1)
       RETURNING id, nama, urutan`,
      [jenis, nama]
    );
    await logAktivitasSafe(req.user, { jenis, aksi: m.aksi, ref: nama, keterangan: `${m.label} baru` });
    return res.status(201).json({ message: `${m.Label} ${nama} ditambahkan.`, [m.aksi]: { ...r.rows[0], dipakai: 0, stok: 0 } });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ message: `${m.Label} ${nama} sudah ada.` });
    console.error(`plyVeneer ${m.aksi} create error:`, e);
    return res.status(500).json({ message: `Gagal menambah ${m.label}.` });
  }
};

// Ganti nama grade -> semua crate dengan grade lama ikut berganti (satu transaksi)
const renameMaster = (m) => async (req, res) => {
  const jenis = jenisMaster(req, res, m);
  if (!jenis) return undefined;
  const id = parseInt(req.params.id, 10);
  const nama = cleanGrade(req.body?.nama);
  if (!nama) return res.status(400).json({ message: `Nama ${m.label} wajib diisi.` });
  if (nama.length > 40) return res.status(400).json({ message: `Nama ${m.label} maksimal 40 karakter.` });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query(`SELECT nama FROM ${m.table} WHERE id = $1 AND jenis = $2 FOR UPDATE`, [id, jenis]);
    if (!cur.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: `${m.Label} tidak ditemukan.` });
    }
    const old = cur.rows[0].nama;
    await client.query(`UPDATE ${m.table} SET nama = $1 WHERE id = $2`, [nama, id]);
    const moved = await client.query(
      `UPDATE ply_veneer_crate SET ${m.kolom} = $1 WHERE jenis = $2 AND lower(${m.kolom}) = lower($3)`,
      [nama, jenis, old]
    );
    await logAktivitas(client, req.user, { jenis, aksi: m.aksi, ref: nama, keterangan: `dari ${old}` });
    await client.query('COMMIT');
    return res.json({ message: `${m.Label} ${old} diganti menjadi ${nama}${moved.rowCount ? ` (${moved.rowCount} crate ikut diperbarui)` : ''}.`, crate: moved.rowCount });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e.code === '23505') return res.status(409).json({ message: `${m.Label} ${nama} sudah ada.` });
    console.error(`plyVeneer ${m.aksi} rename error:`, e);
    return res.status(500).json({ message: `Gagal mengganti nama ${m.label}.` });
  } finally {
    client.release();
  }
};

// PUT /api/ply-veneer/:jenis/grades-order { ids: [...] } — urutan tampil (juga urutan di Ringkasan)
const orderMaster = (m) => async (req, res) => {
  const jenis = jenisMaster(req, res, m);
  if (!jenis) return undefined;
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0);
  try {
    const cur = await masterList(pool, m.table, jenis);
    if (ids.length !== cur.length || !cur.every((g) => ids.includes(g.id))) {
      return res.status(409).json({ message: `Daftar ${m.label} sudah berubah. Muat ulang lalu coba lagi.` });
    }
    await pool.query(
      `UPDATE ${m.table} g SET urutan = x.ord
         FROM unnest($1::int[]) WITH ORDINALITY AS x(id, ord)
        WHERE g.id = x.id AND g.jenis = $2`,
      [ids, jenis]
    );
    return res.json({ message: `Urutan ${m.label} disimpan.` });
  } catch (e) {
    console.error(`plyVeneer ${m.aksi} order error:`, e);
    return res.status(500).json({ message: `Gagal menyimpan urutan ${m.label}.` });
  }
};

const deleteMaster = (m) => async (req, res) => {
  const jenis = jenisMaster(req, res, m);
  if (!jenis) return undefined;
  const id = parseInt(req.params.id, 10);
  try {
    const cur = await pool.query(`SELECT nama FROM ${m.table} WHERE id = $1 AND jenis = $2`, [id, jenis]);
    if (!cur.rowCount) return res.status(404).json({ message: `${m.Label} tidak ditemukan.` });
    const nama = cur.rows[0].nama;
    const used = await pool.query(`SELECT COUNT(*)::int AS n FROM ply_veneer_crate WHERE jenis = $1 AND lower(${m.kolom}) = lower($2)`, [jenis, nama]);
    if (used.rows[0].n > 0) {
      return res.status(409).json({ message: `${m.Label} ${nama} masih dipakai ${used.rows[0].n} crate, jadi tidak bisa dihapus. Ganti namanya saja kalau perlu.` });
    }
    if (m.minimal && (await masterList(pool, m.table, jenis)).length <= m.minimal) {
      return res.status(409).json({ message: `Minimal harus ada satu ${m.label}.` });
    }
    await pool.query(`DELETE FROM ${m.table} WHERE id = $1`, [id]);
    await logAktivitasSafe(req.user, { jenis, aksi: m.aksi, ref: nama, keterangan: `${m.label} dihapus` });
    return res.json({ message: `${m.Label} ${nama} dihapus.` });
  } catch (e) {
    console.error(`plyVeneer ${m.aksi} delete error:`, e);
    return res.status(500).json({ message: `Gagal menghapus ${m.label}.` });
  }
};

// ---------------------------------------------------------------------------
// Laporan & export (Ringkasan Stok & Aging, Data Stok, Master Grade)
// ---------------------------------------------------------------------------
async function loadJenis(jenis) {
  const [rows, grades, kayu] = await Promise.all([
    pool.query(`SELECT ${SELECT_COLS} FROM ply_veneer_crate WHERE jenis = $1 ORDER BY id`, [jenis]),
    gradeList(pool, jenis),
    namaKayu(pool, jenis),
  ]);
  return { rows: rows.rows, grades, kayu };
}

function asOfOf(req, res) {
  const t = String(req.query.tanggal || '').trim() || todayYmd();
  if (!validDate(t)) {
    res.status(400).json({ message: 'Tanggal tidak valid (YYYY-MM-DD).' });
    return null;
  }
  return t;
}

// Periode stok awal & akhir: mulai tanggal 1 bulan dari `dari` (kosong / setelah asOf = bulan asOf) sampai asOf
function mulaiOf(req, asOf) {
  const dari = String(req.query.dari || '').trim();
  return awalBulan(validDate(dari) && dari <= asOf ? dari : asOf);
}

// GET /api/ply-veneer/laporan?dari=&tanggal=YYYY-MM-DD — ringkasan kedua jenis (posisi per tanggal) + stok awal & akhir
const getLaporan = async (req, res) => {
  if (!plyVeneerPerms(req.user).laporan) return deny(res);
  const asOf = asOfOf(req, res);
  if (!asOf) return undefined;
  try {
    const out = {};
    for (const jenis of JENIS) {
      const { rows, grades, kayu } = await loadJenis(jenis);
      out[jenis] = { label: JENIS_LABEL[jenis], grades, ...summarize(rows, grades, asOf, kayu), mutasi: mutasiStok(rows, mulaiOf(req, asOf), asOf) };
    }
    return res.json({ asOf, today: todayYmd(), ...out });
  } catch (e) {
    console.error('plyVeneer laporan error:', e);
    return res.status(500).json({ message: 'Gagal memuat laporan.' });
  }
};

// GET /api/ply-veneer/export?jenis=plywood|veneer|semua&dari=&tanggal=
const exportLaporan = async (req, res) => {
  if (!plyVeneerPerms(req.user).laporan) return deny(res);
  const asOf = asOfOf(req, res);
  if (!asOf) return undefined;
  const pilih = String(req.query.jenis || 'semua').toLowerCase();
  const list = pilih === 'semua' ? JENIS : JENIS.includes(pilih) ? [pilih] : null;
  if (!list) return res.status(400).json({ message: 'Jenis harus plywood, veneer, atau semua.' });
  try {
    const parts = [];
    for (const jenis of list) {
      const { rows, grades, kayu } = await loadJenis(jenis);
      parts.push({ jenis, label: JENIS_LABEL[jenis], rows, grades, summary: summarize(rows, grades, asOf, kayu), mutasi: mutasiStok(rows, mulaiOf(req, asOf), asOf) });
    }
    const buffer = buildPlyVeneerXlsx(parts, asOf);
    const name = list.length > 1 ? 'Plywood-Veneer' : JENIS_LABEL[list[0]];
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Laporan-Stok-${name}-${asOf}.xlsx"`);
    return res.send(buffer);
  } catch (e) {
    console.error('plyVeneer export error:', e);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = {
  getMeta, listHari, listCrates, cekCrates, createCrates, gantiStokAwal, updateCrate: updateCrates(true), updateCratesHari: updateCrates(false), deleteCrate,
  keluarCrates: setKeluar(false), batalKeluar: setKeluar(true),
  createGrade: createMaster(MASTER.grade), renameGrade: renameMaster(MASTER.grade), orderGrades: orderMaster(MASTER.grade), deleteGrade: deleteMaster(MASTER.grade),
  createKayu: createMaster(MASTER.kayu), renameKayu: renameMaster(MASTER.kayu), orderKayu: orderMaster(MASTER.kayu), deleteKayu: deleteMaster(MASTER.kayu),
  getLaporan, exportLaporan,
};
