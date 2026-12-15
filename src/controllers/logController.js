const pool = require('../config/db');
const { logPerms } = require('../config/roles');
const { logAktivitas, logAktivitasSafe } = require('../utils/gudangAktivitas');
const { Tolak, waktuMs } = require('../utils/simpanBanyak');
const { r3, num, todayYmd, getSaldo, stokPer, ledger, enrichMasuk, agingStok } = require('../utils/stokLog');
const { buildStokLogXlsx } = require('../utils/stokLogExport');
const { buildRekapVolumeXlsx } = require('../utils/rekapVolumeExport');
const { normRincian, hitung, HARGA_KOLOM, HARGA_AWAL } = require('../utils/rekapVolume');

// ---------------------------------------------------------------------------
// Inventory Log: Input Stok Log (masuk per No Induk + keluar / jual) dan Laporan Stok Log.
// Hak akses: logPerms (config/roles.js). Stok dihitung di utils/stokLog.js, tidak disimpan.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 300;
const MAX_HARI = 2000; // No Induk per tanggal yang bisa dibuka / diedit sekaligus
const nameOf = (u) => u.full_name || u.username;
const deny = (res, msg = 'Anda tidak punya akses untuk aksi ini.') => res.status(403).json({ message: msg });
const validDate = (v) => {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const normNo = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
const splitNos = (text) => [...new Set((String(text || '').toUpperCase().match(/[^\s,;]+/g) || []).map(normNo).filter(Boolean))];

// Daftar masuk + total keluar / jual per No Induk
const BASE = `
  SELECT m.id, to_char(m.tgl, 'YYYY-MM-DD') AS tgl, m.no_induk, m.pcs::float8 AS pcs, m.volume::float8 AS volume, m.keterangan,
         m.no_pol, m.jenis_kayu, m.panjang::float8 AS panjang, m.supplier, m.alamat, m.grouping, m.rincian, to_char(m.bayar_tgl, 'YYYY-MM-DD') AS bayar_tgl, m.bayar_total::float8 AS bayar_total,
         m.created_by_name, m.updated_by_name, m.updated_at,
         COALESCE(a.kp, 0)::float8 AS kp, COALESCE(a.jp, 0)::float8 AS jp, COALESCE(a.kv, 0)::float8 AS kv, COALESCE(a.jv, 0)::float8 AS jv,
         to_char(a.kt, 'YYYY-MM-DD') AS kt, to_char(a.jt, 'YYYY-MM-DD') AS jt
    FROM log_masuk m
    LEFT JOIN LATERAL (
      SELECT SUM(pcs) FILTER (WHERE tipe = 'keluar') AS kp, SUM(pcs) FILTER (WHERE tipe = 'jual') AS jp,
             SUM(volume) FILTER (WHERE tipe = 'keluar') AS kv, SUM(volume) FILTER (WHERE tipe = 'jual') AS jv,
             MAX(tgl) FILTER (WHERE tipe = 'keluar') AS kt, MAX(tgl) FILTER (WHERE tipe = 'jual') AS jt
        FROM log_keluar WHERE masuk_id = m.id) a ON TRUE`;
const STOK_COND = '(b.pcs - b.kp - b.jp > 0.005 OR b.volume - b.kv - b.jv > 0.0005)';

const normAlamat = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
// Jenis kayu: huruf depan tiap kata besar ("sengon laut" -> "Sengon Laut")
const normJenis = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());

// Jenis kayu hanya boleh dari daftar log_jenis_kayu. Mengembalikan nama resmi dari daftar, atau null kalau tidak ada.
async function jenisResmi(db, nama) {
  if (!nama) return null;
  const r = await db.query('SELECT nama FROM log_jenis_kayu WHERE upper(nama) = upper($1) LIMIT 1', [nama]);
  return r.rowCount ? r.rows[0].nama : null;
}

// Alamat hanya boleh dari daftar log_alamat. Mengembalikan alamat pertama yang tidak terdaftar (atau null).
async function alamatTidakTerdaftar(db, list) {
  const names = [...new Set(list.map(normAlamat).filter(Boolean))];
  if (!names.length) return null;
  const r = await db.query('SELECT upper(nama) AS n FROM log_alamat WHERE upper(nama) = ANY($1::text[])', [names]);
  const ok = new Set(r.rows.map((x) => x.n));
  return names.find((n) => !ok.has(n)) || null;
}

async function duplikatNo(db, nos) {
  if (!nos.length) return [];
  const r = await db.query(
    `SELECT id, upper(no_induk) AS no, to_char(tgl, 'YYYY-MM-DD') AS tgl, pcs
       FROM log_masuk WHERE upper(no_induk) = ANY($1::text[])`,
    [nos]
  );
  return r.rows;
}

// Umur No Induk dalam hari (SQL), sama dengan enrichMasuk: masih stok -> sampai hari ini, habis -> sampai keluar / jual terakhir
const UMUR_SQL = `(CASE WHEN ${STOK_COND} OR GREATEST(b.kt, b.jt) IS NULL THEN CURRENT_DATE ELSE GREATEST(b.kt, b.jt)::date END - b.tgl::date)`;
const UMUR_FILTER = { '0-30': '<= 30', '31-60': 'BETWEEN 31 AND 60', '61-90': 'BETWEEN 61 AND 90', '90+': '> 90', '60+': '> 60' };

