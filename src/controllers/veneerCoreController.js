const pool = require('../config/db');
const { plyVeneerPerms } = require('../config/roles');
const { logAktivitas, logAktivitasSafe } = require('../utils/gudangAktivitas');
const { Tolak, waktuMs } = require('../utils/simpanBanyak');
const { awalBulan, todayYmd } = require('../utils/plyVeneer');
const V = require('../utils/veneerCore');
const { buildVeneerCoreXlsx } = require('../utils/veneerCoreExport');

const { JENIS, JENIS_LABEL, GRADE_JADI, TEBAL, normNo, splitNos, lengkapi } = V;

// ---------------------------------------------------------------------------
// Inventory Veneer Core: stok per crate basah / kering / jadi + daftar supplier (kode <-> nama).
// Hak akses: plyVeneerPerms().core (config/roles.js). Kolom hitungan (kubikasi, status, umur) ada di utils/veneerCore.js.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 300; // baris per simpan
const MAX_AWAL = 3000; // crate per Stok Awal
const MAX_HARI = 2000; // crate per tanggal yang bisa dibuka / diedit sekaligus
const nameOf = (u) => u.full_name || u.username;
const permsOf = (req) => plyVeneerPerms(req.user).core;
const deny = (res, msg = 'Anda tidak punya akses untuk aksi ini.') => res.status(403).json({ message: msg });

const DARI = 'veneer_core_crate c LEFT JOIN veneer_core_supplier s ON s.id = c.supplier_id';
const KOLOM = `c.id, c.jenis, c.no_crate, to_char(c.tgl_masuk, 'YYYY-MM-DD') AS tgl_masuk, c.supplier_id, s.kode, s.nama, c.ukuran, c.tebal, c.grade,
  c.isi_invoice, c.isi, to_char(c.tgl_keluar, 'YYYY-MM-DD') AS tgl_keluar, to_char(c.stok_awal, 'YYYY-MM-DD') AS stok_awal, c.keterangan,
  c.created_at, c.created_by_name, c.updated_at, c.updated_by_name`;
const M3 = "c.tebal * c.isi * 1220 * (CASE c.ukuran WHEN '4X4' THEN 1220 ELSE 2440 END) / 1e9";

function jenisOf(req, res) {
  const jenis = String(req.params.jenis || '').toLowerCase();
  if (JENIS.includes(jenis)) return jenis;
  res.status(400).json({ message: 'Jenis harus basah, kering, atau jadi.' });
  return null;
}
const validDate = (v) => {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const rangeText = (nos) => (nos.length === 1 ? nos[0] : `${nos[0]} … ${nos[nos.length - 1]}`);

// Semua kode supplier (ketiga jenis): supaya kode dari jenis lain bisa dijelaskan di pesan, bukan sekadar "tidak ada"
const supplierList = async (db) => (await db.query('SELECT id, jenis, ukuran, kode, nama FROM veneer_core_supplier ORDER BY kode')).rows;

const bulat = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isInteger(n) && n > 0 && n <= 10000000 ? n : null;
};

