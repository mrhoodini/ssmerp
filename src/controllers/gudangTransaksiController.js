const pool = require('../config/db');
const { transaksiPerms } = require('../config/roles');
const { createWorkbook } = require('../utils/xlsx');
const { getPeriodeAktif, applyBackdated, basisFor, monthStartOf, addMonth } = require('../utils/stokPeriode');
const { logAktivitas } = require('../utils/gudangAktivitas');

// ---------------------------------------------------------------------------
// Transaksi Masuk, Transaksi Keluar & Laporan Gudang
//
//  gudang_in      : input/edit/hapus Transaksi Masuk, TIDAK melihat harga
//  gudang_out     : input/edit/hapus Transaksi Keluar, TIDAK melihat Total Nilai Keluar (dulu "consumption")
//  gudang_finance : lihat semua; hanya boleh mengisi / mengedit harga transaksi masuk
//  owner          : seperti admin, kecuali menambah transaksi baru (halaman input)
//  admin          : semuanya
//  manager        : hanya melihat & export (termasuk harga / nilai), tidak bisa input / edit / hapus
//
// Harga transaksi masuk DIISI per transaksi (seperti sheet "Transaksi Masuk Harga"):
// isi harga satuan -> total = qty x harga; isi total -> harga satuan = total / qty.
// Total Nilai Keluar (consumption) & nilai stok tidak disimpan: selalu dihitung otomatis per bulan (lihat computeSummary).
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NUM = 1e12;
const MAX_BATCH = 300;

const forbidden = (res, message = 'Anda tidak memiliki izin untuk aksi ini.') => res.status(403).json({ message });
const text = (v, max) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/\s+/g, ' ');
  return s ? s.slice(0, max) : null;
};
function validDate(v) {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
// Angka: koma desimal Indonesia diterima. null bila tidak valid.
function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= MAX_NUM ? n : null;
}
const auditName = (u) => u.full_name || u.username;
const round6 = (n) => Math.round(n * 1e6) / 1e6;

// ---- Query dasar -----------------------------------------------------------
const MASUK_SQL = `
  SELECT t.id, to_char(t.tanggal, 'YYYY-MM-DD') AS tanggal, t.no_sj, t.kode_barang,
         b.nama_barang, b.satuan, b.kategori, t.qty::float8 AS qty,
         t.nama_supplier, t.nama_pic, t.catatan,
         t.harga_satuan::float8 AS harga_satuan,
         ROUND(t.qty * t.harga_satuan, 2)::float8 AS total_harga,
         t.created_by_name, t.created_at, t.updated_by_name, t.updated_at
  FROM transaksi_masuk t JOIN master_barang b ON b.kode_barang = t.kode_barang`;

const KELUAR_SQL = `
  SELECT t.id, to_char(t.tanggal, 'YYYY-MM-DD') AS tanggal, t.no_pb, t.kode_barang,
         b.nama_barang, b.satuan, COALESCE(k.detail, b.kategori) AS kategori, t.qty::float8 AS qty,
         t.departemen, t.area, t.shift,
         t.created_by_name, t.created_at, t.updated_by_name, t.updated_at
  FROM transaksi_keluar t
  JOIN master_barang b ON b.kode_barang = t.kode_barang
  LEFT JOIN master_barang_kode k ON k.kode = LEFT(t.kode_barang, 3)`;

function rangeWhere(from, to, params) {
  const w = [];
  if (from) { params.push(from); w.push(`t.tanggal >= $${params.length}`); }
  if (to) { params.push(to); w.push(`t.tanggal <= $${params.length}`); }
  return w.length ? ` WHERE ${w.join(' AND ')}` : '';
}

function readRange(req, res) {
  const from = req.query.from ? String(req.query.from) : '';
  const to = req.query.to ? String(req.query.to) : '';
  if ((from && !validDate(from)) || (to && !validDate(to))) {
    res.status(400).json({ message: 'Tanggal harus berformat YYYY-MM-DD.' });
    return null;
  }
  return from <= to || !from || !to ? { from, to } : { from: to, to: from };
}

