const crypto = require('crypto');
const pool = require('../config/db');
const { parseLaporanWorkbook } = require('../utils/laporanExcel');
const { loadDbState, buildPlan, applySelection } = require('../utils/laporanImport');

// ---------------------------------------------------------------------------
// Import Laporan Excel (format "Laporan Produksi" bulanan + sheet WIP FB / WIP CORE / WIP PLYWOOD).
//   1) POST /api/import/laporan/preview?from=YYYY-MM-DD&to=YYYY-MM-DD&name=<nama file>  (body = file .xlsx mentah)
//        -> daftar perubahan per tanggal (Shift A / Shift B / Stok WIP): lama vs Excel. Belum menyimpan apa pun.
//   2) POST /api/import/laporan/apply { importId, targets, exclude, expect }
//        -> menyimpan perubahan yang dipilih (1 transaksi). Field otomatis dihitung ulang dengan rumus aplikasi.
// Hasil parse disimpan sementara di memori server (30 menit) supaya file tidak perlu dikirim dua kali.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 20;
const MAX_DAYS = 62;
const sessions = new Map(); // importId -> { userId, fileName, parsed, createdAt }

function prune() {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.createdAt > TTL_MS) sessions.delete(id);
  while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
}

const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

const preview = async (req, res) => {
  try {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      return res.status(400).json({ message: 'File Excel belum dipilih.' });
    }
    const fileName = String(req.query.name || 'laporan.xlsx').slice(0, 200);

    let parsed;
    try {
      parsed = parseLaporanWorkbook(buf);
    } catch (e) {
      return res.status(400).json({ message: e.message || 'File tidak bisa dibaca.' });
    }

    const available = Object.values(parsed.days)
      .filter((d) => d.produksiHasData || d.wipHasData)
      .map((d) => d.tanggal)
      .sort();
    if (!available.length) {
      return res.status(400).json({ message: 'Tidak ada data produksi / WIP yang terisi di file ini.' });
    }

    let from = String(req.query.from || '').trim();
    let to = String(req.query.to || '').trim();
    if (!from && !to) { from = available[available.length - 1]; to = from; }
    if (from && !to) to = from;
    if (!from && to) from = to;
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return res.status(400).json({ message: 'Format tanggal tidak valid (YYYY-MM-DD).' });
    }
    if (from > to) [from, to] = [to, from];
    if (daysBetween(from, to) > MAX_DAYS) {
      return res.status(400).json({ message: `Rentang tanggal maksimal ${MAX_DAYS} hari.` });
    }

    const dates = Object.keys(parsed.days).filter((d) => d >= from && d <= to).sort();
    const state = dates.length ? await loadDbState(pool, dates) : {};
    const days = buildPlan(parsed, state, dates);

    prune();
    const importId = crypto.randomUUID();
    sessions.set(importId, { userId: req.user.id, fileName, parsed, createdAt: Date.now() });

    return res.json({
      importId,
      fileName,
      sheets: parsed.sheets,
      availableDates: available,
      range: { from, to },
      days,
    });
  } catch (error) {
    console.error('Import preview error:', error);
    return res.status(500).json({ message: 'Gagal membuat pratinjau import.' });
  }
};

const apply = async (req, res) => {
  const { importId, targets, exclude, expect } = req.body || {};
  prune();
  const session = importId ? sessions.get(String(importId)) : null;
  if (!session || session.userId !== req.user.id) {
    return res.status(410).json({ message: 'Sesi import sudah kedaluwarsa (lebih dari 30 menit) — pilih file lalu buat pratinjau lagi.' });
  }
  const tList = Array.isArray(targets) ? targets.map(String).filter((k) => /^\d{4}-\d{2}-\d{2}\|(SHIFT A|SHIFT B|WIP)$/.test(k)) : [];
  if (!tList.length) return res.status(400).json({ message: 'Belum ada data yang dipilih untuk disimpan.' });
  const exList = Array.isArray(exclude) ? exclude.map(String).slice(0, 20000) : [];
  const expectMap = expect && typeof expect === 'object' && !Array.isArray(expect) ? expect : undefined;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const results = await applySelection(
      client,
      session.parsed,
      { targets: tList, exclude: exList, expect: expectMap },
      { id: req.user.id, name: req.user.full_name || req.user.username }
    );
    await client.query('COMMIT');
    const saved = results.filter((r) => r.status === 'updated' || r.status === 'created');
    return res.json({
      message: saved.length
        ? `${saved.length} data berhasil disimpan dari Excel "${session.fileName}".`
        : 'Tidak ada data yang disimpan.',
      results,
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Import apply error:', error);
    return res.status(500).json({ message: 'Gagal menyimpan hasil import. Tidak ada data yang berubah.' });
  } finally {
    client.release();
  }
};

module.exports = { preview, apply };