// Satu baris isian (tambah / edit / stok awal) -> { values } atau { error }
function parseRow(raw, jenis, suppliers, allowKeluar = false) {
  const today = todayYmd();
  const no = normNo(raw.no_crate);
  if (!no) return { error: 'Nomor crate wajib diisi.' };
  if (no.length > 40) return { error: 'Nomor crate maksimal 40 karakter.' };
  const tgl = String(raw.tgl_masuk || '').trim();
  if (!validDate(tgl)) return { error: 'Tanggal masuk wajib diisi.' };
  if (tgl > today) return { error: 'Tanggal masuk tidak boleh setelah hari ini.' };

  const kode = String(raw.kode || '').trim().toUpperCase();
  const sup = kode ? suppliers.find((s) => s.kode.toUpperCase() === kode) : null;
  if (kode && !sup) return { error: `Kode supplier ${kode} tidak ada di daftar supplier.` };
  if (sup && sup.jenis !== jenis) return { error: `Kode ${sup.kode} (${sup.nama}) adalah supplier ${JENIS_LABEL[sup.jenis]}, bukan ${JENIS_LABEL[jenis]}.` };
  if (!sup && jenis !== 'jadi') return { error: 'Supplier belum dipilih (isi kode atau nama supplier).' };

  const tebal = Number(String(raw.tebal ?? '').replace(',', '.'));
  if (!Number.isFinite(tebal) || tebal <= 0 || tebal > 100) return { error: 'Tebal (mm) harus angka lebih dari 0.' };
  const isi = bulat(raw.isi);
  if (!isi) return { error: `${jenis === 'jadi' ? 'Isi' : 'Isi aktual'} (pcs) harus bilangan bulat lebih dari 0.` };
  let invoice = null;
  if (jenis !== 'jadi' && String(raw.isi_invoice ?? '').trim()) {
    invoice = bulat(raw.isi_invoice);
    if (!invoice) return { error: 'Isi invoice (pcs) harus bilangan bulat lebih dari 0, atau dikosongkan.' };
  }
  let grade = null;
  if (jenis === 'jadi') {
    grade = GRADE_JADI.find((g) => g.toLowerCase() === String(raw.grade || '').trim().toLowerCase());
    if (!grade) return { error: `Grade belum dipilih (${GRADE_JADI.join(' / ')}).` };
  }
  let keluar = null;
  if (allowKeluar && raw.tgl_keluar) {
    keluar = String(raw.tgl_keluar).trim();
    if (!validDate(keluar)) return { error: 'Tanggal keluar tidak valid.' };
    if (keluar > today) return { error: 'Tanggal keluar tidak boleh setelah hari ini.' };
    if (keluar < tgl) return { error: 'Tanggal keluar tidak boleh sebelum tanggal masuk.' };
  }
  return {
    values: {
      no_crate: no, tgl_masuk: tgl, supplier_id: sup ? sup.id : null, ukuran: sup ? sup.ukuran : '4X8', tebal, grade, isi_invoice: invoice, isi,
      tgl_keluar: keluar, keterangan: String(raw.keterangan ?? '').trim().slice(0, 200) || null,
    },
  };
}
function parseRows(rawRows, jenis, suppliers) {
  return rawRows.map((raw, i) => {
    const p = parseRow(raw || {}, jenis, suppliers);
    if (p.error) throw new Tolak(400, { message: `Baris ${i + 1}: ${p.error}`, row: i });
    return { ...p.values, urut: i };
  });
}

// Crate di stok (belum keluar) yang memakai nomor-nomor ini
async function stokDuplicates(db, jenis, nos) {
  if (!nos.length) return [];
  const r = await db.query(
    `SELECT id, upper(no_crate) AS no, to_char(tgl_masuk, 'YYYY-MM-DD') AS tgl_masuk FROM veneer_core_crate
      WHERE jenis = $1 AND tgl_keluar IS NULL AND upper(no_crate) = ANY($2::text[])`,
    [jenis, nos]
  );
  return r.rows;
}
const dobelDiIsian = (nos) => [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];

// Semua baris isian disimpan dengan satu perintah. stokAwal = tanggal 1 bulan ini untuk tombol "Stok Awal", selain itu null.
const simpanBaru = (db, user, jenis, parsed, stokAwal = null) => db.query(
  `INSERT INTO veneer_core_crate (jenis, no_crate, tgl_masuk, supplier_id, ukuran, tebal, grade, isi_invoice, isi, keterangan, stok_awal, created_by, created_by_name)
   SELECT $1, x.no_crate, x.tgl_masuk, x.supplier_id, x.ukuran, x.tebal, x.grade, x.isi_invoice, x.isi, x.keterangan, $3::date, $4, $5
     FROM jsonb_to_recordset($2::jsonb) AS x(urut int, no_crate text, tgl_masuk date, supplier_id int, ukuran text, tebal numeric, grade text, isi_invoice int, isi int, keterangan text)
    ORDER BY x.urut`,
  [jenis, JSON.stringify(parsed), stokAwal, user.id, nameOf(user)]
);

// Jalankan fn dalam satu transaksi. Tolak -> jawaban untuk user; error lain -> pesan `gagal`. Keduanya: tidak ada yang berubah.
const transaksi = async (res, nama, gagal, fn, status = 200) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const body = await fn(client);
    await client.query('COMMIT');
    return res.status(status).json(body);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Tolak) return res.status(e.status).json(e.body);
    console.error(`veneerCore ${nama} error:`, e);
    return res.status(500).json({ message: gagal });
  } finally {
    client.release();
  }
};

