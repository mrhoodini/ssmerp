const express = require('express');
const router = express.Router();
const {
  getUsers,
  getUserProfile,
  createUser,
  updateUserStatus,
  updateUserRoles,
  deleteUser,
  resetUserPassword,
} = require('../controllers/userController');
const { authenticate, requireRole } = require('../middlewear/auth');
const { USER_MANAGER_ROLES } = require('../config/roles');

// Seluruh manajemen user: admin, owner & role Manajemen User (pembatasan lebih detail ada di controller)
router.use(authenticate, requireRole(...USER_MANAGER_ROLES));

router.get('/', getUsers);
router.get('/:id/profile', getUserProfile); // lihat profil user mana pun (hanya dibaca)
router.post('/', createUser);
router.patch('/:id', updateUserStatus);
router.patch('/:id/roles', updateUserRoles);
router.patch('/:id/password', resetUserPassword);
router.delete('/:id', deleteUser);

module.exports = router;
