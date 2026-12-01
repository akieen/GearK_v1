const prisma = require('../config/prisma');
const { getActiveProductsCatalog, stripInternalFields } = require('./productCatalogCache');
const {
  getUserProfile,
  computeProductPersonalizationScore,
} = require('./personalizationService');

function hasPersonalizationSignal(profile) {
  if (!profile) return false;
  const catCount = profile.category_scores ? Object.keys(profile.category_scores).length : 0;
  const brandCount = profile.brand_scores ? Object.keys(profile.brand_scores).length : 0;
  return catCount > 0 || brandCount > 0;
}

async function getForYouRecommendations(actorKey, limit = 8) {
  const [catalog, profile] = await Promise.all([
    getActiveProductsCatalog(),
    getUserProfile(actorKey),
  ]);

  if (catalog.length === 0) {
    return { items: [], is_personalized: false };
  }

  const isPersonalized = hasPersonalizationSignal(profile);
  const purchasedIds = new Set(
    Array.isArray(profile?.purchased_product_ids) ? profile.purchased_product_ids.map(Number) : []
  );

  // Loại trừ các sản phẩm đã mua nếu danh mục còn đủ lớn
  let candidates = catalog.filter((p) => !purchasedIds.has(p.product_id));
  if (candidates.length < limit) {
    candidates = catalog;
  }

  const scored = candidates.map((product) => {
    const evalScore = computeProductPersonalizationScore(isPersonalized ? profile : null, product);
    return {
      product,
      score: evalScore.score,
      reason: evalScore.reason,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.product.sold_count || 0) !== (a.product.sold_count || 0)) {
      return (b.product.sold_count || 0) - (a.product.sold_count || 0);
    }
    return new Date(b.product.created_at) - new Date(a.product.created_at);
  });

  const items = scored.slice(0, limit).map(({ product, reason }) => ({
    ...stripInternalFields(product),
    personalization_reason: reason,
  }));

  return {
    items,
    is_personalized: isPersonalized,
  };
}

async function getRecentlyViewedProducts(actorKey, limit = 8) {
  const profile = await getUserProfile(actorKey);
  const recentIds = Array.isArray(profile?.recent_product_ids)
    ? profile.recent_product_ids.map(Number)
    : [];

  if (recentIds.length === 0) {
    return { items: [] };
  }

  const catalog = await getActiveProductsCatalog();
  const productMap = new Map(catalog.map((p) => [p.product_id, p]));

  const items = [];
  for (const id of recentIds) {
    const prod = productMap.get(id);
    if (prod) {
      items.push(stripInternalFields(prod));
      if (items.length >= limit) break;
    }
  }

  return { items };
}

async function getSimilarProducts(productId, limit = 8) {
  const targetId = Number(productId);
  const catalog = await getActiveProductsCatalog();
  const target = catalog.find((p) => p.product_id === targetId);
  if (!target) {
    return { items: [] };
  }

  const targetPrice = Number(target.min_sale_price || target.min_price || 0);
  const targetTokens = new Set(target._search?.tokens || []);

  const scored = catalog
    .filter((p) => p.product_id !== targetId)
    .map((candidate) => {
      let score = 0;

      // Ưu tiên cao nhất: cùng danh mục
      if (candidate.category_id === target.category_id) {
        score += 50;
      }

      // Ưu tiên cùng thương hiệu
      if (target.brand_id && candidate.brand_id === target.brand_id) {
        score += 25;
      }

      // Độ gần tầm giá (+/- 35%)
      const candPrice = Number(candidate.min_sale_price || candidate.min_price || 0);
      if (targetPrice > 0 && candPrice > 0) {
        const diffRatio = Math.abs(candPrice - targetPrice) / targetPrice;
        if (diffRatio <= 0.35) {
          score += (1 - diffRatio / 0.35) * 15;
        }
      }

      // Độ trùng lặp từ khóa kỹ thuật / tên
      if (targetTokens.size > 0 && candidate._search?.tokens?.length > 0) {
        let overlap = 0;
        for (const t of candidate._search.tokens) {
          if (t.length >= 2 && targetTokens.has(t)) overlap++;
        }
        score += Math.min(10, overlap * 2);
      }

      // Chất lượng & còn hàng
      score += (candidate.avg_rating || 0) * 1.2;
      if ((candidate.total_stock || 0) <= 0) {
        score -= 20;
      }

      return { candidate, score };
    })
    .filter((x) => x.score > 0);

  scored.sort((a, b) => b.score - a.score);

  return {
    items: scored.slice(0, limit).map(({ candidate }) => stripInternalFields(candidate)),
  };
}

