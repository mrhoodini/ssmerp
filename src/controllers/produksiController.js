const pool = require('../config/db');
const { buildBulanan, buildTahunan, buildDaftar } = require('../utils/rekapExport');
const { buildDetail } = require('../utils/detailExport');

function parseDec(val) {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(String(val).replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

function formatDateOnly(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Siapa yang melakukan aksi (diambil dari token yang sudah diverifikasi, BUKAN dari body request)
function actorOf(req) {
  return {
    id: req.user?.id ?? null,
    name: req.user?.full_name || req.user?.username || null,
  };
}

const AUDIT_COLS = 'created_by_name, updated_by_name, created_at';
const AUDIT_RETURN = 'created_by, created_by_name, updated_by, updated_by_name, created_at';

function auditOf(row) {
  return {
    createdBy: row.created_by_name || null,
    updatedBy: row.updated_by_name || null,
    createdAt: row.created_at || null,
  };
}

// recordId opsional: kalau ada -> UPDATE record itu (mode Edit), kalau tidak -> INSERT baru.
// Return: { id } | { error: 'message' } | { id: null }
function readRecordId(body) {
  if (body.recordId === undefined || body.recordId === null || body.recordId === '') {
    return { id: null };
  }
  const id = Number(body.recordId);
  if (!Number.isInteger(id) || id <= 0) return { error: 'ID record tidak valid.' };
  return { id };
}

// ---------------------------------------------------------------------------
// PRODUKSI
// ---------------------------------------------------------------------------
const createOrUpdateProduksi = async (req, res) => {
  try {
    const tanggal = String(req.body.tanggal || '').trim();
    const shift = String(req.body.shift || 'SHIFT A').trim();
    const catatan = req.body.catatan ? String(req.body.catatan).trim() : null;
    const calculated = req.body.calculated || {};

    if (!tanggal) {
      return res.status(400).json({ message: 'Tanggal produksi wajib diisi.' });
    }
    if (!['SHIFT A', 'SHIFT B'].includes(shift)) {
      return res.status(400).json({ message: 'Shift tidak valid.' });
    }

    const rec = readRecordId(req.body);
    if (rec.error) return res.status(400).json({ message: rec.error });

    const {
      tanggal: _t,
      shift: _s,
      catatan: _c,
      calculated: _calc,
      recordId: _rid,
      ...rawForm
    } = req.body;

    const actor = actorOf(req);
    let result;
    if (rec.id) {
      result = await pool.query(
        `UPDATE produksi_harian
         SET tanggal = $1, shift = $2, catatan = $3,
             form_data = $4::jsonb, calculated_data = $5::jsonb, updated_at = NOW(),
             updated_by = $7, updated_by_name = $8
         WHERE id = $6
         RETURNING id, tanggal::text AS tanggal, shift, catatan, form_data, calculated_data, updated_at, ${AUDIT_RETURN}`,
        [tanggal, shift, catatan, JSON.stringify(rawForm), JSON.stringify(calculated), rec.id, actor.id, actor.name]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ message: 'Data produksi yang diedit tidak ditemukan (mungkin sudah dihapus).' });
      }
    } else {
      result = await pool.query(
        `INSERT INTO produksi_harian
           (tanggal, shift, catatan, form_data, calculated_data, created_by, created_by_name, updated_by, updated_by_name)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $6, $7)
         RETURNING id, tanggal::text AS tanggal, shift, catatan, form_data, calculated_data, updated_at, ${AUDIT_RETURN}`,
        [tanggal, shift, catatan, JSON.stringify(rawForm), JSON.stringify(calculated), actor.id, actor.name]
      );
    }

    return res.status(rec.id ? 200 : 201).json({
      message: rec.id ? 'Data produksi harian berhasil diperbarui.' : 'Data produksi harian berhasil disimpan.',
      record: {
        ...result.rows[0],
        tanggal: formatDateOnly(result.rows[0].tanggal),
      },
    });
  } catch (error) {
    console.error('Error saving produksi_harian:', error);
    return res.status(500).json({ message: 'Gagal menyimpan data produksi.' });
  }
};

const getProduksiById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID data produksi tidak valid.' });
    }

    const result = await pool.query(
      `SELECT id, tanggal::text AS tanggal, shift, catatan, form_data, calculated_data, updated_at, ${AUDIT_RETURN} FROM produksi_harian WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Data produksi tidak ditemukan.' });
    }

    const row = result.rows[0];
    return res.json({
      record: {
        ...row,
        tanggal: formatDateOnly(row.tanggal),
      },
    });
  } catch (error) {
    console.error('Error fetching produksi by id:', error);
    return res.status(500).json({ message: 'Gagal memuat data produksi.' });
  }
};

const deleteProduksi = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID data produksi tidak valid.' });
    }

    const deleted = await pool.query(
      'DELETE FROM produksi_harian WHERE id = $1 RETURNING id, tanggal::text AS tanggal, shift',
      [id]
    );

    if (deleted.rows.length === 0) {
      return res.status(404).json({ message: 'Data produksi tidak ditemukan.' });
    }

    return res.json({
      message: 'Data produksi berhasil dihapus.',
      deleted: {
        ...deleted.rows[0],
        tanggal: formatDateOnly(deleted.rows[0].tanggal),
      },
    });
  } catch (error) {
    console.error('Error deleting produksi:', error);
    return res.status(500).json({ message: 'Gagal menghapus data produksi.' });
  }
};

// ---------------------------------------------------------------------------
// WIP
// ---------------------------------------------------------------------------
// Stok WIP = SATU data per tanggal (stok akhir hari), TIDAK per shift.
// Kolom `shift` di tabel wip_harian tetap ada (data lama punya SHIFT A / SHIFT B), tetapi data baru
// diisi 'HARIAN'. Kalau tabel lama punya CHECK constraint yang hanya mengizinkan SHIFT A / SHIFT B,
// dicoba ulang dengan 'SHIFT B' (= akhir hari) supaya simpan tetap berhasil.
// Semua pembacaan WIP mengabaikan kolom shift (lihat mapWipRow & query partisi per tanggal).
const WIP_SHIFT_VALUES = ['HARIAN', 'SHIFT B'];
const SHIFT_COLUMN_ERRORS = new Set(['23514', '22001', '22P02']); // check_violation, value too long, invalid enum

async function queryWithWipShift(buildArgs) {
  let lastErr;
  for (const shiftValue of WIP_SHIFT_VALUES) {
    try {
      const [sql, params] = buildArgs(shiftValue);
      return await pool.query(sql, params);
    } catch (err) {
      lastErr = err;
      if (!SHIFT_COLUMN_ERRORS.has(err.code)) throw err;
    }
  }
  throw lastErr;
}

const createOrUpdateWip = async (req, res) => {
  try {
    const tanggal = String(req.body.tanggal || '').trim();
    const catatan = req.body.catatan ? String(req.body.catatan).trim() : null;
    const wipData = req.body.data || {};
    const summaryData = req.body.summary || {};

    if (!tanggal) {
      return res.status(400).json({ message: 'Tanggal WIP wajib diisi.' });
    }
    if (!DATE_RE.test(tanggal)) {
      return res.status(400).json({ message: 'Format tanggal WIP tidak valid (YYYY-MM-DD).' });
    }

    const rec = readRecordId(req.body);
    if (rec.error) return res.status(400).json({ message: rec.error });

    const actor = actorOf(req);
    let result;
    if (rec.id) {
      result = await queryWithWipShift((shiftValue) => [
        `UPDATE wip_harian
         SET tanggal = $1, shift = $2, catatan = $3,
             wip_data = $4::jsonb, summary_data = $5::jsonb, updated_at = NOW(),
             updated_by = $7, updated_by_name = $8
         WHERE id = $6
         RETURNING id, tanggal::text AS tanggal, shift, catatan, wip_data, summary_data, updated_at, ${AUDIT_RETURN}`,
        [tanggal, shiftValue, catatan, JSON.stringify(wipData), JSON.stringify(summaryData), rec.id, actor.id, actor.name],
      ]);
      if (result.rows.length === 0) {
        return res.status(404).json({ message: 'Data Stok WIP yang diedit tidak ditemukan (mungkin sudah dihapus).' });
      }
    } else {
      result = await queryWithWipShift((shiftValue) => [
        `INSERT INTO wip_harian
           (tanggal, shift, catatan, wip_data, summary_data, created_by, created_by_name, updated_by, updated_by_name)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $6, $7)
         RETURNING id, tanggal::text AS tanggal, shift, catatan, wip_data, summary_data, updated_at, ${AUDIT_RETURN}`,
        [tanggal, shiftValue, catatan, JSON.stringify(wipData), JSON.stringify(summaryData), actor.id, actor.name],
      ]);
    }

    return res.status(rec.id ? 200 : 201).json({
      message: rec.id ? 'Data Stok WIP berhasil diperbarui.' : 'Data Stok WIP berhasil disimpan.',
      record: {
        ...result.rows[0],
        shift: 'HARIAN',
        tanggal: formatDateOnly(result.rows[0].tanggal),
      },
    });
  } catch (error) {
    console.error('Error saving wip_harian:', error);
    return res.status(500).json({ message: 'Gagal menyimpan data Stok WIP.' });
  }
};

const getWipById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID data WIP tidak valid.' });
    }

    const result = await pool.query(
      `SELECT id, tanggal::text AS tanggal, shift, catatan, wip_data, summary_data, updated_at, ${AUDIT_RETURN} FROM wip_harian WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Data Stok WIP tidak ditemukan.' });
    }

    const row = result.rows[0];
    return res.json({
      record: {
        ...row,
        shift: 'HARIAN', // WIP tidak punya shift (data lama SHIFT A / B ditampilkan sebagai harian)
        tanggal: formatDateOnly(row.tanggal),
      },
    });
  } catch (error) {
    console.error('Error fetching wip by id:', error);
    return res.status(500).json({ message: 'Gagal memuat data Stok WIP.' });
  }
};

