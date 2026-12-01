const express = require('express');
const router = express.Router();
const trackingController = require('../controllers/trackingController');
const { verifyToken, optionalToken } = require('../middlewares/auth');

router.post('/events', optionalToken, trackingController.logBehaviorEvent);
router.post('/merge-guest', verifyToken, trackingController.mergeGuestProfile);
router.get('/profile', optionalToken, trackingController.getMyPersonalizationProfile);
router.delete('/keywords', optionalToken, trackingController.deleteRecentKeyword);

module.exports = router;
