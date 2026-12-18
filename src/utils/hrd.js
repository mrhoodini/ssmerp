// ---------------------------------------------------------------------------
// HRD: kehadiran, lembur & upah (Excel "Monitoring Kehadiran dan Upah 2026").
//
// Yang disimpan hanya status + jam masuk / pulang per karyawan per tanggal. Durasi, jam normatif, jam lembur,
// dan upah SELALU dihitung dari pengaturan yang berlaku di bulan itu (tabel hrd_pengaturan), jadi UMK baru di
// bulan Januari tidak mengubah laporan Desember.
//
// Rumus (sama dengan Excel, kecuali yang diberi tanda *):
//   Durasi kerja   = pulang - masuk                         (* lewat tengah malam: pulang + 24 jam)
//   Jam normatif   = jam di antara masuk & pulang normatif  (07.30 - 15.30)
//   Jam lembur     = pulang - jam pulang normatif           (> 15.30)
//   * Shift malam (masuk pada / sesudah jam pulang normatif): 8 jam pertama normatif, sisanya lembur.
//     Di Excel shift malam terhitung 0 jam / minus.
//   * Upah pokok   = UMK / hari kerja pembagi x hari dibayar (Hadir + Sakit / Izin / Cuti)
//     Di Excel setiap orang langsung mendapat UMK penuh walau baru masuk beberapa hari.
//   Potongan alpa  = hari alpa x potongan per hari
//   Upah lembur    = jam lembur x tarif flat per jam
//   Total          = upah pokok - potongan + upah lembur
// ---------------------------------------------------------------------------
const pool = require('../config/db');

const DEPARTEMEN = [
  { id: 'veneer_fb', nama: 'Veneer F/B' },
  { id: 'veneer_core', nama: 'Veneer Core' },
  { id: 'plywood', nama: 'Plywood' },
  { id: 'supporting', nama: 'Supporting' },
];
const DEPT_IDS = DEPARTEMEN.map((d) => d.id);
const namaDept = (id) => (id === 'borongan' ? 'Borongan' : DEPARTEMEN.find((d) => d.id === id)?.nama || id);

// Bagian borongan: upah = total pcs hari itu x harga per pcs : jumlah karyawan yang Hadir di bagian itu hari itu
const BORONGAN = [
  { id: 'boiler', nama: 'Boiler Borongan', harga: 'h_boiler' },
  { id: 'press_core', nama: 'Press Core', harga: 'h_press_core' },
  { id: 'repair_fb', nama: 'Repair Face Back', harga: 'h_repair_fb' },
  { id: 'repair_core', nama: 'Repair Core', harga: 'h_repair_core' },
];
const BORONGAN_IDS = BORONGAN.map((b) => b.id);
const namaBorongan = (id) => BORONGAN.find((b) => b.id === id)?.nama || id;
const MASA = ['tetap', 'training'];

const STATUS = ['H', 'S', 'I', 'C', 'K', 'A', 'L'];
const STATUS_LABEL = { H: 'Hadir', S: 'Sakit', I: 'Izin', C: 'Cuti', K: 'Kecelakaan Kerja', A: 'Alpa', L: 'Libur' };
// Status selain Hadir yang boleh diatur "dibayar" (Hadir selalu dibayar, Alpa tidak pernah)
const BISA_DIBAYAR = ['S', 'I', 'C', 'K', 'L'];

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const menit = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Satu hari kerja -> { durasi, normatif, lembur } dalam jam
function hitungJam(status, masuk, pulang, cfg) {
  const nol = { durasi: 0, normatif: 0, lembur: 0 };
  const m = menit(masuk);
  let p = menit(pulang);
  if (status !== 'H' || m === null || p === null || m === p) return nol;
  const jm = menit(cfg.jam_masuk);
  const jp = menit(cfg.jam_pulang);
  if (p < m) p += 1440; // pulang keesokan harinya
  const durasi = p - m;
  let normatif;
  let lembur;
  if (m >= jp) { // shift malam
    normatif = Math.min(durasi, jp - jm);
    lembur = cfg.lembur_malam ? durasi - normatif : 0;
  } else {
    normatif = Math.max(0, Math.min(p, jp) - Math.max(m, jm));
    lembur = Math.max(0, p - jp);
  }
  return { durasi: r2(durasi / 60), normatif: r2(normatif / 60), lembur: r2(lembur / 60) };
}

const upahHarian = (cfg) => cfg.umk / cfg.hari_pembagi;

