// ---------------------------------------------------------------------------
// Export Excel Rekap Volume — satu sheet per bulan, susunan sama dengan Excel "SSM Rekap Volume 2026":
//   Tgl | No Induk | No Pol | Jenis Kayu | Panjang (cm) | Supplier | Alamat | [Grouping] | Diameter (Btg, Qty, Price, Total) ... | Total |
//   PPh 22 (0.25%) | Net Payment | Payment (Date, Total) | Outstanding (Total)
// Diameter 20 - 24 (dulu 20 dan 21 - 24) s/d 50 Up selalu tampil seperti di Excel; diameter 19 dan kolom Grouping hanya ikut
// kalau bulan itu memang memakainya.
// ---------------------------------------------------------------------------
const { createWorkbook } = require('./xlsx');
const { monthsOf } = require('./stokLogExport');
const { BANDS, hitung } = require('./rekapVolume');
const { agingStok, todayYmd } = require('./stokLog');

const NAVY = '1D3A5E';
const NAVY2 = '2A4B7E';
const INK = '181C1F';
const MUTED = '52647C';
const TOT = 'EBF0F9';
const ALT = 'F9FBFD';
const WHITE = 'FFFFFF';
const F_INT = '#,##0';
const F_VOL = '#,##0.000';
const F_RP = '#,##0';
const F_DATE = 'dd/mm/yyyy';
const BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];

const serial = (ymd) => Math.round(new Date(`${ymd}T00:00:00Z`).getTime() / 86400000) + 25569;