// tetapRincian: edit yang tidak menyentuh rincian diameter -> pcs, volume, dan rincian lama dibiarkan apa adanya (null)
function parseMasuk(raw, { requireJenis = true, requireNo = true, tetapRincian = false } = {}) {
  const today = todayYmd();
  const no = normNo(raw.no_induk);
  if (!no && requireNo) return { error: 'No Induk wajib diisi.' };
  if (no.length > 40) return { error: 'No Induk maksimal 40 karakter.' };
  const tgl = String(raw.tgl || '').trim();
  if (!validDate(tgl)) return { error: 'Tanggal masuk wajib diisi.' };
  if (tgl > today) return { error: 'Tanggal masuk tidak boleh setelah hari ini.' };
  // Pcs (Btg) dan volume (Qty) dihitung dari rincian per diameter, seperti SSM Rekap Volume
  const rincian = tetapRincian ? [] : normRincian(raw.rincian);
  if (!rincian.length && !tetapRincian) return { error: 'Isi minimal satu diameter (Btg dan Qty).' };
  for (const x of rincian) {
    if (!(x.btg > 0)) return { error: `Diameter ${x.b}: Btg harus lebih dari 0.` };
    if (!(x.qty > 0)) return { error: `Diameter ${x.b}: Qty (m³) harus lebih dari 0.` };
    if (!(x.price >= 0) || x.price > 100000000) return { error: `Diameter ${x.b}: Price tidak valid.` };
    if (!(x.total >= 0) || x.total > 10000000000000) return { error: `Diameter ${x.b}: Total harga tidak valid.` };
  }
  const h = hitung(rincian);
  if (h.btg > 100000 || h.qty > 100000) return { error: 'Jumlah terlalu besar.' };
  const txt = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || null;
  const bayarTgl = String(raw.bayar_tgl || '').trim();
  if (bayarTgl && !validDate(bayarTgl)) return { error: 'Tanggal bayar tidak valid.' };
  const bayarTotal = Math.round(Number(String(raw.bayar_total ?? '').replace(/[^\d.-]/g, '')) || 0);
  if (bayarTotal < 0) return { error: 'Jumlah bayar tidak boleh minus.' };
  const ket = txt(raw.keterangan, 200);
  const jenis = normJenis(raw.jenis_kayu).slice(0, 40);
  if (!jenis && requireJenis) return { error: 'Jenis kayu wajib dipilih.' };
  const panjangTxt = String(raw.panjang ?? '').replace(',', '.').trim();
  const panjang = panjangTxt === '' ? NaN : Math.round(Number(panjangTxt) * 10) / 10;
  if (!(panjang > 0) || panjang > 2000) return { error: 'Panjang log (cm) wajib diisi, mis. 260.' };
  return {
    values: {
      tgl, no_induk: no || null, pcs: tetapRincian ? null : h.btg, volume: tetapRincian ? null : h.qty, keterangan: ket, jenis_kayu: jenis || null, panjang,
      no_pol: txt(raw.no_pol, 30), supplier: txt(raw.supplier, 80), alamat: normAlamat(raw.alamat).slice(0, 80) || null, grouping: txt(raw.grouping, 40),
      rincian: tetapRincian ? null : JSON.stringify(rincian), bayar_tgl: bayarTgl || null, bayar_total: bayarTotal,
    },
  };
}

// GET /api/log/meta
const getMeta = async (req, res) => {
  const perms = logPerms(req.user);
  if (!perms.canView) return deny(res);
  try {
    const [saldo, stok, c, harga] = await Promise.all([
      getSaldo(),
      stokPer(pool, todayYmd()),
      pool.query(`SELECT COUNT(*)::int AS total,
                         COUNT(*) FILTER (WHERE ${STOK_COND})::int AS stok,
                         COALESCE(SUM(b.pcs - b.kp - b.jp) FILTER (WHERE ${STOK_COND}), 0)::float8 AS stok_pcs,
                         COUNT(*) FILTER (WHERE ${STOK_COND} AND CURRENT_DATE - b.tgl::date > 60)::int AS kritis
                    FROM (${BASE}) b`),
      getHarga(),
    ]);
    return res.json({ permissions: perms, saldo, stok, counts: c.rows[0], harga, today: todayYmd() });
  } catch (e) {
    console.error('log meta error:', e);
    return res.status(500).json({ message: 'Gagal memuat data.' });
  }
};

const SORTS = {
  baru: 'b.id DESC',
  umur: `${UMUR_SQL} DESC, b.id`,
  tgl: 'b.tgl DESC, b.id DESC',
  no: 'b.no_induk NULLS LAST, b.id',
  lama: 'b.tgl ASC, b.id ASC',
  input: 'b.id ASC',
};

// Filter daftar No Induk dari query string (dipakai daftar No Induk dan daftar per tanggal) -> WHERE + params.
// Kolom tanggal: yang sudah keluar / jual dikelompokkan per tanggal keluar / jual terakhir, selain itu per tanggal masuk.
function masukFilter(query) {
  const status = ['stok', 'out', 'semua'].includes(query.status) ? query.status : 'stok';
  const kolomTgl = status === 'out' ? 'GREATEST(b.kt, b.jt)' : 'b.tgl';
  const where = [];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  if (status === 'stok') where.push(STOK_COND);
  if (status === 'out') where.push(`NOT ${STOK_COND}`);
  const tgl = String(query.tgl || '');
  if (tgl === 'kosong') where.push(`${kolomTgl} IS NULL`);
  else if (validDate(tgl)) where.push(`${kolomTgl} = ${add(tgl)}`);
  const q = String(query.q || '').trim();
  if (q) {
    const many = splitNos(q);
    if (many.length > 1) where.push(`upper(b.no_induk) = ANY(${add(many)}::text[])`);
    else { const p = add(`%${q.toUpperCase()}%`); where.push(`(upper(b.no_induk) LIKE ${p} OR upper(COALESCE(b.keterangan, '')) LIKE ${p} OR upper(COALESCE(b.supplier, '')) LIKE ${p} OR upper(COALESCE(b.no_pol, '')) LIKE ${p} OR upper(COALESCE(b.jenis_kayu, '')) LIKE ${p})`); }
  }
  if (UMUR_FILTER[query.umur]) where.push(`${UMUR_SQL} ${UMUR_FILTER[query.umur]}`);
  const jenisQ = normJenis(query.jenis);
  if (jenisQ) where.push(jenisQ === 'Kosong' ? "COALESCE(b.jenis_kayu, '') = ''" : `upper(COALESCE(b.jenis_kayu, '')) = upper(${add(jenisQ)})`);
  return { w: where.length ? `WHERE ${where.join(' AND ')}` : '', params, add, kolomTgl, satuHari: Boolean(tgl) };
}

