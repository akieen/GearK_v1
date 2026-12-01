const prisma = require('../config/prisma');

const EVENT_WEIGHTS = {
  view: 1,
  search: 0.5,
  search_click: 2,
  wishlist: 3,
  add_to_cart: 5,
  purchase: 8,
};

const HALF_LIFE_DAYS = 30;
const LOOKBACK_DAYS = 90;
const VIEW_DEDUPE_MINUTES = 10;

function getActorKey(userId, guestId) {
  if (userId) return `user_${userId}`;
  if (guestId) return `guest_${guestId}`;
  return null;
}

function calculateTimeDecay(createdAt, nowMs = Date.now()) {
  const ageMs = Math.max(0, nowMs - new Date(createdAt).getTime());
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

async function trackEvent({
  userId = null,
  guestId = null,
  eventType,
  productId = null,
  categoryId = null,
  brandId = null,
  keyword = null,
  resultsCount = null,
  priceSnapshot = null,
}) {
  if (!eventType || !EVENT_WEIGHTS[eventType]) {
    return null;
  }

  const parsedUserId = userId ? BigInt(userId) : null;
  const cleanGuestId = guestId ? String(guestId).trim().slice(0, 64) : null;
  const actorKey = getActorKey(parsedUserId, cleanGuestId);
  if (!actorKey) return null;

  let parsedProductId = productId ? BigInt(productId) : null;
  let parsedCategoryId = categoryId ? BigInt(categoryId) : null;
  let parsedBrandId = brandId ? BigInt(brandId) : null;
  let finalPrice = priceSnapshot !== null && priceSnapshot !== undefined ? Number(priceSnapshot) : null;
  const cleanKeyword = keyword ? String(keyword).trim().slice(0, 255) : null;

  // Chống spam: bỏ qua nếu cùng actor xem cùng 1 sản phẩm trong 10 phút gần nhất
  if (eventType === 'view' && parsedProductId) {
    const dedupeSince = new Date(Date.now() - VIEW_DEDUPE_MINUTES * 60 * 1000);
    const existingView = await prisma.userBehavior.findFirst({
      where: {
        event_type: 'view',
        product_id: parsedProductId,
        created_at: { gte: dedupeSince },
        ...(parsedUserId ? { user_id: parsedUserId } : { guest_id: cleanGuestId }),
      },
      select: { behavior_id: true },
    });
    if (existingView) {
      // Vẫn cập nhật thứ tự recent_product_ids nếu cần nhưng không nhân đôi bản ghi
      return { deduplicated: true, actor_key: actorKey };
    }
  }

  // Tự động bổ sung category_id, brand_id, price nếu truyền product_id
  if (parsedProductId && (!parsedCategoryId || !parsedBrandId || finalPrice === null)) {
    const prod = await prisma.product.findUnique({
      where: { product_id: parsedProductId },
      select: {
        category_id: true,
        brand_id: true,
        variants: {
          select: { price: true, sale_price: true },
          take: 5,
        },
      },
    });
    if (prod) {
      if (!parsedCategoryId && prod.category_id) parsedCategoryId = prod.category_id;
      if (!parsedBrandId && prod.brand_id) parsedBrandId = prod.brand_id;
      if (finalPrice === null && prod.variants.length > 0) {
        const prices = prod.variants.map((v) =>
          v.sale_price !== null ? Number(v.sale_price) : Number(v.price)
        );
        finalPrice = Math.min(...prices);
      }
    }
  }

  await prisma.userBehavior.create({
    data: {
      user_id: parsedUserId,
      guest_id: parsedUserId ? null : cleanGuestId,
      event_type: eventType,
      product_id: parsedProductId,
      category_id: parsedCategoryId,
      brand_id: parsedBrandId,
      keyword: cleanKeyword,
      results_count: resultsCount !== null && resultsCount !== undefined ? Number(resultsCount) : null,
      price_snapshot: finalPrice !== null && !Number.isNaN(finalPrice) ? finalPrice : null,
    },
  });

  const profile = await recomputeUserProfile({ userId: parsedUserId, guestId: cleanGuestId });
  return { tracked: true, actor_key: actorKey, profile };
}

async function recomputeUserProfile({ userId = null, guestId = null }) {
  const parsedUserId = userId ? BigInt(userId) : null;
  const cleanGuestId = guestId ? String(guestId).trim().slice(0, 64) : null;
  const actorKey = getActorKey(parsedUserId, cleanGuestId);
  if (!actorKey) return null;

  const sinceDate = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const behaviors = await prisma.userBehavior.findMany({
    where: {
      created_at: { gte: sinceDate },
      ...(parsedUserId ? { user_id: parsedUserId } : { guest_id: cleanGuestId, user_id: null }),
    },
    orderBy: { created_at: 'desc' },
    take: 300,
  });

  const nowMs = Date.now();
  const categoryScores = {};
  const brandScores = {};
  let weightedPriceSum = 0;
  let priceWeightTotal = 0;
  const recentProductIds = [];
  const recentProductSet = new Set();
  const recentKeywords = [];
  const recentKeywordSet = new Set();
  const purchasedSet = new Set();

  for (const b of behaviors) {
    const baseWeight = EVENT_WEIGHTS[b.event_type] || 1;
    const decay = calculateTimeDecay(b.created_at, nowMs);
    const score = baseWeight * decay;

    if (b.category_id) {
      const cid = String(b.category_id);
      categoryScores[cid] = Number(((categoryScores[cid] || 0) + score).toFixed(3));
    }
    if (b.brand_id) {
      const bid = String(b.brand_id);
      brandScores[bid] = Number(((brandScores[bid] || 0) + score).toFixed(3));
    }
    if (b.price_snapshot && Number(b.price_snapshot) > 0 && b.event_type !== 'search') {
      weightedPriceSum += Number(b.price_snapshot) * score;
      priceWeightTotal += score;
    }
    if (
      b.product_id &&
      ['view', 'search_click', 'wishlist', 'add_to_cart'].includes(b.event_type)
    ) {
      const pid = Number(b.product_id);
      if (!recentProductSet.has(pid) && recentProductIds.length < 20) {
        recentProductSet.add(pid);
        recentProductIds.push(pid);
      }
    }
    if (b.keyword && b.event_type === 'search') {
      const kw = b.keyword.trim();
      const kwLower = kw.toLowerCase();
      if (kw && !recentKeywordSet.has(kwLower) && recentKeywords.length < 10) {
        recentKeywordSet.add(kwLower);
        recentKeywords.push(kw);
      }
    }
    if (b.product_id && b.event_type === 'purchase') {
      purchasedSet.add(Number(b.product_id));
    }
  }

  // Bổ sung sản phẩm đã mua từ bảng orders nếu là tài khoản đã đăng nhập
  if (parsedUserId) {
    const purchasedItems = await prisma.orderItem.findMany({
      where: {
        order: {
          user_id: parsedUserId,
          order_status: { notIn: ['cancelled', 'refunded'] },
        },
        variant_id: { not: null },
      },
      select: {
        variant: { select: { product_id: true } },
      },
      take: 100,
    });
    for (const item of purchasedItems) {
      if (item.variant?.product_id) {
        purchasedSet.add(Number(item.variant.product_id));
      }
    }
  }

  const avgPricePref =
    priceWeightTotal > 0 ? Number((weightedPriceSum / priceWeightTotal).toFixed(2)) : null;

  const upserted = await prisma.userProfile.upsert({
    where: { actor_key: actorKey },
    create: {
      actor_key: actorKey,
      user_id: parsedUserId,
      category_scores: categoryScores,
      brand_scores: brandScores,
      avg_price_pref: avgPricePref,
      recent_product_ids: recentProductIds,
      recent_keywords: recentKeywords,
      purchased_product_ids: Array.from(purchasedSet),
    },
    update: {
      user_id: parsedUserId,
      category_scores: categoryScores,
      brand_scores: brandScores,
      avg_price_pref: avgPricePref,
      recent_product_ids: recentProductIds,
      recent_keywords: recentKeywords,
      purchased_product_ids: Array.from(purchasedSet),
    },
  });

  return upserted;
}

async function mergeGuestToUser(guestId, userId) {
  const cleanGuestId = guestId ? String(guestId).trim().slice(0, 64) : null;
  if (!cleanGuestId || !userId) return null;

  const parsedUserId = BigInt(userId);
  const guestActorKey = `guest_${cleanGuestId}`;

  const updateRes = await prisma.userBehavior.updateMany({
    where: {
      guest_id: cleanGuestId,
      user_id: null,
    },
    data: {
      user_id: parsedUserId,
      guest_id: null,
    },
  });

  await prisma.userProfile.deleteMany({
    where: { actor_key: guestActorKey },
  });

  const profile = await recomputeUserProfile({ userId: parsedUserId });
  return { merged_events: updateRes.count, profile };
}

async function getUserProfile(actorKey) {
  if (!actorKey) return null;
  return prisma.userProfile.findUnique({
    where: { actor_key: actorKey },
  });
}

async function clearRecentKeyword(actorKey, keywordToRemove = null) {
  if (!actorKey) return [];
  const profile = await getUserProfile(actorKey);
  if (!profile) return [];

  const currentKeywords = Array.isArray(profile.recent_keywords) ? profile.recent_keywords : [];
  const nextKeywords = keywordToRemove
    ? currentKeywords.filter((k) => k.toLowerCase() !== String(keywordToRemove).trim().toLowerCase())
    : [];

  await prisma.userProfile.update({
    where: { actor_key: actorKey },
    data: { recent_keywords: nextKeywords },
  });

  return nextKeywords;
}

function computeProductPersonalizationScore(profile, product) {
  const qualityRating = product.avg_rating > 0 ? product.avg_rating / 5 : 0.65;
  const qualitySold = Math.min(1, Math.log1p(product.sold_count || 0) / Math.log1p(50));
  const qualityScore = 0.55 * qualityRating + 0.45 * qualitySold;
  const stockPenalty = (product.total_stock || 0) <= 0 ? -0.35 : 0;

  if (!profile) {
    return {
      score: 0.15 * qualityScore + stockPenalty,
      catScore: 0,
      brandScore: 0,
      priceScore: 0,
      qualityScore,
      reason: product.sold_count > 0 ? 'Bán chạy tại GearK' : 'Sản phẩm nổi bật',
    };
  }

  const catMap = profile.category_scores && typeof profile.category_scores === 'object' ? profile.category_scores : {};
  const brandMap = profile.brand_scores && typeof profile.brand_scores === 'object' ? profile.brand_scores : {};

  const maxCat = Math.max(0, ...Object.values(catMap).map(Number));
  const maxBrand = Math.max(0, ...Object.values(brandMap).map(Number));

  const rawCat = Number(catMap[String(product.category_id)] || 0);
  const rawBrand = product.brand_id ? Number(brandMap[String(product.brand_id)] || 0) : 0;

  const catScore = maxCat > 0 ? rawCat / maxCat : 0;
  const brandScore = maxBrand > 0 ? rawBrand / maxBrand : 0;

  let priceScore = 0;
  const avgPricePref = profile.avg_price_pref ? Number(profile.avg_price_pref) : 0;
  const prodPrice = Number(product.min_sale_price || product.min_price || 0);
  if (avgPricePref > 0 && prodPrice > 0) {
    const sigma = Math.max(avgPricePref * 0.45, 500000);
    const diff = prodPrice - avgPricePref;
    priceScore = Math.exp(-(diff * diff) / (2 * sigma * sigma));
  }

  const totalScore =
    0.4 * catScore +
    0.3 * brandScore +
    0.15 * priceScore +
    0.15 * qualityScore +
    stockPenalty;

  let reason = 'Gợi ý dành cho bạn';
  if (brandScore >= 0.6 && product.brand_name) {
    reason = `Thương hiệu ${product.brand_name} bạn quan tâm`;
  } else if (catScore >= 0.6 && product.category_name) {
    reason = `Thuộc danh mục ${product.category_name} bạn hay xem`;
  } else if (priceScore >= 0.75) {
    reason = 'Đúng tầm giá bạn thường tìm';
  } else if (product.sold_count > 0) {
    reason = 'Được game thủ ưa chuộng';
  }

  return {
    score: totalScore,
    catScore,
    brandScore,
    priceScore,
    qualityScore,
    reason,
  };
}

module.exports = {
  EVENT_WEIGHTS,
  getActorKey,
  calculateTimeDecay,
  trackEvent,
  recomputeUserProfile,
  mergeGuestToUser,
  getUserProfile,
  clearRecentKeyword,
  computeProductPersonalizationScore,
};
