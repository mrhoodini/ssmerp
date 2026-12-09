// Membuat file Excel laporan (Rekap Bulanan, Rekap Tahunan, daftar Produksi / WIP).
// Aturan hitung SAMA dengan tampilan Rekap di aplikasi (client/src/pages/RekapPeriode.jsx).
const { createWorkbook } = require('./xlsx');

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const PRODUKSI_ROWS = [
  { id: 'rotary', label: 'Input Rotary (M³)', key: 'inputRotaryM3', kind: 'sum', dec: 3 },
  { id: 'reeling', label: 'Reeling (M³)', key: 'reelingM3', kind: 'sum', dec: 3 },
  { id: 'spindless', label: 'Spindless (M³)', key: 'spindlessM3', kind: 'sum', dec: 3 },
  { id: 'packingFb', label: 'Packing F/B (M³)', key: 'packingFbM3', kind: 'sum', dec: 3 },
  { id: 'rendReeling', label: 'Rend. Reeling (%)', kind: 'ratio', num: 'reeling', den: 'rotary', dec: 2 },
  { id: 'rendRoundUp', label: 'Rend. Round Up (%)', kind: 'ratio', num: 'spindless', den: 'rotary', dec: 2 },
  { id: 'rendVeneer', label: 'Rend. Jadi Veneer (%)', kind: 'ratio', num: 'packingFb', den: 'rotary', dec: 2 },
  { id: 'lem', label: 'Total Lem (Kg)', key: 'totalLemKg', kind: 'sum', dec: 2 },
  { id: 'gs', label: 'GS (M³)', key: 'gsM3', kind: 'sum', dec: 3 },
  { id: 'stbjPcs', label: 'STBJ (Pcs)', key: 'totalStbjPcs', kind: 'sum', dec: 0 },
  { id: 'stbjM3', label: 'STBJ (M³)', key: 'totalStbjM3', kind: 'sum', dec: 3, bold: true },
];
const WIP_ROWS = [
  { id: 'wipFb', label: 'Stok WIP F/B (M³)', key: 'fbM3', kind: 'stock', dec: 3 },
  { id: 'wipCore', label: 'Stok WIP Core (M³)', key: 'coreM3', kind: 'stock', dec: 3 },
  { id: 'wipPly', label: 'Stok WIP Plywood (M³)', key: 'plywoodM3', kind: 'stock', dec: 3 },
  { id: 'wipTotal', label: 'Total Stok WIP (M³)', key: 'totalM3', kind: 'stock', dec: 3, bold: true },
];

const hasOutput = (r) =>
  r.inputRotaryM3 > 0 || r.reelingM3 > 0 || r.spindlessM3 > 0 || r.packingFbM3 > 0 ||
  r.totalLemKg > 0 || r.gsM3 > 0 || r.totalStbjPcs > 0 || r.totalStbjM3 > 0;

function bucket(p, w) {
  const out = {};
  PRODUKSI_ROWS.filter((r) => r.kind === 'sum').forEach((r) => {
    out[r.id] = p.length ? p.reduce((s, x) => s + (x[r.key] || 0), 0) : null;
  });
  PRODUKSI_ROWS.filter((r) => r.kind === 'ratio').forEach((r) => {
    const den = out[r.den];
    out[r.id] = p.length && den > 0 ? (out[r.num] / den) * 100 : p.length ? 0 : null;
  });
  const last = w.length ? w[w.length - 1] : null;
  WIP_ROWS.forEach((r) => {
    out[r.id] = last ? last[r.key] || 0 : null;
  });
  return out;
}

const numFmt = (dec) => (dec > 0 ? `#,##0.${'0'.repeat(dec)}` : '#,##0');
const GREEN = '178A43';
const LGREEN = 'D6EFE0';
const GREY = 'F3F4F6';

function titleBlock(sh, title, subtitle, extra) {
  sh.set(0, 0, 'PT. SSM — LAPORAN PRODUKSI', { bold: true, size: 14, color: '11251B' });
  sh.set(1, 0, title, { bold: true, size: 12 });
  sh.set(2, 0, subtitle, { size: 10, color: '4B5563' });
  if (extra) sh.set(3, 0, extra, { bold: true, size: 10, color: '14532D' });
}

function signatureBlock(sh, row, col) {
  const s = { h: 'center', size: 10 };
  sh.set(row, col, 'Dibuat oleh,', s);
  sh.set(row, col + 4, 'Diperiksa,', s);
  sh.set(row, col + 8, 'Mengetahui,', s);
  const line = { h: 'center', size: 10 };
  [col, col + 4, col + 8].forEach((c) => sh.set(row + 5, c, '(______________)', line));
}

