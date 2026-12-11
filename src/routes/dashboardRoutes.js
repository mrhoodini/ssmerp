const express = require('express');
const router = express.Router();
const { getDashboard } = require('../controllers/dashboardController');
const { getActivity } = require('../controllers/activityController');
const { authenticate } = require('../middlewear/auth');

router.get('/', authenticate, getDashboard);
router.get('/activity', authenticate, getActivity);

module.exports = router;