// ---------------------------------------------------------------------------
// GET /api/veneer-core/:jenis/meta — supplier, hak akses, angka ringkas, stok awal & akhir bulan ini
// ---------------------------------------------------------------------------
const getMeta = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const perms = permsOf(req);
  if (!perms.canView) return deny(res);
  try {
    const [sup, semua, stok] = await Promise.all([
      supplierList(pool),
      pool.query(`SELECT ${KOLOM} FROM ${DARI} WHERE c.jenis = $1`, [jenis]),
      pool.query('SELECT jenis, COUNT(*)::int AS n FROM veneer_core_crate WHERE tgl_keluar IS NULL GROUP BY jenis'),
    ]);
    const today = todayYmd();
    const rows = semua.rows.map((r) => lengkapi(r, today));
    const ada = rows.filter((r) => !r.tgl_keluar);
    const jumlah = (list, f) => list.reduce((a, r) => a + f(r), 0);
    return res.json({
      jenis,
      label: JENIS_LABEL[jenis],
      today,
      permissions: perms,
      suppliers: sup.filter((s) => s.jenis === jenis).map((s) => ({ ...s, dipakai: jumlah(rows, (r) => (r.supplier_id === s.id ? 1 : 0)), stok: jumlah(ada, (r) => (r.supplier_id === s.id ? 1 : 0)) })),
      tebalList: [...new Set([...TEBAL, ...rows.map((r) => r.tebal)])].sort((a, b) => a - b),
      counts: {
        stok: ada.length, out: rows.length - ada.length, stok_pcs: jumlah(ada, (r) => r.isi), stok_m3: jumlah(ada, (r) => r.kubikasi), stok_kritis: ada.filter((r) => r.aging > 60).length,
      },
      stokPerJenis: Object.fromEntries(JENIS.map((j) => [j, stok.rows.find((r) => r.jenis === j)?.n || 0])),
      mutasi: V.mutasi(semua.rows, awalBulan(today), today),
    });
  } catch (e) {
    console.error('veneerCore meta error:', e);
    return res.status(500).json({ message: 'Gagal memuat data.' });
  }
};

// ---------------------------------------------------------------------------
// Daftar crate: per tanggal (ringkasan) dan isi satu tanggal. Filter sama untuk keduanya.
// Crate yang sudah keluar dikelompokkan per tanggal keluar, selain itu per tanggal masuk.
// ---------------------------------------------------------------------------
const UMUR = { '0-30': '<= 30', '31-60': 'BETWEEN 31 AND 60', '61-90': 'BETWEEN 61 AND 90', '90+': '> 90' };
function crateFilter(query, jenis) {
  const status = ['stok', 'out', 'semua'].includes(query.status) ? query.status : 'stok';
  const kolomTgl = status === 'out' ? 'c.tgl_keluar' : 'c.tgl_masuk';
  const where = ['c.jenis = $1'];
  const params = [jenis];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (status === 'stok') where.push('c.tgl_keluar IS NULL');
  if (status === 'out') where.push('c.tgl_keluar IS NOT NULL');
  const tgl = String(query.tgl || '');
  if (validDate(tgl)) add(`${kolomTgl} = ?::date`, tgl);
  if (parseInt(query.supplier, 10) > 0) add('c.supplier_id = ?', parseInt(query.supplier, 10));
  if (query.ukuran) add('c.ukuran = ?', String(query.ukuran).toUpperCase());
  if (query.grade) add('lower(c.grade) = lower(?)', String(query.grade));
  if (Number(query.tebal) > 0) add('c.tebal = ?', Number(query.tebal));
  if (Object.hasOwn(UMUR, String(query.kategori))) where.push(`(c.tgl_keluar IS NULL AND CURRENT_DATE - c.tgl_masuk ${UMUR[query.kategori]})`);
  const q = String(query.q || '').trim();
  if (q) {
    const many = splitNos(q);
    if (many.length > 1 && many.every((n) => /^\d/.test(n))) {
      add('upper(c.no_crate) = ANY(?::text[])', many); // beberapa nomor sekaligus: cocok persis. "MAKMUR SANTOSA" bukan nomor -> cari nama
    } else {
      params.push(normNo(q), q);
      const n = params.length;
      where.push(`(upper(c.no_crate) LIKE '%' || $${n - 1} || '%' OR c.keterangan ILIKE '%' || $${n} || '%' OR s.nama ILIKE '%' || $${n} || '%' OR s.kode ILIKE '%' || $${n} || '%')`);
    }
  }
  if (query.dup === '1') {
    where.push(`c.tgl_keluar IS NULL AND upper(c.no_crate) IN (
      SELECT upper(no_crate) FROM veneer_core_crate WHERE jenis = $1 AND tgl_keluar IS NULL GROUP BY upper(no_crate) HAVING COUNT(*) > 1)`);
  }
  return { whereSql: where.join(' AND '), params, kolomTgl, satuHari: Boolean(tgl) };
}

