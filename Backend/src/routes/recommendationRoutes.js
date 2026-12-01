const express = require('express');
const router = express.Router();
const recommendationController = require('../controllers/recommendationController');
const { optionalToken } = require('../middlewares/auth');

router.get('/for-you', optionalToken, recommendationController.getForYou);
router.get('/recent', optionalToken, recommendationController.getRecent);
router.get('/similar/:productId', optionalToken, recommendationController.getSimilar);
router.get('/bought-together/:productId', optionalToken, recommendationController.getBoughtTogether);

module.exports = router;