async function getFrequentlyBoughtTogether(productId, limit = 4) {
  const targetId = Number(productId);
  const catalog = await getActiveProductsCatalog();
  const target = catalog.find((p) => p.product_id === targetId);
  if (!target) {
    return { items: [], source: 'none' };
  }

  const productMap = new Map(catalog.map((p) => [p.product_id, p]));

  // 1. Tìm tất cả các đơn hàng hợp lệ có chứa sản phẩm targetId
  const targetOrders = await prisma.orderItem.findMany({
    where: {
      variant: { product_id: BigInt(targetId) },
      order: { order_status: { notIn: ['cancelled', 'refunded'] } },
    },
    select: { order_id: true },
    distinct: ['order_id'],
    take: 200,
  });

  const coCountMap = new Map();
  if (targetOrders.length > 0) {
    const orderIds = targetOrders.map((o) => o.order_id);
    const coItems = await prisma.orderItem.findMany({
      where: {
        order_id: { in: orderIds },
        variant: { product_id: { not: BigInt(targetId) } },
      },
      select: {
        variant: { select: { product_id: true } },
      },
    });

    for (const ci of coItems) {
      const pid = ci.variant?.product_id ? Number(ci.variant.product_id) : null;
      if (pid && productMap.has(pid)) {
        coCountMap.set(pid, (coCountMap.get(pid) || 0) + 1);
      }
    }
  }

  const items = [];
  const addedIds = new Set([targetId]);

  const sortedCo = Array.from(coCountMap.entries()).sort((a, b) => b[1] - a[1]);
  for (const [pid, freq] of sortedCo) {
    const prod = productMap.get(pid);
    if (prod && (prod.total_stock || 0) > 0 && !addedIds.has(pid)) {
      addedIds.add(pid);
      items.push({
        ...stripInternalFields(prod),
        co_purchase_count: freq,
        bundle_reason: 'Khách hàng thường mua kèm',
      });
      if (items.length >= limit) break;
    }
  }

  const source = items.length > 0 ? 'order_history' : 'complementary';

  // 2. Fallback thông minh: nếu chưa đủ sản phẩm mua chung từ đơn hàng, gợi ý sản phẩm bổ trợ khác danh mục (ưu tiên cùng hãng)
  if (items.length < limit) {
    const complementary = catalog
      .filter((p) => !addedIds.has(p.product_id) && p.category_id !== target.category_id && (p.total_stock || 0) > 0)
      .map((p) => {
        let score = 0;
        if (target.brand_id && p.brand_id === target.brand_id) score += 30;
        score += Math.min(20, (p.sold_count || 0) * 2);
        score += (p.avg_rating || 0) * 2;
        return { p, score };
      })
      .sort((a, b) => b.score - a.score);

    for (const { p } of complementary) {
      addedIds.add(p.product_id);
      items.push({
        ...stripInternalFields(p),
        bundle_reason:
          target.brand_id && p.brand_id === target.brand_id
            ? `Đồng bộ hệ sinh thái ${p.brand_name}`
            : 'Phụ kiện gợi ý mua kèm',
      });
      if (items.length >= limit) break;
    }
  }

  return { items, source };
}

module.exports = {
  getForYouRecommendations,
  getRecentlyViewedProducts,
  getSimilarProducts,
  getFrequentlyBoughtTogether,
};