const SORT_HARI = { baru: 'tanggal DESC', lama: 'tanggal ASC', input: 'terakhir DESC' };
const listHari = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canView) return deny(res);
  try {
    const { whereSql, params, kolomTgl } = crateFilter(req.query, jenis);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 10, 5), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const r = await pool.query(
      `SELECT to_char(${kolomTgl}, 'YYYY-MM-DD') AS tanggal, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE c.tgl_keluar IS NULL)::int AS stok,
              SUM(c.isi)::float AS pcs, SUM(${M3})::float AS m3, MAX(c.id) AS terakhir
         FROM ${DARI} WHERE ${whereSql}
        GROUP BY ${kolomTgl} ORDER BY ${Object.hasOwn(SORT_HARI, String(req.query.sort)) ? SORT_HARI[req.query.sort] : SORT_HARI.baru}`,
      params
    );
    const sum = (k) => r.rows.reduce((a, x) => a + x[k], 0);
    return res.json({
      days: r.rows.slice((page - 1) * size, page * size), totalHari: r.rowCount, total: sum('n'), totalPcs: sum('pcs'), totalM3: sum('m3'), page, size, today: todayYmd(),
    });
  } catch (e) {
    console.error('veneerCore hari error:', e);
    return res.status(500).json({ message: 'Gagal memuat data per tanggal.' });
  }
};

// GET /:jenis/crates — baris crate, urut sesuai urutan input
const listCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canView) return deny(res);
  try {
    const { whereSql, params, satuHari } = crateFilter(req.query, jenis);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 100, 10), satuHari ? MAX_HARI : 500);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const r = await pool.query(`SELECT ${KOLOM} FROM ${DARI} WHERE ${whereSql} ORDER BY c.id LIMIT ${size} OFFSET ${(page - 1) * size}`, params);
    const today = todayYmd();
    return res.json({ rows: r.rows.map((x) => lengkapi(x, today)), page, size, today });
  } catch (e) {
    console.error('veneerCore list error:', e);
    return res.status(500).json({ message: 'Gagal memuat data crate.' });
  }
};

// GET /:jenis/cek?nos=75 B11;76 B11 — crate dengan nomor ini (di stok & sudah keluar)
const cekCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canView) return deny(res);
  try {
    const raw = String(req.query.nos || '');
    const nos = (raw.includes(';') ? [...new Set(raw.split(';').map(normNo).filter(Boolean))] : splitNos(raw)).slice(0, 500);
    if (!nos.length) return res.json({ rows: [] });
    const r = await pool.query(`SELECT ${KOLOM} FROM ${DARI} WHERE c.jenis = $1 AND upper(c.no_crate) = ANY($2::text[]) ORDER BY c.id`, [jenis, nos]);
    return res.json({ rows: r.rows.map((x) => lengkapi(x)) });
  } catch (e) {
    console.error('veneerCore cek error:', e);
    return res.status(500).json({ message: 'Gagal memeriksa nomor crate.' });
  }
};

// ---------------------------------------------------------------------------
// POST /:jenis/crates { rows: [...], confirmDuplicate }
// ---------------------------------------------------------------------------
const createCrates = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canCreate) return deny(res, 'Role Anda tidak bisa menambah crate baru.');
  const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rawRows.length) return res.status(400).json({ message: 'Belum ada baris yang diisi.' });
  if (rawRows.length > MAX_ROWS) return res.status(400).json({ message: `Maksimal ${MAX_ROWS} crate per simpan.` });
  return transaksi(res, 'create', 'Gagal menyimpan crate. Tidak ada data yang tersimpan.', async (client) => {
    const parsed = parseRows(rawRows, jenis, await supplierList(client));
    const nos = parsed.map((p) => p.no_crate);
    const inForm = dobelDiIsian(nos);
    const inStok = await stokDuplicates(client, jenis, [...new Set(nos)]);
    if ((inForm.length || inStok.length) && !req.body.confirmDuplicate) throw new Tolak(409, { message: 'Ada nomor crate yang dobel.', duplicate: { inForm, inStok } });
    await simpanBaru(client, req.user, jenis, parsed);
    await logAktivitas(client, req.user, { jenis: `core_${jenis}`, aksi: 'input', tanggal: parsed[0].tgl_masuk, ref: rangeText(nos), keterangan: `${parsed.length} crate`, jumlah: parsed.length });
    return { message: `${parsed.length} crate ${JENIS_LABEL[jenis]} tersimpan.`, jumlah: parsed.length };
  }, 201);
};

