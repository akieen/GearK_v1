const express = require('express');
const router = express.Router();

const prisma = require('../config/prisma');
const authRoutes = require('./authRoutes');
const categoryRoutes = require('./categoryRoutes');
const brandRoutes = require('./brandRoutes');
const productRoutes = require('./productRoutes');
const cartRoutes = require('./cartRoutes');
const orderRoutes = require('./orderRoutes');
const reviewRoutes = require('./reviewRoutes');
const couponRoutes = require('./couponRoutes');
const addressRoutes = require('./addressRoutes');
const wishlistRoutes = require('./wishlistRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const uploadRoutes = require('./uploadRoutes');
const inventoryRoutes = require('./inventoryRoutes');
const paymentRoutes = require('./paymentRoutes');
const warrantyRoutes = require('./warrantyRoutes');
const trackingRoutes = require('./trackingRoutes');
const recommendationRoutes = require('./recommendationRoutes');
const searchRoutes = require('./searchRoutes');
const chatbotRoutes = require('./chatbotRoutes');
const slideRoutes = require('./slideRoutes');
const paymentController = require('../controllers/paymentController');

// API Health Check & Database connection status
router.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      status: 'UP',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      status: 'DOWN',
    });
  }
});

// Direct VNPay Return Endpoint matching VNP_RETURN_URL
router.get('/vnpay_return', paymentController.vnpayReturn);

// System status notice endpoint (server-side proxy to avoid browser CORS)
router.get('/system-notice', async (req, res) => {
  try {
    const response = await fetch('https://api.blogcuavinh.id.vn/troll', {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return res.json({ status: false, message: '' });
    }
    const data = await response.json();
    return res.json({
      status: data?.status === true,
      message: typeof data?.message === 'string' ? data.message : '',
    });
  } catch {
    return res.json({ status: false, message: '' });
  }
});

// Mount modules
router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/brands', brandRoutes);
router.use('/products', productRoutes);
router.use('/pc-builder', require('./pcBuilderRoutes'));
router.use('/cart', cartRoutes);
router.use('/orders', orderRoutes);
router.use('/reviews', reviewRoutes);
router.use('/coupons', couponRoutes);
router.use('/addresses', addressRoutes);
router.use('/wishlist', wishlistRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/upload', uploadRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/payment', paymentRoutes);
router.use('/warranties', warrantyRoutes);
router.use('/tracking', trackingRoutes);
router.use('/recommendations', recommendationRoutes);
router.use('/search', searchRoutes);
router.use('/chatbot', chatbotRoutes);
router.use('/slides', slideRoutes);

module.exports = router;
