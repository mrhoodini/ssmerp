// Export Excel DETAIL (layout matriks, mengikuti format laporan manual):
//   Baris  = item yang sama persis dengan layar "Detail Produksi Harian" / "Detail Stok WIP"
//   Kolom  = Produksi: per tanggal SHIFT A | SHIFT B | TOTAL hari   (+ blok AKUMULASI periode di kiri)
//            Stok WIP: per tanggal SATU kolom (stok akhir hari, TANPA shift)
// Rentang <= 62 hari -> 1 blok per hari. Lebih panjang (mis. tahunan) -> 1 blok per bulan.
// Hanya versi TERBARU yang diekspor: produksi per (tanggal, shift), Stok WIP per tanggal.
const { createWorkbook } = require('./xlsx');
const { computeLokasiShare } = require('./kampungLokasiServer');
const { buildProduksiFull, buildWipFull, isFilled, dec, computeStokShare, fbRendemen } = require('./detailData');

const GREEN = '178A43';
const LGREEN = 'D6EFE0';
const GREY = 'F3F4F6';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MAX_DAY_COLUMNS = 62; // di atas ini dikelompokkan per bulan
const WIP_DAY = 'HARIAN'; // nilai `shift` untuk Stok WIP (1 data per hari, tanpa shift)

const FMT_PCS = '#,##0';
const FMT_M3 = '#,##0.0000';
const FMT_SHARE = '0.00"%"'; // nilai disimpan sebagai angka persen (12.5 -> tampil 12.50%)
// Warna diagram per ketebalan 2.5 / 2.7 / 3.6 / 4.6 (sama dengan THICKNESS_COLORS di client PieChart.jsx)
const PIE_COLORS = ['178A43', 'D97706', '2563EB', '9333EA'];

// Bagian/baris yang berupa stok (snapshot): tidak dijumlahkan antar shift/hari.
const SNAP_SECTION = /^(6\. Stok Plywood|12\. Stok Barang Jadi)/;
const SNAP_REPAIR_ROW = /^(Stok|Sudah Repair|WIP)/;
// 7.1: hanya Wip Awal/Akhir (stok) yang snapshot; Supply Out/In & Hasil Repair adalah aliran -> dijumlahkan.
// Label lama (sebelum revisi Desember 2026) tetap diperlakukan sebagai snapshot.
const SNAP_ROW = /^(WIP Log|Log Belum Kupas|Stok Awal di Kampung|Sdh Rpr Blm Masuk|Belum Rpr$|Supply Keluar|Supply Masuk|Stok Akhir di Kampung)/;
const SNAP_GROUP = /^(WIP F\/B Green|Wip (Awal|Akhir) di Kampung)/;
const isRepairSection = (t) => t.startsWith('12–18');

const iso = (d) => d.toISOString().slice(0, 10);
// Stok Plywood (No. 6): kolom AKUMULASI = stok TERAKHIR di seluruh periode (stok adalah snapshot, tidak dijumlahkan)
const AKUM_LAST = /^6\. Stok Plywood/;
const cmpRec = (a, b) => (a.tanggal === b.tanggal ? a.shift.localeCompare(b.shift) : a.tanggal.localeCompare(b.tanggal));

// ---------------------------------------------------------------------------
// Periode & kolom
// ---------------------------------------------------------------------------
function makePeriods(from, to) {
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  const days = Math.round((b - a) / 86400000) + 1;
  const list = [];
  if (days <= MAX_DAY_COLUMNS) {
    for (let i = 0; i < days; i += 1) {
      const d = new Date(a.getTime() + i * 86400000);
      list.push({ key: iso(d), label: `${DAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` });
    }
    return { mode: 'day', list, keyOf: (t) => t };
  }
  let y = a.getUTCFullYear();
  let m = a.getUTCMonth();
  while (y < b.getUTCFullYear() || (y === b.getUTCFullYear() && m <= b.getUTCMonth())) {
    list.push({ key: `${y}-${String(m + 1).padStart(2, '0')}`, label: `${MONTHS[m]} ${y}` });
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }
  return { mode: 'month', list, keyOf: (t) => t.slice(0, 7) };
}

function bucketize(recs, periods, shifts) {
  const map = {};
  periods.list.forEach((p) => { map[p.key] = {}; shifts.forEach((s) => { map[p.key][s] = []; }); });
  recs.forEach((r) => {
    const cell = map[periods.keyOf(r.tanggal)];
    if (cell && cell[r.shift]) cell[r.shift].push(r);
  });
  return map;
}

const num = (v) => (Number.isFinite(v) ? v : 0);