// ---------------------------------------------------------------------------
// POST /:jenis/stok-awal { rows: [...], hapus, confirmDuplicate } — tombol "Stok Awal"
// SEMUA crate jenis ini (di gudang & sudah keluar) dihapus, lalu diganti dengan isian ini, dalam satu transaksi.
// hapus = jumlah crate yang dilihat user di konfirmasi; kalau sudah berbeda -> ditolak. Daftar supplier tidak ikut dihapus.
// ---------------------------------------------------------------------------
const gantiStokAwal = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canStokAwal) return deny(res, 'Stok Awal hanya bisa dipakai oleh Admin atau user yang diberi role Stok Awal Ply & Veneer.');
  const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rawRows.length) return res.status(400).json({ message: 'Belum ada baris yang diisi.' });
  if (rawRows.length > MAX_AWAL) return res.status(400).json({ message: `Maksimal ${MAX_AWAL} crate untuk Stok Awal.` });
  return transaksi(res, 'stok awal', 'Gagal menyimpan Stok Awal. Tidak ada data yang dihapus atau berubah.', async (client) => {
    const parsed = parseRows(rawRows, jenis, await supplierList(client));
    const inForm = dobelDiIsian(parsed.map((p) => p.no_crate));
    if (inForm.length && !req.body.confirmDuplicate) throw new Tolak(409, { message: 'Ada nomor crate yang dobel.', duplicate: { inForm, inStok: [] } });
    await client.query('LOCK TABLE veneer_core_crate IN SHARE ROW EXCLUSIVE MODE'); // tidak ada crate lain yang masuk di tengah penggantian
    const ada = (await client.query('SELECT COUNT(*)::int AS n FROM veneer_core_crate WHERE jenis = $1', [jenis])).rows[0].n;
    if (ada !== Number(req.body.hapus)) {
      throw new Tolak(409, { message: `Data crate baru saja berubah (sekarang ${ada} crate). Belum ada yang dihapus. Tekan Simpan lagi untuk memeriksa ulang.` });
    }
    await client.query('DELETE FROM veneer_core_crate WHERE jenis = $1', [jenis]);
    await simpanBaru(client, req.user, jenis, parsed, awalBulan(todayYmd()));
    await logAktivitas(client, req.user, { jenis: `core_${jenis}`, aksi: 'stok_awal', keterangan: `${ada} crate lama dihapus`, jumlah: parsed.length });
    return { message: `Stok Awal ${JENIS_LABEL[jenis]} tersimpan: ${parsed.length} crate (${ada} crate lama dihapus).`, jumlah: parsed.length };
  }, 201);
};

// ---------------------------------------------------------------------------
// PUT /:jenis/crates-hari { rows: [{ id, seen, ...isian }], confirmDuplicate } — edit per tanggal (hanya baris yang diubah).
// Semua tersimpan, atau tidak ada yang berubah. seen = updated_at saat dibuka; sudah diubah orang lain -> ditolak.
// ---------------------------------------------------------------------------
const updateCratesHari = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = permsOf(req);
  if (!pm.canEdit && !pm.canEditOut) return deny(res);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ message: 'Belum ada perubahan.' });
  if (rows.length > MAX_HARI) return res.status(400).json({ message: `Maksimal ${MAX_HARI} crate per simpan.` });
  return transaksi(res, 'update', 'Gagal menyimpan. Tidak ada data yang berubah.', async (client) => {
    const ids = rows.map((r) => parseInt(r?.id, 10));
    if (ids.some((x) => !(x > 0)) || new Set(ids).size !== ids.length) throw new Tolak(400, { message: 'ID crate tidak valid.' });
    const cur = await client.query(`SELECT ${KOLOM} FROM ${DARI} WHERE c.jenis = $1 AND c.id = ANY($2::int[]) ORDER BY c.id FOR UPDATE OF c`, [jenis, ids]);
    const byId = new Map(cur.rows.map((r) => [r.id, r]));
    const suppliers = await supplierList(client);
    const cek = []; // nomor yang baru dipakai di stok -> dicek dobel
    const saved = [];
    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i];
      const id = ids[i];
      const old = byId.get(id);
      if (!old) throw new Tolak(404, { message: `Crate ${normNo(raw.no_crate)} tidak ditemukan (mungkin sudah dihapus). Tutup lalu buka lagi.`, id });
      if (!(old.tgl_keluar ? pm.canEditOut : pm.canEdit)) {
        throw new Tolak(403, { message: old.tgl_keluar ? `Crate ${old.no_crate}: crate yang sudah keluar (Out) hanya bisa diubah oleh Manager / Owner / Admin.` : 'Anda tidak punya akses untuk aksi ini.', id });
      }
      if (waktuMs(raw.seen) !== waktuMs(old.updated_at)) {
        throw new Tolak(409, { message: `Crate ${old.no_crate} baru saja diubah oleh ${old.updated_by_name || 'orang lain'}. Tutup lalu buka lagi supaya perubahannya tidak tertimpa.`, id });
      }
      const p = parseRow(raw, jenis, suppliers, true);
      if (p.error) throw new Tolak(400, { message: `Crate ${old.no_crate}: ${p.error}`, id });
      const v = p.values;
      if (!v.tgl_keluar && (v.no_crate !== normNo(old.no_crate) || old.tgl_keluar)) cek.push(v.no_crate);
      saved.push(v);
      await client.query(
        `UPDATE veneer_core_crate SET no_crate = $1, tgl_masuk = $2, supplier_id = $3, ukuran = $4, tebal = $5, grade = $6, isi_invoice = $7, isi = $8, tgl_keluar = $9,
                keterangan = $10, updated_at = NOW(), updated_by = $11, updated_by_name = $12
          WHERE id = $13 AND jenis = $14`,
        [v.no_crate, v.tgl_masuk, v.supplier_id, v.ukuran, v.tebal, v.grade, v.isi_invoice, v.isi, v.tgl_keluar, v.keterangan, req.user.id, nameOf(req.user), id, jenis]
      );
    }
    // Dicek setelah semua baris berubah, jadi menukar nomor dua crate tidak dianggap dobel
    if (cek.length && !req.body.confirmDuplicate) {
      const n = {};
      const pakai = await stokDuplicates(client, jenis, [...new Set(cek)]);
      pakai.forEach((x) => { n[x.no] = (n[x.no] || 0) + 1; });
      const dobel = pakai.filter((x) => n[x.no] > 1);
      if (dobel.length) throw new Tolak(409, { message: 'Nomor crate ini masih ada di stok.', duplicate: { inForm: [], inStok: dobel } });
    }
    await logAktivitas(client, req.user, {
      jenis: `core_${jenis}`, aksi: 'edit', tanggal: saved[0].tgl_masuk, ref: rangeText(saved.map((v) => v.no_crate)), jumlah: saved.length, mergeAnyRef: true, keterangan: `${saved.length} crate`,
    });
    return { message: `${saved.length} crate diperbarui.`, jumlah: saved.length };
  });
};

