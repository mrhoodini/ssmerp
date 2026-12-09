require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { assertAuthConfig } = require('./middlewear/auth');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const produksiRoutes = require('./routes/produksiRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const { ensureAuditColumns } = require('./config/migrate');

// Berhenti lebih awal kalau konfigurasi keamanan belum benar
assertAuthConfig();

const isProd = process.env.NODE_ENV === 'production';
const app = express();

// Di belakang reverse proxy (nginx dsb.) set TRUST_PROXY=1 agar IP asli terbaca oleh rate limit
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

// Header keamanan standar + sembunyikan "X-Powered-By: Express"
app.use(helmet());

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
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '2mb' }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api', produksiRoutes);

// Health check sederhana (tanpa info database)
app.get('/', (req, res) => {
  res.json({ message: 'SSMERP API', status: 'Server is running' });
});

// 404 untuk route API yang tidak ada
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Endpoint tidak ditemukan.' });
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
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`SSMERP server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Gagal menyiapkan kolom audit (created_by / updated_by):', err.message);
    console.error('Jalankan manual: migrations/001_audit_columns.sql lalu start ulang server.');
    process.exit(1);
  });
