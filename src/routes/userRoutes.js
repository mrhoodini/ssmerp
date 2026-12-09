const express = require('express');
const router = express.Router();
const {
  getUsers,
  createUser,
  updateUserStatus,
  deleteUser,
} = require('../controllers/userController');
const { authenticate, requireRole } = require('../middlewear/auth');

// Seluruh manajemen user: hanya admin & owner (pembatasan lebih detail ada di controller)
router.use(authenticate, requireRole('admin', 'owner'));

router.get('/', getUsers);
router.post('/', createUser);
router.patch('/:id', updateUserStatus);
router.delete('/:id', deleteUser);

module.exports = router;
