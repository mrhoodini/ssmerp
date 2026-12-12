const express = require('express');
const router = express.Router();
const {
  getMaster, createItem, updateItem, deleteItem,
  createKode, updateKode, deleteKode, exportMaster,
} = require('../controllers/masterBarangController');
const T = require('../controllers/gudangTransaksiController');
const { authenticate } = require('../middlewear/auth');
const { ensurePeriodeCurrent } = require('../utils/stokPeriode');

// Inventory Spare Part. Hak akses per aksi dicek di controller (masterPerms di config/roles.js),
// karena satu user bisa punya banyak role dan hak akses tiap kolom berbeda.
router.use(authenticate);

// Ganti bulan -> tutup bulan otomatis dulu (Qty Awal = stok akhir bulan lalu) sebelum data dibaca / diubah
router.use(async (req, res, next) => {
  try {
    await ensurePeriodeCurrent();
  } catch (e) {
    console.error('Tutup bulan otomatis gagal:', e.message);
  }
  next();
});

// Master Gudang
router.get('/master', getMaster);
router.get('/master/export', exportMaster);
router.post('/master', createItem);
router.post('/master/kode', createKode);
router.put('/master/kode/:kode', updateKode);
router.delete('/master/kode/:kode', deleteKode);
router.put('/master/:kode', updateItem);
router.delete('/master/:kode', deleteItem);

// Transaksi Masuk / Keluar & Laporan Gudang
router.get('/lookup', T.getLookup);
router.get('/laporan', T.getLaporan);
router.get('/summary', T.getSummary);
router.get('/laporan/export', T.exportLaporan);
router.get('/stok', T.getStok); // stok akhir per tanggal (isian transaksi)
router.get('/dokumen', T.cekDokumen); // cek No SJ / No PB ganda
router.get('/kartu-stok', T.getKartuStok);
router.get('/kartu-stok/export', T.exportKartuStok);
router.post('/masuk', T.createMasuk);
router.put('/masuk/:id', T.updateMasuk);
router.delete('/masuk/:id', T.deleteMasuk);
router.delete('/masuk', T.deleteMasukRange);
router.post('/keluar', T.createKeluar);
router.put('/keluar/:id', T.updateKeluar);
router.delete('/keluar/:id', T.deleteKeluar);
router.delete('/keluar', T.deleteKeluarRange);

module.exports = router;
