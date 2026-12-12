const pool = require('../config/db');
const { masterPerms } = require('../config/roles');
const { logAktivitasSafe } = require('../utils/gudangAktivitas');
const { createWorkbook } = require('../utils/xlsx');
const { getPeriodeAktif } = require('../utils/stokPeriode');

// ---------------------------------------------------------------------------
// Master Gudang (sheet "Master Barang"): daftar barang + tabel bantu Kode -> Detail
//
// Hak akses (lihat config/roles.js -> masterPerms):
//   master_gudang  : lihat & ubah semua KECUALI harga (kolom harga tidak dikirim ke browser sama sekali)
//   gudang_finance : lihat semua, hanya boleh ubah harga
//   admin, owner   : lihat & ubah semuanya
//   manager        : lihat semuanya (termasuk harga), tidak boleh mengubah apa pun
// ---------------------------------------------------------------------------

const KODE_BARANG_RE = /^[A-Z]{3}\d{1,6}$/;
const KODE_PREFIX_RE = /^[A-Z]{3}$/;
const MAX_NUM = 1e12;

const ITEM_SELECT = `
  SELECT m.kode_barang, m.nama_barang, m.satuan, m.qty_awal::float8 AS qty_awal, m.kategori,
         m.harga_barang::float8 AS harga_barang, m.minimum_stok::float8 AS minimum_stok,
         k.detail, m.updated_at, m.updated_by_name
  FROM master_barang m
  LEFT JOIN master_barang_kode k ON k.kode = LEFT(m.kode_barang, 3)`;

const forbidden = (res, message = 'Anda tidak memiliki izin untuk aksi ini.') =>
  res.status(403).json({ message });

// Hapus kolom harga bila user tidak berhak melihatnya
function shapeItem(row, perms) {
  const out = { ...row };
  if (!perms.canViewHarga) delete out.harga_barang;
  return out;
}

const cleanText = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

// Angka >= 0 (koma desimal Indonesia diterima). Mengembalikan null bila tidak valid.
function parseNumber(v, allowNegative = false) {
  if (v === '' || v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n) || (!allowNegative && n < 0) || Math.abs(n) > MAX_NUM) return null;
  return n;
}

const getMaster = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canView) return forbidden(res);
  try {
    const [items, kode] = await Promise.all([
      pool.query(`${ITEM_SELECT} ORDER BY m.kode_barang`),
      pool.query(
        `SELECT k.kode, k.detail, COUNT(m.kode_barang)::int AS jumlah_barang
         FROM master_barang_kode k
         LEFT JOIN master_barang m ON LEFT(m.kode_barang, 3) = k.kode
         GROUP BY k.kode, k.detail ORDER BY k.kode`
      ),
    ]);
    return res.json({
      items: items.rows.map((r) => shapeItem(r, perms)),
      kode: kode.rows,
      permissions: perms,
      // Qty Awal = stok awal bulan aktif; diperbarui otomatis tiap tanggal 1 dari stok akhir bulan lalu
      periode_aktif: await getPeriodeAktif(),
    });
  } catch (err) {
    console.error('getMaster error:', err);
    return res.status(500).json({ message: 'Gagal memuat Master Gudang.' });
  }
};

// Validasi & ambil field dari body sesuai hak akses. Mengembalikan { error } atau { data }.
function readItemBody(body, perms, { creating }) {
  const data = {};
  const touchesData = ['nama_barang', 'satuan', 'qty_awal', 'kategori', 'minimum_stok'].some((k) => k in body);

  if (touchesData && !perms.canEditData) {
    return { status: 403, error: 'Anda hanya boleh mengubah harga barang.' };
  }
  if ('harga_barang' in body && !perms.canEditHarga) {
    return { status: 403, error: 'Anda tidak memiliki izin untuk melihat atau mengubah harga barang.' };
  }

  if ('nama_barang' in body || creating) {
    const nama = cleanText(body.nama_barang);
    if (!nama) return { status: 400, error: 'Nama barang wajib diisi.' };
    if (nama.length > 200) return { status: 400, error: 'Nama barang maksimal 200 karakter.' };
    data.nama_barang = nama;
  }
  if ('satuan' in body || creating) {
    const satuan = cleanText(body.satuan).toUpperCase(); // satuan selalu HURUF BESAR (PCS, KG, METER)
    if (!satuan) return { status: 400, error: 'Satuan / UoM wajib diisi.' };
    if (satuan.length > 30) return { status: 400, error: 'Satuan maksimal 30 karakter.' };
    data.satuan = satuan;
  }
  if ('kategori' in body) {
    const kategori = cleanText(body.kategori);
    if (kategori.length > 60) return { status: 400, error: 'Kategori maksimal 60 karakter.' };
    data.kategori = kategori;
  }
  for (const [key, label] of [
    ['qty_awal', 'Qty awal'],
    ['minimum_stok', 'Minimum stok'],
    ['harga_barang', 'Harga barang'],
  ]) {
    if (key in body) {
      // Qty awal boleh minus: hasil tutup bulan otomatis bisa minus kalau pengeluaran tercatat > stok
      const n = parseNumber(body[key], key === 'qty_awal');
      if (n === null) return { status: 400, error: key === 'qty_awal' ? `${label} harus berupa angka.` : `${label} harus berupa angka 0 atau lebih.` };
      data[key] = n;
    }
  }
  return { data };
}