const deleteWip = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID data WIP tidak valid.' });
    }

    const deleted = await pool.query(
      'DELETE FROM wip_harian WHERE id = $1 RETURNING id, tanggal::text AS tanggal, shift',
      [id]
    );

    if (deleted.rows.length === 0) {
      return res.status(404).json({ message: 'Data WIP tidak ditemukan.' });
    }

    return res.json({
      message: 'Data Stok WIP berhasil dihapus.',
      deleted: {
        ...deleted.rows[0],
        tanggal: formatDateOnly(deleted.rows[0].tanggal),
      },
    });
  } catch (error) {
    console.error('Error deleting wip:', error);
    return res.status(500).json({ message: 'Gagal menghapus data Stok WIP.' });
  }
};

// ---------------------------------------------------------------------------
// LAPORAN
// Query: type=produksi|wip, shift=ALL|SHIFT A|SHIFT B, from=YYYY-MM-DD, to=YYYY-MM-DD
// (date=YYYY-MM-DD tetap didukung = from & to sama)
// Setiap record punya:
//   isLatest   -> true jika ini versi terbaru untuk (tanggal, shift) yang sama
//   versiTotal -> jumlah record untuk (tanggal, shift) yang sama
// Frontend hanya menjumlahkan record isLatest supaya angka tidak dobel.
// ---------------------------------------------------------------------------
function mapWipRow(row) {
  const s = row.summary_data || {};
  const fbPcs = parseDec(s.fb?.totalPcs ?? s.fbPcs);
  const fbM3 = parseDec(s.fb?.totalM3 ?? s.fbM3);
  const corePcs = parseDec(s.core?.totalPcs ?? s.corePcs);
  const coreM3 = parseDec(s.core?.totalM3 ?? s.coreM3);
  const plywoodPcs = parseDec(s.plywood?.totalPcs ?? s.plywoodPcs);
  const plywoodM3 = parseDec(s.plywood?.totalM3 ?? s.plywoodM3);
  const totalPcs = parseDec(s.totalPcs) || fbPcs + corePcs + plywoodPcs;
  const totalM3 = parseDec(s.totalM3) || fbM3 + coreM3 + plywoodM3;

  return {
    id: row.id,
    tanggal: formatDateOnly(row.tanggal),
    shift: 'HARIAN', // Stok WIP = 1 data per tanggal; data lama (SHIFT A / B) dibaca sebagai harian
    catatan: row.catatan || '',
    updatedAt: row.updated_at,
    ...auditOf(row),
    isLatest: Number(row.rn) === 1,
    versiTotal: Number(row.versi_total),
    fbPcs,
    fbM3,
    corePcs,
    coreM3,
    plywoodPcs,
    plywoodM3,
    totalPcs,
    totalM3,
  };
}

