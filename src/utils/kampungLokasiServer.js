// SALINAN (CommonJS) dari client/src/lib/kampungLokasiWeb.js — dipakai export Excel DETAIL.
// PENTING: kalau menambah / mengubah lokasi, ubah KEDUA file ini.

const LOKASI_KAMPUNG = [
  { key: 'bedagas', label: 'Bedagas' },
  { key: 'danasri', label: 'Danasri' },
  { key: 'kalipancur', label: 'Kalipancur' },
  { key: 'karangbawang', label: 'Karangbawang' },
  { key: 'pengempon', label: 'Pengempon' },
  { key: 'pepedan', label: 'Pepedan' },
  { key: 'panunggalan', label: 'Panunggalan' },
  { key: 'plana', label: 'Plana' },
  { key: 'kelapa', label: 'Kelapa' },
  { key: 'tegal_pingen', label: 'Tegal Pingen' },
  { key: 'tetel', label: 'Tetel' },
  { key: 'kecombron', label: 'Kecombron' },
  { key: 'wlahar', label: 'Wlahar' },
  { key: 'larangan', label: 'Larangan' },
  { key: 'pesunggingan', label: 'Pesunggingan' },
  { key: 'udik', label: 'Udik' },
  { key: 'kejobong', label: 'Kejobong' },
];

const LOKASI_COLORS = ['178A43', '2563EB', 'D97706', '9333EA', 'DC2626', '0891B2']; // tanpa '#': format Excel
const LOKASI_LAINNYA_COLOR = '9CA3AF';
const LOKASI_TOP_N = 6;

const num = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

function computeLokasiShare(map) {
  const total = LOKASI_KAMPUNG.reduce((s, l) => s + num(map?.[l.key]), 0);
  const items = LOKASI_KAMPUNG.map((l, i) => {
    const pcs = num(map?.[l.key]);
    return { no: i + 1, key: l.key, label: l.label, pcs, pct: total > 0 ? (pcs / total) * 100 : 0 };
  });
  const ranked = [...items].filter((x) => x.pcs > 0).sort((a, b) => b.pcs - a.pcs);
  items.forEach((x) => { x.rank = ranked.findIndex((r) => r.key === x.key) + 1 || null; });

  const top = ranked.slice(0, LOKASI_TOP_N);
  const rest = ranked.slice(LOKASI_TOP_N);
  const chart = top.map((x, i) => ({ label: x.label, value: x.pcs, color: LOKASI_COLORS[i] }));
  const restSum = rest.reduce((s, x) => s + x.pcs, 0);
  if (restSum > 0) chart.push({ label: `Lainnya (${rest.length} lokasi)`, value: restSum, color: LOKASI_LAINNYA_COLOR });
  return { items, ranked, total, chart };
}

module.exports = { LOKASI_KAMPUNG, computeLokasiShare };