// DELETE /:jenis/crates/:id
const deleteCrate = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = permsOf(req);
  if (!pm.canEdit && !pm.canEditOut) return deny(res);
  const id = parseInt(req.params.id, 10) || 0;
  return transaksi(res, 'delete', 'Gagal menghapus crate.', async (client) => {
    const row = (await client.query("SELECT no_crate, tgl_keluar, to_char(tgl_masuk, 'YYYY-MM-DD') AS tgl FROM veneer_core_crate WHERE id = $1 AND jenis = $2 FOR UPDATE", [id, jenis])).rows[0];
    if (!row) throw new Tolak(404, { message: 'Crate tidak ditemukan (mungkin sudah dihapus).' });
    if (row.tgl_keluar && !pm.canEditOut) throw new Tolak(403, { message: 'Crate yang sudah keluar (Out) hanya bisa dihapus oleh Manager / Owner / Admin.' });
    if (!row.tgl_keluar && !pm.canEdit) throw new Tolak(403, { message: 'Anda tidak punya akses untuk aksi ini.' });
    await client.query('DELETE FROM veneer_core_crate WHERE id = $1', [id]);
    await logAktivitas(client, req.user, { jenis: `core_${jenis}`, aksi: 'hapus', tanggal: row.tgl, ref: row.no_crate, mergeAnyRef: true });
    return { message: `Crate ${row.no_crate} dihapus.` };
  });
};

