const express = require('express');
const router = express.Router();
const slideController = require('../controllers/slideController');
const { verifyToken, requireRoles } = require('../middlewares/auth');

// Public: lấy danh sách slide đang bật cho trang chủ User
router.get('/', slideController.getPublicSlides);

// Admin / Staff: lấy và cập nhật danh sách slide
router.get('/admin', verifyToken, requireRoles('admin', 'staff'), slideController.getAdminSlides);
router.put('/admin', verifyToken, requireRoles('admin', 'staff'), slideController.updateAdminSlides);

module.exports = router;