// Kategori hanya boleh salah satu "Detail" yang terdaftar di Kode & Detail
async function kategoriValid(kategori) {
  const r = await pool.query('SELECT 1 FROM master_barang_kode WHERE detail = $1 LIMIT 1', [kategori]);
  return r.rowCount > 0;
}
const KATEGORI_ERR = 'Kategori harus salah satu Detail yang terdaftar di Kode & Detail.';

const createItem = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData) return forbidden(res, 'Anda tidak memiliki izin menambah barang.');
  const body = req.body || {};
  const kodeBarang = cleanText(body.kode_barang).toUpperCase();
  if (!KODE_BARANG_RE.test(kodeBarang)) {
    return res.status(400).json({ message: 'Kode barang harus 3 huruf lalu angka, contoh: SPR931.' });
  }
  const parsed = readItemBody(body, perms, { creating: true });
  if (parsed.error) return res.status(parsed.status).json({ message: parsed.error });
  const d = parsed.data;

  try {
    const prefix = await pool.query('SELECT detail FROM master_barang_kode WHERE kode = $1', [kodeBarang.slice(0, 3)]);
    if (!prefix.rows[0]) {
      return res.status(400).json({
        message: `Kode awalan "${kodeBarang.slice(0, 3)}" belum terdaftar. Tambahkan dulu lewat tombol "Kode & Detail".`,
        field: 'kode_barang',
      });
    }
    const kategori = d.kategori || prefix.rows[0].detail;
    if (!(await kategoriValid(kategori))) return res.status(400).json({ message: KATEGORI_ERR, field: 'kategori' });
    await pool.query(
      `INSERT INTO master_barang
         (kode_barang, nama_barang, satuan, qty_awal, kategori, harga_barang, minimum_stok, created_by_name, updated_by, updated_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8)`,
      [
        kodeBarang, d.nama_barang, d.satuan, d.qty_awal ?? 0, kategori,
        perms.canEditHarga ? d.harga_barang ?? 0 : 0, d.minimum_stok ?? 0,
        req.user.full_name || req.user.username, req.user.id,
      ]
    );
    const row = await pool.query(`${ITEM_SELECT} WHERE m.kode_barang = $1`, [kodeBarang]);
    await logAktivitasSafe(req.user, { jenis: 'master', aksi: 'input', ref: kodeBarang, keterangan: d.nama_barang, mergeAnyRef: true });
    return res.status(201).json({ item: shapeItem(row.rows[0], perms) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: `Kode barang ${kodeBarang} sudah ada.`, field: 'kode_barang' });
    }
    console.error('createItem error:', err);
    return res.status(500).json({ message: 'Gagal menyimpan barang.' });
  }
};

