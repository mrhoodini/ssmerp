const express = require('express');
const C = require('../controllers/veneerCoreController');
const { authenticate } = require('../middlewear/auth');

// Inventory Veneer Core (:jenis = basah | kering | jadi). Hak akses dicek di controller (plyVeneerPerms().core di config/roles.js).
const router = express.Router();
router.use(authenticate);

// Laporan (bagian Veneer Core di Laporan Stok Ply & Veneer) & export Excel
router.get('/laporan', C.getLaporan);
router.get('/export', C.exportLaporan);

// Input Stok Veneer Core
router.get('/:jenis/meta', C.getMeta);
router.get('/:jenis/hari', C.listHari);
router.get('/:jenis/crates', C.listCrates);
router.get('/:jenis/cek', C.cekCrates);
router.post('/:jenis/crates', C.createCrates);
router.post('/:jenis/stok-awal', C.gantiStokAwal);
router.put('/:jenis/crates-hari', C.updateCratesHari);
router.delete('/:jenis/crates/:id', C.deleteCrate);
router.post('/:jenis/keluar', C.keluarCrates);
router.post('/:jenis/batal-keluar', C.batalKeluar);

// Daftar supplier (sheet "Setup")
router.post('/:jenis/suppliers', C.createSupplier);
router.put('/:jenis/suppliers/:id', C.updateSupplier);
router.delete('/:jenis/suppliers/:id', C.deleteSupplier);

module.exports = router;
