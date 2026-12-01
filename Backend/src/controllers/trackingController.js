const { successResponse, errorResponse } = require('../utils/helpers');
const {
  trackEvent,
  mergeGuestToUser,
  getUserProfile,
  clearRecentKeyword,
} = require('../services/personalizationService');

// [POST] /api/tracking/events
async function logBehaviorEvent(req, res, next) {
  try {
    const {
      event_type,
      product_id,
      category_id,
      brand_id,
      keyword,
      results_count,
      price_snapshot,
    } = req.body;

    if (!event_type) {
      return errorResponse(res, 'Thiếu event_type', 400);
    }

    const userId = req.user?.user_id || null;
    const guestId = req.guestId || null;

    if (!userId && !guestId) {
      return successResponse(res, { skipped: true }, 'Không có định danh người dùng hoặc khách');
    }

    const result = await trackEvent({
      userId,
      guestId,
      eventType: event_type,
      productId: product_id || null,
      categoryId: category_id || null,
      brandId: brand_id || null,
      keyword: keyword || null,
      resultsCount: results_count ?? null,
      priceSnapshot: price_snapshot ?? null,
    });

    return successResponse(
      res,
      {
        tracked: Boolean(result?.tracked),
        deduplicated: Boolean(result?.deduplicated),
        actor_key: result?.actor_key || req.actorKey,
      },
      'Ghi nhận hành vi thành công'
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/tracking/merge-guest (Yêu cầu đăng nhập)
async function mergeGuestProfile(req, res, next) {
  try {
    const userId = req.user?.user_id;
    const guestId = req.body?.guest_id || req.headers['x-guest-id'];

    if (!userId) {
      return errorResponse(res, 'Vui lòng đăng nhập để gộp dữ liệu', 401);
    }
    if (!guestId) {
      return successResponse(res, { merged_events: 0 }, 'Không có dữ liệu khách để gộp');
    }

    const result = await mergeGuestToUser(guestId, userId);
    return successResponse(
      res,
      { merged_events: result?.merged_events || 0 },
      'Gộp lịch sử sở thích thành công'
    );
  } catch (error) {
    next(error);
  }
}

// [GET] /api/tracking/profile
async function getMyPersonalizationProfile(req, res, next) {
  try {
    const profile = await getUserProfile(req.actorKey);
    return successResponse(res, profile || null, 'Hồ sơ cá nhân hóa');
  } catch (error) {
    next(error);
  }
}

// [DELETE] /api/tracking/keywords
async function deleteRecentKeyword(req, res, next) {
  try {
    const keyword = req.query?.keyword || req.body?.keyword || null;
    const remaining = await clearRecentKeyword(req.actorKey, keyword);
    return successResponse(res, { recent_keywords: remaining }, 'Đã cập nhật lịch sử tìm kiếm');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  logBehaviorEvent,
  mergeGuestProfile,
  getMyPersonalizationProfile,
  deleteRecentKeyword,
};