// Rendemen Press Dryer Core & Core Builder: dihitung dari form_data (bukan calculated_data)
// supaya data lama yang disimpan sebelum fitur ini ikut terhitung.
const DRYER_CORE_SPECS = [
  ['core_18_4x8', 1.8, 2440], ['core_18_4x4', 1.8, 1220], ['core_18_4x8_pu', 1.8, 2440], ['core_18_4x4_pu', 1.8, 1220],
  ['core_27_4x8', 2.7, 2440], ['core_27_4x4', 2.7, 1220], ['core_27_4x8_pu', 2.7, 2440], ['core_27_4x4_pu', 2.7, 1220],
];
const m3Of = (pcs, t, w, l) => {
  const q = parseDec(pcs);
  return q > 0 ? (q * t * w * l) / 1_000_000_000 : 0;
};
function coreRendemenFields(f) {
  const dryerIn = DRYER_CORE_SPECS.reduce((s, [k, t, l]) => s + m3Of(f.pressDryerCore?.[k], t, 1220, l), 0);
  const dryerOut = DRYER_CORE_SPECS.reduce((s, [k, t, l]) => s + m3Of(f.pressDryerCoreOutput?.[k], t, 1220, l), 0);
  const cbIn = m3Of(f.cb18InputPcs, 1.8, 1220, 1220) + m3Of(f.cb27InputPcs, 2.7, 1220, 1220);
  const cbOut = m3Of(f.cb18OutputPcs, 1.8, 1220, 2440) + m3Of(f.cb27OutputPcs, 2.7, 1220, 2440);
  return {
    pressDryerCoreInM3: dryerIn,
    pressDryerCoreOutM3: dryerOut,
    pressDryerCoreRend: dryerIn > 0 ? (dryerOut / dryerIn) * 100 : 0,
    cbTotalInM3: cbIn,
    cbTotalOutM3: cbOut,
    cbTotalRend: cbIn > 0 ? (cbOut / cbIn) * 100 : 0,
  };
}