function writeRow(sh, r, c, def, value, extra = {}) {
  const spec = {
    border: true,
    h: 'right',
    bold: !!def.bold,
    numFmt: numFmt(def.dec),
    ...extra,
  };
  sh.set(r, c, value === null || value === undefined ? '' : value, spec);
}

// ---------------------------------------------------------------------------
// Rekap Bulanan: kolom per hari x shift (produksi), AKUMULASI, Hari Kerja
// Stok WIP diinput 1x per hari (tanpa shift): di lembar "Per Shift" selnya digabung melintasi kolom A + B.
// ---------------------------------------------------------------------------
function buildBulanan(year, month, produksi, wip) {
  const wb = createWorkbook();
  const nDays = new Date(year, month, 0).getDate();
  const byDay = {};
  for (let d = 1; d <= nDays; d += 1) byDay[d] = { 'SHIFT A': { p: [] }, 'SHIFT B': { p: [] }, w: [] };
  produksi.forEach((r) => byDay[Number(r.tanggal.slice(8, 10))]?.[r.shift]?.p.push(r));
  wip.forEach((r) => byDay[Number(r.tanggal.slice(8, 10))]?.w.push(r)); // WIP: 1 data per tanggal

  const days = [];
  for (let d = 1; d <= nDays; d += 1) {
    const a = byDay[d]['SHIFT A'];
    const b = byDay[d]['SHIFT B'];
    days.push({
      d,
      sunday: new Date(year, month - 1, d).getDay() === 0,
      a: bucket(a.p, []),
      b: bucket(b.p, []),
      day: bucket([...a.p, ...b.p], byDay[d].w),
      work: [...a.p, ...b.p].some(hasOutput),
    });
  }
  const total = bucket(produksi, wip);
  const hariKerja = days.filter((x) => x.work).length;
  const label = `${BULAN[month - 1].toUpperCase()} ${year}`;

  const mk = (name, perShift) => {
    const sh = wb.addSheet(name);
    const perDay = perShift ? 2 : 1;
    const firstCol = 1;
    const akumCol = firstCol + nDays * perDay;
    titleBlock(sh, `REKAP PRODUKSI BULANAN — ${label}`, perShift ? 'Per hari, per shift (A / B)' : 'Total per hari (Shift A + B)', `Hari Kerja: ${hariKerja}   |   Hari Kalender: ${nDays}`);

    const h0 = 5; // baris header
    sh.set(h0, 0, 'URAIAN', { bold: true, fill: GREY, border: true, h: 'center' });
    if (perShift) sh.merge(h0, 0, h0 + 1, 0).style(h0 + 1, 0, { fill: GREY, border: true });
    days.forEach((x, i) => {
      const c = firstCol + i * perDay;
      const hs = { bold: true, fill: x.sunday ? 'FEE2E2' : GREY, border: true, h: 'center', color: x.sunday ? 'B91C1C' : undefined };
      sh.set(h0, c, x.d, hs);
      if (perShift) {
        sh.merge(h0, c, h0, c + 1).style(h0, c + 1, hs);
        sh.set(h0 + 1, c, 'A', { bold: true, fill: 'F9FAFB', border: true, h: 'center' });
        sh.set(h0 + 1, c + 1, 'B', { bold: true, fill: 'FFFBEB', border: true, h: 'center' });
      }
    });
    const as = { bold: true, fill: LGREEN, border: true, h: 'center', color: '14532D' };
    sh.set(h0, akumCol, 'AKUMULASI', as);
    if (perShift) sh.merge(h0, akumCol, h0 + 1, akumCol).style(h0 + 1, akumCol, as);

    let r = h0 + (perShift ? 2 : 1);
    const section = (text) => {
      sh.set(r, 0, text, { bold: true, fill: 'E5EFE9', color: '14532D', border: true });
      for (let c = 1; c <= akumCol; c += 1) sh.style(r, c, { fill: 'E5EFE9', border: true });
      r += 1;
    };
    const body = (rows, isWip = false) =>
      rows.forEach((def) => {
        sh.set(r, 0, def.label, { border: true, bold: !!def.bold });
        days.forEach((x, i) => {
          const c = firstCol + i * perDay;
          const bg = x.sunday ? { fill: 'FAFAFA' } : {};
          if (perShift && isWip) {
            // Stok WIP per hari: satu nilai, sel digabung melintasi kolom Shift A + B
            writeRow(sh, r, c, def, x.day[def.id], bg);
            sh.merge(r, c, r, c + 1).style(r, c + 1, { border: true, ...bg });
          } else if (perShift) {
            writeRow(sh, r, c, def, x.a[def.id], bg);
            writeRow(sh, r, c + 1, def, x.b[def.id], bg);
          } else {
            writeRow(sh, r, c, def, x.day[def.id], bg);
          }
        });
        writeRow(sh, r, akumCol, def, total[def.id], { fill: LGREEN, bold: true });
        r += 1;
      });

    section('PRODUKSI');
    body(PRODUKSI_ROWS);
    section('STOK WIP AKHIR HARI (1x per hari, tanpa shift — akumulasi = nilai terakhir)');
    body(WIP_ROWS, true);

    sh.set(r + 1, 0, 'Catatan: Rend. % pada kolom AKUMULASI = total pembilang ÷ total Input Rotary. Hari Kerja = jumlah tanggal yang punya data produksi.', { size: 9, color: '6B7280' });
    signatureBlock(sh, r + 3, 1);

    sh.width(0, 28);
    for (let c = firstCol; c < akumCol; c += 1) sh.width(c, perShift ? 9.5 : 12);
    sh.width(akumCol, 15);
    sh.freezeAt(h0 + (perShift ? 2 : 1), 1);
  };

  mk('Per Shift', true);
  mk('Total per Hari', false);
  return wb.toBuffer();
}

