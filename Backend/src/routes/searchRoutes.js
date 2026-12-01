const express = require('express');
const router = express.Router();
const searchController = require('../controllers/searchController');
const { verifyToken, optionalToken, requireRoles } = require('../middlewares/auth');

router.get('/', optionalToken, searchController.search);
router.get('/suggest', optionalToken, searchController.suggest);
router.get('/analytics', verifyToken, requireRoles('admin', 'staff'), searchController.analytics);

module.exports = router;