function sheetBulan(wb, mo, rows, filt) {
  const items = rows.map((r) => ({ r, h: hitung(r.rincian, r.bayar_total) }));
  const bands = BANDS.filter((b) => b !== '19' || items.some((x) => x.h.rows.some((y) => y.b === b)));
  const useGrp = rows.some((r) => r.grouping);
  const sh = wb.addSheet(`${BULAN[mo.m - 1]} ${mo.y}`);

  // kolom: 0 Tgl, 1 No Induk, 2 No Pol, 3 Jenis Kayu, 4 Panjang (cm), 5 Supplier, 6 Alamat, [7 Grouping], lalu diameter x4,
  // Total x4, PPh, Net, Payment x2, Outstanding   (No Nota tidak dipakai lagi sejak Desember 2026)
  const fixed = ['Tgl', 'No Induk', 'No Pol', 'Jenis Kayu', 'Panjang (cm)', 'Supplier', 'Alamat'];
  if (useGrp) fixed.push('Grouping');
  if (filt) fixed.push('Umur (hari)');
  const cUmur = filt ? fixed.length - 1 : -1;
  const cBand = fixed.length;
  const cTot = cBand + bands.length * 4;
  const cPph = cTot + 4;
  const cNet = cPph + 1;
  const cPay = cNet + 1;
  const cOut = cPay + 2;
  const lastCol = cOut;

  [12, 9, 12, 12, 9, 24, 18, ...(useGrp ? [12] : []), ...(filt ? [10] : [])].forEach((w, c) => sh.width(c, w));
  for (let c = cBand; c <= lastCol; c += 1) sh.width(c, 12);
  for (let i = 0; i < bands.length + 1; i += 1) { sh.width(cBand + i * 4, 7); sh.width(cBand + i * 4 + 1, 9); }
  sh.width(cPay, 12);

  const span = (r, c1, c2, v, spec) => {
    sh.set(r, c1, v, spec);
    for (let c = c1 + 1; c <= c2; c += 1) sh.style(r, c, spec);
    if (c2 > c1) sh.merge(r, c1, r, c2);
  };
  span(1, 0, 8, 'CV. SINAR SENGON MAS', { bold: true, size: 14, color: NAVY });
  span(2, 0, 8, 'Kecombron, Bedagas, Kecamatan Pengadegan, Kabupaten Purbalingga', { size: 9, color: MUTED });
  span(3, 0, 8, 'Rincian Penerimaan log', { bold: true, size: 12, color: NAVY });
  span(4, 0, 8, `Periode  ${BULAN[mo.m - 1]} ${mo.y}`, { bold: true, color: INK });
  if (filt) span(5, 0, 8, `Hanya stok log yang belum keluar dengan umur lebih dari ${filt.min} hari (per ${filt.asOf.split('-').reverse().join('/')})`, { size: 9, color: MUTED });

  const head = { bold: true, color: WHITE, fill: NAVY, border: true, h: 'center', v: 'center', wrap: true };
  const sub = { bold: true, color: WHITE, fill: NAVY2, border: true, h: 'center' };
  fixed.forEach((t, c) => { sh.set(6, c, t, head); sh.style(7, c, head); sh.merge(6, c, 7, c); });
  const group = (c0, label, subs) => {
    span(6, c0, c0 + subs.length - 1, label, head);
    subs.forEach((t, i) => sh.set(7, c0 + i, t, sub));
  };
  bands.forEach((b, i) => group(cBand + i * 4, `Diameter ${b}`, ['Btg', 'Qty', 'Price', 'Total']));
  group(cTot, 'Total', ['Btg', 'Qty', 'Price', 'Total']);
  sh.set(6, cPph, 'PPh 22 (0.25%)', head); sh.style(7, cPph, head); sh.merge(6, cPph, 7, cPph);
  sh.set(6, cNet, 'Net Payment', head); sh.style(7, cNet, head); sh.merge(6, cNet, 7, cNet);
  group(cPay, 'Payment', ['Date', 'Total']);
  group(cOut, 'Outstanding', ['Total']);
  sh.height(6, 22);

  const cell = (fill, extra) => ({ color: INK, fill, border: true, ...extra });
  const T = { btg: 0, qty: 0, total: 0, pph: 0, net: 0, bayar: 0, out: 0 };
  const bandTot = bands.map(() => ({ btg: 0, qty: 0, total: 0 }));
  let r = 8;
  items.forEach(({ r: x, h }, i) => {
    const f = i % 2 ? ALT : WHITE;
    for (let c = 0; c <= lastCol; c += 1) sh.style(r, c, cell(f, {}));
    sh.set(r, 0, serial(x.tgl), cell(f, { h: 'center', numFmt: F_DATE }));
    const no = /^\d+$/.test(String(x.no_induk || '')) ? Number(x.no_induk) : x.no_induk || '';
    sh.set(r, 1, no, cell(f, { h: 'center' }));
    sh.set(r, 2, x.no_pol || '', cell(f, {}));
    sh.set(r, 3, x.jenis_kayu || '', cell(f, {}));
    sh.set(r, 4, x.panjang === null || x.panjang === undefined ? '' : Number(x.panjang), cell(f, { h: 'center', numFmt: Number.isInteger(Number(x.panjang)) ? '0' : '0.0' }));
    sh.set(r, 5, x.supplier || '', cell(f, {}));
    sh.set(r, 6, x.alamat || '', cell(f, {}));
    if (useGrp) sh.set(r, 7, x.grouping || '', cell(f, {}));
    if (filt) sh.set(r, cUmur, filt.umur.get(x.id), cell(f, { h: 'right', numFmt: F_INT }));
    bands.forEach((b, i2) => {
      const y = h.rows.find((z) => z.b === b);
      if (!y) return;
      const c0 = cBand + i2 * 4;
      sh.set(r, c0, y.btg, cell(f, { h: 'right', numFmt: F_INT }));
      sh.set(r, c0 + 1, y.qty, cell(f, { h: 'right', numFmt: F_VOL }));
      sh.set(r, c0 + 2, y.price, cell(f, { h: 'right', numFmt: F_RP }));
      sh.set(r, c0 + 3, y.total, cell(f, { h: 'right', numFmt: F_RP }));
      bandTot[i2].btg += y.btg; bandTot[i2].qty += y.qty; bandTot[i2].total += y.total;
    });
    sh.set(r, cTot, h.btg, cell(f, { h: 'right', bold: true, numFmt: F_INT }));
    sh.set(r, cTot + 1, h.qty, cell(f, { h: 'right', bold: true, numFmt: F_VOL }));
    sh.set(r, cTot + 2, h.price, cell(f, { h: 'right', bold: true, numFmt: F_RP }));
    sh.set(r, cTot + 3, h.total, cell(f, { h: 'right', bold: true, numFmt: F_RP }));
    sh.set(r, cPph, h.pph, cell(f, { h: 'right', numFmt: F_RP }));
    sh.set(r, cNet, h.net, cell(f, { h: 'right', numFmt: F_RP }));
    if (x.bayar_tgl) sh.set(r, cPay, serial(x.bayar_tgl), cell(f, { h: 'center', numFmt: F_DATE }));
    sh.set(r, cPay + 1, h.bayar, cell(f, { h: 'right', numFmt: F_RP }));
    sh.set(r, cOut, h.outstanding, cell(f, { h: 'right', numFmt: F_RP }));
    T.btg += h.btg; T.qty += h.qty; T.total += h.total; T.pph += h.pph; T.net += h.net; T.bayar += h.bayar; T.out += h.outstanding;
    r += 1;
  });

  const tot = { bold: true, color: NAVY, fill: TOT, border: true, h: 'right' };
  for (let c = 0; c <= lastCol; c += 1) sh.style(r, c, tot);
  sh.set(r, 0, 'Total', { ...tot, h: 'left' });
  bands.forEach((b, i2) => {
    const c0 = cBand + i2 * 4;
    const t = bandTot[i2];
    sh.set(r, c0, t.btg, { ...tot, numFmt: F_INT });
    sh.set(r, c0 + 1, Math.round(t.qty * 1000) / 1000, { ...tot, numFmt: F_VOL });
    sh.set(r, c0 + 2, t.qty > 0 ? Math.round(t.total / t.qty) : 0, { ...tot, numFmt: F_RP });
    sh.set(r, c0 + 3, t.total, { ...tot, numFmt: F_RP });
  });
  const qty = Math.round(T.qty * 1000) / 1000;
  sh.set(r, cTot, T.btg, { ...tot, numFmt: F_INT });
  sh.set(r, cTot + 1, qty, { ...tot, numFmt: F_VOL });
  sh.set(r, cTot + 2, qty > 0 ? Math.round(T.total / qty) : 0, { ...tot, numFmt: F_RP });
  sh.set(r, cTot + 3, T.total, { ...tot, numFmt: F_RP });
  sh.set(r, cPph, T.pph, { ...tot, numFmt: F_RP });
  sh.set(r, cNet, T.net, { ...tot, numFmt: F_RP });
  sh.set(r, cPay + 1, T.bayar, { ...tot, numFmt: F_RP });
  sh.set(r, cOut, T.out, { ...tot, numFmt: F_RP });
  sh.freezeAt(8, 2);
}