// GET /api/log/hari?status=&...&sort=baru|lama|input&page=&size= — satu baris per tanggal (ringkasan)
const SORT_HARI = {
  baru: 'tanggal DESC NULLS LAST',
  lama: 'tanggal ASC NULLS FIRST',
  input: 'terakhir DESC',
};

const listHari = async (req, res) => {
  if (!logPerms(req.user).canView) return deny(res);
  try {
    const { w, params, kolomTgl } = masukFilter(req.query);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 10, 5), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const r = await pool.query(
      `SELECT ${kolomTgl} AS tanggal, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE ${STOK_COND})::int AS stok,
              SUM(b.pcs)::float8 AS pcs, SUM(b.volume)::float8 AS volume, SUM(b.pcs - b.kp - b.jp)::float8 AS sisa_pcs,
              SUM(b.volume - b.kv - b.jv)::float8 AS sisa_vol, MAX(b.id) AS terakhir
         FROM (${BASE}) b ${w} GROUP BY 1 ORDER BY ${SORT_HARI[req.query.sort] || SORT_HARI.baru}`,
      params
    );
    const sum = (k) => r.rows.reduce((a, x) => a + x[k], 0);
    const r2 = (v) => Math.round(v * 100) / 100;
    return res.json({
      days: r.rows.slice((page - 1) * size, page * size), totalHari: r.rowCount, total: sum('n'), totalPcs: r2(sum('pcs')), totalVolume: r3(sum('volume')),
      sisaPcs: r2(sum('sisa_pcs')), sisaVol: r3(sum('sisa_vol')), page, size, today: todayYmd(),
    });
  } catch (e) {
    console.error('log hari error:', e);
    return res.status(500).json({ message: 'Gagal memuat data per tanggal.' });
  }
};

// GET /api/log/masuk?status=stok|out|semua&tgl=&q=&sort=&page=&size=
const listMasuk = async (req, res) => {
  const perms = logPerms(req.user);
  if (!perms.canView) return deny(res);
  try {
    const { w, params, add, satuHari } = masukFilter(req.query);
    const sort = SORTS[req.query.sort] ? req.query.sort : 'baru';
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 10, 5), satuHari ? MAX_HARI : 500);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const tot = await pool.query(
      `SELECT COUNT(*)::int AS total, COALESCE(SUM(b.pcs), 0)::float8 AS pcs, COALESCE(SUM(b.volume), 0)::float8 AS volume,
              COALESCE(SUM(b.pcs - b.kp - b.jp), 0)::float8 AS sisa_pcs, COALESCE(SUM(b.volume - b.kv - b.jv), 0)::float8 AS sisa_vol
         FROM (${BASE}) b ${w}`,
      params
    );
    const rows = await pool.query(
      `SELECT * FROM (${BASE}) b ${w} ORDER BY ${SORTS[sort]} LIMIT ${add(size)} OFFSET ${add((page - 1) * size)}`,
      params
    );
    const t = tot.rows[0];
    return res.json({
      rows: rows.rows.map(enrichMasuk), total: t.total, page, size, totalPcs: Math.round(t.pcs * 100) / 100, totalVolume: r3(t.volume),
      sisaPcs: Math.round(t.sisa_pcs * 100) / 100, sisaVol: r3(t.sisa_vol),
    });
  } catch (e) {
    console.error('log list error:', e);
    return res.status(500).json({ message: 'Gagal memuat data.' });
  }
};

// GET /api/log/cek?nos=2933 2934 — cari No Induk (untuk form Keluar / Jual)
const cekMasuk = async (req, res) => {
  if (!logPerms(req.user).canView) return deny(res);
  try {
    const nos = splitNos(req.query.nos).slice(0, 300);
    if (!nos.length) return res.json({ rows: [] });
    const r = await pool.query(`SELECT * FROM (${BASE}) b WHERE upper(b.no_induk) = ANY($1::text[]) ORDER BY b.tgl, b.id`, [nos]);
    return res.json({ rows: r.rows.map(enrichMasuk) });
  } catch (e) {
    console.error('log cek error:', e);
    return res.status(500).json({ message: 'Gagal mencari No Induk.' });
  }
};