// POST /:jenis/keluar { ids: [...], tanggal } — crate dipakai produksi: isi Tgl Keluar
// POST /:jenis/batal-keluar { ids: [...] } — kosongkan lagi Tgl Keluar (kembali jadi stok)
const setKeluar = (batal) => async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  const pm = permsOf(req);
  if (!(batal ? pm.canEditOut : pm.canEdit)) return deny(res, batal ? 'Batal keluar hanya bisa dilakukan oleh Manager / Owner / Admin.' : undefined);
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))];
  if (!ids.length) return res.status(400).json({ message: 'Belum ada crate yang dipilih.' });
  if (ids.length > 2000) return res.status(400).json({ message: 'Maksimal 2000 crate sekaligus.' });
  const tanggal = batal ? null : String(req.body?.tanggal || '').trim();
  if (!batal) {
    if (!validDate(tanggal)) return res.status(400).json({ message: 'Tanggal keluar wajib diisi.' });
    if (tanggal > todayYmd()) return res.status(400).json({ message: 'Tanggal keluar tidak boleh setelah hari ini.' });
  }
  return transaksi(res, 'keluar', 'Gagal menyimpan. Tidak ada data yang berubah.', async (client) => {
    const { rows } = await client.query(
      `SELECT id, no_crate, to_char(tgl_masuk, 'YYYY-MM-DD') AS tgl_masuk, to_char(tgl_keluar, 'YYYY-MM-DD') AS tgl_keluar
         FROM veneer_core_crate WHERE jenis = $1 AND id = ANY($2::int[]) ORDER BY id FOR UPDATE`,
      [jenis, ids]
    );
    if (rows.length !== ids.length) throw new Tolak(409, { message: 'Sebagian crate sudah tidak ada (mungkin dihapus orang lain). Muat ulang lalu coba lagi.' });
    const sebut = (list) => `${list.slice(0, 5).map((r) => r.no_crate).join(', ')}${list.length > 5 ? '…' : ''}`;
    if (!batal) {
      const sudah = rows.filter((r) => r.tgl_keluar);
      if (sudah.length) throw new Tolak(409, { message: `Crate ${sebut(sudah)} sudah keluar sebelumnya.` });
      const awal = rows.filter((r) => r.tgl_masuk > tanggal);
      if (awal.length) throw new Tolak(400, { message: `Tanggal keluar lebih awal dari tanggal masuk crate ${sebut(awal)}.` });
    }
    await client.query(
      'UPDATE veneer_core_crate SET tgl_keluar = $1, updated_at = NOW(), updated_by = $2, updated_by_name = $3 WHERE jenis = $4 AND id = ANY($5::int[])',
      [tanggal, req.user.id, nameOf(req.user), jenis, ids]
    );
    await logAktivitas(client, req.user, {
      jenis: `core_${jenis}`, aksi: batal ? 'batal' : 'keluar', tanggal: tanggal || rows[0].tgl_keluar, ref: rangeText(rows.map((r) => r.no_crate)), keterangan: `${ids.length} crate`, jumlah: ids.length,
    });
    return { message: batal ? `${ids.length} crate dikembalikan ke stok.` : `${ids.length} crate dicatat keluar.`, jumlah: ids.length };
  });
};

// ---------------------------------------------------------------------------
// Daftar supplier per jenis (sheet "Setup"): kode + nama + ukuran. Ukuran tidak bisa diganti setelah dibuat karena
// kubikasi crate lama ikut ukuran itu; kode & nama boleh diganti (crate ikut berubah karena menyimpan id-nya).
// ---------------------------------------------------------------------------
const KODE_RE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;
const rapikan = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
function isianSupplier(body) {
  const kode = rapikan(body?.kode).replace(/ /g, '');
  const nama = rapikan(body?.nama);
  if (!kode) return { error: 'Kode supplier wajib diisi.' };
  if (!KODE_RE.test(kode)) return { error: 'Kode supplier hanya huruf, angka, dan tanda "-", 2 sampai 20 karakter. Contoh: B4X4021.' };
  if (!nama) return { error: 'Nama supplier wajib diisi.' };
  if (nama.length > 80) return { error: 'Nama supplier maksimal 80 karakter.' };
  return { kode, nama };
}
// Bungkus simpan supplier: kode yang sudah dipakai dijelaskan milik siapa
const simpanSupplier = (gagal, fn) => async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canEdit) return deny(res);
  const v = isianSupplier(req.body);
  if (v.error) return res.status(400).json({ message: v.error });
  try {
    return await fn(req, res, jenis, v);
  } catch (e) {
    if (e.code === '23505') {
      const p = (await pool.query('SELECT nama FROM veneer_core_supplier WHERE upper(kode) = $1', [v.kode])).rows[0];
      return res.status(409).json({ message: `Kode ${v.kode} sudah dipakai${p ? ` ${p.nama}` : ''}.` });
    }
    console.error('veneerCore supplier error:', e);
    return res.status(500).json({ message: gagal });
  }
};
const createSupplier = simpanSupplier('Gagal menambah supplier.', async (req, res, jenis, v) => {
  const ukuran = String(req.body?.ukuran || '').toUpperCase();
  if (!V.UKURAN[jenis].includes(ukuran)) return res.status(400).json({ message: `Ukuran ${JENIS_LABEL[jenis]} harus ${V.UKURAN[jenis].join(' atau ')}.` });
  const r = await pool.query(
    'INSERT INTO veneer_core_supplier (jenis, ukuran, kode, nama, created_by_name) VALUES ($1, $2, $3, $4, $5) RETURNING id, jenis, ukuran, kode, nama',
    [jenis, ukuran, v.kode, v.nama, nameOf(req.user)]
  );
  await logAktivitasSafe(req.user, { jenis: `core_${jenis}`, aksi: 'supplier', ref: v.kode, keterangan: `${v.nama} (baru)` });
  return res.status(201).json({ message: `${v.kode} ${v.nama} ditambahkan.`, supplier: { ...r.rows[0], dipakai: 0, stok: 0 } });
});
const updateSupplier = simpanSupplier('Gagal menyimpan supplier.', async (req, res, jenis, v) => {
  const r = await pool.query('UPDATE veneer_core_supplier SET kode = $1, nama = $2 WHERE id = $3 AND jenis = $4', [v.kode, v.nama, parseInt(req.params.id, 10) || 0, jenis]);
  if (!r.rowCount) return res.status(404).json({ message: 'Supplier tidak ditemukan (mungkin sudah dihapus).' });
  await logAktivitasSafe(req.user, { jenis: `core_${jenis}`, aksi: 'supplier', ref: v.kode, keterangan: v.nama });
  return res.json({ message: `${v.kode} ${v.nama} disimpan.` });
});
const deleteSupplier = async (req, res) => {
  const jenis = jenisOf(req, res);
  if (!jenis) return undefined;
  if (!permsOf(req).canEdit) return deny(res);
  try {
    const r = await pool.query('DELETE FROM veneer_core_supplier WHERE id = $1 AND jenis = $2 RETURNING kode, nama', [parseInt(req.params.id, 10) || 0, jenis]);
    if (!r.rowCount) return res.status(404).json({ message: 'Supplier tidak ditemukan (mungkin sudah dihapus).' });
    const { kode, nama } = r.rows[0];
    await logAktivitasSafe(req.user, { jenis: `core_${jenis}`, aksi: 'supplier', ref: kode, keterangan: `${nama} (dihapus)` });
    return res.json({ message: `${kode} ${nama} dihapus.` });
  } catch (e) {
    if (e.code === '23503' || e.code === '23001') return res.status(409).json({ message: 'Supplier ini masih dipakai crate, jadi tidak bisa dihapus. Ganti kode / namanya saja kalau perlu.' });
    console.error('veneerCore supplier delete error:', e);
    return res.status(500).json({ message: 'Gagal menghapus supplier.' });
  }
};

