const express = require('express');
const router = express.Router();
const { getDashboard } = require('../controllers/dashboardController');
const { authenticate } = require('../middlewear/auth');

router.get('/', authenticate, getDashboard);

module.exports = router;
