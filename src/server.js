require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { assertAuthConfig } = require('./middlewear/auth');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const produksiRoutes = require('./routes/produksiRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const gudangRoutes = require('./routes/gudangRoutes');
const importRoutes = require('./routes/importRoutes');
const plyVeneerRoutes = require('./routes/plyVeneerRoutes');
const veneerCoreRoutes = require('./routes/veneerCoreRoutes');
const logRoutes = require('./routes/logRoutes');
const hrdRoutes = require('./routes/hrdRoutes');
const { ensurePeriodeCurrent } = require('./utils/stokPeriode');
const {
  ensureAuditColumns, ensureUserColumns, ensureGudangTables, ensureTransaksiTables, ensurePeriodeTables, ensureAktivitasTable,
  ensurePlyVeneerTables, ensureVeneerCoreTables, ensureLogTables, ensureHrdTables,
} = require('./config/migrate');

// Berhenti lebih awal kalau konfigurasi keamanan belum benar
assertAuthConfig();

const isProd = process.env.NODE_ENV === 'production';
const app = express();

// Di belakang reverse proxy (nginx dsb.) set TRUST_PROXY=1 agar IP asli terbaca oleh rate limit
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

// Header keamanan standar + sembunyikan "X-Powered-By: Express".
// Website juga dilayani dari server ini (lewat http di jaringan kantor / Tailscale), jadi:
// - upgrade-insecure-requests dimatikan (kalau aktif, browser memaksa https dan website gagal dimuat)
// - img-src mengizinkan data: dan blob: (foto profil & pratinjau potong foto)
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'upgrade-insecure-requests': null,
        'img-src': ["'self'", 'data:', 'blob:'],
      },
    },
  })
);

// CORS: hanya origin yang terdaftar di CORS_ORIGIN (pisahkan dengan koma)
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  if (isProd) {
    throw new Error('CORS_ORIGIN wajib diisi di production (lihat .env.example).');
  }
  console.warn('[PERINGATAN] CORS_ORIGIN belum diatur — semua origin diizinkan (hanya untuk development).');
}

app.use(
  cors({
    origin: allowedOrigins.length ? allowedOrigins : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '2mb' }));

// Health check sederhana (tanpa info database). Harus di atas route /api lain,
// karena produksiRoutes mewajibkan login untuk semua /api/*.
const health = (req, res) => res.json({ message: 'SSMERP API', status: 'Server is running' });
app.get('/api/health', health);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
// Inventory Spare Part (harus di atas produksiRoutes yang memasang authenticate untuk semua /api/*)
app.use('/api/gudang', gudangRoutes);
// Import Laporan Excel (body file mentah, punya parser sendiri) — juga harus di atas produksiRoutes
app.use('/api/import', importRoutes);
// Inventory Ply & Veneer (stok crate Plywood & Veneer) — juga di atas produksiRoutes
app.use('/api/ply-veneer', plyVeneerRoutes);
// Veneer Core basah / kering / jadi (stok per crate + daftar supplier)
app.use('/api/veneer-core', veneerCoreRoutes);
app.use('/api/log', logRoutes);
// HRD (kehadiran, lembur & upah)
app.use('/api/hrd', hrdRoutes);
app.use('/api', produksiRoutes);

// 404 untuk route API yang tidak ada
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Endpoint tidak ditemukan.' });
});

// ---------- Website (hasil "npm run build" di folder client) ----------
// Buka http://<ip-server>:5000 untuk memakai website. Kalau client/dist belum ada
// (belum di-build), alamat / tetap menampilkan status API seperti sebelumnya.
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
const CLIENT_INDEX = path.join(CLIENT_DIST, 'index.html');

app.use(
  express.static(CLIENT_DIST, {
    setHeaders(res, filePath) {
      // File di /assets punya hash di namanya -> aman di-cache lama. index.html selalu dicek ulang
      // supaya setelah deploy browser langsung memakai versi terbaru.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

// Halaman aplikasi (/laporan, /profil, dst.) -> index.html, routing diurus React.
// Permintaan file yang tidak ada (mis. /assets/lama.js) tetap 404, bukan index.html.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (path.extname(req.path)) return next();
  if (!fs.existsSync(CLIENT_INDEX)) {
    return req.path === '/' ? health(req, res) : next();
  }
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(CLIENT_INDEX);
});

// Penangan error terakhir: jangan bocorkan detail/stack ke klien
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Format JSON tidak valid.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Data yang dikirim terlalu besar.' });
  }
  console.error('Unhandled error:', err);
  return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
});

const PORT = process.env.PORT || 5000;

ensureAuditColumns()
  .then(() => ensureUserColumns())
  .then(() => ensureGudangTables())
  .then(() => ensureTransaksiTables())
  .then(() => ensurePeriodeTables())
  .then(() => ensureAktivitasTable())
  .then(() => ensurePlyVeneerTables())
  .then(() => ensureVeneerCoreTables())
  .then(() => ensureLogTables())
  .then(() => ensureHrdTables())
  .then(() => ensurePeriodeCurrent())
  .then(() => {
    // Cek pergantian bulan tiap 15 menit: tanggal 1 -> Qty Awal Master Gudang = stok akhir bulan lalu
    setInterval(() => {
      ensurePeriodeCurrent().catch((e) => console.error('Tutup bulan otomatis gagal:', e.message));
    }, 15 * 60 * 1000);
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`SSMERP server running on http://localhost:${PORT}`);
      if (!fs.existsSync(CLIENT_INDEX)) {
        console.warn('[PERINGATAN] client/dist belum ada — jalankan "npm run build" di folder client agar website bisa dibuka.');
      }
    });
  })
  .catch((err) => {
    console.error('Gagal menyiapkan kolom database (audit / akun):', err.message);
    console.error('Jalankan manual: migrations/001_audit_columns.sql lalu start ulang server.');
    process.exit(1);
  });
