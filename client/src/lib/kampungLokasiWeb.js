// Daftar 17 lokasi "Posisi Stok" Belum Repair di Kampung (urutan = sheet "posisi stok" di Excel Repair Kampung).
// PENTING: ada salinan CommonJS di src/utils/kampungLokasiServer.js (dipakai export Excel).
// Kalau menambah / mengubah lokasi, ubah KEDUA file ini.
//
// `key` disimpan di database (repairKampung.akhirBelumRprLokasi[key]) — JANGAN diubah setelah ada data,
// cukup ubah `label` kalau hanya ingin mengganti tulisan.

export const LOKASI_KAMPUNG = [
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

// Warna diagram lingkaran: 6 lokasi terbesar + "Lainnya"
export const LOKASI_COLORS = ['#178a43', '#2563eb', '#d97706', '#9333ea', '#dc2626', '#0891b2'];
export const LOKASI_LAINNYA_COLOR = '#9ca3af';
export const LOKASI_TOP_N = 6;

const num = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

// Ada minimal satu lokasi yang diisi? (angka 0 yang diketik sengaja juga dianggap "diisi")
export function lokasiHasData(map) {
  return LOKASI_KAMPUNG.some((l) => String(map?.[l.key] ?? '').trim() !== '');
}

export function sumLokasi(map) {
  return LOKASI_KAMPUNG.reduce((s, l) => s + num(map?.[l.key]), 0);
}

// Hasil: items (urutan tetap No. 1..17, lengkap dengan pct & peringkat), total,
// dan chart (lokasi terbesar + "Lainnya") siap pakai untuk PieChart.
export function computeLokasiShare(map) {
  const total = sumLokasi(map);
  const items = LOKASI_KAMPUNG.map((l, i) => {
    const pcs = num(map?.[l.key]);
    return { no: i + 1, key: l.key, label: l.label, pcs, pct: total > 0 ? (pcs / total) * 100 : 0 };
  });
  const ranked = [...items].filter((x) => x.pcs > 0).sort((a, b) => b.pcs - a.pcs);
  ranked.forEach((x, i) => { x.rank = i + 1; });
  items.forEach((x) => { x.rank = ranked.find((r) => r.key === x.key)?.rank || null; });

  const top = ranked.slice(0, LOKASI_TOP_N);
  const rest = ranked.slice(LOKASI_TOP_N);
  const color = {};
  top.forEach((x, i) => { color[x.key] = LOKASI_COLORS[i]; });
  const chart = top.map((x, i) => ({ key: x.key, label: x.label, value: x.pcs, color: LOKASI_COLORS[i] }));
  const restSum = rest.reduce((s, x) => s + x.pcs, 0);
  if (restSum > 0) {
    chart.push({ key: 'lainnya', label: `Lainnya (${rest.length} lokasi)`, value: restSum, color: LOKASI_LAINNYA_COLOR });
  }
  return { items, ranked, total, chart, color, filled: ranked.length };
}