const updateItem = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData && !perms.canEditHarga) return forbidden(res);
  const kodeBarang = String(req.params.kode || '').toUpperCase();
  const parsed = readItemBody(req.body || {}, perms, { creating: false });
  if (parsed.error) return res.status(parsed.status).json({ message: parsed.error });

  const entries = Object.entries(parsed.data);
  if (entries.length === 0) return res.status(400).json({ message: 'Tidak ada perubahan untuk disimpan.' });

  try {
    if ('kategori' in parsed.data && !(await kategoriValid(parsed.data.kategori))) {
      return res.status(400).json({ message: KATEGORI_ERR, field: 'kategori' });
    }
    const sets = entries.map(([k], i) => `${k} = $${i + 1}`);
    const values = entries.map(([, v]) => v);
    values.push(req.user.id, req.user.full_name || req.user.username, kodeBarang);
    const n = values.length;
    const upd = await pool.query(
      `UPDATE master_barang
       SET ${sets.join(', ')}, updated_at = NOW(), updated_by = $${n - 2}, updated_by_name = $${n - 1}
       WHERE kode_barang = $${n}`,
      values
    );
    if (upd.rowCount === 0) return res.status(404).json({ message: 'Barang tidak ditemukan.' });
    const row = await pool.query(`${ITEM_SELECT} WHERE m.kode_barang = $1`, [kodeBarang]);
    const onlyHarga = entries.every(([k]) => k === 'harga_barang');
    await logAktivitasSafe(req.user, {
      jenis: 'master', aksi: onlyHarga ? 'harga' : 'edit', ref: kodeBarang, keterangan: row.rows[0]?.nama_barang || null, mergeAnyRef: true,
    });
    return res.json({ item: shapeItem(row.rows[0], perms) });
  } catch (err) {
    console.error('updateItem error:', err);
    return res.status(500).json({ message: 'Gagal menyimpan perubahan.' });
  }
};

const deleteItem = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData) return forbidden(res, 'Anda tidak memiliki izin menghapus barang.');
  try {
    const del = await pool.query('DELETE FROM master_barang WHERE kode_barang = $1 RETURNING kode_barang, nama_barang', [String(req.params.kode || '').toUpperCase()]);
    if (del.rowCount === 0) return res.status(404).json({ message: 'Barang tidak ditemukan.' });
    await logAktivitasSafe(req.user, { jenis: 'master', aksi: 'hapus', ref: del.rows[0].kode_barang, keterangan: del.rows[0].nama_barang, mergeAnyRef: true });
    return res.json({ message: 'Barang dihapus.' });
  } catch (err) {
    if (err.code === '23503' || err.code === '23001') {
      return res.status(409).json({ message: 'Barang ini sudah dipakai di transaksi masuk / keluar, jadi tidak bisa dihapus.' });
    }
    console.error('deleteItem error:', err);
    return res.status(500).json({ message: 'Gagal menghapus barang.' });
  }
};

// ---- Tabel bantu Kode -> Detail ------------------------------------------------
const createKode = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData) return forbidden(res);
  const kode = cleanText(req.body?.kode).toUpperCase();
  const detail = cleanText(req.body?.detail);
  if (!KODE_PREFIX_RE.test(kode)) return res.status(400).json({ message: 'Kode harus tepat 3 huruf, contoh: SPR.' });
  if (!detail) return res.status(400).json({ message: 'Detail wajib diisi.' });
  if (detail.length > 60) return res.status(400).json({ message: 'Detail maksimal 60 karakter.' });
  try {
    await pool.query('INSERT INTO master_barang_kode (kode, detail) VALUES ($1, $2)', [kode, detail]);
    await logAktivitasSafe(req.user, { jenis: 'kode', aksi: 'input', ref: kode, keterangan: detail, mergeAnyRef: true });
    return res.status(201).json({ kode: { kode, detail, jumlah_barang: 0 } });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: `Kode ${kode} sudah ada.` });
    console.error('createKode error:', err);
    return res.status(500).json({ message: 'Gagal menyimpan kode.' });
  }
};

const updateKode = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData) return forbidden(res);
  const detail = cleanText(req.body?.detail);
  if (!detail) return res.status(400).json({ message: 'Detail wajib diisi.' });
  if (detail.length > 60) return res.status(400).json({ message: 'Detail maksimal 60 karakter.' });
  try {
    const kode = String(req.params.kode || '').toUpperCase();
    const upd = await pool.query('UPDATE master_barang_kode SET detail = $1 WHERE kode = $2', [detail, kode]);
    if (upd.rowCount === 0) return res.status(404).json({ message: 'Kode tidak ditemukan.' });
    await logAktivitasSafe(req.user, { jenis: 'kode', aksi: 'edit', ref: kode, keterangan: detail, mergeAnyRef: true });
    return res.json({ message: 'Detail diperbarui.' });
  } catch (err) {
    console.error('updateKode error:', err);
    return res.status(500).json({ message: 'Gagal menyimpan detail.' });
  }
};