// POST /api/log/masuk { rows: [{tgl, no_induk, pcs, volume, keterangan}], confirmDuplicate }
const createMasuk = async (req, res) => {
  if (!logPerms(req.user).canCreate) return deny(res, 'Role Anda tidak bisa menambah data masuk baru.');
  const raw = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!raw.length) return res.status(400).json({ message: 'Belum ada data yang diisi.' });
  if (raw.length > MAX_ROWS) return res.status(400).json({ message: `Maksimal ${MAX_ROWS} baris sekali simpan.` });
  const values = [];
  for (let i = 0; i < raw.length; i += 1) {
    const p = parseMasuk(raw[i] || {});
    if (p.error) return res.status(400).json({ message: `Baris ${i + 1}: ${p.error}` });
    values.push(p.values);
  }
  for (const v of values) {
    const j = await jenisResmi(pool, v.jenis_kayu);
    if (!j) return res.status(400).json({ message: `Jenis kayu "${v.jenis_kayu}" belum terdaftar. Pilih dari daftar atau tambahkan dulu.` });
    v.jenis_kayu = j;
  }
  const badAlamat = await alamatTidakTerdaftar(pool, values.map((v) => v.alamat));
  if (badAlamat) return res.status(400).json({ message: `Alamat "${badAlamat}" belum terdaftar. Pilih dari daftar atau tambahkan dulu lewat "Tambah Alamat".` });
  const nos = values.map((v) => v.no_induk);
  const inForm = [...new Set(nos.filter((n, i) => nos.indexOf(n) !== i))];
  const inDb = await duplikatNo(pool, [...new Set(nos)]);
  if ((inForm.length || inDb.length) && !req.body.confirmDuplicate) {
    return res.status(409).json({ message: 'Ada No Induk yang dobel.', duplicate: { inForm, inDb } });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const v of values) {
      await client.query(
        `INSERT INTO log_masuk (tgl, no_induk, pcs, volume, keterangan, no_pol, jenis_kayu, panjang, supplier, alamat, grouping, rincian, bayar_tgl, bayar_total, created_by, created_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16)`,
        [v.tgl, v.no_induk, v.pcs, v.volume, v.keterangan, v.no_pol, v.jenis_kayu, v.panjang, v.supplier, v.alamat, v.grouping, v.rincian, v.bayar_tgl, v.bayar_total, req.user.id, nameOf(req.user)]
      );
    }
    const last = values[values.length - 1];
    await logAktivitas(client, req.user, {
      jenis: 'log', aksi: 'input', tanggal: last.tgl, ref: values.length === 1 ? last.no_induk : `${values[0].no_induk} … ${last.no_induk}`,
      keterangan: `${values.length} masuk`, jumlah: values.length, mergeAnyRef: true,
    });
    await client.query('COMMIT');
    return res.status(201).json({ message: `${values.length} No Induk tersimpan.`, jumlah: values.length });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('log create error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan data.' });
  } finally {
    client.release();
  }
};

// Simpan perubahan satu / banyak No Induk dalam satu transaksi: semua tersimpan, atau tidak ada yang berubah.
// Tiap baris cukup berisi kolom yang diubah. Tanpa "rincian" -> pcs, volume, dan harga per diameter tidak disentuh.
// row.seen = updated_at saat baris dibuka; kalau sudah diubah orang lain sejak itu -> ditolak, tidak ditimpa.
async function saveMasuk(client, req, rows, confirmDuplicate) {
  const ids = rows.map((r) => parseInt(r?.id, 10));
  if (ids.some((x) => !(x > 0)) || new Set(ids).size !== ids.length) throw new Tolak(400, { message: 'ID tidak valid.' });
  await client.query('SELECT id FROM log_masuk WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [ids]);
  const cur = await client.query(`SELECT * FROM (${BASE}) b WHERE b.id = ANY($1::int[])`, [ids]);
  const byId = new Map(cur.rows.map((r) => [r.id, enrichMasuk(r)]));
  const hilang = ids.find((id) => !byId.has(id));
  if (hilang) throw new Tolak(404, { message: 'Data tidak ditemukan (mungkin sudah dihapus). Tutup lalu buka lagi.', id: hilang });
  const jenis = new Map(); // nama yang diketik -> nama resmi (atau null), supaya daftar tidak dicari berulang
  const cek = [];
  const saved = [];
  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i];
    const id = ids[i];
    const old = byId.get(id);
    const label = rows.length > 1 ? `No Induk ${old.no_induk || `#${id}`}: ` : '';
    const tolak = (status, message) => { throw new Tolak(status, { message: `${label}${message}`, id }); };
    if (raw.seen !== undefined && waktuMs(raw.seen) !== waktuMs(old.updated_at)) {
      tolak(409, `baru saja diubah oleh ${old.updated_by_name || 'orang lain'}. Tutup lalu buka lagi supaya perubahannya tidak tertimpa.`);
    }
    const tetapRincian = !('rincian' in raw);
    // Data lama (sebelum ada jenis kayu / tanpa No Induk) boleh tetap kosong; sekali diisi tetap wajib
    const p = parseMasuk({ ...old, ...raw }, { requireJenis: Boolean(old.jenis_kayu), requireNo: Boolean(old.no_induk), tetapRincian });
    if (p.error) tolak(400, p.error);
    const v = p.values;
    if (v.jenis_kayu) {
      if (!jenis.has(v.jenis_kayu)) jenis.set(v.jenis_kayu, await jenisResmi(client, v.jenis_kayu));
      const j = jenis.get(v.jenis_kayu);
      if (!j && v.jenis_kayu.toUpperCase() !== String(old.jenis_kayu).toUpperCase()) tolak(400, `Jenis kayu "${v.jenis_kayu}" belum terdaftar. Pilih dari daftar atau tambahkan dulu.`);
      v.jenis_kayu = j || old.jenis_kayu;
    }
    if (v.alamat && v.alamat !== normAlamat(old.alamat) && await alamatTidakTerdaftar(client, [v.alamat])) {
      tolak(400, `Alamat "${v.alamat}" belum terdaftar. Pilih dari daftar atau tambahkan dulu lewat "Tambah Alamat".`);
    }
    if (!tetapRincian) {
      const out = old.keluar_pcs + old.jual_pcs;
      if (v.pcs < out) tolak(409, `Pcs tidak boleh di bawah jumlah yang sudah keluar / dijual (${out} pcs). Batalkan keluar dulu.`);
      if (v.volume < r3(old.keluar_vol + old.jual_vol)) tolak(409, 'Volume tidak boleh di bawah volume yang sudah keluar / dijual. Batalkan keluar dulu.');
    }
    if (v.tgl !== old.tgl && [old.tgl_keluar, old.tgl_jual].some((d) => d && v.tgl > d)) tolak(409, 'Tanggal masuk tidak boleh setelah tanggal keluar / jual.');
    if (v.no_induk && v.no_induk !== normNo(old.no_induk)) cek.push(v.no_induk);
    await client.query(
      `UPDATE log_masuk SET tgl = $1, no_induk = $2, pcs = COALESCE($3, pcs), volume = COALESCE($4, volume), keterangan = $5,
              no_pol = $6, jenis_kayu = $7, panjang = $8, supplier = $9, alamat = $10, grouping = $11, rincian = COALESCE($12::jsonb, rincian),
              bayar_tgl = $13, bayar_total = $14, updated_at = NOW(), updated_by = $15, updated_by_name = $16 WHERE id = $17`,
      [v.tgl, v.no_induk, v.pcs, v.volume, v.keterangan, v.no_pol, v.jenis_kayu, v.panjang, v.supplier, v.alamat, v.grouping, v.rincian, v.bayar_tgl, v.bayar_total, req.user.id, nameOf(req.user), id]
    );
    await client.query('UPDATE log_keluar SET no_induk = $1 WHERE masuk_id = $2', [v.no_induk, id]);
    saved.push({ old, v });
  }
  // Dicek setelah semua baris berubah, jadi menukar dua No Induk tidak dianggap dobel
  if (cek.length && !confirmDuplicate) {
    const n = {};
    const pakai = await duplikatNo(client, [...new Set(cek)]);
    pakai.forEach((x) => { n[x.no] = (n[x.no] || 0) + 1; });
    const dobel = pakai.filter((x) => n[x.no] > 1);
    if (dobel.length) throw new Tolak(409, { message: 'No Induk ini sudah ada.', duplicate: { inForm: [], inDb: dobel } });
  }
  const nos = saved.map((x) => x.v.no_induk || '-');
  const { old, v } = saved[0];
  await logAktivitas(client, req.user, {
    jenis: 'log', aksi: 'edit', tanggal: v.tgl, ref: nos.length === 1 ? nos[0] : `${nos[0]} … ${nos[nos.length - 1]}`,
    keterangan: nos.length === 1 ? `${v.pcs ?? old.pcs} pcs` : `${nos.length} No Induk`, jumlah: nos.length, mergeAnyRef: true,
  });
}