// ---- Summary stok (sheet "Dashboard Summary" = jumlah, "Dashboard Stok" = jumlah + nilai) -------------
// Stok awal pada tanggal `from` = stok awal bulan acuan (arsip bulanan / qty awal master bulan aktif)
//   + masuk - keluar dari tanggal 1 bulan acuan sampai sehari sebelum `from`.
// Nilai mengikuti rumus Excel:
//   nilai stok awal   = stok awal x harga Master Gudang (harga saat bulan itu dibuka)
//   total nilai masuk = jumlah (qty x harga satuan) transaksi masuk pada periode
//   harga rata-rata   = (nilai stok awal + nilai masuk) / (stok awal + qty masuk)
//   nilai keluar / nilai stok akhir = qty x harga rata-rata
async function computeSummary(from, to) {
  const lo = from || '1900-01-01';
  const hi = to || '9999-12-31';
  const basis = await basisFor(lo);
  const basisJoin = basis.isAktif
    ? ''
    : 'LEFT JOIN stok_awal_periode s ON s.kode_barang = b.kode_barang AND s.periode = $3::date';
  const basisQty = basis.isAktif ? 'b.qty_awal' : 'COALESCE(s.qty, 0)';
  const basisHarga = basis.isAktif ? 'b.harga_barang' : 'COALESCE(s.harga, b.harga_barang)';
  const r = await pool.query(
    `SELECT b.kode_barang, b.nama_barang, b.satuan, b.kategori, b.minimum_stok::float8 AS minimum_stok,
            (${basisQty} + COALESCE(m.pre, 0) - COALESCE(k.pre, 0) - COALESCE(m.post, 0) + COALESCE(k.post, 0))::float8 AS stok_awal,
            ${basisHarga}::float8 AS harga_awal,
            COALESCE(m.inq, 0)::float8 AS total_masuk, COALESCE(m.inv, 0)::float8 AS nilai_masuk,
            COALESCE(k.inq, 0)::float8 AS total_keluar
     FROM master_barang b
     ${basisJoin}
     LEFT JOIN (
       SELECT kode_barang,
              SUM(qty) FILTER (WHERE tanggal >= $3::date AND tanggal < $1::date) AS pre,
              SUM(qty) FILTER (WHERE tanggal >= $1::date AND tanggal < $3::date) AS post,
              SUM(qty) FILTER (WHERE tanggal BETWEEN $1::date AND $2::date) AS inq,
              SUM(qty * harga_satuan) FILTER (WHERE tanggal BETWEEN $1::date AND $2::date) AS inv
       FROM transaksi_masuk GROUP BY kode_barang
     ) m ON m.kode_barang = b.kode_barang
     LEFT JOIN (
       SELECT kode_barang,
              SUM(qty) FILTER (WHERE tanggal >= $3::date AND tanggal < $1::date) AS pre,
              SUM(qty) FILTER (WHERE tanggal >= $1::date AND tanggal < $3::date) AS post,
              SUM(qty) FILTER (WHERE tanggal BETWEEN $1::date AND $2::date) AS inq
       FROM transaksi_keluar GROUP BY kode_barang
     ) k ON k.kode_barang = b.kode_barang
     ORDER BY b.kode_barang`,
    [lo, hi, basis.date]
  );
  return r.rows.map((x) => {
    const stokAkhir = x.stok_awal + x.total_masuk - x.total_keluar;
    const nilaiAwal = x.stok_awal * x.harga_awal;
    const den = x.stok_awal + x.total_masuk;
    const rata = den > 0 ? (nilaiAwal + x.nilai_masuk) / den : 0;
    return {
      kode_barang: x.kode_barang, nama_barang: x.nama_barang, satuan: x.satuan, kategori: x.kategori,
      stok_awal: x.stok_awal, total_masuk: x.total_masuk, total_keluar: x.total_keluar, stok_akhir: stokAkhir,
      minimum_stok: x.minimum_stok, status: stokAkhir < x.minimum_stok ? 'Restock' : 'Aman',
      nilai_stok_awal: nilaiAwal, nilai_masuk: x.nilai_masuk, harga_rata: rata,
      nilai_keluar: x.total_keluar * rata, nilai_stok_akhir: stokAkhir * rata,
    };
  });
}

const NILAI_KEYS = ['nilai_stok_awal', 'nilai_masuk', 'harga_rata', 'nilai_keluar', 'nilai_stok_akhir'];
async function fetchSummary(user, from, to) {
  const p = transaksiPerms(user);
  const rows = await computeSummary(from, to);
  if (!p.summary.viewNilai) rows.forEach((o) => NILAI_KEYS.forEach((k) => delete o[k]));
  return { rows, permissions: p };
}

// Total Nilai Keluar (consumption) transaksi keluar = qty x harga rata-rata barang itu pada BULAN transaksinya
async function addConsumption(rows) {
  const months = [...new Set(rows.map((r) => monthStartOf(r.tanggal)))];
  const rataByMonth = new Map();
  for (const m of months) {
    const last = new Date(`${addMonth(m)}T00:00:00Z`);
    last.setUTCDate(0);
    const sum = await computeSummary(m, last.toISOString().slice(0, 10));
    rataByMonth.set(m, new Map(sum.map((s) => [s.kode_barang, s.harga_rata])));
  }
  rows.forEach((r) => {
    const rata = rataByMonth.get(monthStartOf(r.tanggal))?.get(r.kode_barang) || 0;
    r.harga_rata = rata;
    r.consumption = r.qty * rata;
  });
}

const shapeMasuk = (r, p) => {
  const o = { ...r };
  if (!p.masuk.viewHarga) { delete o.harga_satuan; delete o.total_harga; }
  return o;
};

async function fetchLaporan(user, type, from, to) {
  const p = transaksiPerms(user);
  const out = { permissions: p, masuk: [], keluar: [], periode_aktif: await getPeriodeAktif() };
  if ((type === 'gabungan' || type === 'masuk') && p.masuk.canView) {
    const params = [];
    const r = await pool.query(`${MASUK_SQL}${rangeWhere(from, to, params)} ORDER BY t.tanggal, t.id`, params);
    out.masuk = r.rows.map((x) => shapeMasuk(x, p));
  }
  if ((type === 'gabungan' || type === 'keluar') && p.keluar.canView) {
    const params = [];
    const r = await pool.query(`${KELUAR_SQL}${rangeWhere(from, to, params)} ORDER BY t.tanggal, t.id`, params);
    out.keluar = r.rows;
    if (p.keluar.viewConsumption && out.keluar.length) await addConsumption(out.keluar);
  }
  return out;
}

const getSummary = async (req, res) => {
  const range = readRange(req, res);
  if (!range) return undefined;
  if (!transaksiPerms(req.user).summary.canView) return forbidden(res);
  try {
    return res.json(await fetchSummary(req.user, range.from, range.to));
  } catch (err) {
    console.error('getSummary error:', err);
    return res.status(500).json({ message: 'Gagal memuat summary gudang.' });
  }
};