// ---- Info penginput (sama seperti "Diinput oleh ..." di layar Detail) ----
function wibText(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
const auditCell = (name, when) => `${name || 'tidak tercatat'}${when ? `\n${wibText(when)}` : ''}`;

// Baris "DIINPUT OLEH" di bawah tabel (hanya mode harian; per kolom tanggal & shift)
function writeAudit(sh, r, lastCol, periods, shifts, buckets, { P0, stride, step, tail }) {
  fillRow(sh, r, lastCol, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
  sh.set(r, 0, 'DIINPUT OLEH', { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
  r += 1;
  [
    ['  Diinput oleh', (rec) => auditCell(rec.createdBy, rec.createdAt)],
    ['  Terakhir diubah oleh', (rec) => auditCell(rec.updatedBy || rec.createdBy, rec.updatedAt)],
  ].forEach(([label, fn]) => {
    sh.set(r, 0, label, { border: true });
    for (let c = 1; c < P0; c += 1) sh.style(r, c, { border: true });
    periods.list.forEach((p, pi) => {
      const c0 = P0 + pi * stride;
      shifts.forEach((sf, b) => {
        const rec = buckets[p.key][sf][0];
        sh.set(r, c0 + b * step, rec ? fn(rec) : '', { border: true, wrap: true, size: 9 });
        for (let k = 1; k < step; k += 1) sh.style(r, c0 + b * step + k, { border: true });
        sh.merge(r, c0 + b * step, r, c0 + b * step + step - 1);
      });
      for (let k = 0; k < tail; k += 1) sh.style(r, c0 + shifts.length * step + k, { border: true });
    });
    sh.height(r, 32);
    r += 1;
  });
  return r;
}

function topRows(sh, titleText, meta, lastCol) {
  sh.set(0, 0, 'LAPORAN EVALUASI HASIL PRODUKSI HARIAN — DETAIL', { bold: true, size: 14, color: '11251B' });
  sh.set(1, 0, titleText, { bold: true, size: 12 });
  sh.set(2, 0, `${meta.periode}  |  ${meta.shiftLabel}`, { size: 10, color: '4B5563' });
  sh.set(3, 0, meta.note, { size: 9, color: '6B7280' });
  void lastCol;
}

function fillRow(sh, r, lastCol, spec) {
  for (let c = 0; c <= lastCol; c += 1) sh.style(r, c, spec);
}

// ---------------------------------------------------------------------------
// Sheet PRODUKSI
// ---------------------------------------------------------------------------
function buildProduksiLines(recs, logStock) {
  const master = buildProduksiFull({});
  const used = new Set();
  let anyRatio = false;
  const gradeUsed = new Set(); // index group No. 4 yang punya data (untuk blok persentase 4A)
  let stokUsed = false; // ada stok plywood terisi (untuk blok 6A)
  recs.forEach((rec) => {
    rec.full = buildProduksiFull(rec.form_data || {});
    rec.full.gradeShare.forEach((g, gi) => { if (g.m3 > 0) gradeUsed.add(gi); });
    if (rec.full.stokShare.m3 > 0) stokUsed = true;
    ['veneer', 'plywood'].forEach((proc) => {
      rec.full[proc].forEach((sec, si) => sec.groups.forEach((g, gi) => g.rows.forEach((r, ri) => {
        if (isFilled(r)) used.add(`${proc}|${si}|${gi}|${ri}`);
      })));
    });
    if (rec.full.ratios.some((x) => x.baseM3 > 0)) anyRatio = true;
  });
  const secUsed = (proc, si) => master[proc][si].groups.some((g, gi) => g.rows.some((_, ri) => used.has(`${proc}|${si}|${gi}|${ri}`)));

  const lines = [];
  const procs = [['veneer', 'Veneer', 'LINE PROSES VENEER'], ['plywood', 'Plywood', 'LINE PROSES PLYWOOD']];

  // Ringkasan Total
  lines.push({ kind: 'bar', label: 'RINGKASAN TOTAL' });
  procs.forEach(([proc, name]) => {
    const items = [];
    master[proc].forEach((sec, si) => {
      if (!sec.showTotal || !secUsed(proc, si)) return;
      items.push({
        kind: 'item',
        label: `  ${sec.title}`,
        snapshot: SNAP_SECTION.test(sec.title) || isRepairSection(sec.title),
        akumLast: AKUM_LAST.test(sec.title),
        get: (rec) => ({ pcs: rec.full[proc][si].pcs, m3: rec.full[proc][si].m3 }),
      });
    });
    if (items.length) { lines.push({ kind: 'sub', label: name }); lines.push(...items); }
  });

  // Line proses
  procs.forEach(([proc, , barTitle]) => {
    const body = [];
    master[proc].forEach((sec, si) => {
      if (!secUsed(proc, si)) return;
      const secSnap = SNAP_SECTION.test(sec.title);
      const isLogSec = proc === 'veneer' && logStock && sec.title.startsWith('1. Penerimaan Log');
      body.push({ kind: 'secbar', label: sec.title });
      if (isLogSec) body.push({ kind: 'logstock', label: '  Stok Awal Log', pick: (s) => s.awal });
      sec.groups.forEach((g, gi) => {
        const rowsUsed = g.rows.map((_, ri) => used.has(`${proc}|${si}|${gi}|${ri}`));
        if (!rowsUsed.some(Boolean)) return;
        if (g.title && !g.noSub) body.push({ kind: 'sub', label: g.title });
        g.rows.forEach((r, ri) => {
          if (!rowsUsed[ri]) return;
          const snapshot = secSnap || SNAP_ROW.test(r.label) || SNAP_GROUP.test(g.title || '') || (isRepairSection(sec.title) && SNAP_REPAIR_ROW.test(r.label));
          body.push({
            kind: 'item',
            label: `  ${r.label}`,
            snapshot,
            akumLast: AKUM_LAST.test(sec.title),
            textual: r.text !== undefined && !r.rend && !r.sum && !r.per,
            per: r.per?.unit,
            sum: r.sum?.unit,
            fb: !!r.fb,
            rend: !!r.rend,
            get: (rec) => rec.full[proc][si].groups[gi].rows[ri],
          });
        });
      });
      if (isLogSec) {
        body.push({ kind: 'logstock', label: '  Stok Akhir Log (Awal + Penerimaan − Input Rotary)', pick: (s) => s.akhir });
        body.push({ kind: 'logstock', label: '  Stok Akhir Log − Log Ø Besar (M³)', pick: (s) => ({ m3: s.akhirExBesarM3 }) });
      }
      if (sec.showTotal) {
        body.push({
          kind: 'total',
          label: '  Total',
          snapshot: secSnap || isRepairSection(sec.title),
          akumLast: AKUM_LAST.test(sec.title),
          get: (rec) => ({ pcs: rec.full[proc][si].pcs, m3: rec.full[proc][si].m3 }),
        });
      }
      // 4A — persentase tiap grade terhadap total M³ group-nya (aliran: dijumlahkan antar shift/hari)
      if (proc === 'plywood' && sec.title.startsWith('4. Hasil Packing') && gradeUsed.size) {
        body.push({ kind: 'secbar', label: '4A. Persentase Grade per Ketebalan (% dari total M³ group)' });
        master.gradeShare.forEach((grp, gi) => {
          if (!gradeUsed.has(gi)) return;
          body.push({ kind: 'sub', label: grp.title });
          grp.rows.forEach((row, ri) => body.push({
            kind: 'share',
            label: `  ${row.label}`,
            get: (rec) => { const g = rec.full.gradeShare[gi]; return { m3: g.rows[ri].m3, base: g.m3 }; },
          }));
        });
      }
      if (proc === 'plywood' && sec.title.startsWith('4. Hasil Packing') && anyRatio) {
        body.push({ kind: 'secbar', label: '5. Passing Ratio Plywood' });
        master.ratios.forEach((x, xi) => body.push({ kind: 'ratio', label: `  ${x.label}`, xi }));
      }
      // 6A — komposisi stok plywood per ketebalan (snapshot: data terakhir di periode)
      if (proc === 'plywood' && sec.title.startsWith('6. Stok Plywood') && stokUsed) {
        body.push({ kind: 'secbar', label: '6A. Komposisi Stok Plywood per Ketebalan (% dari total M³ stok)' });
        master.stokShare.items.forEach((it, ii) => body.push({
          kind: 'share',
          snapshot: true,
          akumLast: true,
          label: `  ${it.label}`,
          get: (rec) => ({ m3: rec.full.stokShare.items[ii].m3, base: rec.full.stokShare.m3 }),
        }));
      }
    });
    if (body.length) { lines.push({ kind: 'bar', label: barTitle }); lines.push(...body); }
  });
  return lines;
}

// Pembanding Lem: Resin/Tepung Shift A + B vs total yang diambil dari gudang (1 angka per hari, diisi di salah satu shift).
// Nilai input ASLI operator (sebelum koreksi selisih gudang) — dipakai blok pembanding.
const rawLem = (rec, key) => dec((rec.rawLem || rec.form_data?.pemakaianLem || {})[key]);
function lemPerShift(list, key) {
  return list.reduce((s, rec) => s + rawLem(rec, key), 0);
}

// Koreksi selisih: selisih = Gudang − (Shift A + B). Selisih ÷ jumlah shift ditambahkan ke tiap shift
// (kalau A+B LEBIH dari gudang, selisihnya negatif sehingga otomatis mengurangi). Resin & Tepung sendiri-sendiri.
// Hanya berlaku untuk hari yang gudangnya terisi; hasilnya dipakai di tabel (Resin, Tepung, Total Lem, Berat Labur).
function applyLemAdjust(produksi) {
  const byDay = {};
  produksi.forEach((rec) => { (byDay[rec.tanggal] = byDay[rec.tanggal] || []).push(rec); });
  const out = new Map();
  Object.values(byDay).forEach((list) => {
    const sorted = [...list].sort(cmpRec);
    const adj = {};
    [['resin', 'gudangResin'], ['tepung', 'gudangTepung']].forEach(([key, gKey]) => {
      let g = null;
      sorted.forEach((rec) => {
        const v = rec.form_data?.pemakaianLem?.[gKey];
        if (v !== undefined && v !== null && String(v).trim() !== '') g = dec(v);
      });
      if (g === null) return;
      const total = sorted.reduce((a, rec) => a + dec(rec.form_data?.pemakaianLem?.[key]), 0);
      adj[key] = (g - total) / sorted.length;
    });
    sorted.forEach((rec) => {
      const pl = rec.form_data?.pemakaianLem || {};
      const next = { ...pl };
      Object.keys(adj).forEach((key) => { next[key] = Math.round((dec(pl[key]) + adj[key]) * 100) / 100; });
      out.set(rec, { ...rec, rawLem: { resin: pl.resin, tepung: pl.tepung }, form_data: { ...rec.form_data, pemakaianLem: next } });
    });
  });
  return produksi.map((rec) => out.get(rec) || rec);
}
function gudangOf(list, key, lemKey) {
  // per tanggal ambil nilai gudang terisi terakhir (A/B bisa salah satu saja)
  const byDay = {};
  [...list].sort(cmpRec).forEach((rec) => {
    const v = rec.form_data?.pemakaianLem?.[key];
    if (v !== undefined && v !== null && String(v).trim() !== '') byDay[rec.tanggal] = dec(v);
  });
  const days = Object.keys(byDay);
  if (!days.length) return null;
  // Selisih hanya dihitung untuk hari yang gudangnya terisi (hari tanpa data gudang tidak ikut)
  const gudang = days.reduce((a, d) => a + byDay[d], 0);
  const pakai = list.filter((x) => byDay[x.tanggal] !== undefined).reduce((a, x) => a + rawLem(x, lemKey), 0);
  return { gudang, diff: pakai - gudang };
}

function writeLemCompare(sh, r0, periods, shifts, buckets, P0, blocks) {
  // Persis seperti Excel: 4 kolom x 4 baris di atas tiap hari, tanpa label.
  // Baris 1: Resin A | Resin B | Tepung A | Tepung B
  // Baris 2: Total Resin (A+B) | Resin Gudang | Total Tepung (A+B) | Tepung Gudang
  // Baris 3: - | Selisih Resin | - | Selisih Tepung
  // Baris 4: - | Selisih Resin / 2 | - | Selisih Tepung / 2
  const FMT = '#,##0.00;-#,##0.00;"-"';
  const put = (r, c, v) => sh.set(r, c, v === null || v === undefined ? '' : v, { border: true, h: 'right', numFmt: FMT });
  periods.list.forEach((p, pi) => {
    const c0 = P0 + pi * blocks * 2;
    const A = buckets[p.key][shifts[0]] || [];
    const B = buckets[p.key][shifts[1]] || [];
    const all = [...A, ...B];
    const res = [lemPerShift(A, 'resin'), lemPerShift(B, 'resin')];
    const tep = [lemPerShift(A, 'tepung'), lemPerShift(B, 'tepung')];
    const gr = gudangOf(all, 'gudangResin', 'resin');
    const gt = gudangOf(all, 'gudangTepung', 'tepung');
    put(r0, c0, res[0] || ''); put(r0, c0 + 1, res[1] || '');
    put(r0, c0 + 2, tep[0] || ''); put(r0, c0 + 3, tep[1] || '');
    put(r0 + 1, c0, res[0] + res[1] || ''); put(r0 + 1, c0 + 1, gr ? gr.gudang : '');
    put(r0 + 1, c0 + 2, tep[0] + tep[1] || ''); put(r0 + 1, c0 + 3, gt ? gt.gudang : '');
    put(r0 + 2, c0, ''); put(r0 + 2, c0 + 1, gr ? gr.diff : '');
    put(r0 + 2, c0 + 2, ''); put(r0 + 2, c0 + 3, gt ? gt.diff : '');
    put(r0 + 3, c0, ''); put(r0 + 3, c0 + 1, gr ? gr.diff / 2 : '');
    put(r0 + 3, c0 + 2, ''); put(r0 + 3, c0 + 3, gt ? gt.diff / 2 : '');
  });
  return r0 + 4;
}

function sheetProduksi(wb, meta, recs, periods, shifts, logStock) {
  const sh = wb.addSheet('Produksi');
  const blocks = shifts.length + (shifts.length > 1 ? 1 : 0);
  const P0 = 3; // kolom pertama blok periode
  const lastCol = P0 + periods.list.length * blocks * 2 - 1;
  topRows(sh, 'DETAIL PRODUKSI (Veneer & Plywood)', meta, lastCol);

  if (!recs.length) {
    sh.set(5, 0, 'Tidak ada data produksi pada periode ini.', { size: 10, color: '6B7280' });
    sh.width(0, 60);
    return;
  }
  const lines = buildProduksiLines(recs, logStock);
  const buckets = bucketize(recs, periods, shifts);

  // ---- pembanding lem (di atas tabel, tiap hari) — hanya mode harian & Shift A + B
  let H = 5;
  if (shifts.length > 1 && periods.mode === 'day') {
    const endR = writeLemCompare(sh, 5, periods, shifts, bucketize(recs, periods, shifts), P0, blocks);
    H = endR + 1;
  }
  const hs = { bold: true, fill: GREY, border: true, h: 'center', wrap: true };
  sh.width(0, 46); sh.width(1, 12); sh.width(2, 13);
  sh.set(H, 0, 'Control Point', hs); sh.merge(H, 0, H + 2, 0); sh.style(H + 1, 0, hs); sh.style(H + 2, 0, hs);
  sh.set(H, 1, 'AKUMULASI', { ...hs, fill: LGREEN }); sh.style(H, 2, { ...hs, fill: LGREEN }); sh.merge(H, 1, H + 1, 2);
  sh.style(H + 1, 1, { ...hs, fill: LGREEN }); sh.style(H + 1, 2, { ...hs, fill: LGREEN });
  sh.set(H + 2, 1, 'Pcs', { ...hs, fill: LGREEN }); sh.set(H + 2, 2, 'M³', { ...hs, fill: LGREEN });
  periods.list.forEach((p, pi) => {
    const c0 = P0 + pi * blocks * 2;
    sh.set(H, c0, p.label, hs);
    for (let k = 1; k < blocks * 2; k += 1) sh.style(H, c0 + k, hs);
    sh.merge(H, c0, H, c0 + blocks * 2 - 1);
    for (let b = 0; b < blocks; b += 1) {
      const bc = c0 + b * 2;
      const isTotal = b === shifts.length;
      const fill = isTotal ? LGREEN : GREY;
      sh.set(H + 1, bc, isTotal ? 'TOTAL' : shifts[b], { ...hs, fill });
      sh.style(H + 1, bc + 1, { ...hs, fill });
      sh.merge(H + 1, bc, H + 1, bc + 1);
      sh.set(H + 2, bc, 'Pcs', { ...hs, fill });
      sh.set(H + 2, bc + 1, 'M³', { ...hs, fill });
      sh.width(bc, 11); sh.width(bc + 1, 12);
    }
  });

  // ---- isi
  const allRecs = recs.filter((r) => shifts.includes(r.shift));
  const bd = { border: true };
  const numSpec = (fmt, extra) => ({ border: true, h: 'right', numFmt: fmt, ...extra });
  const ratioAgg = (list, xi) => {
    let good = 0; let base = 0;
    list.forEach((r) => { good += r.full.ratios[xi].goodM3; base += r.full.ratios[xi].baseM3; });
    return base > 0 ? (good / base) * 100 : null;
  };

  let r = H + 3;
  lines.forEach((ln) => {
    if (ln.kind === 'bar') {
      fillRow(sh, r, lastCol, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
      sh.set(r, 0, ln.label, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
      r += 1; return;
    }
    if (ln.kind === 'secbar') {
      fillRow(sh, r, lastCol, { bold: true, fill: LGREEN, border: true });
      sh.set(r, 0, ln.label, { bold: true, fill: LGREEN, border: true });
      r += 1; return;
    }
    if (ln.kind === 'sub') {
      fillRow(sh, r, lastCol, { bold: true, fill: GREY, border: true });
      sh.set(r, 0, ln.label, { bold: true, fill: GREY, border: true });
      r += 1; return;
    }
    if (ln.kind === 'logstock') {
      // Stok log fisik: hanya kolom AKUMULASI (semua shift, tidak per shift / per hari)
      fillRow(sh, r, lastCol, { border: true });
      sh.set(r, 0, ln.label, { border: true });
      const v = ln.pick(logStock);
      sh.set(r, 1, v.pcs === undefined ? '' : v.pcs, numSpec(FMT_PCS, { fill: LGREEN }));
      sh.set(r, 2, v.m3, numSpec(FMT_M3, { fill: LGREEN }));
      r += 1; return;
    }
    const strong = ln.kind === 'total';
    const base = strong ? { bold: true, fill: GREY } : {};
    sh.set(r, 0, ln.label, { border: true, ...base });

    // nilai satu sel (periode, shift)
    const cellVal = (list) => {
      if (!list.length) return null;
      // Passing Ratio hanya untuk kolom Total (A + B) & Akumulasi — tidak per shift
      if (ln.kind === 'ratio') return null;
      if (ln.kind === 'share') {
        // % = Σ M³ item ÷ Σ M³ total group. Stok (snapshot) -> pakai data terakhir saja.
        let partM3 = 0; let totalM3 = 0;
        (ln.snapshot ? [list[list.length - 1]] : list).forEach((rec) => { const g = ln.get(rec); partM3 += g.m3; totalM3 += g.base; });
        return { pct: totalM3 > 0 ? (partM3 / totalM3) * 100 : null, fmt: FMT_SHARE };
      }
      if (ln.fb) {
        const parts = {};
        list.forEach((rec) => Object.entries(ln.get(rec).fb || {}).forEach(([k, v]) => { parts[k] = (parts[k] || 0) + v; }));
        const { num: n, den: d } = fbRendemen(parts);
        return { pct: d > 0 ? (n / d) * 100 : null };
      }
      if (ln.per) {
        const n = list.reduce((s, rec) => s + dec(ln.get(rec).per?.num), 0);
        const d = list.reduce((s, rec) => s + dec(ln.get(rec).per?.den), 0);
        return { text: d > 0 && n > 0 ? `${(n / d).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ln.per}` : '' };
      }
      if (ln.sum) {
        const total = list.reduce((s, rec) => s + dec(ln.get(rec).sum?.v), 0);
        return { text: total ? `${total.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${ln.sum}` : '' };
      }
      if (ln.rend) {
        // Rendemen: Σ pembilang ÷ Σ penyebut (M³) — benar untuk shift, hari, rentang & akumulasi
        let num = 0; let den = 0;
        list.forEach((rec) => { const g = ln.get(rec).rend || {}; num += dec(g.num); den += dec(g.den); });
        return { pct: den > 0 ? (num / den) * 100 : null };
      }
      if (ln.textual) return periods.mode === 'day' ? { text: ln.get(list[list.length - 1]).text } : null;
      if (ln.snapshot) { const g = ln.get(list[list.length - 1]); return { pcs: dec(g.pcs), m3: dec(g.m3) }; }
      let pcs = 0; let m3 = 0;
      list.forEach((rec) => { const g = ln.get(rec); pcs += dec(g.pcs); m3 += dec(g.m3); });
      return { pcs, m3 };
    };
    const put = (c, v, fillOverride) => {
      const f = fillOverride ? { fill: fillOverride } : base;
      if (!v) { sh.set(r, c, '', { border: true, ...f }); sh.set(r, c + 1, '', { border: true, ...f }); return; }
      if (v.pct !== undefined) {
        sh.set(r, c, '', { border: true, ...f });
        sh.set(r, c + 1, v.pct === null ? '' : v.pct, numSpec(v.fmt || '#,##0.00', f));
        return;
      }
      if (v.text !== undefined) {
        sh.set(r, c, v.text || '', { border: true, h: 'right', ...f });
        sh.set(r, c + 1, '', { border: true, ...f });
        return;
      }
      sh.set(r, c, v.pcs || '', numSpec(FMT_PCS, f));
      sh.set(r, c + 1, v.m3 || '', numSpec(FMT_M3, f));
    };

    // Rendemen F/B hanya untuk TOTAL (A + B) dan AKUMULASI, tidak per shift
    const bothShifts = (list) => new Set(list.map((x) => x.shift)).size > 1;

    // akumulasi
    if (ln.fb) put(1, shifts.length > 1 ? cellVal(allRecs) : null, LGREEN);
    else if (ln.kind === 'ratio') put(1, { pct: ratioAgg(allRecs, ln.xi) }, LGREEN);
    else if (ln.snapshot && ln.akumLast) {
      // stok terakhir yang terisi (shift terakhir bisa saja tidak mengisi stok)
      const desc = [...allRecs].sort(cmpRec).reverse();
      let v = null;
      for (const rec of desc) {
        const cand = cellVal([rec]);
        if (cand && (cand.pct ? cand.pct > 0 : dec(cand.pcs) || dec(cand.m3))) { v = cand; break; }
      }
      put(1, v, LGREEN);
    }
    else if (ln.snapshot || ln.textual) put(1, null, LGREEN);
    else put(1, cellVal(allRecs), LGREEN);

    periods.list.forEach((p, pi) => {
      const c0 = P0 + pi * blocks * 2;
      const vals = shifts.map((s) => (ln.fb ? null : cellVal(buckets[p.key][s])));
      vals.forEach((v, b) => put(c0 + b * 2, v));
      if (shifts.length > 1) {
        const tc = c0 + shifts.length * 2;
        const all = shifts.flatMap((s) => buckets[p.key][s]);
        if (ln.fb) put(tc, bothShifts(all) ? cellVal(all) : null, LGREEN);
        else if (ln.kind === 'ratio') put(tc, bothShifts(all) ? { pct: ratioAgg(all, ln.xi) } : null, LGREEN);
        else if ((ln.kind === 'share' && !ln.snapshot) || ln.rend) put(tc, cellVal(shifts.flatMap((s) => buckets[p.key][s])), LGREEN);
        else if (ln.snapshot || ln.textual) put(tc, null, LGREEN);
        else if (ln.sum || ln.per) put(tc, cellVal(shifts.flatMap((s) => buckets[p.key][s])), LGREEN);
        else {
          const ok = vals.filter(Boolean);
          put(tc, ok.length ? { pcs: ok.reduce((a, v) => a + num(v.pcs), 0), m3: ok.reduce((a, v) => a + num(v.m3), 0) } : null, LGREEN);
        }
      }
    });
    r += 1;
  });

  // ---- catatan shift (hanya mode harian)
  if (periods.mode === 'day' && recs.some((x) => (x.catatan || '').trim())) {
    fillRow(sh, r, lastCol, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    sh.set(r, 0, 'CATATAN SHIFT', { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    r += 1;
    sh.set(r, 0, '  Catatan', bd);
    sh.style(r, 1, bd); sh.style(r, 2, bd);
    periods.list.forEach((p, pi) => {
      const c0 = P0 + pi * blocks * 2;
      shifts.forEach((s, b) => {
        const rec = buckets[p.key][s][0];
        sh.set(r, c0 + b * 2, rec ? (rec.catatan || '') : '', { border: true, wrap: true, size: 9 });
        sh.style(r, c0 + b * 2 + 1, { border: true });
        sh.merge(r, c0 + b * 2, r, c0 + b * 2 + 1);
      });
      if (shifts.length > 1) { sh.style(r, c0 + shifts.length * 2, bd); sh.style(r, c0 + shifts.length * 2 + 1, bd); }
    });
    sh.height(r, 60);
    r += 1;
  }

  if (periods.mode === 'day') {
    r = writeAudit(sh, r, lastCol, periods, shifts, buckets, { P0, stride: blocks * 2, step: 2, tail: shifts.length > 1 ? 2 : 0 });
  }

  sh.set(r + 1, 0, 'Keterangan: Akumulasi = jumlah seluruh shift di periode. Baris stok / WIP / repair (snapshot) tidak dijumlahkan (kecuali 6. Stok Plywood: Akumulasi = stok terakhir di periode)'
    + (periods.mode === 'month' ? '; per bulan menampilkan data terakhir di bulan itu.' : '.')
    + (logStock ? ' Stok Awal/Akhir Log: hanya kolom Akumulasi, dihitung dari semua shift.' : ''), { size: 9, color: '6B7280' });
  sh.freezeAt(H + 3, P0);
}

// ---------------------------------------------------------------------------
// Sheet DIAGRAM STOK PLYWOOD (No. 6): tabel komposisi per ketebalan + diagram lingkaran (pie) native Excel.
// Satu blok per periode (hari / bulan) yang punya stok, memakai data stok TERAKHIR di periode itu.
// ---------------------------------------------------------------------------
function sheetStokDiagram(wb, meta, recs, periods, shifts) {
  const sh = wb.addSheet('Diagram Stok Plywood');
  topRows(sh, 'DIAGRAM KOMPOSISI STOK PLYWOOD (No. 6) PER KETEBALAN', meta, 12);
  sh.width(0, 18); sh.width(1, 12); sh.width(2, 14); sh.width(3, 16); sh.width(4, 3);
  for (let c = 5; c <= 12; c += 1) sh.width(c, 10);

  const buckets = bucketize(recs, periods, shifts);
  const blocks = [];
  periods.list.forEach((p) => {
    let pick = null;
    let share = null;
    shifts.flatMap((s) => buckets[p.key][s]).forEach((rec) => {
      const sv = computeStokShare(rec.form_data?.stokPlywood);
      if (sv.m3 > 0) { pick = rec; share = sv; }
    });
    if (share) blocks.push({ p, rec: pick, share });
  });
  // Blok AKUMULASI: stok terakhir di seluruh rentang (hanya kalau periode > 1 kolom)
  if (blocks.length > 1) blocks.unshift({ ...blocks[blocks.length - 1], p: { label: 'AKUMULASI' } });
  if (!blocks.length) {
    sh.set(5, 0, 'Tidak ada data stok plywood pada periode ini.', { size: 10, color: '6B7280' });
    return;
  }

  const hs = { bold: true, fill: GREY, border: true, h: 'center', wrap: true };
  const BLOCK_H = 15;
  let r = 5;
  blocks.forEach(({ p, rec, share }) => {
    fillRow(sh, r, 12, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    sh.set(r, 0, `${p.label} — stok terakhir: ${rec.tanggal} ${rec.shift}`, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    ['Ketebalan', 'Pcs', 'M³', '% dari total'].forEach((h, c) => sh.set(r + 1, c, h, hs));
    share.items.forEach((it, i) => {
      const rr = r + 2 + i;
      sh.set(rr, 0, it.label, { border: true });
      sh.set(rr, 1, it.pcs || '', { border: true, h: 'right', numFmt: FMT_PCS });
      sh.set(rr, 2, it.m3 || '', { border: true, h: 'right', numFmt: FMT_M3 });
      sh.set(rr, 3, share.m3 > 0 ? it.m3 / share.m3 : '', { border: true, h: 'right', numFmt: '0.00%' });
    });
    const tr = r + 2 + share.items.length;
    const tot = { border: true, bold: true, fill: GREY, h: 'right' };
    sh.set(tr, 0, 'Total', { ...tot, h: 'left' });
    sh.set(tr, 1, share.pcs, { ...tot, numFmt: FMT_PCS });
    sh.set(tr, 2, share.m3, { ...tot, numFmt: FMT_M3 });
    sh.set(tr, 3, 1, { ...tot, numFmt: '0.00%' });

    sh.addPie({
      title: `Komposisi Stok Plywood — ${p.label}`,
      seriesName: 'M³',
      cats: share.items.map((it) => it.label),
      vals: share.items.map((it) => it.m3),
      catRange: [r + 2, 0, r + 1 + share.items.length, 0],
      valRange: [r + 2, 2, r + 1 + share.items.length, 2],
      from: [r + 1, 5],
      to: [r + BLOCK_H - 1, 13],
      colors: PIE_COLORS,
    });
    r += BLOCK_H;
  });
  sh.set(r, 0, 'Keterangan: persentase = M³ ketebalan (semua jenis kayu) ÷ total M³ stok plywood. Stok adalah snapshot, bukan dijumlahkan antar shift/hari.', { size: 9, color: '6B7280' });
}

// ---------------------------------------------------------------------------
// Sheet BELUM REPAIR PER LOKASI (No. 7.1): 17 lokasi posisi stok + ratio (%) + grafik batang teks + diagram lingkaran.
// Satu blok per periode (hari / bulan) yang punya rincian, memakai data TERAKHIR di periode itu (snapshot, bukan dijumlah).
// Diagram lingkaran = 6 lokasi terbesar + "Lainnya" (17 irisan terlalu rapat untuk dibaca); tabel tetap memuat semua lokasi.
// ---------------------------------------------------------------------------
function sheetKampungLokasi(wb, meta, recs, periods, shifts) {
  const sh = wb.addSheet('Belum Repair per Lokasi');
  topRows(sh, 'BELUM REPAIR WIP AKHIR DI KAMPUNG PER LOKASI (No. 7.1)', meta, 13);
  sh.width(0, 6); sh.width(1, 18); sh.width(2, 14); sh.width(3, 12); sh.width(4, 34); sh.width(5, 3);
  sh.width(6, 24); sh.width(7, 12); sh.width(8, 12);
  for (let c = 9; c <= 13; c += 1) sh.width(c, 10);

  const buckets = bucketize(recs, periods, shifts);
  const blocks = [];
  periods.list.forEach((p) => {
    let pick = null;
    let share = null;
    shifts.flatMap((s) => buckets[p.key][s]).forEach((rec) => {
      const sv = computeLokasiShare(rec.form_data?.repairKampung?.akhirBelumRprLokasi);
      if (sv.total > 0) { pick = rec; share = sv; }
    });
    if (share) blocks.push({ p, rec: pick, share });
  });
  if (!blocks.length) {
    sh.set(5, 0, 'Tidak ada rincian Belum Repair per lokasi pada periode ini.', { size: 10, color: '6B7280' });
    return;
  }

  const hs = { bold: true, fill: GREY, border: true, h: 'center', wrap: true };
  const BLOCK_H = 27;
  let r = 5;
  blocks.forEach(({ p, rec, share }) => {
    fillRow(sh, r, 13, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    sh.set(r, 0, `${p.label} — data terakhir: ${rec.tanggal} ${rec.shift}`, { bold: true, fill: GREEN, color: 'FFFFFF', size: 11 });
    ['No', 'Lokasi', 'Belum Repair (Pcs)', 'Ratio', 'Grafik'].forEach((h, c) => sh.set(r + 1, c, h, hs));

    const maxPcs = Math.max(...share.items.map((x) => x.pcs), 1);
    share.items.forEach((it, i) => {
      const rr = r + 2 + i;
      sh.set(rr, 0, it.no, { border: true, h: 'center' });
      sh.set(rr, 1, it.label, { border: true });
      sh.set(rr, 2, it.pcs || '', { border: true, h: 'right', numFmt: FMT_PCS });
      sh.set(rr, 3, share.total > 0 && it.pcs > 0 ? it.pcs / share.total : '', { border: true, h: 'right', numFmt: '0.00%' });
      // grafik batang teks (tanpa mesin chart tambahan): panjang relatif terhadap lokasi terbesar
      sh.set(rr, 4, it.pcs > 0 ? '█'.repeat(Math.max(1, Math.round((it.pcs / maxPcs) * 22))) : '', { border: true, color: GREEN, size: 9 });
    });
    const tr = r + 2 + share.items.length;
    const tot = { border: true, bold: true, fill: GREY, h: 'right' };
    sh.set(tr, 0, '', { ...tot, h: 'left' });
    sh.set(tr, 1, 'Total', { ...tot, h: 'left' });
    sh.set(tr, 2, share.total, { ...tot, numFmt: FMT_PCS });
    sh.set(tr, 3, 1, { ...tot, numFmt: '0.00%' });
    sh.set(tr, 4, '', tot);

    // Diagram lingkaran: tabel bantu (6 terbesar + Lainnya) di kanan, lalu pie di atasnya
    const n = share.chart.length;
    const hr = r + 16;
    ['Diagram: Lokasi', 'Pcs', '%'].forEach((h, c) => sh.set(hr, 6 + c, h, hs));
    share.chart.forEach((it, i) => {
      sh.set(hr + 1 + i, 6, it.label, { border: true });
      sh.set(hr + 1 + i, 7, it.value, { border: true, h: 'right', numFmt: FMT_PCS });
      sh.set(hr + 1 + i, 8, it.value / share.total, { border: true, h: 'right', numFmt: '0.00%' });
    });
    sh.addPie({
      title: `Belum Repair per Lokasi — ${p.label}`,
      seriesName: 'Pcs',
      cats: share.chart.map((it) => it.label),
      vals: share.chart.map((it) => it.value),
      catRange: [hr + 1, 6, hr + n, 6],
      valRange: [hr + 1, 7, hr + n, 7],
      from: [r + 1, 6],
      to: [r + 15, 13],
      colors: share.chart.map((it) => it.color),
    });
    r += BLOCK_H;
  });
  sh.set(r, 0, 'Keterangan: ratio = Pcs lokasi ÷ total Belum Repair Wip Akhir di Kampung. Data adalah snapshot (bukan dijumlahkan antar shift/hari). Diagram: 6 lokasi terbesar + Lainnya.', { size: 9, color: '6B7280' });
}

// ---------------------------------------------------------------------------
// Sheet WIP (F/B, Core, Plywood)
// ---------------------------------------------------------------------------
function sheetWip(wb, meta, recs, periods, shifts, tab, sheetName) {
  const sh = wb.addSheet(sheetName);
  const master = buildWipFull({}, tab);
  const used = new Set();
  recs.forEach((rec) => {
    rec.full = rec.full || {};
    rec.full[tab] = buildWipFull(rec.wip_data || {}, tab);
    rec.full[tab].sections.forEach((sec, si) => sec.groups.forEach((g, gi) => g.rows.forEach((r, ri) => {
      if (isFilled(r)) used.add(`${si}|${gi}|${ri}`);
    })));
  });
  const P0 = 1;
  const per = 3; // Pcs | M3 | Keterangan
  const lastCol = P0 + periods.list.length * shifts.length * per - 1;
  topRows(sh, `${master.title} — snapshot per hari`, meta, lastCol);
  if (!used.size) {
    sh.set(5, 0, 'Tidak ada data pada periode ini.', { size: 10, color: '6B7280' });
    sh.width(0, 60);
    return;
  }
  const buckets = bucketize(recs, periods, shifts);
  const H = 5;
  const hs = { bold: true, fill: GREY, border: true, h: 'center', wrap: true };
  sh.width(0, 46);
  sh.set(H, 0, 'Items', hs); sh.merge(H, 0, H + 2, 0); sh.style(H + 1, 0, hs); sh.style(H + 2, 0, hs);
  periods.list.forEach((p, pi) => {
    const c0 = P0 + pi * shifts.length * per;
    sh.set(H, c0, p.label, hs);
    for (let k = 1; k < shifts.length * per; k += 1) sh.style(H, c0 + k, hs);
    sh.merge(H, c0, H, c0 + shifts.length * per - 1);
    shifts.forEach((s, b) => {
      const bc = c0 + b * per;
      sh.set(H + 1, bc, s === WIP_DAY ? 'Stok Akhir Hari' : s, hs); sh.style(H + 1, bc + 1, hs); sh.style(H + 1, bc + 2, hs);
      sh.merge(H + 1, bc, H + 1, bc + per - 1);
      sh.set(H + 2, bc, 'Pcs', hs); sh.set(H + 2, bc + 1, 'M³', hs); sh.set(H + 2, bc + 2, 'Keterangan', hs);
      sh.width(bc, 10); sh.width(bc + 1, 11); sh.width(bc + 2, 16);
    });
  });

  let r = H + 3;
  master.sections.forEach((sec, si) => {
    const gUsed = (ri) => used.has(`${si}|0|${ri}`);
    if (!sec.groups[0].rows.some((_, ri) => gUsed(ri))) return;
    fillRow(sh, r, lastCol, { bold: true, fill: LGREEN, border: true });
    sh.set(r, 0, sec.title, { bold: true, fill: LGREEN, border: true });
    r += 1;
    const writeLine = (label, strong, getter) => {
      const base = strong ? { bold: true, fill: GREY } : {};
      sh.set(r, 0, label, { border: true, ...base });
      periods.list.forEach((p, pi) => {
        shifts.forEach((s, b) => {
          const c = P0 + pi * shifts.length * per + b * per;
          const list = buckets[p.key][s];
          const g = list.length ? getter(list[list.length - 1]) : null; // snapshot: data terakhir di periode
          sh.set(r, c, g && dec(g.pcs) ? dec(g.pcs) : '', { border: true, h: 'right', numFmt: FMT_PCS, ...base });
          sh.set(r, c + 1, g && dec(g.m3) ? dec(g.m3) : '', { border: true, h: 'right', numFmt: FMT_M3, ...base });
          sh.set(r, c + 2, g && g.ket ? g.ket : '', { border: true, size: 9, ...base });
        });
      });
      r += 1;
    };
    sec.groups[0].rows.forEach((row, ri) => {
      if (!gUsed(ri)) return;
      writeLine(`  ${row.label}`, false, (rec) => rec.full[tab].sections[si].groups[0].rows[ri]);
    });
    writeLine('  Total', true, (rec) => ({ pcs: rec.full[tab].sections[si].pcs, m3: rec.full[tab].sections[si].m3 }));
  });
  if (periods.mode === 'day') {
    r = writeAudit(sh, r, lastCol, periods, shifts, buckets, { P0, stride: shifts.length * per, step: per, tail: 0 });
  }
  sh.set(r + 1, 0, 'Keterangan: stok WIP diinput 1x per hari (stok akhir hari, tanpa shift) dan tidak dijumlahkan antar hari'
    + (periods.mode === 'month' ? '; per bulan menampilkan data terakhir di bulan itu.' : '.'), { size: 9, color: '6B7280' });
  sh.freezeAt(H + 3, P0);
}

// ---------------------------------------------------------------------------
// Sheet LOG INPUT: siapa menginput / mengubah tiap laporan (semua periode)
// ---------------------------------------------------------------------------
function sheetLog(wb, meta, produksi, wip, scope) {
  const sh = wb.addSheet('Log Input');
  topRows(sh, 'LOG INPUT — siapa menginput & mengubah laporan', meta, 7);
  const cols = [['Jenis', 11], ['Tanggal', 12], ['Shift', 10], ['Diinput oleh', 22], ['Waktu input', 20], ['Terakhir diubah oleh', 22], ['Waktu diubah', 20], ['Catatan', 40]];
  const hs = { bold: true, fill: GREY, border: true, h: 'center', wrap: true };
  const H = 5;
  cols.forEach(([label, w], c) => { sh.set(H, c, label, hs); sh.width(c, w); });
  const rows = [
    ...(scope !== 'wip' ? produksi.map((x) => ({ jenis: 'Produksi', x })) : []),
    ...(scope !== 'produksi' ? wip.map((x) => ({ jenis: 'Stok WIP', x })) : []),
  ].sort((a, b) => cmpRec(a.x, b.x) || a.jenis.localeCompare(b.jenis));
  rows.forEach(({ jenis, x }, i) => {
    const r = H + 1 + i;
    const v = [jenis, x.tanggal, x.shift === WIP_DAY ? '-' : x.shift, x.createdBy || 'tidak tercatat', wibText(x.createdAt), x.updatedBy || x.createdBy || 'tidak tercatat', wibText(x.updatedAt), x.catatan || ''];
    v.forEach((val, c) => sh.set(r, c, val, { border: true, wrap: c === 7, size: c === 7 ? 9 : 10 }));
  });
  if (!rows.length) sh.set(H + 1, 0, 'Tidak ada data pada periode ini.', { size: 10, color: '6B7280' });
  else sh.autoFilter(H, 0, H + rows.length, cols.length - 1);
  sh.freezeAt(H + 1, 0);
}

// ---------------------------------------------------------------------------
// Entry point
//   scope: 'produksi' | 'wip' | 'semua'      shift: 'ALL' | 'SHIFT A' | 'SHIFT B'
// ---------------------------------------------------------------------------
function buildDetail({ from, to, shift = 'ALL', scope, produksi, wip, logStock = null }) {
  const wb = createWorkbook();
  const periods = makePeriods(from, to);
  const shifts = shift === 'ALL' ? ['SHIFT A', 'SHIFT B'] : [shift];
  const meta = {
    periode: `Periode: ${from} s/d ${to}`,
    shiftLabel: shift === 'ALL' ? 'Semua Shift (A + B)' : shift,
    note: periods.mode === 'month'
      ? 'Rentang panjang: kolom dikelompokkan per bulan.'
      : 'Kolom per tanggal: Shift A, Shift B, dan Total hari (Stok WIP: satu kolom per hari).',
  };
  const inRange = (x) => x.tanggal >= from && x.tanggal <= to && shifts.includes(x.shift);
  const p = applyLemAdjust(produksi).filter(inRange).sort(cmpRec);
  // Stok WIP tidak punya shift: ikut semua tanggal di periode, filter shift tidak berlaku
  const wipShifts = [WIP_DAY];
  const w = wip.filter((x) => x.tanggal >= from && x.tanggal <= to).sort(cmpRec);
  const metaWip = { ...meta, shiftLabel: 'Stok WIP per hari (tanpa shift)' };

  if (scope === 'produksi' || scope === 'semua') {
    sheetProduksi(wb, meta, p, periods, shifts, logStock);
    sheetStokDiagram(wb, meta, p, periods, shifts);
    sheetKampungLokasi(wb, meta, p, periods, shifts);
  }
  if (scope === 'wip' || scope === 'semua') {
    sheetWip(wb, metaWip, w, periods, wipShifts, 'fb', 'WIP FB');
    sheetWip(wb, metaWip, w, periods, wipShifts, 'core', 'WIP Core');
    sheetWip(wb, metaWip, w, periods, wipShifts, 'plywood', 'WIP Plywood');
  }
  sheetLog(wb, scope === 'wip' ? metaWip : meta, p, w, scope);
  return wb.toBuffer();
}

module.exports = { buildDetail };