// ---------------------------------------------------------------------------
// Rekap Tahunan
// ---------------------------------------------------------------------------
function buildTahunan(year, produksi, wip) {
  const wb = createWorkbook();
  const months = Array.from({ length: 12 }, () => ({ p: [], w: [] }));
  produksi.forEach((r) => months[Number(r.tanggal.slice(5, 7)) - 1].p.push(r));
  wip.forEach((r) => months[Number(r.tanggal.slice(5, 7)) - 1].w.push(r));
  const cols = months.map((m) => ({
    b: bucket(m.p, m.w),
    hk: new Set(m.p.filter(hasOutput).map((r) => r.tanggal)).size,
    has: m.p.length > 0 || m.w.length > 0,
  }));
  const yb = bucket(produksi, wip);
  const yhk = cols.reduce((s, c) => s + c.hk, 0);

  const mk = (name, perHari) => {
    const sh = wb.addSheet(name);
    titleBlock(sh, `REKAP PRODUKSI TAHUNAN — ${year}`, perHari ? 'Rata-rata per hari kerja (baris jumlah dibagi Hari Kerja)' : 'Total per bulan', `Total Hari Kerja: ${yhk}`);
    const h = 5;
    sh.set(h, 0, 'URAIAN', { bold: true, fill: GREY, border: true, h: 'center' });
    BULAN_PENDEK.forEach((m, i) => sh.set(h, 1 + i, m, { bold: true, fill: GREY, border: true, h: 'center' }));
    sh.set(h, 13, perHari ? 'RATA-RATA' : 'AKUMULASI', { bold: true, fill: LGREEN, border: true, h: 'center', color: '14532D' });

    let r = h + 1;
    sh.set(r, 0, 'Hari Kerja', { bold: true, border: true, fill: 'F9FAFB' });
    cols.forEach((c, i) => sh.set(r, 1 + i, c.has ? c.hk : '', { bold: true, border: true, h: 'right', fill: 'F9FAFB' }));
    sh.set(r, 13, yhk, { bold: true, border: true, h: 'right', fill: LGREEN });
    r += 1;

    const val = (def, b, hk) => {
      const v = b[def.id];
      if (v === null || v === undefined) return null;
      if (perHari && def.kind === 'sum') return hk > 0 ? v / hk : null;
      return v;
    };
    const section = (text) => {
      sh.set(r, 0, text, { bold: true, fill: 'E5EFE9', color: '14532D', border: true });
      for (let c = 1; c <= 13; c += 1) sh.style(r, c, { fill: 'E5EFE9', border: true });
      r += 1;
    };
    const body = (rows) =>
      rows.forEach((def) => {
        sh.set(r, 0, def.label + (perHari && def.kind === 'sum' ? ' / hari kerja' : ''), { border: true, bold: !!def.bold });
        cols.forEach((c, i) => writeRow(sh, r, 1 + i, def, val(def, c.b, c.hk)));
        writeRow(sh, r, 13, def, val(def, yb, yhk), { fill: LGREEN, bold: true });
        r += 1;
      });
    section('PRODUKSI');
    body(PRODUKSI_ROWS);
    section('STOK WIP (nilai terakhir di bulan tsb)');
    body(WIP_ROWS);

    sh.set(r + 1, 0, 'Catatan: Stok WIP bukan dijumlahkan. Rendemen = total pembilang ÷ total Input Rotary.', { size: 9, color: '6B7280' });
    signatureBlock(sh, r + 3, 1);
    sh.width(0, 30);
    for (let c = 1; c <= 12; c += 1) sh.width(c, 12);
    sh.width(13, 15);
    sh.freezeAt(h + 1, 1);
  };
  mk('Total per Bulan', false);
  mk('Rata-rata per Hari Kerja', true);
  return wb.toBuffer();
}