const getLaporan = async (req, res) => {
  const type = ['gabungan', 'masuk', 'keluar'].includes(req.query.type) ? req.query.type : 'gabungan';
  const range = readRange(req, res);
  if (!range) return undefined;
  const p = transaksiPerms(req.user);
  if (!p.masuk.canView && !p.keluar.canView && !p.summary.canView) return forbidden(res);
  try {
    return res.json(await fetchLaporan(req.user, type, range.from, range.to));
  } catch (err) {
    console.error('getLaporan gudang error:', err);
    return res.status(500).json({ message: 'Gagal memuat laporan gudang.' });
  }
};

// ---- Stok per tanggal (untuk isian transaksi: "Stok: 120" & peringatan stok tidak cukup) ------------
// Stok akhir setiap barang pada akhir `tanggal` (sudah termasuk transaksi yang tersimpan di tanggal itu).
const getStok = async (req, res) => {
  if (!transaksiPerms(req.user).summary.canView) return forbidden(res);
  const tanggal = String(req.query.tanggal || '');
  if (!validDate(tanggal)) return res.status(400).json({ message: 'Tanggal harus berformat YYYY-MM-DD.' });
  try {
    const rows = await computeSummary(tanggal, tanggal);
    const stok = {};
    rows.forEach((r) => { stok[r.kode_barang] = Math.round(r.stok_akhir * 1e4) / 1e4; });
    return res.json({ tanggal, stok });
  } catch (err) {
    console.error('getStok error:', err);
    return res.status(500).json({ message: 'Gagal memuat stok.' });
  }
};

// ---- Cek nomor dokumen ganda (No SJ / No PB yang sudah pernah diinput) ----------------------------------
const cekDokumen = async (req, res) => {
  const kind = req.query.kind === 'keluar' ? 'keluar' : 'masuk';
  if (!transaksiPerms(req.user)[kind].canView) return forbidden(res);
  const no = text(req.query.no, 60);
  if (!no) return res.json({ no: '', matches: [] });
  const col = kind === 'masuk' ? 'no_sj' : 'no_pb';
  try {
    const r = await pool.query(
      `SELECT to_char(tanggal, 'YYYY-MM-DD') AS tanggal, COUNT(*)::int AS jumlah,
              MIN(created_by_name) AS oleh, MAX(created_at) AS waktu
         FROM ${tableOf(kind)}
        WHERE LOWER(TRIM(${col})) = LOWER($1)
        GROUP BY tanggal
        ORDER BY tanggal DESC
        LIMIT 10`,
      [no]
    );
    return res.json({ no, matches: r.rows });
  } catch (err) {
    console.error('cekDokumen error:', err);
    return res.status(500).json({ message: 'Gagal memeriksa nomor dokumen.' });
  }
};

// ---- Kartu Stok satu barang: semua masuk & keluar berurutan + saldo berjalan ----------------------------
async function fetchKartuStok(user, kode, from, to) {
  const p = transaksiPerms(user);
  const item = await pool.query(
    `SELECT b.kode_barang, b.nama_barang, b.satuan, b.kategori, b.minimum_stok::float8 AS minimum_stok, k.detail
       FROM master_barang b LEFT JOIN master_barang_kode k ON k.kode = LEFT(b.kode_barang, 3)
      WHERE b.kode_barang = $1`,
    [kode]
  );
  if (!item.rows[0]) return null;
  const sum = (await computeSummary(from, to)).find((x) => x.kode_barang === kode);

  const pm = [kode];
  const masuk = await pool.query(`${MASUK_SQL} WHERE t.kode_barang = $1 AND ${rangeWhere(from, to, pm).replace(' WHERE ', '')}`, pm);
  const pk = [kode];
  const keluar = await pool.query(`${KELUAR_SQL} WHERE t.kode_barang = $1 AND ${rangeWhere(from, to, pk).replace(' WHERE ', '')}`, pk);
  if (p.keluar.viewConsumption && keluar.rows.length) await addConsumption(keluar.rows);

  const rows = [
    ...masuk.rows.map((r) => ({
      id: r.id, tanggal: r.tanggal, jenis: 'masuk', dokumen: r.no_sj || '', keterangan: [r.nama_supplier, r.catatan].filter(Boolean).join(' · '),
      masuk: r.qty, keluar: 0, oleh: r.created_by_name || '',
      ...(p.masuk.viewHarga ? { harga_satuan: r.harga_satuan, total_harga: r.total_harga } : {}),
    })),
    ...keluar.rows.map((r) => ({
      id: r.id, tanggal: r.tanggal, jenis: 'keluar', dokumen: r.no_pb || '',
      keterangan: [r.departemen, r.area, r.shift ? `Shift ${r.shift}` : ''].filter(Boolean).join(' · '),
      masuk: 0, keluar: r.qty, oleh: r.created_by_name || '',
      ...(p.keluar.viewConsumption ? { nilai_keluar: r.consumption } : {}),
    })),
  ].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || (a.jenis === b.jenis ? a.id - b.id : a.jenis === 'masuk' ? -1 : 1));

  // Saldo berjalan mulai dari stok awal periode (barang masuk dihitung lebih dulu dalam satu hari)
  let saldo = sum ? sum.stok_awal : 0;
  rows.forEach((r) => { saldo += r.masuk - r.keluar; r.saldo = Math.round(saldo * 1e4) / 1e4; });

  return {
    item: item.rows[0],
    from, to,
    stok_awal: sum ? sum.stok_awal : 0,
    total_masuk: sum ? sum.total_masuk : 0,
    total_keluar: sum ? sum.total_keluar : 0,
    stok_akhir: sum ? sum.stok_akhir : 0,
    status: sum ? sum.status : 'Aman',
    ...(p.summary.viewNilai && sum ? { harga_rata: sum.harga_rata, nilai_stok_akhir: sum.nilai_stok_akhir } : {}),
    rows,
    permissions: { viewHarga: p.masuk.viewHarga, viewNilai: p.keluar.viewConsumption },
  };
}

