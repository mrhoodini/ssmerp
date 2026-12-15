const express = require('express');
const C = require('../controllers/logController');
const { authenticate } = require('../middlewear/auth');

// Inventory Log. Hak akses dicek di controller (logPerms di config/roles.js).
const router = express.Router();
router.use(authenticate);

router.get('/meta', C.getMeta);
router.get('/hari', C.listHari);
router.get('/masuk', C.listMasuk);
router.get('/cek', C.cekMasuk);
router.post('/masuk', C.createMasuk);
router.put('/masuk-hari', C.updateMasukHari);
router.put('/masuk/:id', C.updateMasuk);
router.delete('/masuk/:id', C.deleteMasuk);
router.post('/pindah', C.pindah);
router.post('/batal', C.batal);
router.put('/saldo', C.updateSaldo);
router.put('/harga', C.updateHarga);
router.get('/alamat', C.listAlamat);
router.post('/alamat', C.addAlamat);
router.get('/jenis', C.listJenis);
router.post('/jenis', C.addJenis);

router.get('/laporan', C.getLaporan);
router.get('/export', C.exportLaporan);
router.get('/export-rekap', C.exportRekap);

module.exports = router;
