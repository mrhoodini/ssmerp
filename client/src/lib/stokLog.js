// Helper Inventory Log (Input Stok Log & Laporan Stok Log)
const nfInt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const nfVol = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const fmtPcs = (v) => (v === null || v === undefined || v === '' ? '-' : nfInt.format(Number(v)));
export const fmtVol = (v) => (v === null || v === undefined || v === '' ? '-' : nfVol.format(Number(v)));
export const fmtDia = (v) => (v === null || v === undefined ? '-' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export const normNoInduk = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();

// Banyak No Induk dalam satu teks (dipisah spasi / koma / titik koma / baris baru)
export function splitNos(text) {
  return [...new Set((String(text || '').toUpperCase().match(/[^\s,;]+/g) || []).map(normNoInduk).filter(Boolean))];
}

// No Induk berikutnya: "2933" -> "2934"; selain angka -> kosong
export function nextNoInduk(prev) {
  const m = /^(\D*?)(\d+)(\D*)$/.exec(normNoInduk(prev));
  if (!m) return '';
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}${m[3]}`;
}

export const draftKeyLog = (userId) => `ssmerp_draft_stoklog_u${userId || 'x'}_`;

export const STATUS_CLASS = { Stok: 'stok', Sebagian: 'part', Keluar: 'out', Jual: 'jual', 'Keluar + Jual': 'both' };

// ---- Rincian penerimaan per diameter (SSM Rekap Volume) ----
// Desember 2026: diameter 20 dan 21–24 digabung jadi 20–24.
export const BANDS = ['19', '20 - 24', '25 - 29', '30 - 39', '40 Up', '50 Up'];
const LEGACY_BANDS = { 20: '20 - 24', '21 - 24': '20 - 24' };
const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
export const fmtRp = (v) => (v === null || v === undefined || v === '' ? '-' : nf0.format(Math.round(Number(v))));
export const toNum = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

// Isian lama (draft di browser / data sebelum Desember 2026) memakai nama diameter 20 / 21 - 24 -> pindah ke 20 - 24
export function fixBands(bands) {
  const out = {};
  Object.entries(bands || {}).forEach(([b, x]) => {
    const k = LEGACY_BANDS[b] || b;
    if (!out[k]) { out[k] = { ...x }; return; }
    // dua diameter lama digabung: Btg, Qty, Total dijumlah, Price = Total ÷ Qty
    const y = out[k];
    const tot = (z) => (toNum(z.total) > 0 ? toNum(z.total) : toNum(z.qty) * toNum(z.price));
    const btg = toNum(y.btg) + toNum(x.btg);
    const qty = Math.round((toNum(y.qty) + toNum(x.qty)) * 1000) / 1000;
    const total = Math.round(tot(y) + tot(x));
    out[k] = { btg: btg ? String(btg) : '', qty: qty ? String(qty) : '', total: total ? String(total) : '', price: qty > 0 && total ? String(Math.round(total / qty)) : '', src: 'total' };
  });
  return out;
}

// Ubah satu isian diameter. Total dan Price saling mengisi otomatis, dua-duanya tetap bisa diketik:
//   ketik Price  -> Total = Qty × Price
//   ketik Total  -> Price = Total ÷ Qty
//   ubah Qty     -> yang dihitung ulang adalah lawan dari yang terakhir diketik (Total atau Price)
export function setBandValue(x0, f, val) {
  const x = { ...(x0 || {}), [f]: val };
  const q = toNum(x.qty);
  const autoTotal = () => { x.total = q > 0 && toNum(x.price) > 0 ? String(Math.round(q * toNum(x.price))) : ''; };
  const autoPrice = () => { if (q > 0 && toNum(x.total) > 0) x.price = String(Math.round(toNum(x.total) / q)); };
  if (f === 'price') { x.src = 'price'; autoTotal(); }
  else if (f === 'total') { x.src = 'total'; autoPrice(); }
  else if (f === 'qty') { if (x.src === 'total' && toNum(x.total) > 0) autoPrice(); else autoTotal(); }
  return x;
}

// bands: { '20 - 24': { btg, qty, price, total, src } } (nilai teks dari form)
export function hitungBands(bands) {
  let btg = 0; let qty = 0; let total = 0;
  const per = {};
  BANDS.forEach((b) => {
    const x = bands[b] || {};
    const bt = Math.round(toNum(x.btg)); const q = toNum(x.qty); const pr = Math.round(toNum(x.price));
    const typed = Math.round(toNum(x.total));
    const t = typed > 0 ? typed : Math.round(q * pr);
    per[b] = { btg: bt, qty: q, price: pr, total: t, auto: Math.round(q * pr) };
    btg += bt; qty += q; total += t;
  });
  const pph = Math.round(total * 0.0025);
  return { per, btg, qty: Math.round(qty * 1000) / 1000, total, pph, net: total - pph };
}
export const rincianToBands = (rincian) => {
  const o = {};
  (rincian || []).forEach((x) => {
    const total = x.total ?? Math.round(toNum(x.qty) * toNum(x.price));
    o[x.b] = {
      btg: String(x.btg), qty: String(x.qty), price: String(x.price), total: total ? String(total) : '',
      src: Math.round(toNum(x.qty) * toNum(x.price)) !== Math.round(toNum(total)) ? 'total' : 'price',
    };
  });
  return fixBands(o);
};
export const bandsToRincian = (bands) => {
  const h = hitungBands(bands);
  return BANDS
    .filter((b) => bands[b] && (toNum(bands[b].btg) > 0 || toNum(bands[b].qty) > 0))
    .map((b) => ({ b, btg: bands[b].btg, qty: String(bands[b].qty).replace(',', '.'), price: String(h.per[b].price), total: String(h.per[b].total) }));
};