function readKartuParams(req, res) {
  if (!transaksiPerms(req.user).summary.canView) { forbidden(res); return null; }
  const kode = text(req.query.kode, 20)?.toUpperCase();
  if (!kode) { res.status(400).json({ message: 'Kode barang wajib diisi.' }); return null; }
  const range = readRange(req, res);
  if (!range) return null;
  if (!range.from || !range.to) { res.status(400).json({ message: 'Rentang tanggal (from & to) wajib diisi.' }); return null; }
  return { kode, ...range };
}

const getKartuStok = async (req, res) => {
  const q = readKartuParams(req, res);
  if (!q) return undefined;
  try {
    const data = await fetchKartuStok(req.user, q.kode, q.from, q.to);
    if (!data) return res.status(404).json({ message: `Kode barang ${q.kode} tidak ada di Master Gudang.` });
    return res.json(data);
  } catch (err) {
    console.error('getKartuStok error:', err);
    return res.status(500).json({ message: 'Gagal memuat kartu stok.' });
  }
};

const exportKartuStok = async (req, res) => {
  const q = readKartuParams(req, res);
  if (!q) return undefined;
  try {
    const d = await fetchKartuStok(req.user, q.kode, q.from, q.to);
    if (!d) return res.status(404).json({ message: `Kode barang ${q.kode} tidak ada di Master Gudang.` });
    const wb = createWorkbook();
    const sh = wb.addSheet(`Kartu Stok ${d.item.kode_barang}`);
    const head = { bold: true, fill: 'DDEBDD', border: true, h: 'center', wrap: true };
    const cell = { border: true };
    const bold = { bold: true, border: true };
    const qtyFmt = (v) => ({ border: true, numFmt: Number.isInteger(v) ? '#,##0' : '#,##0.####' });
    const money = { border: true, numFmt: '"Rp"#,##0' };
    const center = { border: true, h: 'center' };

    sh.set(0, 0, 'KARTU STOK', { bold: true, size: 14 });
    sh.set(1, 0, `${d.item.kode_barang} — ${d.item.nama_barang}`, { bold: true });
    sh.set(2, 0, `Satuan: ${d.item.satuan || '-'}   ·   Kategori: ${d.item.detail || d.item.kategori || '-'}   ·   Minimum stok: ${d.item.minimum_stok}`);
    sh.set(3, 0, `Periode: ${d.from} s/d ${d.to}`);

    const cols = [
      { h: 'Tanggal', w: 12, v: (r) => r.tanggal, s: () => center },
      { h: 'Jenis', w: 9, v: (r) => (r.jenis === 'masuk' ? 'Masuk' : 'Keluar'), s: () => center },
      { h: 'No SJ / No PB', w: 15, v: (r) => r.dokumen },
      { h: 'Keterangan', w: 38, v: (r) => r.keterangan },
      { h: 'Masuk', w: 11, v: (r) => r.masuk || '', s: (v) => qtyFmt(v) },
      { h: 'Keluar', w: 11, v: (r) => r.keluar || '', s: (v) => qtyFmt(v) },
      { h: 'Stok', w: 12, v: (r) => r.saldo, s: (v) => ({ ...qtyFmt(v), bold: true }) },
    ];
    if (d.permissions.viewHarga) {
      cols.push({ h: 'Harga Satuan', w: 14, v: (r) => (r.jenis === 'masuk' ? r.harga_satuan ?? '' : ''), s: () => money });
      cols.push({ h: 'Total Harga', w: 15, v: (r) => (r.jenis === 'masuk' ? r.total_harga ?? '' : ''), s: () => money });
    }
    if (d.permissions.viewNilai) cols.push({ h: 'Total Nilai Keluar', w: 16, v: (r) => (r.jenis === 'keluar' ? r.nilai_keluar ?? 0 : ''), s: () => money });
    cols.push({ h: 'Diinput oleh', w: 18, v: (r) => r.oleh });

    const top = 5;
    cols.forEach((c, i) => { sh.set(top, i, c.h, head); sh.width(i, c.w); });
    sh.set(top + 1, 0, d.from, center);
    sh.set(top + 1, 3, 'Stok awal', bold);
    sh.set(top + 1, 6, d.stok_awal, { ...qtyFmt(d.stok_awal), bold: true });
    d.rows.forEach((r, ri) => cols.forEach((c, i) => {
      const v = c.v(r);
      sh.set(top + 2 + ri, i, v, c.s ? c.s(v) : cell);
    }));
    const end = top + 2 + d.rows.length;
    sh.set(end, 3, 'Total / Stok akhir', bold);
    sh.set(end, 4, d.total_masuk, { ...qtyFmt(d.total_masuk), bold: true });
    sh.set(end, 5, d.total_keluar, { ...qtyFmt(d.total_keluar), bold: true });
    sh.set(end, 6, d.stok_akhir, { ...qtyFmt(d.stok_akhir), bold: true });
    sh.height(top, 30);
    sh.freezeAt(top + 1, 0);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Kartu-Stok_${d.item.kode_barang}_${d.from}_sd_${d.to}.xlsx"`);
    return res.send(wb.toBuffer());
  } catch (err) {
    console.error('exportKartuStok error:', err);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

// Daftar barang untuk isian transaksi (TANPA harga) + pilihan departemen/area/supplier dari data yang ada
const getLookup = async (req, res) => {
  if (!transaksiPerms(req.user).canLookup) return forbidden(res);
  try {
    const [items, dept, area, sup, pic] = await Promise.all([
      pool.query('SELECT kode_barang, nama_barang, satuan, kategori FROM master_barang ORDER BY kode_barang'),
      pool.query("SELECT DISTINCT departemen v FROM transaksi_keluar WHERE departemen IS NOT NULL ORDER BY 1"),
      pool.query("SELECT DISTINCT area v FROM transaksi_keluar WHERE area IS NOT NULL ORDER BY 1"),
      pool.query("SELECT DISTINCT nama_supplier v FROM transaksi_masuk WHERE nama_supplier IS NOT NULL ORDER BY 1"),
      pool.query("SELECT DISTINCT nama_pic v FROM transaksi_masuk WHERE nama_pic IS NOT NULL ORDER BY 1"),
    ]);
    return res.json({
      items: items.rows,
      departemen: dept.rows.map((r) => r.v),
      area: area.rows.map((r) => r.v),
      supplier: sup.rows.map((r) => r.v),
      pic: pic.rows.map((r) => r.v),
    });
  } catch (err) {
    console.error('getLookup error:', err);
    return res.status(500).json({ message: 'Gagal memuat daftar barang.' });
  }
};

// ---- Validasi baris --------------------------------------------------------
async function knownCodes(kodes) {
  const r = await pool.query('SELECT kode_barang FROM master_barang WHERE kode_barang = ANY($1)', [kodes]);
  return new Set(r.rows.map((x) => x.kode_barang));
}

// Baca satu baris dari body. creating = semua kolom wajib lengkap.
function readRow(kind, b, creating) {
  const d = {};
  const miss = (m) => ({ error: m });
  if ('tanggal' in b || creating) {
    if (!validDate(b.tanggal)) return miss('Tanggal tidak valid.');
    d.tanggal = b.tanggal;
  }
  if ('kode_barang' in b || creating) {
    const k = text(b.kode_barang, 20)?.toUpperCase();
    if (!k) return miss('Kode barang wajib diisi.');
    d.kode_barang = k;
  }
  if ('qty' in b || creating) {
    const q = num(b.qty);
    if (q === null || q <= 0) return miss('Qty harus lebih dari 0.');
    d.qty = q;
  }
  if (kind === 'masuk') {
    if ('no_sj' in b) d.no_sj = text(b.no_sj, 60);
    if ('nama_supplier' in b) d.nama_supplier = text(b.nama_supplier, 120);
    if ('nama_pic' in b) d.nama_pic = text(b.nama_pic, 80);
    if ('catatan' in b) d.catatan = text(b.catatan, 500);
  } else {
    if ('no_pb' in b) d.no_pb = text(b.no_pb, 60);
    if ('departemen' in b) d.departemen = text(b.departemen, 60);
    if ('area' in b) d.area = text(b.area, 80);
    if ('shift' in b) {
      const s = text(b.shift, 10)?.toUpperCase() || null;
      if (s && !['A', 'B', 'NS'].includes(s)) return miss('Shift harus A, B, atau NS.');
      d.shift = s;
    }
  }
  return { data: d };
}

// Harga dari body: harga_satuan langsung, atau total_harga / qty. undefined = tidak diubah, null = dikosongkan.
function readHarga(b, qty) {
  const hasH = 'harga_satuan' in b;
  const hasT = 'total_harga' in b;
  if (!hasH && !hasT) return { harga: undefined };
  if (hasT && b.total_harga !== '' && b.total_harga !== null && b.total_harga !== undefined) {
    const t = num(b.total_harga);
    if (t === null) return { error: 'Total harga harus berupa angka 0 atau lebih.' };
    if (!(qty > 0)) return { error: 'Isi qty dulu sebelum mengisi total harga.' };
    return { harga: round6(t / qty) };
  }
  if (hasH && b.harga_satuan !== '' && b.harga_satuan !== null && b.harga_satuan !== undefined) {
    const h = num(b.harga_satuan);
    if (h === null) return { error: 'Harga satuan harus berupa angka 0 atau lebih.' };
    return { harga: round6(h) };
  }
  return { harga: null };
}
const hasHargaKey = (b) => 'harga_satuan' in b || 'total_harga' in b;
const sign = (kind) => (kind === 'masuk' ? 1 : -1);
const tableOf = (kind) => (kind === 'masuk' ? 'transaksi_masuk' : 'transaksi_keluar');

async function withClient(fn) {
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

// ---- Tambah (banyak baris sekaligus) -----------------------------------------
const createBatch = (kind) => async (req, res) => {
  const p = transaksiPerms(req.user)[kind];
  if (!p.canCreate) return forbidden(res, 'Anda tidak memiliki izin menambah data ini.');
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) return res.status(400).json({ message: 'Belum ada baris untuk disimpan.' });
  if (rows.length > MAX_BATCH) return res.status(400).json({ message: `Maksimal ${MAX_BATCH} baris sekali simpan.` });

  const parsed = [];
  for (let i = 0; i < rows.length; i += 1) {
    const src = rows[i] || {};
    const r = readRow(kind, src, true);
    if (r.error) return res.status(400).json({ message: `Baris ${i + 1}: ${r.error}`, row: i });
    if (kind === 'masuk' && hasHargaKey(src)) {
      if (!p.editHarga) return forbidden(res, 'Anda tidak memiliki izin mengisi harga.');
      const h = readHarga(src, r.data.qty);
      if (h.error) return res.status(400).json({ message: `Baris ${i + 1}: ${h.error}`, row: i });
      r.data.harga_satuan = h.harga ?? null;
    }
    parsed.push(r.data);
  }
  try {
    const known = await knownCodes([...new Set(parsed.map((x) => x.kode_barang))]);
    const bad = parsed.findIndex((x) => !known.has(x.kode_barang));
    if (bad >= 0) {
      return res.status(400).json({ message: `Baris ${bad + 1}: kode barang ${parsed[bad].kode_barang} tidak ada di Master Gudang.`, row: bad });
    }
    await withClient(async (client) => {
      const aktif = await getPeriodeAktif(client);
      for (const d of parsed) {
        if (kind === 'masuk') {
          await client.query(
            `INSERT INTO transaksi_masuk (tanggal, no_sj, kode_barang, qty, nama_supplier, nama_pic, catatan, harga_satuan, created_by, created_by_name, updated_by, updated_by_name)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$9,$10)`,
            [d.tanggal, d.no_sj ?? null, d.kode_barang, d.qty, d.nama_supplier ?? null, d.nama_pic ?? null, d.catatan ?? null, d.harga_satuan ?? null, req.user.id, auditName(req.user)]
          );
        } else {
          await client.query(
            `INSERT INTO transaksi_keluar (tanggal, no_pb, kode_barang, qty, departemen, area, shift, created_by, created_by_name, updated_by, updated_by_name)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$9)`,
            [d.tanggal, d.no_pb ?? null, d.kode_barang, d.qty, d.departemen ?? null, d.area ?? null, d.shift ?? null, req.user.id, auditName(req.user)]
          );
        }
        await applyBackdated(client, aktif, d.kode_barang, d.tanggal, sign(kind) * d.qty);
      }
      // Lonceng aktivitas: satu catatan per dokumen (tanggal + No SJ / No PB)
      const docs = new Map();
      for (const d of parsed) {
        const ref = (kind === 'masuk' ? d.no_sj : d.no_pb) || null;
        const key = `${d.tanggal}|${ref || ''}`;
        const doc = docs.get(key) || { tanggal: d.tanggal, ref, jumlah: 0 };
        doc.jumlah += 1;
        docs.set(key, doc);
      }
      for (const doc of docs.values()) {
        await logAktivitas(client, req.user, { jenis: kind, aksi: 'input', tanggal: doc.tanggal, ref: doc.ref, jumlah: doc.jumlah });
      }
    });
    return res.status(201).json({ inserted: parsed.length });
  } catch (err) {
    console.error(`createBatch ${kind} error:`, err);
    return res.status(500).json({ message: 'Gagal menyimpan transaksi.' });
  }
};

// ---- Edit satu baris -------------------------------------------------------
const updateRow = (kind) => async (req, res) => {
  const perms = transaksiPerms(req.user)[kind];
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'ID tidak valid.' });
  const body = req.body || {};
  const wantsHarga = kind === 'masuk' && hasHargaKey(body);
  const dataBody = { ...body };
  delete dataBody.harga_satuan;
  delete dataBody.total_harga;

  if (kind === 'keluar' && hasHargaKey(body)) return res.status(400).json({ message: 'Transaksi keluar tidak memiliki harga.' });
  if (wantsHarga && !perms.editHarga) return forbidden(res, 'Anda tidak memiliki izin melihat atau mengedit harga.');
  if (Object.keys(dataBody).length && !perms.canEdit) {
    return forbidden(res, perms.editHarga ? 'Anda hanya boleh mengedit harga satuan / total harga.' : 'Anda tidak memiliki izin mengedit data ini.');
  }
  if (!Object.keys(dataBody).length && !wantsHarga) return res.status(400).json({ message: 'Tidak ada perubahan untuk disimpan.' });

  const parsed = readRow(kind, dataBody, false);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const d = parsed.data;
  try {
    if (d.kode_barang && !(await knownCodes([d.kode_barang])).has(d.kode_barang)) {
      return res.status(400).json({ message: `Kode barang ${d.kode_barang} tidak ada di Master Gudang.` });
    }
    const result = await withClient(async (client) => {
      const old = await client.query(
        `SELECT to_char(tanggal, 'YYYY-MM-DD') AS tanggal, kode_barang, qty::float8 AS qty FROM ${tableOf(kind)} WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (!old.rows[0]) return { notFound: true };
      const o = old.rows[0];
      if (wantsHarga) {
        const h = readHarga(body, d.qty ?? o.qty);
        if (h.error) return { error: h.error };
        d.harga_satuan = h.harga;
      }
      const entries = Object.entries(d);
      const sets = entries.map(([k], i) => `${k} = $${i + 1}`);
      const values = entries.map(([, v]) => v);
      values.push(req.user.id, auditName(req.user), id);
      const n = values.length;
      await client.query(
        `UPDATE ${tableOf(kind)} SET ${sets.join(', ')}, updated_at = NOW(), updated_by = $${n - 2}, updated_by_name = $${n - 1} WHERE id = $${n}`,
        values
      );
      // Tanggal / kode / qty berubah pada bulan yang sudah ditutup -> stok awal bulan berikutnya ikut disesuaikan
      const aktif = await getPeriodeAktif(client);
      const nu = { tanggal: d.tanggal ?? o.tanggal, kode_barang: d.kode_barang ?? o.kode_barang, qty: d.qty ?? o.qty };
      if (nu.tanggal !== o.tanggal || nu.kode_barang !== o.kode_barang || nu.qty !== o.qty) {
        await applyBackdated(client, aktif, o.kode_barang, o.tanggal, -sign(kind) * o.qty);
        await applyBackdated(client, aktif, nu.kode_barang, nu.tanggal, sign(kind) * nu.qty);
      }
      // Lonceng: hanya harga yang diisi (finance) = "mengisi harga"; selain itu = "mengubah"
      await logAktivitas(client, req.user, { jenis: kind, aksi: Object.keys(dataBody).length ? 'edit' : 'harga', tanggal: nu.tanggal });
      return {};
    });
    if (result.notFound) return res.status(404).json({ message: 'Data tidak ditemukan.' });
    if (result.error) return res.status(400).json({ message: result.error });
    const p = transaksiPerms(req.user);
    const row = await pool.query(`${kind === 'masuk' ? MASUK_SQL : KELUAR_SQL} WHERE t.id = $1`, [id]);
    return res.json({ row: kind === 'masuk' ? shapeMasuk(row.rows[0], p) : row.rows[0] });
  } catch (err) {
    console.error(`updateRow ${kind} error:`, err);
    return res.status(500).json({ message: 'Gagal menyimpan perubahan.' });
  }
};

// ---- Hapus satu baris / hapus semua di rentang tanggal ---------------------
async function deleteWhere(kind, where, params, user) {
  return withClient(async (client) => {
    const del = await client.query(
      `DELETE FROM ${tableOf(kind)} WHERE ${where} RETURNING to_char(tanggal, 'YYYY-MM-DD') AS tanggal, kode_barang, qty::float8 AS qty`,
      params
    );
    const aktif = await getPeriodeAktif(client);
    for (const r of del.rows) await applyBackdated(client, aktif, r.kode_barang, r.tanggal, -sign(kind) * r.qty);
    // Lonceng: satu catatan "menghapus" per tanggal
    const perTanggal = new Map();
    del.rows.forEach((r) => perTanggal.set(r.tanggal, (perTanggal.get(r.tanggal) || 0) + 1));
    for (const [tanggal, jumlah] of perTanggal) {
      await logAktivitas(client, user, { jenis: kind, aksi: 'hapus', tanggal, jumlah });
    }
    return del.rowCount;
  });
}

const deleteRow = (kind) => async (req, res) => {
  if (!transaksiPerms(req.user)[kind].canEdit) return forbidden(res, 'Anda tidak memiliki izin menghapus data ini.');
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'ID tidak valid.' });
  try {
    const n = await deleteWhere(kind, 'id = $1', [id], req.user);
    if (n === 0) return res.status(404).json({ message: 'Data tidak ditemukan.' });
    return res.json({ message: 'Data dihapus.' });
  } catch (err) {
    console.error(`deleteRow ${kind} error:`, err);
    return res.status(500).json({ message: 'Gagal menghapus data.' });
  }
};

const deleteRange = (kind) => async (req, res) => {
  if (!transaksiPerms(req.user)[kind].canEdit) return forbidden(res, 'Anda tidak memiliki izin menghapus data ini.');
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  // Wajib ada rentang tanggal: tidak ada "hapus seluruh tabel" yang tidak sengaja
  if (!validDate(from) || !validDate(to)) return res.status(400).json({ message: 'Rentang tanggal (from & to) wajib diisi.' });
  try {
    const n = await deleteWhere(kind, 'tanggal >= $1 AND tanggal <= $2', from <= to ? [from, to] : [to, from], req.user);
    return res.json({ deleted: n });
  } catch (err) {
    console.error(`deleteRange ${kind} error:`, err);
    return res.status(500).json({ message: 'Gagal menghapus data.' });
  }
};

// ---- Export Excel (mengikuti jenis & rentang tanggal laporan) ---------------
const exportLaporan = async (req, res) => {
  const type = ['gabungan', 'masuk', 'keluar', 'summary'].includes(req.query.type) ? req.query.type : 'gabungan';
  const range = readRange(req, res);
  if (!range) return undefined;
  const p = transaksiPerms(req.user);
  if (!p.masuk.canView && !p.keluar.canView && !p.summary.canView) return forbidden(res);
  try {
    const data = await fetchLaporan(req.user, type, range.from, range.to);
    const wb = createWorkbook();
    const head = { bold: true, fill: 'DDEBDD', border: true, h: 'center', wrap: true };
    const cell = { border: true };
    // Qty: bilangan bulat tampil tanpa tanda titik di belakang ("239", bukan "239."); desimal tampil apa adanya
    const qty = { border: true, numFmt: '#,##0' };
    const qtyDec = { border: true, numFmt: '#,##0.####' };
    const money = { border: true, numFmt: '"Rp"#,##0' }; // sama dengan format Rp di Excel aslinya
    const date = { border: true, h: 'center' };
    let sheets = 0;

    const addSheet = (name, cols, rows) => {
      const sh = wb.addSheet(name);
      cols.forEach((c, i) => { sh.set(0, i, c.h, head); sh.width(i, c.w); });
      rows.forEach((r, ri) => cols.forEach((c, i) => {
        const v = c.v(r);
        sh.set(ri + 1, i, v, c.s === qty && !Number.isInteger(v) ? qtyDec : c.s || cell);
      }));
      sh.height(0, 30);
      sh.freezeAt(1, 0);
      sheets += 1;
    };

    const mCols = [
      { h: 'Tgl', w: 12, s: date, v: (r) => r.tanggal },
      { h: 'No SJ', w: 14, v: (r) => r.no_sj || '' },
      { h: 'Kode Barang', w: 13, v: (r) => r.kode_barang },
      { h: 'Nama Barang', w: 44, v: (r) => r.nama_barang },
      { h: 'Satuan / UoM', w: 11, v: (r) => r.satuan },
      { h: 'Qty', w: 11, s: qty, v: (r) => r.qty },
      { h: 'Nama Supplier', w: 32, v: (r) => r.nama_supplier || '' },
      { h: 'Nama PIC', w: 16, v: (r) => r.nama_pic || '' },
      { h: 'Catatan', w: 34, v: (r) => r.catatan || '' },
    ];
    // Role yang boleh melihat harga / nilai (finance, manager, admin, owner) cukup mendapat sheet versi
    // lengkapnya: Transaksi Masuk Harga, Transaksi Keluar Nilai, Stok Gudang. Role lain mendapat versi tanpa harga.
    {
      if ((type === 'gabungan' || type === 'masuk') && p.masuk.canView) {
        if (!p.masuk.viewHarga) addSheet('Transaksi Masuk', mCols, data.masuk);
        else {
          addSheet('Transaksi Masuk Harga', [
            { h: 'Tanggal Transaksi', w: 16, s: date, v: (r) => r.tanggal },
            { h: 'No SJ', w: 14, v: (r) => r.no_sj || '' },
            { h: 'Kode Barang', w: 13, v: (r) => r.kode_barang },
            { h: 'Nama Barang', w: 44, v: (r) => r.nama_barang },
            { h: 'UoM', w: 9, v: (r) => r.satuan },
            { h: 'Qty', w: 11, s: qty, v: (r) => r.qty },
            { h: 'Harga Satuan', w: 14, s: money, v: (r) => (r.harga_satuan ?? '') },
            { h: 'Total Harga', w: 16, s: money, v: (r) => (r.total_harga ?? '') },
            { h: 'Nama Supplier', w: 32, v: (r) => r.nama_supplier || '' },
          ], data.masuk);
        }
      }
    }
    if ((type === 'gabungan' || type === 'keluar') && p.keluar.canView) {
      const kCols = [
        { h: 'Tgl', w: 12, s: date, v: (r) => r.tanggal },
        { h: 'No PB', w: 11, v: (r) => r.no_pb || '' },
        { h: 'Kode Barang', w: 13, v: (r) => r.kode_barang },
        { h: 'Nama Barang', w: 44, v: (r) => r.nama_barang },
        { h: 'Qty', w: 11, s: qty, v: (r) => r.qty },
        { h: 'Departemen', w: 13, v: (r) => r.departemen || '' },
        { h: 'Area', w: 16, v: (r) => r.area || '' },
        { h: 'Shift', w: 7, s: date, v: (r) => r.shift || '' },
        { h: 'UoM', w: 9, v: (r) => r.satuan },
        { h: 'Kategori', w: 16, v: (r) => r.kategori || '' },
      ];
      if (!p.keluar.viewConsumption) addSheet('Transaksi Keluar', kCols, data.keluar);
      else {
        // "Consumption" di Excel aslinya -> sekarang bernama Total Nilai Keluar
        addSheet('Transaksi Keluar Nilai', [
          ...kCols.slice(0, 9),
          { h: 'Total Nilai Keluar', w: 18, s: money, v: (r) => r.consumption ?? 0 },
          kCols[9],
        ], data.keluar);
      }
    }
    if ((type === 'gabungan' || type === 'summary') && p.summary.canView) {
      const sum = await fetchSummary(req.user, range.from, range.to);
      const sumCols = [
        { h: 'Kode Barang', w: 13, v: (r) => r.kode_barang },
        { h: 'Nama Barang', w: 44, v: (r) => r.nama_barang },
        { h: 'Satuan / UoM', w: 11, v: (r) => r.satuan },
        { h: 'Stok Awal', w: 12, s: qty, v: (r) => r.stok_awal },
        { h: 'Total Penerimaan', w: 14, s: qty, v: (r) => r.total_masuk },
        { h: 'Total Pengeluaran', w: 14, s: qty, v: (r) => r.total_keluar },
        { h: 'Stok Akhir', w: 12, s: qty, v: (r) => r.stok_akhir },
        { h: 'Minimum Stok', w: 12, s: qty, v: (r) => r.minimum_stok },
        { h: 'Status Stok', w: 12, v: (r) => r.status },
      ];
      if (!p.summary.viewNilai) addSheet('Summary Gudang', sumCols, sum.rows);
      else {
        addSheet('Stok Gudang', [
          ...sumCols.slice(0, 9),
          { h: 'Nilai Stok Awal', w: 16, s: money, v: (r) => r.nilai_stok_awal },
          { h: 'Total Nilai Masuk', w: 16, s: money, v: (r) => r.nilai_masuk },
          { h: 'Harga Rata-Rata per Unit', w: 16, s: money, v: (r) => r.harga_rata },
          { h: 'Total Nilai Keluar', w: 16, s: money, v: (r) => r.nilai_keluar },
          { h: 'Nilai Stok Akhir', w: 16, s: money, v: (r) => r.nilai_stok_akhir },
          { h: 'Kategori', w: 16, v: (r) => r.kategori },
        ], sum.rows);
      }
    }
    if (sheets === 0) return res.status(400).json({ message: 'Tidak ada data untuk di-export.' });

    const tag = `${range.from || 'awal'}_sd_${range.to || 'akhir'}`;
    const label = type === 'masuk' ? 'Transaksi-Masuk' : type === 'keluar' ? 'Transaksi-Keluar' : type === 'summary' ? (p.summary.viewNilai ? 'Stok-Gudang' : 'Summary-Gudang') : 'Laporan-Gudang';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${label}_${tag}.xlsx"`);
    return res.send(wb.toBuffer());
  } catch (err) {
    console.error('exportLaporan gudang error:', err);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = {
  getLaporan, getLookup, exportLaporan, getSummary, getStok, cekDokumen, getKartuStok, exportKartuStok,
  createMasuk: createBatch('masuk'), updateMasuk: updateRow('masuk'), deleteMasuk: deleteRow('masuk'), deleteMasukRange: deleteRange('masuk'),
  createKeluar: createBatch('keluar'), updateKeluar: updateRow('keluar'), deleteKeluar: deleteRow('keluar'), deleteKeluarRange: deleteRange('keluar'),
};