// Upah satu karyawan dalam SATU bulan (satu pengaturan)
function hitungUpah(n, jamLembur, cfg) {
  const dibayar = n.H + BISA_DIBAYAR.reduce((a, s) => a + (cfg.dibayar.includes(s) ? n[s] : 0), 0);
  const pokok = Math.round(upahHarian(cfg) * dibayar); // tanpa batas: hari ke-26 dst. tetap dibayar sehari penuh
  const potongan = Math.round(n.A * cfg.potongan_alpa);
  const upahLembur = Math.round(jamLembur * cfg.tarif_lembur);
  return { dibayar, pokok, potongan, upahLembur, total: pokok - potongan + upahLembur };
}

// ---- Pengaturan per bulan ----
const CFG_COLS = `to_char(berlaku, 'YYYY-MM') AS bulan, umk::float8 AS umk, hari_pembagi::float8 AS hari_pembagi,
  to_char(jam_masuk, 'HH24:MI') AS jam_masuk, to_char(jam_pulang, 'HH24:MI') AS jam_pulang, tarif_lembur::float8 AS tarif_lembur,
  potongan_alpa::float8 AS potongan_alpa, lembur_malam, dibayar, updated_at, updated_by_name,
  COALESCE(umk_training, umk)::float8 AS umk_training, h_boiler::float8 AS h_boiler, h_press_core::float8 AS h_press_core,
  h_repair_fb::float8 AS h_repair_fb, h_repair_core::float8 AS h_repair_core`;

async function semuaPengaturan(db = pool) {
  return (await db.query(`SELECT ${CFG_COLS} FROM hrd_pengaturan ORDER BY berlaku`)).rows;
}
// Pengaturan yang berlaku di bulan 'YYYY-MM': yang terakhir diatur pada / sebelum bulan itu
// (bulan sebelum pengaturan pertama memakai pengaturan pertama)
function cfgBulan(list, bulan) {
  let out = list[0];
  list.forEach((c) => { if (c.bulan <= bulan) out = c; });
  return out;
}

// ---- Rekap per karyawan ----
const kosong = () => ({ H: 0, S: 0, I: 0, C: 0, K: 0, A: 0, L: 0 });

// Baris kehadiran yang sama (status & jam sama) digabung dulu di database, jadi laporan setahun tetap ringan.
// Satu baris hasil = satu karyawan di satu departemen: karyawan yang pindah departemen muncul di dua-duanya,
// masing-masing hanya dengan hari kerjanya di departemen itu (tidak dobel upah seperti di Excel).
// perOrang = true: satu baris per karyawan (semua departemen digabung, departemen = yang sekarang), urut NIK.
// Karyawan borongan (line Boiler Borongan / Press Core / Repair Face Back / Repair Core): hari Hadir dibayar dari pcs (lihat
// pcsBorongan), bukan UMK + lembur; hari Sakit / Izin / Cuti / Kecelakaan yang diatur "dibayar" tetap dibayar per hari.
// Karyawan training dihitung dengan UMK acuan training (menurut status pada hari kehadiran itu).

// Bagian pcs borongan satu karyawan per tanggal (hanya hari Hadir):
//   boiler / press_core = total pcs hari itu : jumlah karyawan Hadir di bagian itu
//   repair_fb / repair_core = total pcs meja : jumlah karyawan Hadir yang ditempatkan di meja itu (tanpa meja = 0)
async function pcsBorongan(db, from, to, { dept = null, id = null } = {}) {
  const q = await db.query(
    `WITH hadir AS (
       SELECT h.karyawan_id, h.tanggal, h.departemen, k.borongan AS line
         FROM hrd_kehadiran h JOIN hrd_karyawan k ON k.id = h.karyawan_id
        WHERE h.status = 'H' AND k.borongan IS NOT NULL AND h.tanggal BETWEEN $1 AND $2),
     tot AS (SELECT line, tanggal, COUNT(*)::float8 AS n FROM hadir GROUP BY 1, 2),
     mj AS (SELECT t.line, t.tanggal, t.meja, COUNT(*)::float8 AS n
              FROM hrd_borongan_tugas t JOIN hadir x ON x.karyawan_id = t.karyawan_id AND x.tanggal = t.tanggal
             GROUP BY 1, 2, 3)
     SELECT x.karyawan_id AS id, x.departemen, to_char(x.tanggal, 'YYYY-MM-DD') AS tanggal, x.line, t.meja,
            CASE WHEN x.line IN ('boiler', 'press_core') THEN COALESCE(p.pcs, 0)::float8 / tot.n
                 ELSE COALESCE(m.pcs, 0)::float8 / NULLIF(mj.n, 0) END AS pcs
       FROM hadir x
       JOIN tot ON tot.line = x.line AND tot.tanggal = x.tanggal
       LEFT JOIN hrd_borongan_pcs p ON p.line = x.line AND p.tanggal = x.tanggal
       LEFT JOIN hrd_borongan_tugas t ON t.karyawan_id = x.karyawan_id AND t.tanggal = x.tanggal AND t.line = x.line
       LEFT JOIN hrd_borongan_meja m ON m.line = x.line AND m.tanggal = x.tanggal AND m.meja = t.meja
       LEFT JOIN mj ON mj.line = x.line AND mj.tanggal = x.tanggal AND mj.meja = t.meja
      WHERE ($3::text IS NULL OR x.departemen = $3) AND ($4::int IS NULL OR x.karyawan_id = $4)
      ORDER BY x.tanggal`,
    [from, to, dept, id]
  );
  return q.rows.map((r) => ({ ...r, pcs: r.pcs || 0 }));
}