// PUT /api/log/masuk-hari { rows: [{ id, seen, ...kolom yang diubah }], confirmDuplicate } — edit per tanggal
// PUT /api/log/masuk/:id { ...isian, confirmDuplicate } — satu No Induk
const updateMasuk = (satu) => async (req, res) => {
  if (!logPerms(req.user).canEdit) return deny(res);
  const rows = satu ? [{ ...req.body, id: req.params.id }] : Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ message: 'Belum ada perubahan.' });
  if (rows.length > MAX_HARI) return res.status(400).json({ message: `Maksimal ${MAX_HARI} No Induk per simpan.` });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await saveMasuk(client, req, rows, Boolean(req.body.confirmDuplicate));
    await client.query('COMMIT');
    if (!satu) return res.json({ message: `${rows.length} No Induk diperbarui.`, jumlah: rows.length });
    const r = await pool.query(`SELECT * FROM (${BASE}) b WHERE b.id = $1`, [parseInt(req.params.id, 10)]);
    return res.json({ message: 'Data diperbarui.', row: enrichMasuk(r.rows[0]) });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Tolak) return res.status(e.status).json(e.body);
    console.error('log update error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan. Tidak ada data yang berubah.' });
  } finally {
    client.release();
  }
};

// DELETE /api/log/masuk/:id (catatan keluar / jual miliknya ikut terhapus)
const deleteMasuk = async (req, res) => {
  if (!logPerms(req.user).canEdit) return deny(res);
  const id = parseInt(req.params.id, 10);
  try {
    const r = await pool.query(
      `DELETE FROM log_masuk WHERE id = $1 RETURNING no_induk, to_char(tgl, 'YYYY-MM-DD') AS tgl, pcs`, [id]
    );
    if (!r.rowCount) return res.status(404).json({ message: 'Data tidak ditemukan (mungkin sudah dihapus).' });
    await logAktivitasSafe(req.user, { jenis: 'log', aksi: 'hapus', tanggal: r.rows[0].tgl, ref: r.rows[0].no_induk, keterangan: `${r.rows[0].pcs} pcs`, mergeAnyRef: true });
    return res.json({ message: `No Induk ${r.rows[0].no_induk} dihapus.` });
  } catch (e) {
    console.error('log delete error:', e);
    return res.status(500).json({ message: 'Gagal menghapus data.' });
  }
};