// minUmur (hari, opsional): hanya No Induk yang masih ada stok dan umurnya (sejak tgl masuk, per akhir periode / hari ini)
// lebih dari minUmur hari. Kolom "Umur (hari)" ikut ditampilkan.
async function buildRekapVolumeXlsx(db, from, to, minUmur = null) {
  const wb = createWorkbook();
  let filt = null;
  if (minUmur !== null && minUmur !== undefined) {
    const today = todayYmd();
    const asOf = to < today ? to : today;
    const ag = await agingStok(db, asOf);
    filt = { min: minUmur, asOf, umur: new Map(ag.rows.filter((x) => x.umur !== null && x.umur > minUmur).map((x) => [x.id, x.umur])) };
  }
  for (const mo of monthsOf(from, to)) {
    const r = await db.query(
      `SELECT id, to_char(tgl, 'YYYY-MM-DD') AS tgl, no_induk, no_pol, jenis_kayu, panjang::float8 AS panjang, supplier, alamat, grouping, rincian,
              to_char(bayar_tgl, 'YYYY-MM-DD') AS bayar_tgl, bayar_total::float8 AS bayar_total
         FROM log_masuk WHERE tgl >= $1 AND tgl <= $2 ORDER BY tgl, id`,
      [mo.from, mo.to]
    );
    sheetBulan(wb, mo, filt ? r.rows.filter((x) => filt.umur.has(x.id)) : r.rows, filt);
  }
  return wb.toBuffer();
}

module.exports = { buildRekapVolumeXlsx };
