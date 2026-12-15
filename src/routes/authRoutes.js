const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { login, getMe, updateMe, changePassword, updateAvatar, deleteAvatar, heartbeat, logout, getTheme, updateTheme } = require('../controllers/authController');
const { authenticate } = require('../middlewear/auth');

// Batasi percobaan login: maks 10 kali GAGAL per 15 menit per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' },
});

// Ganti password: batasi tebakan password lama
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' },
});

router.post('/login', loginLimiter, login);

// Profil saya (semua role)
router.get('/me', authenticate, getMe);
router.patch('/me', authenticate, updateMe);
router.post('/change-password', authenticate, passwordLimiter, changePassword);
router.put('/me/avatar', authenticate, updateAvatar);
router.delete('/me/avatar', authenticate, deleteAvatar);
router.get('/me/theme', authenticate, getTheme);
router.put('/me/theme', authenticate, updateTheme);
router.post('/me/heartbeat', authenticate, heartbeat);
router.post('/logout', authenticate, logout);

module.exports = router;