const deleteKode = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canEditData) return forbidden(res);
  const kode = String(req.params.kode || '').toUpperCase();
  try {
    const used = await pool.query('SELECT COUNT(*)::int AS n FROM master_barang WHERE LEFT(kode_barang, 3) = $1', [kode]);
    if (used.rows[0].n > 0) {
      return res.status(409).json({ message: `Kode ${kode} masih dipakai ${used.rows[0].n} barang, tidak bisa dihapus.` });
    }
    const del = await pool.query('DELETE FROM master_barang_kode WHERE kode = $1 RETURNING detail', [kode]);
    if (del.rowCount === 0) return res.status(404).json({ message: 'Kode tidak ditemukan.' });
    await logAktivitasSafe(req.user, { jenis: 'kode', aksi: 'hapus', ref: kode, keterangan: del.rows[0].detail, mergeAnyRef: true });
    return res.json({ message: 'Kode dihapus.' });
  } catch (err) {
    console.error('deleteKode error:', err);
    return res.status(500).json({ message: 'Gagal menghapus kode.' });
  }
};

// ---- Export Excel: sama dengan sheet "Master Barang" (A-G) + Tabel Bantu (J-K, M-N) ----------
const exportMaster = async (req, res) => {
  const perms = masterPerms(req.user);
  if (!perms.canView) return forbidden(res);
  try {
    const [items, kode] = await Promise.all([
      pool.query(`${ITEM_SELECT} ORDER BY m.kode_barang`),
      pool.query('SELECT kode, detail FROM master_barang_kode ORDER BY kode'),
    ]);

    const wb = createWorkbook();
    const sh = wb.addSheet('Master Barang');
    const head = { bold: true, fill: 'DDEBDD', border: true, h: 'center' };
    const cell = { border: true };
    const num = { border: true, numFmt: '#,##0' };
    const numDec = { border: true, numFmt: '#,##0.####' };
    const money = { border: true, numFmt: '"Rp"#,##0' }; // sama dengan format "Rp"#,##0 di Excel aslinya

    // Kolom harga (F) hanya untuk role yang boleh melihat harga; selain itu kolom G tetap di tempatnya
    // supaya format sheet sama persis dengan Excel aslinya.
    const heads = ['Kode Barang', 'Nama Barang', 'Satuan / UoM', 'Qty Awal', 'Kategori', 'Harga Barang', 'Minimum Stok'];
    heads.forEach((h, c) => {
      if (c === 5 && !perms.canViewHarga) return;
      sh.set(0, c, h, head);
    });
    sh.set(0, 9, 'Tabel Bantu', head);
    sh.set(0, 10, 'Detail', head);
    sh.set(0, 12, 'Kode', head);
    sh.set(0, 13, 'Detail', head);

    items.rows.forEach((it, i) => {
      const r = i + 1;
      sh.set(r, 0, it.kode_barang, cell);
      sh.set(r, 1, it.nama_barang, cell);
      sh.set(r, 2, it.satuan, cell);
      sh.set(r, 3, it.qty_awal, Number.isInteger(it.qty_awal) ? num : numDec);
      sh.set(r, 4, it.kategori, cell);
      if (perms.canViewHarga) sh.set(r, 5, it.harga_barang, money);
      sh.set(r, 6, it.minimum_stok, Number.isInteger(it.minimum_stok) ? num : numDec);
      sh.set(r, 9, it.kode_barang.slice(0, 3), cell);
      sh.set(r, 10, it.detail || '', cell);
    });
    kode.rows.forEach((k, i) => {
      sh.set(i + 1, 12, k.kode, cell);
      sh.set(i + 1, 13, k.detail, cell);
    });
    [14, 46, 14, 11, 18, 15, 14, 3, 3, 12, 18, 3, 8, 18].forEach((w, c) => sh.width(c, w));
    sh.freezeAt(1, 0);

    const buffer = wb.toBuffer();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Master-Barang_${stamp}.xlsx"`);
    return res.send(buffer);
  } catch (err) {
    console.error('exportMaster error:', err);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = {
  getMaster, createItem, updateItem, deleteItem,
  createKode, updateKode, deleteKode, exportMaster,
};
