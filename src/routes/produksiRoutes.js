const express = require('express');
const router = express.Router();
const {
  createOrUpdateProduksi,
  getProduksiById,
  deleteProduksi,
  createOrUpdateWip,
  getWipById,
  deleteWip,
  getLaporan,
  getRekap,
  exportLaporan,
} = require('../controllers/produksiController');
const { authenticate, requireRole } = require('../middlewear/auth');

const canWrite = requireRole('admin', 'operator');

// Semua endpoint wajib login
router.use(authenticate);

// Baca: semua role yang sudah login
router.get('/produksi/:id', getProduksiById);
router.get('/wip/:id', getWipById);
router.get('/laporan', getLaporan);
router.get('/laporan/rekap', getRekap);
// Export Excel: viewer TIDAK boleh (hanya melihat). Dicek di server, bukan sekadar menyembunyikan tombol.
router.get('/laporan/export', requireRole('admin', 'owner', 'operator'), exportLaporan);

// Tulis / hapus: hanya admin & operator
router.post('/produksi', canWrite, createOrUpdateProduksi);
router.delete('/produksi/:id', canWrite, deleteProduksi);
router.post('/wip', canWrite, createOrUpdateWip);
router.delete('/wip/:id', canWrite, deleteWip);

module.exports = router;
