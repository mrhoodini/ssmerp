const express = require('express');
const C = require('../controllers/plyVeneerController');
const { authenticate } = require('../middlewear/auth');

// Inventory Ply & Veneer. Hak akses per jenis / aksi dicek di controller (plyVeneerPerms di config/roles.js).
const router = express.Router();
router.use(authenticate);

// Laporan Stok Ply & Veneer (ringkasan kedua jenis) & export Excel
router.get('/laporan', C.getLaporan);
router.get('/export', C.exportLaporan);

// Input Stok Plywood / Veneer (:jenis = plywood | veneer)
router.get('/:jenis/meta', C.getMeta);
router.get('/:jenis/hari', C.listHari);
router.get('/:jenis/crates', C.listCrates);
router.get('/:jenis/cek', C.cekCrates);
router.post('/:jenis/crates', C.createCrates);
router.put('/:jenis/crates-hari', C.updateCratesHari);
router.put('/:jenis/crates/:id', C.updateCrate);
router.delete('/:jenis/crates/:id', C.deleteCrate);
router.post('/:jenis/keluar', C.keluarCrates);
router.post('/:jenis/batal-keluar', C.batalKeluar);

// Master Grade per jenis
router.post('/:jenis/grades', C.createGrade);
router.put('/:jenis/grades-order', C.orderGrades);
router.put('/:jenis/grades/:id', C.renameGrade);
router.delete('/:jenis/grades/:id', C.deleteGrade);

module.exports = router;
