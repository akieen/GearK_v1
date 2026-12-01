const { successResponse, errorResponse } = require('../utils/helpers');
const {
  getForYouRecommendations,
  getRecentlyViewedProducts,
  getSimilarProducts,
  getFrequentlyBoughtTogether,
} = require('../services/recommendationService');

// [GET] /api/recommendations/for-you
async function getForYou(req, res, next) {
  try {
    const limit = Math.max(1, Math.min(24, parseInt(req.query.limit, 10) || 8));
    const result = await getForYouRecommendations(req.actorKey, limit);
    return successResponse(res, result, 'Gợi ý dành riêng cho bạn');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/recommendations/recent
async function getRecent(req, res, next) {
  try {
    const limit = Math.max(1, Math.min(20, parseInt(req.query.limit, 10) || 8));
    const result = await getRecentlyViewedProducts(req.actorKey, limit);
    return successResponse(res, result, 'Sản phẩm bạn vừa xem');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/recommendations/similar/:productId
async function getSimilar(req, res, next) {
  try {
    const productId = parseInt(req.params.productId, 10);
    if (!productId || Number.isNaN(productId)) {
      return errorResponse(res, 'Mã sản phẩm không hợp lệ', 400);
    }
    const limit = Math.max(1, Math.min(20, parseInt(req.query.limit, 10) || 8));
    const result = await getSimilarProducts(productId, limit);
    return successResponse(res, result, 'Sản phẩm tương tự');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/recommendations/bought-together/:productId
async function getBoughtTogether(req, res, next) {
  try {
    const productId = parseInt(req.params.productId, 10);
    if (!productId || Number.isNaN(productId)) {
      return errorResponse(res, 'Mã sản phẩm không hợp lệ', 400);
    }
    const limit = Math.max(1, Math.min(12, parseInt(req.query.limit, 10) || 4));
    const result = await getFrequentlyBoughtTogether(productId, limit);
    return successResponse(res, result, 'Sản phẩm thường được mua cùng');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getForYou,
  getRecent,
  getSimilar,
  getBoughtTogether,
};
