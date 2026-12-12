const express = require('express');
const router = express.Router();
const { getDashboard } = require('../controllers/dashboardController');
const { getActivity } = require('../controllers/activityController');
const { authenticate } = require('../middlewear/auth');
const { canViewDashboard } = require('../config/roles');

// Dashboard tidak untuk role gudang operasional saja (master_gudang / gudang_in / gudang_out)
const dashboardOnly = (req, res, next) => (canViewDashboard(req.user)
  ? next()
  : res.status(403).json({ message: 'Dashboard tidak tersedia untuk role Anda.' }));

router.get('/', authenticate, dashboardOnly, getDashboard);
// Lonceng aktivitas: semua role; isinya disaring per hak akses di activityController
router.get('/activity', authenticate, getActivity);

module.exports = router;