// ---------------------------------------------------------------------------
// Daftar (tabel Laporan Produksi / Stok WIP untuk rentang tanggal)
// ---------------------------------------------------------------------------
function buildDaftar(type, from, to, shiftLabel, records) {
  const wb = createWorkbook();
  const sh = wb.addSheet(type === 'wip' ? 'Stok WIP' : 'Produksi');
  const defs =
    type === 'wip'
      ? [
          ['Tanggal', 'tanggal', 'text', 12],
          ['WIP F/B (M³)', 'fbM3', 3, 14], ['WIP Core (M³)', 'coreM3', 3, 14],
          ['WIP Plywood (M³)', 'plywoodM3', 3, 16], ['Total WIP (M³)', 'totalM3', 3, 15],
          ['Catatan', 'catatan', 'text', 28], ['Diinput oleh', 'createdBy', 'text', 18], ['Diubah terakhir oleh', 'updatedBy', 'text', 20],
        ]
      : [
          ['Tanggal', 'tanggal', 'text', 12], ['Shift', 'shift', 'text', 10],
          ['Input Rotary (M³)', 'inputRotaryM3', 3, 16], ['Reeling (M³)', 'reelingM3', 3, 13],
          ['Spindless (M³)', 'spindlessM3', 3, 14], ['Packing F/B (M³)', 'packingFbM3', 3, 16],
          ['Lem (Kg)', 'totalLemKg', 2, 12], ['GS (M³)', 'gsM3', 3, 11],
          ['STBJ (Pcs)', 'totalStbjPcs', 0, 12], ['STBJ (M³)', 'totalStbjM3', 3, 13],
          ['Catatan', 'catatan', 'text', 28], ['Diinput oleh', 'createdBy', 'text', 18], ['Diubah terakhir oleh', 'updatedBy', 'text', 20],
        ];
  titleBlock(sh, type === 'wip' ? 'LAPORAN STOK WIP PER HARI' : 'LAPORAN PRODUKSI PER SHIFT', `Periode: ${from} s/d ${to}   |   ${shiftLabel}`);
  const h = 4;
  defs.forEach(([label, , , w], c) => {
    sh.set(h, c, label, { bold: true, fill: GREY, border: true, h: 'center', wrap: true });
    sh.width(c, w);
  });
  const sumKeys = defs.filter(([, , k]) => typeof k === 'number');
  const totals = {};
  records.forEach((rec, i) => {
    defs.forEach(([, key, kind], c) => {
      if (typeof kind === 'number') {
        const v = Number(rec[key]) || 0;
        totals[key] = (totals[key] || 0) + v;
        sh.set(h + 1 + i, c, v, { border: true, h: 'right', numFmt: numFmt(kind) });
      } else {
        sh.set(h + 1 + i, c, rec[key] || '', { border: true });
      }
    });
  });
  const tr = h + 1 + records.length;
  sh.set(tr, 0, type === 'wip' ? 'TOTAL (jumlah semua hari)' : 'TOTAL', { bold: true, fill: LGREEN, border: true });
  defs.forEach(([, key, kind], c) => {
    if (c === 0) return;
    if (typeof kind === 'number') sh.set(tr, c, totals[key] || 0, { bold: true, fill: LGREEN, border: true, h: 'right', numFmt: numFmt(kind) });
    else sh.style(tr, c, { fill: LGREEN, border: true });
  });
  if (type === 'wip') sh.set(tr + 1, 0, 'Catatan: Stok WIP adalah snapshot akhir hari (diinput 1x per hari); jumlah antar hari hanya indikatif.', { size: 9, color: '6B7280' });
  signatureBlock(sh, tr + 3, 1);
  void sumKeys;
  sh.freezeAt(h + 1, type === 'wip' ? 1 : 2);
  return wb.toBuffer();
}

module.exports = { buildBulanan, buildTahunan, buildDaftar, BULAN };
