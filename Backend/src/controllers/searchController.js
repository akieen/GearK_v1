const { successResponse } = require('../utils/helpers');
const {
  searchProducts,
  getSearchSuggestions,
  getSearchAndBehaviorAnalytics,
} = require('../services/smartSearchService');

// [GET] /api/search
async function search(req, res, next) {
  try {
    const result = await searchProducts(req.query, {
      actorKey: req.actorKey,
      userId: req.user?.user_id || null,
      guestId: req.guestId || null,
    });
    return successResponse(res, result, 'Kết quả tìm kiếm');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/search/suggest
async function suggest(req, res, next) {
  try {
    const q = req.query.q || '';
    const limit = Math.max(1, Math.min(12, parseInt(req.query.limit, 10) || 6));
    const result = await getSearchSuggestions(q, req.actorKey, limit);
    return successResponse(res, result, 'Gợi ý tìm kiếm');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/search/analytics (Admin & Staff)
async function analytics(req, res, next) {
  try {
    const days = Math.max(1, Math.min(365, parseInt(req.query.days, 10) || 30));
    const result = await getSearchAndBehaviorAnalytics(days);
    return successResponse(res, result, 'Thống kê tìm kiếm và hành vi người dùng');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  search,
  suggest,
  analytics,
};
