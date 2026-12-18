const express = require('express');
const C = require('../controllers/hrdController');
const B = require('../controllers/hrdBukuController');
const { authenticate } = require('../middlewear/auth');

// HRD: kehadiran, lembur & upah. Hak akses dicek di controller (hrdPerms di config/roles.js).
const router = express.Router();
router.use(authenticate);

router.get('/hari', C.getHari);
router.put('/hari', C.saveHari);
router.get('/kalender', C.getKalender);
router.get('/borongan', C.getBorongan);
router.put('/borongan', C.saveBorongan);

router.get('/karyawan', C.listKaryawan);
router.post('/karyawan', C.addKaryawan);
router.put('/karyawan/:id', C.updateKaryawan);
router.delete('/karyawan/:id', C.deleteKaryawan);
router.get('/karyawan/:id/rincian', C.getRincian);

router.get('/rekap', C.getRekap);
router.get('/laporan', C.getLaporan);
router.get('/export', C.exportLaporan);

// Buku gaji (buka / tutup)
router.get('/buku', B.listBuku);
router.post('/buku', B.bukaBuku);
router.put('/buku/:id', B.ubahMulai);
router.get('/buku/:id/cek', B.cekTutup);
router.post('/buku/:id/tutup', B.tutupBuku);
router.post('/buku/:id/buka-lagi', B.bukaLagi);

router.get('/pengaturan', C.getPengaturan);
router.put('/pengaturan', C.savePengaturan);
router.delete('/pengaturan/:bulan', C.deletePengaturan);
router.put('/umk-daerah', C.saveUmkDaerah);

module.exports = router;