// POST /api/log/pindah { mode: 'keluar'|'jual'|'both', tanggal, items: [{ id, keluar_pcs, jual_pcs }] }
// keluar / jual saja = ambil SEMUA sisa pcs No Induk itu; both = keluar_pcs + jual_pcs harus sama dengan sisa.
const pindah = async (req, res) => {
  if (!logPerms(req.user).canEdit) return deny(res);
  const mode = String(req.body?.mode || '');
  if (!['keluar', 'jual', 'both'].includes(mode)) return res.status(400).json({ message: 'Pilih Keluar, Jual, atau Keluar & Jual.' });
  const tanggal = String(req.body?.tanggal || '').trim();
  if (!validDate(tanggal)) return res.status(400).json({ message: 'Tanggal wajib diisi.' });
  if (tanggal > todayYmd()) return res.status(400).json({ message: 'Tanggal tidak boleh setelah hari ini.' });
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ message: 'Belum ada No Induk yang dipilih.' });
  if (items.length > 2000) return res.status(400).json({ message: 'Maksimal 2000 No Induk sekaligus.' });
  const ids = [...new Set(items.map((x) => parseInt(x.id, 10)).filter((x) => x > 0))];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(`SELECT * FROM (${BASE}) b WHERE b.id = ANY($1::int[])`, [ids]);
    if (found.rowCount !== ids.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Sebagian No Induk sudah tidak ada (mungkin dihapus orang lain). Muat ulang lalu coba lagi.' });
    }
    await client.query('SELECT id FROM log_masuk WHERE id = ANY($1::int[]) FOR UPDATE', [ids]);
    const byId = new Map(found.rows.map((r) => [r.id, enrichMasuk(r)]));
    const plan = [];
    for (const it of items) {
      const m = byId.get(parseInt(it.id, 10));
      if (!m) continue;
      const label = m.no_induk || `#${m.id}`;
      if (m.sisa_pcs <= 0.005 && m.sisa_vol <= 0.0005) { await client.query('ROLLBACK'); return res.status(409).json({ message: `No Induk ${label} sudah keluar sebelumnya.` }); }
      if (m.tgl > tanggal) { await client.query('ROLLBACK'); return res.status(400).json({ message: `Tanggal tidak boleh sebelum tanggal masuk No Induk ${label} (${m.tgl}).` }); }
      let kp = 0; let jp = 0;
      if (mode === 'keluar') kp = m.sisa_pcs;
      else if (mode === 'jual') jp = m.sisa_pcs;
      else {
        kp = Number(it.keluar_pcs); jp = Number(it.jual_pcs);
        if (!Number.isInteger(kp) || !Number.isInteger(jp) || kp < 0 || jp < 0) { await client.query('ROLLBACK'); return res.status(400).json({ message: `Pcs Keluar / Jual untuk No Induk ${label} harus bilangan bulat.` }); }
        if (kp + jp !== m.sisa_pcs) { await client.query('ROLLBACK'); return res.status(400).json({ message: `No Induk ${label}: Keluar (${kp}) + Jual (${jp}) harus sama dengan sisa ${m.sisa_pcs} pcs.` }); }
      }
      // Volume dibagi sesuai pcs; yang terakhir mengambil sisanya supaya jumlahnya pas
      let kv; let jv;
      if (mode === 'keluar') { kv = m.sisa_vol; jv = 0; }
      else if (mode === 'jual') { kv = 0; jv = m.sisa_vol; }
      else {
        kv = m.sisa_pcs > 0 ? r3((m.sisa_vol * kp) / m.sisa_pcs) : 0;
        jv = r3(m.sisa_vol - kv);
      }
      plan.push({ m, kp, jp, kv, jv });
    }
    for (const x of plan) {
      const add = (tipe, pcs, vol) => client.query(
        'INSERT INTO log_keluar (masuk_id, tipe, tgl, no_induk, pcs, volume, created_by, created_by_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [x.m.id, tipe, tanggal, x.m.no_induk, pcs, vol, req.user.id, nameOf(req.user)]
      );
      if (x.kp > 0 || x.kv > 0) await add('keluar', x.kp, x.kv);
      if (x.jp > 0 || x.jv > 0) await add('jual', x.jp, x.jv);
    }
    const nos = plan.map((x) => x.m.no_induk || `#${x.m.id}`);
    const ref = nos.length === 1 ? nos[0] : `${nos[0]} … ${nos[nos.length - 1]}`;
    const nK = plan.filter((x) => x.kp > 0 || x.kv > 0).length;
    const nJ = plan.filter((x) => x.jp > 0 || x.jv > 0).length;
    if (nK) await logAktivitas(client, req.user, { jenis: 'log', aksi: 'keluar', tanggal, ref, keterangan: `${nK} No Induk`, jumlah: nK, mergeAnyRef: true });
    if (nJ) await logAktivitas(client, req.user, { jenis: 'log', aksi: 'jual', tanggal, ref, keterangan: `${nJ} No Induk`, jumlah: nJ, mergeAnyRef: true });
    await client.query('COMMIT');
    const label = mode === 'keluar' ? 'dikeluarkan' : mode === 'jual' ? 'dijual' : 'diproses (keluar & jual)';
    return res.json({ message: `${plan.length} No Induk ${label}.`, jumlah: plan.length });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('log pindah error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan.' });
  } finally {
    client.release();
  }
};

// POST /api/log/batal { ids } — hapus catatan keluar / jual (No Induk kembali jadi stok)
const batal = async (req, res) => {
  if (!logPerms(req.user).canEdit) return deny(res);
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))];
  if (!ids.length) return res.status(400).json({ message: 'Belum ada No Induk yang dipilih.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const m = await client.query(`SELECT no_induk, to_char(tgl, 'YYYY-MM-DD') AS tgl FROM log_masuk WHERE id = ANY($1::int[]) ORDER BY id`, [ids]);
    if (m.rowCount !== ids.length) { await client.query('ROLLBACK'); return res.status(409).json({ message: 'Sebagian data sudah tidak ada. Muat ulang lalu coba lagi.' }); }
    await client.query('DELETE FROM log_keluar WHERE masuk_id = ANY($1::int[])', [ids]);
    const nos = m.rows.map((x) => x.no_induk || '-');
    await logAktivitas(client, req.user, {
      jenis: 'log', aksi: 'batal', tanggal: m.rows[0].tgl, ref: nos.length === 1 ? nos[0] : `${nos[0]} … ${nos[nos.length - 1]}`,
      keterangan: `${nos.length} No Induk`, jumlah: nos.length, mergeAnyRef: true,
    });
    await client.query('COMMIT');
    return res.json({ message: `${ids.length} No Induk dikembalikan ke stok.` });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('log batal error:', e);
    return res.status(500).json({ message: 'Gagal membatalkan.' });
  } finally {
    client.release();
  }
};