async function rekap(from, to, dept = null, db = pool, { perOrang = false } = {}) {
  const list = await semuaPengaturan(db);
  const q = await db.query(
    `SELECT h.karyawan_id AS id, h.departemen, to_char(h.tanggal, 'YYYY-MM') AS bulan, h.status, h.masa,
            to_char(h.masuk, 'HH24:MI') AS masuk, to_char(h.pulang, 'HH24:MI') AS pulang, COUNT(*)::int AS n, MAX(h.jabatan) AS jabatan
       FROM hrd_kehadiran h
      WHERE h.tanggal BETWEEN $1 AND $2 AND ($3::text IS NULL OR h.departemen = $3)
      GROUP BY 1, 2, 3, 4, 5, 6, 7`,
    [from, to, dept]
  );
  const kar = await db.query(
    `SELECT id, nik, nama, departemen, jabatan, jk, kelompok, borongan, masa,
            (tgl_masuk IS NULL OR tgl_masuk <= $2) AND (tgl_keluar IS NULL OR tgl_keluar >= $1) AS aktif
       FROM hrd_karyawan`,
    [from, to]
  );
  const pc = { rows: [] };
  (await pcsBorongan(db, from, to, { dept })).forEach((x) => {
    pc.rows.push(x);
  });
  const byId = new Map(kar.rows.map((k) => [k.id, k]));

  const rows = new Map(); // "id|dept" -> baris
  const get = (id, d, jabatan) => {
    const k = byId.get(id);
    const key = perOrang ? `${id}` : `${id}|${d}`;
    if (!rows.has(key)) {
      rows.set(key, {
        id, departemen: perOrang ? k.departemen : d, nik: k.nik, nama: k.nama, jk: k.jk, kelompok: k.kelompok, borongan: k.borongan, masa: k.masa,
        jabatan: perOrang || k.departemen === d ? k.jabatan : jabatan || k.jabatan,
        pindah: !perOrang && k.departemen !== d, n: kosong(), normatif: 0, lembur: 0, dibayar: 0, pokok: 0, potongan: 0, upahLembur: 0,
        pcs: 0, upahBorongan: 0, total: 0, bulan: new Map(),
      });
    }
    return rows.get(key);
  };
  const bulanOf = (r, ym) => {
    if (!r.bulan.has(ym)) r.bulan.set(ym, { n: kosong(), lembur: 0, pcs: 0, masa: new Map() });
    return r.bulan.get(ym);
  };
  q.rows.forEach((x) => {
    const r = get(x.id, x.departemen, x.jabatan);
    if (perOrang && x.departemen !== r.departemen) r.pernahPindah = true;
    const b = bulanOf(r, x.bulan);
    const j = r.borongan ? { normatif: 0, lembur: 0 } : hitungJam(x.status, x.masuk, x.pulang, cfgBulan(list, x.bulan));
    if (!b.masa.has(x.masa)) b.masa.set(x.masa, { n: kosong(), lembur: 0 });
    const m = b.masa.get(x.masa);
    r.n[x.status] += x.n;
    b.n[x.status] += x.n;
    m.n[x.status] += x.n;
    r.normatif = r2(r.normatif + j.normatif * x.n);
    r.lembur = r2(r.lembur + j.lembur * x.n);
    b.lembur = r2(b.lembur + j.lembur * x.n);
    m.lembur = r2(m.lembur + j.lembur * x.n);
  });
  pc.rows.forEach((x) => { if (byId.has(x.id)) bulanOf(get(x.id, x.departemen, ''), x.tanggal.slice(0, 7)).pcs += x.pcs; });
  // Karyawan aktif yang belum punya catatan kehadiran tetap tampil (seperti tabel atas di Excel)
  kar.rows.forEach((k) => { if (k.aktif && (!dept || k.departemen === dept)) get(k.id, k.departemen, k.jabatan); });

  return [...rows.values()].map(({ bulan, ...r }) => {
    const harga = BORONGAN.find((x) => x.id === r.borongan)?.harga;
    bulan.forEach((b, ym) => {
      const cfg = cfgBulan(list, ym);
      b.masa.forEach((m, masa) => {
        const c = masa === 'training' ? { ...cfg, umk: cfg.umk_training } : cfg;
        // borongan: hari Hadir tidak dibayar per hari dan tanpa lembur (diganti upah per pcs di bawah)
        const u = hitungUpah(r.borongan ? { ...m.n, H: 0 } : m.n, r.borongan ? 0 : m.lembur, c);
        r.dibayar += u.dibayar + (r.borongan ? m.n.H : 0);
        ['pokok', 'potongan', 'upahLembur', 'total'].forEach((f) => { r[f] += u[f]; });
      });
      if (harga) {
        const upah = Math.round(b.pcs * cfg[harga]);
        r.pcs += b.pcs;
        r.upahBorongan += upah;
        r.total += upah;
      }
    });
    r.pcs = r2(r.pcs);
    return r;
  }).sort((a, b) => (perOrang ? 0 : DEPT_IDS.indexOf(a.departemen) - DEPT_IDS.indexOf(b.departemen)) || Number(a.nik) - Number(b.nik) || String(a.nik).localeCompare(String(b.nik)));
}