function mapProduksiRow(row) {
  const f = row.form_data || {};
  const v = row.calculated_data?.veneer || {};
  const p = row.calculated_data?.plywood || {};

  return {
    id: row.id,
    tanggal: formatDateOnly(row.tanggal),
    shift: row.shift,
    catatan: row.catatan || '',
    updatedAt: row.updated_at,
    ...auditOf(row),
    isLatest: Number(row.rn) === 1,
    versiTotal: Number(row.versi_total),
    inputRotaryM3: parseDec(f.inputRotaryM3),
    reelingM3: parseDec(f.reelingM3),
    spindlessM3: parseDec(f.spindlessM3),
    wipLogM3: parseDec(f.wipLogM3),
    logBesarM3: parseDec(f.logDiameterBesarM3),
    wipFbGreenM3: ['0.4', '0.5', '0.6'].reduce((s, t) => s + m3Of(f.wipFbGreen?.[t], Number(t), 1220, 2440), 0),
    packingFbM3: parseDec(v.totalPackingFbM3),
    totalLemKg: parseDec(p.totalLemKg),
    gsM3: parseDec(p.gsM3),
    beratLaburGrSft: parseDec(p.beratLaburGrSft),
    totalStbjPcs: parseDec(p.totalStbjPcs),
    totalStbjM3: parseDec(p.totalStbjM3),
    ...coreRendemenFields(f),
  };
}

