const express = require('express');
const router = express.Router();
const couponController = require('../controllers/couponController');
const { verifyToken, optionalToken, requireRoles } = require('../middlewares/auth');

router.post('/validate', optionalToken, couponController.validateCoupon);

// Admin / Staff management
router.get('/scope-options', verifyToken, requireRoles('admin', 'staff'), couponController.getScopeOptions);
router.get('/', verifyToken, requireRoles('admin', 'staff'), couponController.getCoupons);
router.post('/', verifyToken, requireRoles('admin', 'staff'), couponController.createCoupon);
router.put('/:id', verifyToken, requireRoles('admin', 'staff'), couponController.updateCoupon);
router.delete('/:id', verifyToken, requireRoles('admin', 'staff'), couponController.deleteCoupon);

module.exports = router;