// ---------------------------------------------------------------------------
// Laporan & export. Periode: mulai tanggal 1 bulan dari `dari` (kosong / setelah tanggal = bulan itu) sampai `tanggal`.
// ---------------------------------------------------------------------------
async function muatLaporan(asOf, from) {
  const [all, suppliers] = await Promise.all([pool.query(`SELECT ${KOLOM} FROM ${DARI} ORDER BY c.id`), supplierList(pool)]);
  const parts = JENIS.map((jenis) => {
    const rows = all.rows.filter((r) => r.jenis === jenis);
    return {
      jenis, label: JENIS_LABEL[jenis], rows, suppliers: suppliers.filter((s) => s.jenis === jenis), summary: V.ringkas(rows, asOf), mutasi: V.mutasi(rows, from, asOf),
      perUkuran: V.perUkuran(rows, from, asOf), perSupplier: V.perSupplier(rows, from, asOf),
    };
  });
  return { parts, mutasi: V.mutasi(all.rows, from, asOf) };
}
function periodeOf(req, res) {
  const asOf = String(req.query.tanggal || '').trim() || todayYmd();
  if (!validDate(asOf)) {
    res.status(400).json({ message: 'Tanggal tidak valid (YYYY-MM-DD).' });
    return null;
  }
  const dari = String(req.query.dari || '').trim();
  return { asOf, from: awalBulan(validDate(dari) && dari <= asOf ? dari : asOf) };
}

// GET /api/veneer-core/laporan?dari=&tanggal=
const getLaporan = async (req, res) => {
  if (!plyVeneerPerms(req.user).laporan) return deny(res);
  const p = periodeOf(req, res);
  if (!p) return undefined;
  try {
    const { parts, mutasi } = await muatLaporan(p.asOf, p.from);
    return res.json({ asOf: p.asOf, today: todayYmd(), mutasi, parts: parts.map(({ rows, ...x }) => x) });
  } catch (e) {
    console.error('veneerCore laporan error:', e);
    return res.status(500).json({ message: 'Gagal memuat laporan.' });
  }
};

// GET /api/veneer-core/export?dari=&tanggal=
const exportLaporan = async (req, res) => {
  if (!plyVeneerPerms(req.user).laporan) return deny(res);
  const p = periodeOf(req, res);
  if (!p) return undefined;
  try {
    const buffer = buildVeneerCoreXlsx(await muatLaporan(p.asOf, p.from), p.asOf);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Laporan-Stok-Veneer-Core-${p.asOf}.xlsx"`);
    return res.send(buffer);
  } catch (e) {
    console.error('veneerCore export error:', e);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = {
  getMeta, listHari, listCrates, cekCrates, createCrates, gantiStokAwal, updateCratesHari, deleteCrate, keluarCrates: setKeluar(false), batalKeluar: setKeluar(true),
  createSupplier, updateSupplier, deleteSupplier, getLaporan, exportLaporan,
};