// useShift=false untuk Stok WIP: WIP tidak punya shift, jadi parameter shift diabaikan.
function readLaporanFilters(query, { useShift = true } = {}) {
  const shift = useShift && query.shift ? String(query.shift).trim() : 'ALL';
  let from = String(query.from || query.date || '').trim();
  let to = String(query.to || query.date || '').trim();

  if (from && !DATE_RE.test(from)) return { error: 'Format tanggal awal tidak valid (YYYY-MM-DD).' };
  if (to && !DATE_RE.test(to)) return { error: 'Format tanggal akhir tidak valid (YYYY-MM-DD).' };
  if (from && to && from > to) [from, to] = [to, from];

  const where = [];
  const params = [];
  if (shift && shift !== 'ALL') {
    params.push(shift);
    where.push(`shift = $${params.length}`);
  }
  if (from) {
    params.push(from);
    where.push(`tanggal >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    where.push(`tanggal <= $${params.length}`);
  }

  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

const getLaporan = async (req, res) => {
  try {
    const type = String(req.query.type || 'produksi').trim().toLowerCase();
    const filters = readLaporanFilters(req.query, { useShift: type !== 'wip' });
    if (filters.error) return res.status(400).json({ message: filters.error });
    const { whereSql, params } = filters;

    if (type === 'wip') {
      // Stok WIP: versi terbaru per TANGGAL (bukan per tanggal + shift)
      const sql = `
        WITH ranked AS (
          SELECT id, tanggal::text AS tanggal, shift, catatan, wip_data, summary_data, updated_at, ${AUDIT_COLS},
                 ROW_NUMBER() OVER (PARTITION BY tanggal ORDER BY id DESC) AS rn,
                 COUNT(*) OVER (PARTITION BY tanggal) AS versi_total
          FROM wip_harian
        )
        SELECT * FROM ranked
        ${whereSql}
        ORDER BY tanggal DESC, id DESC
        LIMIT 5000
      `;

      const result = await pool.query(sql, params);
      const records = result.rows.map(mapWipRow);

      return res.json({ type: 'wip', records });
    }

    const sql = `
      WITH ranked AS (
        SELECT id, tanggal::text AS tanggal, shift, catatan, form_data, calculated_data, updated_at, ${AUDIT_COLS},
               ROW_NUMBER() OVER (PARTITION BY tanggal, shift ORDER BY id DESC) AS rn,
               COUNT(*) OVER (PARTITION BY tanggal, shift) AS versi_total
        FROM produksi_harian
      )
      SELECT * FROM ranked
      ${whereSql}
      ORDER BY tanggal DESC, shift ASC, id DESC
      LIMIT 5000
    `;

    const result = await pool.query(sql, params);

    const records = result.rows.map(mapProduksiRow);

    return res.json({ type: 'produksi', records });
  } catch (error) {
    console.error('Error fetching laporan:', error);
    return res.status(500).json({ message: 'Gagal mengambil data laporan.' });
  }
};

// ---------------------------------------------------------------------------
// REKAP (untuk tampilan Rekap Bulanan & Tahunan)
// Query: from=YYYY-MM-DD & to=YYYY-MM-DD (wajib)
// Hanya mengembalikan versi TERBARU per (tanggal, shift), tanpa LIMIT 500,
// supaya satu tahun penuh (maks. ~732 baris per jenis) tetap lengkap.
// ---------------------------------------------------------------------------
// Ambil baris MENTAH (termasuk form_data / wip_data) versi TERBARU tiap (tanggal, shift).
async function fetchLatestRaw(from, to, shift) {
  const params = [from, to];
  let shiftSql = '';
  if (shift && shift !== 'ALL') {
    params.push(shift);
    shiftSql = ` AND shift = $${params.length}`;
  }
  // Produksi: versi terbaru per (tanggal, shift). Stok WIP: versi terbaru per TANGGAL, tanpa filter shift.
  const latestSql = (table, cols, perShift) => `
    WITH ranked AS (
      SELECT id, tanggal::text AS tanggal, shift, catatan, ${cols}, updated_at, ${AUDIT_COLS},
             ROW_NUMBER() OVER (PARTITION BY tanggal${perShift ? ', shift' : ''} ORDER BY id DESC) AS rn,
             COUNT(*) OVER (PARTITION BY tanggal${perShift ? ', shift' : ''}) AS versi_total
      FROM ${table}
      WHERE tanggal >= $1 AND tanggal <= $2${perShift ? shiftSql : ''}
    )
    SELECT * FROM ranked WHERE rn = 1 ORDER BY tanggal ASC${perShift ? ', shift ASC' : ''}
  `;
  const [p, w] = await Promise.all([
    pool.query(latestSql('produksi_harian', 'form_data, calculated_data', true), params),
    pool.query(latestSql('wip_harian', 'wip_data, summary_data', false), params.slice(0, 2)),
  ]);
  return { produksi: p.rows, wip: w.rows };
}

// Ambil versi TERBARU tiap (tanggal, shift) untuk rentang tanggal; shift opsional.
async function fetchLatestRows(from, to, shift) {
  const raw = await fetchLatestRaw(from, to, shift);
  return { produksi: raw.produksi.map(mapProduksiRow), wip: raw.wip.map(mapWipRow) };
}

const getRekap = async (req, res) => {
  try {
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return res.status(400).json({ message: 'Parameter from & to wajib berformat YYYY-MM-DD.' });
    }
    if (from > to) {
      return res.status(400).json({ message: 'Tanggal awal tidak boleh setelah tanggal akhir.' });
    }
    const rows = await fetchLatestRows(from, to);
    return res.json({ from, to, ...rows });
  } catch (error) {
    console.error('Error fetching rekap:', error);
    return res.status(500).json({ message: 'Gagal mengambil data rekap.' });
  }
};

// ---------------------------------------------------------------------------
// EXPORT EXCEL
// GET /api/laporan/export?type=bulanan&month=YYYY-MM
//                        ?type=tahunan&year=YYYY
//                        ?type=produksi|wip&from=..&to=..&shift=ALL|SHIFT A|SHIFT B
//                        ?type=detail&from=..&to=..&shift=ALL|SHIFT A|SHIFT B&scope=produksi|wip|semua
//                          (DETAIL: semua item yang diinput, bukan hanya kolom ringkasan)
// ---------------------------------------------------------------------------
// Stok Log (physical, independent of shift filter):
//   Stok Awal  = isian "Stok Awal Log" TERBARU di/sebelum tanggal akhir periode (diinput 1x per bulan, tgl 1).
//                Nilainya tetap sepanjang bulan; baru berubah kalau ada isian stok awal yang lebih baru.
//   Stok Akhir = Stok Awal + Σ Penerimaan − Σ Input Rotary sejak tanggal isian itu s/d akhir periode (otomatis)
//                (+ varian dikurangi Log Ø Besar, seperti Excel baris 35 kolom %)
// rows harus urut tanggal ASC, shift ASC dan berisi SEMUA shift sampai tanggal akhir periode.
function computeLogStock(rows, from, to) {
  const n = (v) => {
    const x = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(x) ? x : 0;
  };
  const filled = (v) => String(v ?? '').trim() !== '';
  let started = false;
  let pcs = 0;
  let m3 = 0;
  let awal = null;
  let besarM3 = 0;
  rows.forEach((row) => {
    const f = row.form_data || {};
    if (filled(f.stokAwalLogPcs) || filled(f.stokAwalLogM3)) {
      // isian stok awal baru -> jadi Stok Awal yang tampil & reset saldo berjalan
      started = true;
      pcs = n(f.stokAwalLogPcs);
      m3 = n(f.stokAwalLogM3);
      awal = { pcs, m3 };
    }
    if (!started) return;
    pcs += n(f.penerimaanLogPcs) - n(f.inputRotaryPcs);
    m3 += n(f.penerimaanLogM3) - n(f.inputRotaryM3);
    if (row.tanggal >= from && row.tanggal <= to) besarM3 += n(f.logDiameterBesarM3);
  });
  if (!started) return null;
  return { awal, akhir: { pcs, m3 }, akhirExBesarM3: m3 - besarM3 };
}

const exportLaporan = async (req, res) => {
  try {
    const type = String(req.query.type || '').trim().toLowerCase();
    let buffer;
    let filename;

    if (type === 'bulanan') {
      const m = /^(\d{4})-(\d{2})$/.exec(String(req.query.month || ''));
      if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) {
        return res.status(400).json({ message: 'Parameter month wajib berformat YYYY-MM.' });
      }
      const year = Number(m[1]);
      const month = Number(m[2]);
      const last = new Date(year, month, 0).getDate();
      const rows = await fetchLatestRows(`${m[1]}-${m[2]}-01`, `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}`);
      buffer = buildBulanan(year, month, rows.produksi, rows.wip);
      filename = `Rekap-Bulanan-${m[1]}-${m[2]}.xlsx`;
    } else if (type === 'tahunan') {
      const year = Number(req.query.year);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        return res.status(400).json({ message: 'Parameter year tidak valid.' });
      }
      const rows = await fetchLatestRows(`${year}-01-01`, `${year}-12-31`);
      buffer = buildTahunan(year, rows.produksi, rows.wip);
      filename = `Rekap-Tahunan-${year}.xlsx`;
    } else if (type === 'produksi' || type === 'wip') {
      const filters = readLaporanFilters(req.query, { useShift: type !== 'wip' });
      if (filters.error) return res.status(400).json({ message: filters.error });
      const from = String(req.query.from || req.query.date || '').trim() || '2000-01-01';
      const to = String(req.query.to || req.query.date || '').trim() || '2100-12-31';
      // Stok WIP tidak punya shift -> filter shift hanya berlaku untuk produksi
      const shift = type !== 'wip' && req.query.shift ? String(req.query.shift).trim() : 'ALL';
      const rows = await fetchLatestRows(from <= to ? from : to, from <= to ? to : from, shift);
      const shiftLabel = type === 'wip' ? 'Per hari (tanpa shift)' : shift === 'ALL' ? 'Semua Shift' : shift;
      buffer = buildDaftar(type, from, to, shiftLabel, type === 'wip' ? rows.wip : rows.produksi);
      filename = `Laporan-${type === 'wip' ? 'Stok-WIP' : 'Produksi'}-${from}_${to}.xlsx`;
    } else if (type === 'detail') {
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
        return res.status(400).json({ message: 'Tanggal awal & akhir wajib diisi (YYYY-MM-DD).' });
      }
      const a = from <= to ? from : to;
      const b = from <= to ? to : from;
      const dayMs = (new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000;
      if (dayMs > 366) {
        return res.status(400).json({ message: 'Rentang export detail maksimal 1 tahun (366 hari).' });
      }
      const shift = req.query.shift ? String(req.query.shift).trim() : 'ALL';
      if (!['ALL', 'SHIFT A', 'SHIFT B'].includes(shift)) {
        return res.status(400).json({ message: 'Shift tidak valid.' });
      }
      const scopeRaw = String(req.query.scope || 'semua').trim().toLowerCase();
      const scope = ['produksi', 'wip', 'semua'].includes(scopeRaw) ? scopeRaw : 'semua';
      // Semua shift selalu dimuat: koreksi selisih Lem (gudang vs A+B) butuh data kedua shift. Filter shift dilakukan di buildDetail.
      const raw = await fetchLatestRaw(a, b, 'ALL');
      let logStock = null;
      if (scope !== 'wip') {
        const allUntil = await fetchLatestRaw('2000-01-01', b, 'ALL');
        logStock = computeLogStock(allUntil.produksi, a, b);
      }
      buffer = buildDetail({
        logStock,
        from: a,
        to: b,
        shift,
        scope,
        produksi: raw.produksi.map((row) => ({ ...mapProduksiRow(row), form_data: row.form_data || {} })),
        wip: raw.wip.map((row) => ({ ...mapWipRow(row), wip_data: row.wip_data || {} })),
      });
      const label = scope === 'produksi' ? 'Produksi' : scope === 'wip' ? 'Stok-WIP' : 'Produksi-WIP';
      const shiftTag = shift === 'ALL' ? '' : `_${shift.replace(' ', '')}`;
      filename = `Laporan-Detail-${label}-${a}${a === b ? '' : `_sd_${b}`}${shiftTag}.xlsx`;
    } else {
      return res.status(400).json({ message: 'Jenis export tidak dikenal.' });
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    return res.send(buffer);
  } catch (error) {
    console.error('Error exporting laporan:', error);
    return res.status(500).json({ message: 'Gagal membuat file Excel.' });
  }
};

module.exports = {
  createOrUpdateProduksi,
  getProduksiById,
  deleteProduksi,
  createOrUpdateWip,
  getWipById,
  deleteWip,
  getLaporan,
  getRekap,
  exportLaporan,
};