const SUM_FIELDS = ['normatif', 'lembur', 'dibayar', 'pokok', 'potongan', 'upahLembur', 'pcs', 'upahBorongan', 'total'];
function jumlahkan(rows) {
  const t = { karyawan: new Set(rows.map((r) => r.id)).size, n: kosong(), normatif: 0, lembur: 0, dibayar: 0, pokok: 0, potongan: 0, upahLembur: 0, pcs: 0, upahBorongan: 0, total: 0 };
  rows.forEach((r) => {
    STATUS.forEach((s) => { t.n[s] += r.n[s]; });
    SUM_FIELDS.forEach((f) => { t[f] += r[f]; });
  });
  t.normatif = r2(t.normatif);
  t.lembur = r2(t.lembur);
  t.pcs = r2(t.pcs);
  return t;
}

// Ringkasan payroll (sheet "Ringkasan Payroll"): satu baris per departemen + grand total
function ringkasan(rows) {
  const perDept = DEPARTEMEN.map((d) => ({ id: d.id, nama: d.nama, ...jumlahkan(rows.filter((r) => r.departemen === d.id)) }));
  return { perDept, total: jumlahkan(rows) };
}

// Kehadiran per tanggal: jumlah tiap status + jam lembur
async function harian(from, to, dept = null, db = pool) {
  const list = await semuaPengaturan(db);
  const q = await db.query(
    `SELECT to_char(tanggal, 'YYYY-MM-DD') AS tanggal, status, to_char(masuk, 'HH24:MI') AS masuk, to_char(pulang, 'HH24:MI') AS pulang, COUNT(*)::int AS n
       FROM hrd_kehadiran
      WHERE tanggal BETWEEN $1 AND $2 AND ($3::text IS NULL OR departemen = $3)
      GROUP BY 1, 2, 3, 4 ORDER BY 1`,
    [from, to, dept]
  );
  const out = new Map();
  q.rows.forEach((x) => {
    if (!out.has(x.tanggal)) out.set(x.tanggal, { tanggal: x.tanggal, n: kosong(), jumlah: 0, lembur: 0, upahLembur: 0 });
    const d = out.get(x.tanggal);
    const cfg = cfgBulan(list, x.tanggal.slice(0, 7));
    const j = hitungJam(x.status, x.masuk, x.pulang, cfg);
    d.n[x.status] += x.n;
    d.jumlah += x.n;
    d.lembur = r2(d.lembur + j.lembur * x.n);
    d.upahLembur += Math.round(j.lembur * x.n * cfg.tarif_lembur);
  });
  return [...out.values()];
}

module.exports = {
  DEPARTEMEN, DEPT_IDS, namaDept, pcsBorongan, BORONGAN, BORONGAN_IDS, namaBorongan, MASA, STATUS, STATUS_LABEL, BISA_DIBAYAR, r2, menit, hitungJam, hitungUpah, upahHarian,
  semuaPengaturan, cfgBulan, rekap, ringkasan, jumlahkan, harian,
};
