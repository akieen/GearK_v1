const express = require('express');
const router = express.Router();
const chatbotController = require('../controllers/chatbotController');
const { optionalToken, verifyToken, requireRoles } = require('../middlewares/auth');

// Storefront endpoints
router.get('/config', chatbotController.getConfig);
router.get('/demo-accounts/status', chatbotController.getDemoAccountsStatus);
router.post('/ask', require('../middlewares/rateLimit').rateLimit({ limit: 30, windowMs: 60000 }), optionalToken, chatbotController.askAdvisor);

// Admin management endpoints (chỉ Admin mới được bật/tắt và cấu hình API)
router.get('/admin/settings', verifyToken, requireRoles('admin'), chatbotController.getAdminSettings);
router.put('/admin/settings', verifyToken, requireRoles('admin'), chatbotController.updateAdminSettings);

module.exports = router;