// PUT /api/log/saldo { pcs, volume, tgl } — admin & stok_log
const updateSaldo = async (req, res) => {
  if (!logPerms(req.user).canSaldo) return deny(res, 'Saldo awal hanya bisa diubah oleh Admin atau Stok Log.');
  const pcs = Number(String(req.body?.pcs ?? '').replace(',', '.'));
  const volume = Number(String(req.body?.volume ?? '').replace(',', '.'));
  const tgl = String(req.body?.tgl || '').trim();
  if (!Number.isFinite(pcs) || !Number.isFinite(volume) || pcs < 0 || volume < 0) return res.status(400).json({ message: 'Pcs dan volume harus angka 0 atau lebih.' });
  if (!validDate(tgl)) return res.status(400).json({ message: 'Tanggal saldo awal tidak valid.' });
  try {
    for (const [k, v] of [['saldo_pcs', pcs], ['saldo_volume', r3(volume)], ['saldo_tgl', tgl]]) {
      await pool.query('INSERT INTO log_setting (kunci, nilai) VALUES ($1, $2) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai', [k, String(v)]);
    }
    return res.json({ message: 'Saldo awal diperbarui.', saldo: await getSaldo() });
  } catch (e) {
    console.error('log saldo error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan saldo awal.' });
  }
};

// ---- Daftar harga log (pembanding di Tambah Masuk) ----
async function getHarga() {
  const r = await pool.query("SELECT nilai FROM log_setting WHERE kunci = 'harga_log'");
  let h = HARGA_AWAL;
  try { if (r.rowCount) h = JSON.parse(r.rows[0].nilai); } catch { /* rusak -> pakai isi awal */ }
  return { ...h, kolom: HARGA_KOLOM };
}

// PUT /api/log/harga  { berlaku: 'YYYY-MM-DD', daerah: [{ nama, harga: [4 angka] }] }  (Admin / Owner)
const updateHarga = async (req, res) => {
  if (!logPerms(req.user).canHarga) return deny(res, 'Daftar harga hanya bisa diubah oleh Admin / Owner.');
  const berlaku = String(req.body?.berlaku || '').trim();
  if (!validDate(berlaku)) return res.status(400).json({ message: 'Tanggal berlaku tidak valid.' });
  const list = Array.isArray(req.body?.daerah) ? req.body.daerah : [];
  if (!list.length || list.length > 30) return res.status(400).json({ message: 'Isi 1 sampai 30 daerah.' });
  const daerah = [];
  const seen = new Set();
  for (const d of list) {
    const nama = String(d?.nama || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 40);
    if (!nama) return res.status(400).json({ message: 'Nama daerah tidak boleh kosong.' });
    if (seen.has(nama)) return res.status(400).json({ message: `Daerah "${nama}" dobel.` });
    seen.add(nama);
    const harga = HARGA_KOLOM.map((_, i) => Math.round(Number(String(d?.harga?.[i] ?? '').replace(/[^\d]/g, '')) || 0));
    if (harga.some((x) => x > 100000000)) return res.status(400).json({ message: `Harga ${nama} terlalu besar.` });
    daerah.push({ nama, harga });
  }
  try {
    const nilai = { berlaku, daerah };
    await pool.query("INSERT INTO log_setting (kunci, nilai) VALUES ('harga_log', $1) ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai", [JSON.stringify(nilai)]);
    await logAktivitasSafe(req.user, { jenis: 'log', aksi: 'edit', tanggal: berlaku, ref: 'Daftar harga log', keterangan: `${daerah.length} daerah` });
    return res.json({ message: 'Daftar harga log diperbarui.', harga: { ...nilai, kolom: HARGA_KOLOM } });
  } catch (e) {
    console.error('log harga error:', e);
    return res.status(500).json({ message: 'Gagal menyimpan daftar harga.' });
  }
};

