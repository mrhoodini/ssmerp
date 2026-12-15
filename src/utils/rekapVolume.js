// ---------------------------------------------------------------------------
// Rincian penerimaan log per No Induk — sama dengan Excel "SSM Rekap Volume 2026":
//   per kelompok diameter: Btg (pcs), Qty (volume m³), Price (Rp per m³), Total (Rp)
//   Total diameter = Qty × Price, KECUALI operator mengetik Total sendiri (dari nota) -> Total itu yang dipakai
//   dan Price = Total ÷ Qty. Total = jumlah semua diameter; PPh 22 = 0,25% dari Total; Net Payment = Total − PPh;
//   Outstanding = Net − Payment.
// Desember 2026: diameter 20 dan 21–24 digabung jadi 20–24 (data lama ikut dipindah, lihat LEGACY_BANDS).
// ---------------------------------------------------------------------------
const BANDS = ['19', '20 - 24', '25 - 29', '30 - 39', '40 Up', '50 Up'];
const LEGACY_BANDS = { 20: '20 - 24', '21 - 24': '20 - 24' };
const PPH_RATE = 0.0025;

const r3 = (v) => Math.round((Number(v) + Number.EPSILON) * 1000) / 1000;
const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const bandOf = (b) => LEGACY_BANDS[String(b ?? '').trim()] || String(b ?? '').trim();

// Rapikan rincian dari form / database: [{ b, btg, qty, price, total }] hanya untuk diameter yang terisi, urut sesuai BANDS.
// Nama diameter lama (20, 21 - 24) dipindah ke 20 - 24; kalau dua-duanya ada, digabung (Btg, Qty, Total dijumlah).
function normRincian(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const acc = {};
  for (const x of list) {
    if (!x) continue;
    const b = bandOf(x.b);
    if (!BANDS.includes(b)) continue;
    const btg = Math.round(num(x.btg));
    const qty = r3(num(x.qty));
    const price = num(x.price);
    const typed = Math.round(num(x.total));
    const total = typed > 0 ? typed : Math.round(qty * price);
    const a = acc[b] || (acc[b] = { btg: 0, qty: 0, total: 0, price: 0, n: 0 });
    a.btg += btg; a.qty = r3(a.qty + qty); a.total += total; a.price = price; a.n += 1;
  }
  const out = [];
  for (const b of BANDS) {
    const a = acc[b];
    if (!a || !(a.btg > 0 || a.qty > 0)) continue;
    // Price satu baris = Price yang diketik; hasil gabungan / Total diketik -> Total ÷ Qty
    const fromTotal = a.qty > 0 && a.total > 0 && (a.n > 1 || Math.round(a.qty * a.price) !== a.total);
    const price = fromTotal ? Math.round(a.total / a.qty) : Math.round(a.price);
    out.push({ b, btg: a.btg, qty: a.qty, price, total: a.total });
  }
  return out;
}

function hitung(rincian, bayarTotal = 0) {
  const rows = normRincian(rincian);
  const btg = rows.reduce((a, x) => a + x.btg, 0);
  const qty = r3(rows.reduce((a, x) => a + x.qty, 0));
  const total = rows.reduce((a, x) => a + x.total, 0);
  const pph = Math.round(total * PPH_RATE);
  const net = total - pph;
  const bayar = Math.round(num(bayarTotal));
  return { rows, btg, qty, total, price: qty > 0 ? Math.round(total / qty) : 0, pph, net, bayar, outstanding: net - bayar };
}

// ---- Daftar harga log (pembanding saat input; disimpan di log_setting 'harga_log') ----
// Kolom harga mengikuti diameter utama di Input Stok Log.
const HARGA_KOLOM = ['20 - 24', '25 - 29', '30 - 39', '40 Up'];
const HARGA_AWAL = {
  berlaku: '2026-12-07',
  daerah: [
    { nama: 'LOKAL', harga: [1270000, 1370000, 1470000, 1570000] },
    { nama: 'BANYUMAS', harga: [1320000, 1420000, 1520000, 1620000] },
    { nama: 'BANJARNEGARA', harga: [1320000, 1420000, 1520000, 1620000] },
    { nama: 'WONOSOBO', harga: [1320000, 1450000, 1550000, 1650000] },
    { nama: 'JAWA BARAT', harga: [1320000, 1450000, 1550000, 1650000] },
  ],
};

module.exports = { BANDS, LEGACY_BANDS, PPH_RATE, r3, normRincian, hitung, HARGA_KOLOM, HARGA_AWAL };
