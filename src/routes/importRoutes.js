const express = require('express');
const { preview, apply } = require('../controllers/importController');
const { authenticate, requireRole } = require('../middlewear/auth');

const router = express.Router();
const canWrite = requireRole('admin', 'produksi'); // sama dengan simpan Input Produksi / Stok WIP

router.use(authenticate);

// Body = file .xlsx mentah (bukan JSON). Batas 25 MB.
router.post('/laporan/preview', canWrite, express.raw({ type: () => true, limit: '25mb' }), preview);
router.post('/laporan/apply', canWrite, apply);

module.exports = router;