function rangeOf(req, res) {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  if (!validDate(from) || !validDate(to)) { res.status(400).json({ message: 'Tanggal dari / sampai tidak valid.' }); return null; }
  if (from > to) { res.status(400).json({ message: 'Tanggal dari tidak boleh setelah tanggal sampai.' }); return null; }
  if ((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000 > 800) {
    res.status(400).json({ message: 'Rentang maksimal sekitar 2 tahun.' }); return null;
  }
  return { from, to };
}

// GET /api/log/laporan?from=&to=
const getLaporan = async (req, res) => {
  if (!logPerms(req.user).laporan) return deny(res);
  const rg = rangeOf(req, res);
  if (!rg) return undefined;
  try {
    const today = todayYmd();
    const [lap, aging] = await Promise.all([ledger(pool, rg.from, rg.to), agingStok(pool, rg.to < today ? rg.to : today)]);
    const { rows: _detail, ...agingSummary } = aging; // detail per No Induk hanya di Excel
    return res.json({ ...lap, aging: agingSummary });
  } catch (e) {
    console.error('log laporan error:', e);
    return res.status(500).json({ message: 'Gagal memuat laporan.' });
  }
};

// GET /api/log/export?from=&to= — satu sheet per bulan, susunan sama dengan Excel SSM Stok Log
const exportLaporan = async (req, res) => {
  if (!logPerms(req.user).laporan) return deny(res);
  const rg = rangeOf(req, res);
  if (!rg) return undefined;
  try {
    const buffer = await buildStokLogXlsx(pool, rg.from, rg.to);
    const name = rg.from === rg.to ? rg.from : `${rg.from}_${rg.to}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Laporan-Stok-Log-${name}.xlsx"`);
    return res.send(buffer);
  } catch (e) {
    console.error('log export error:', e);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

// GET /api/log/alamat — daftar alamat pemasok (urut abjad) + berapa kali dipakai
const listAlamat = async (req, res) => {
  if (!logPerms(req.user).canView) return deny(res);
  try {
    const r = await pool.query(
      `SELECT a.id, a.nama, COALESCE(u.n, 0)::int AS dipakai
         FROM log_alamat a
         LEFT JOIN (SELECT upper(alamat) AS k, COUNT(*) AS n FROM log_masuk WHERE alamat IS NOT NULL GROUP BY 1) u ON u.k = upper(a.nama)
        ORDER BY a.nama`
    );
    return res.json({ rows: r.rows });
  } catch (e) {
    console.error('log alamat list error:', e);
    return res.status(500).json({ message: 'Gagal memuat daftar alamat.' });
  }
};

// POST /api/log/alamat { nama } — tambah alamat baru ke daftar
const addAlamat = async (req, res) => {
  const perms = logPerms(req.user);
  if (!perms.canCreate && !perms.canEdit) return deny(res);
  const nama = normAlamat(req.body?.nama);
  if (nama.length < 3) return res.status(400).json({ message: 'Nama alamat minimal 3 huruf.' });
  if (nama.length > 80) return res.status(400).json({ message: 'Nama alamat maksimal 80 huruf.' });
  if (!/[A-Z]/.test(nama)) return res.status(400).json({ message: 'Nama alamat harus berisi huruf.' });
  try {
    // "BANJAR NEGARA" dianggap sama dengan "BANJARNEGARA"
    const dup = await pool.query("SELECT nama FROM log_alamat WHERE replace(upper(nama), ' ', '') = $1 LIMIT 1", [nama.replace(/ /g, '')]);
    if (dup.rowCount) return res.status(409).json({ message: `Alamat "${dup.rows[0].nama}" sudah ada di daftar.`, nama: dup.rows[0].nama });
    const r = await pool.query('INSERT INTO log_alamat (nama, created_by_name) VALUES ($1, $2) RETURNING id, nama', [nama, nameOf(req.user)]);
    return res.status(201).json({ message: `Alamat ${nama} ditambahkan.`, row: { ...r.rows[0], dipakai: 0 } });
  } catch (e) {
    console.error('log alamat add error:', e);
    return res.status(500).json({ message: 'Gagal menambah alamat.' });
  }
};

// GET /api/log/jenis — daftar jenis kayu (urut abjad) + berapa kali dipakai
const listJenis = async (req, res) => {
  if (!logPerms(req.user).canView) return deny(res);
  try {
    const r = await pool.query(
      `SELECT j.id, j.nama, COALESCE(u.n, 0)::int AS dipakai
         FROM log_jenis_kayu j
         LEFT JOIN (SELECT upper(jenis_kayu) AS k, COUNT(*) AS n FROM log_masuk WHERE jenis_kayu IS NOT NULL GROUP BY 1) u ON u.k = upper(j.nama)
        ORDER BY j.nama`
    );
    return res.json({ rows: r.rows });
  } catch (e) {
    console.error('log jenis list error:', e);
    return res.status(500).json({ message: 'Gagal memuat daftar jenis kayu.' });
  }
};

// POST /api/log/jenis { nama } — tambah jenis kayu baru ke daftar
const addJenis = async (req, res) => {
  const perms = logPerms(req.user);
  if (!perms.canCreate && !perms.canEdit) return deny(res);
  const nama = normJenis(req.body?.nama);
  if (nama.length < 3) return res.status(400).json({ message: 'Nama jenis kayu minimal 3 huruf.' });
  if (nama.length > 40) return res.status(400).json({ message: 'Nama jenis kayu maksimal 40 huruf.' });
  if (!/[a-z]/i.test(nama)) return res.status(400).json({ message: 'Nama jenis kayu harus berisi huruf.' });
  try {
    const dup = await pool.query("SELECT nama FROM log_jenis_kayu WHERE replace(upper(nama), ' ', '') = $1 LIMIT 1", [nama.toUpperCase().replace(/ /g, '')]);
    if (dup.rowCount) return res.status(409).json({ message: `Jenis kayu "${dup.rows[0].nama}" sudah ada di daftar.`, nama: dup.rows[0].nama });
    const r = await pool.query('INSERT INTO log_jenis_kayu (nama, created_by_name) VALUES ($1, $2) RETURNING id, nama', [nama, nameOf(req.user)]);
    return res.status(201).json({ message: `Jenis kayu ${nama} ditambahkan.`, row: { ...r.rows[0], dipakai: 0 } });
  } catch (e) {
    console.error('log jenis add error:', e);
    return res.status(500).json({ message: 'Gagal menambah jenis kayu.' });
  }
};

// GET /api/log/export-rekap?from=&to= — satu sheet per bulan, susunan sama dengan Excel SSM Rekap Volume
const exportRekap = async (req, res) => {
  if (!logPerms(req.user).laporan) return deny(res);
  const rg = rangeOf(req, res);
  if (!rg) return undefined;
  try {
    const raw = String(req.query.minUmur ?? '').trim();
    let minUmur = null;
    if (raw !== '') {
      minUmur = Number(raw);
      if (!Number.isInteger(minUmur) || minUmur < 0 || minUmur > 3650) return res.status(400).json({ message: 'Umur stok harus bilangan bulat 0 - 3650 hari.' });
    }
    const buffer = await buildRekapVolumeXlsx(pool, rg.from, rg.to, minUmur);
    const name = (rg.from === rg.to ? rg.from : `${rg.from}_${rg.to}`) + (minUmur !== null ? `_umur-lebih-${minUmur}-hari` : '');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Rekap-Volume-Log-${name}.xlsx"`);
    return res.send(buffer);
  } catch (e) {
    console.error('log export rekap error:', e);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = { listJenis, addJenis, updateHarga, listAlamat, addAlamat, exportRekap, getMeta, listHari, listMasuk, cekMasuk, createMasuk, updateMasuk: updateMasuk(true), updateMasukHari: updateMasuk(false), deleteMasuk, pindah, batal, updateSaldo, getLaporan, exportLaporan };
