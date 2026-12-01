const prisma = require('../config/prisma');
const { normalizeVietnamese, levenshteinDistance } = require('../utils/helpers');
const { getActiveProductsCatalog, stripInternalFields } = require('./productCatalogCache');
const {
  getUserProfile,
  computeProductPersonalizationScore,
  trackEvent,
} = require('./personalizationService');

function computeTextMatchScore(queryNorm, queryTokens, product) {
  const s = product._search;
  if (!s) return 0;

  let score = 0;

  // 1. Khớp cụm từ trực tiếp trong tên sản phẩm
  if (s.norm_name.includes(queryNorm)) {
    score += 60;
    if (s.norm_name.startsWith(queryNorm)) score += 15;
  } else if (s.search_text.includes(queryNorm)) {
    score += 35;
  }

  // 2. Đánh giá từng token (Exact -> Prefix -> Typo Fuzzy)
  let matchedTokenCount = 0;
  for (const qt of queryTokens) {
    let bestTokenScore = 0;

    if (s.norm_name.includes(qt)) {
      bestTokenScore = Math.max(bestTokenScore, 18);
    }
    if (s.norm_brand && s.norm_brand.includes(qt)) {
      bestTokenScore = Math.max(bestTokenScore, 15);
    }
    if (s.norm_category && s.norm_category.includes(qt)) {
      bestTokenScore = Math.max(bestTokenScore, 12);
    }

    if (bestTokenScore === 0) {
      const maxDist = qt.length >= 6 ? 2 : qt.length >= 4 ? 1 : 0;
      for (const pt of s.tokens) {
        if (pt === qt) {
          bestTokenScore = Math.max(bestTokenScore, 10);
          break;
        }
        if (pt.startsWith(qt)) {
          bestTokenScore = Math.max(bestTokenScore, 9);
        } else if (maxDist > 0 && Math.abs(pt.length - qt.length) <= maxDist) {
          const dist = levenshteinDistance(qt, pt);
          if (dist <= maxDist) {
            bestTokenScore = Math.max(bestTokenScore, dist === 1 ? 8 : 5);
          }
        }
      }
    }

    if (bestTokenScore > 0) {
      matchedTokenCount++;
      score += bestTokenScore;
    }
  }

  // Nếu có nhiều từ trong câu tìm kiếm, phải khớp ít nhất >= 60% số từ (hoặc >= 1 từ nếu query chỉ có 1-2 từ)
  const minRequired = queryTokens.length <= 2 ? queryTokens.length : Math.ceil(queryTokens.length * 0.6);
  if (matchedTokenCount < minRequired && score < 35) {
    return 0;
  }

  if (matchedTokenCount === queryTokens.length && queryTokens.length > 1) {
    score += 20;
  }

  return score;
}

async function searchProducts(params = {}, actorContext = {}) {
  const {
    q = '',
    search = '',
    category_id,
    category_slug,
    brand_id,
    brand_slug,
    min_price,
    max_price,
    sort = '',
    page = 1,
    limit = 12,
  } = params;

  const rawQuery = (q || search || '').trim();
  const queryNorm = normalizeVietnamese(rawQuery);
  const queryTokens = queryNorm ? queryNorm.split(' ').filter(Boolean) : [];

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 12));

  const [catalog, profile] = await Promise.all([
    getActiveProductsCatalog(),
    getUserProfile(actorContext.actorKey),
  ]);

  let filtered = catalog;

  if (category_id) {
    const cid = Number(category_id);
    filtered = filtered.filter((p) => p.category_id === cid);
  } else if (category_slug) {
    filtered = filtered.filter((p) => p.category_slug === category_slug);
  }

  if (brand_id) {
    const bid = Number(brand_id);
    filtered = filtered.filter((p) => p.brand_id === bid);
  } else if (brand_slug) {
    filtered = filtered.filter((p) => p.brand_slug === brand_slug);
  }

  if (min_price) {
    const minP = Number(min_price);
    filtered = filtered.filter((p) => Number(p.min_sale_price || p.min_price) >= minP);
  }
  if (max_price) {
    const maxP = Number(max_price);
    filtered = filtered.filter((p) => Number(p.min_sale_price || p.min_price) <= maxP);
  }

  const isPersonalized = Boolean(
    profile &&
      ((profile.category_scores && Object.keys(profile.category_scores).length > 0) ||
        (profile.brand_scores && Object.keys(profile.brand_scores).length > 0))
  );

  let scoredList = filtered.map((product) => {
    const textScore = queryTokens.length > 0 ? computeTextMatchScore(queryNorm, queryTokens, product) : 1;
    const pers = computeProductPersonalizationScore(isPersonalized ? profile : null, product);
    // Cộng hưởng điểm khớp từ khóa + boost cá nhân hóa (tối đa +25% tầm ảnh hưởng để không làm sai lệch từ khóa)
    const finalScore = textScore > 0 ? textScore + (isPersonalized ? pers.score * 22 : pers.score * 8) : 0;
    return {
      product,
      textScore,
      personalizationScore: pers.score,
      finalScore,
    };
  });

  if (queryTokens.length > 0) {
    scoredList = scoredList.filter((item) => item.textScore > 0);
  }

  // Ghi log từ khóa tìm kiếm (không chặn phản hồi)
  if (rawQuery.length >= 2 && pageNum === 1 && (actorContext.userId || actorContext.guestId)) {
    trackEvent({
      userId: actorContext.userId || null,
      guestId: actorContext.guestId || null,
      eventType: 'search',
      keyword: rawQuery,
      resultsCount: scoredList.length,
    }).catch((err) => console.warn('[SmartSearch] Log search error:', err.message));
  }

  // Tính facets (số lượng theo danh mục & thương hiệu)
  const categoryFacets = new Map();
  const brandFacets = new Map();
  for (const { product } of scoredList) {
    if (product.category_slug) {
      const prev = categoryFacets.get(product.category_slug) || {
        category_id: product.category_id,
        category_name: product.category_name,
        slug: product.category_slug,
        count: 0,
      };
      prev.count++;
      categoryFacets.set(product.category_slug, prev);
    }
    if (product.brand_slug) {
      const prev = brandFacets.get(product.brand_slug) || {
        brand_id: product.brand_id,
        brand_name: product.brand_name,
        slug: product.brand_slug,
        count: 0,
      };
      prev.count++;
      brandFacets.set(product.brand_slug, prev);
    }
  }

  // Sắp xếp
  const effectiveSort = sort || (queryTokens.length > 0 ? 'relevance' : 'newest');
  if (effectiveSort === 'price_asc') {
    scoredList.sort((a, b) => a.product.min_sale_price - b.product.min_sale_price);
  } else if (effectiveSort === 'price_desc') {
    scoredList.sort((a, b) => b.product.min_sale_price - a.product.min_sale_price);
  } else if (effectiveSort === 'rating') {
    scoredList.sort((a, b) => b.product.avg_rating - a.product.avg_rating);
  } else if (effectiveSort === 'popular') {
    scoredList.sort((a, b) => (b.product.sold_count || 0) - (a.product.sold_count || 0));
  } else if (effectiveSort === 'name_asc') {
    scoredList.sort((a, b) => a.product.product_name.localeCompare(b.product.product_name, 'vi'));
  } else if (effectiveSort === 'newest' && queryTokens.length === 0) {
    scoredList.sort((a, b) => new Date(b.product.created_at) - new Date(a.product.created_at));
  } else {
    // relevance (hoặc personalized ranking khi tìm kiếm)
    scoredList.sort((a, b) => b.finalScore - a.finalScore);
  }

  const total = scoredList.length;
  const totalPages = Math.ceil(total / limitNum) || 1;
  const offset = (pageNum - 1) * limitNum;
  const pagedItems = scoredList.slice(offset, offset + limitNum).map(({ product }) => stripInternalFields(product));

  return {
    items: pagedItems,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages,
    },
    facets: {
      categories: Array.from(categoryFacets.values()).sort((a, b) => b.count - a.count),
      brands: Array.from(brandFacets.values()).sort((a, b) => b.count - a.count),
    },
    meta: {
      query: rawQuery,
      personalized: isPersonalized,
      sort: effectiveSort,
    },
  };
}

async function getSearchSuggestions(rawQuery = '', actorKey = null, limit = 6) {
  const cleanQuery = String(rawQuery || '').trim();
  const queryNorm = normalizeVietnamese(cleanQuery);
  const queryTokens = queryNorm ? queryNorm.split(' ').filter(Boolean) : [];

  const [catalog, profile, trendingRows] = await Promise.all([
    getActiveProductsCatalog(),
    getUserProfile(actorKey),
    prisma.userBehavior.groupBy({
      by: ['keyword'],
      where: {
        event_type: 'search',
        keyword: { not: null },
        results_count: { gt: 0 },
        created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
      _count: { keyword: true },
      orderBy: { _count: { keyword: 'desc' } },
      take: 8,
    }),
  ]);

  const recentKeywords = Array.isArray(profile?.recent_keywords) ? profile.recent_keywords : [];
  const trendingKeywords = trendingRows.map((r) => r.keyword).filter(Boolean);

  if (queryTokens.length === 0) {
    // Gợi ý mặc định khi mới click vào ô tìm kiếm
    const isPersonalized = Boolean(profile);
    const topProducts = catalog
      .map((p) => ({
        p,
        s: computeProductPersonalizationScore(isPersonalized ? profile : null, p).score,
      }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 4)
      .map(({ p }) => ({
        product_id: p.product_id,
        product_name: p.product_name,
        slug: p.slug,
        thumbnail_url: p.thumbnail_url,
        min_price: p.min_price,
        min_sale_price: p.min_sale_price,
        brand_name: p.brand_name,
        category_name: p.category_name,
      }));

    return {
      products: topProducts,
      recent_keywords: recentKeywords.slice(0, 6),
      trending_keywords: trendingKeywords.slice(0, 6),
    };
  }

  const matchedRecent = recentKeywords.filter((kw) => normalizeVietnamese(kw).includes(queryNorm)).slice(0, 4);
  const matchedTrending = trendingKeywords
    .filter(
      (kw) =>
        normalizeVietnamese(kw).includes(queryNorm) &&
        !matchedRecent.some((r) => r.toLowerCase() === kw.toLowerCase())
    )
    .slice(0, 4);

  const matchedProducts = catalog
    .map((p) => {
      const textScore = computeTextMatchScore(queryNorm, queryTokens, p);
      if (textScore <= 0) return null;
      const persScore = computeProductPersonalizationScore(profile, p).score;
      return { p, score: textScore + persScore * 15 };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ p }) => ({
      product_id: p.product_id,
      product_name: p.product_name,
      slug: p.slug,
      thumbnail_url: p.thumbnail_url,
      min_price: p.min_price,
      min_sale_price: p.min_sale_price,
      brand_name: p.brand_name,
      category_name: p.category_name,
    }));

  return {
    products: matchedProducts,
    recent_keywords: matchedRecent,
    trending_keywords: matchedTrending,
  };
}

async function getSearchAndBehaviorAnalytics(days = 30) {
  const since = new Date(Date.now() - Math.max(1, Number(days) || 30) * 24 * 60 * 60 * 1000);

  const [
    totalBehaviors,
    totalProfiles,
    totalSearches,
    zeroResultSearches,
    topKeywordRows,
    zeroKeywordRows,
    topViewedRows,
  ] = await Promise.all([
    prisma.userBehavior.count({ where: { created_at: { gte: since } } }),
    prisma.userProfile.count(),
    prisma.userBehavior.count({ where: { event_type: 'search', created_at: { gte: since } } }),
    prisma.userBehavior.count({
      where: { event_type: 'search', results_count: 0, created_at: { gte: since } },
    }),
    prisma.userBehavior.groupBy({
      by: ['keyword'],
      where: { event_type: 'search', keyword: { not: null }, created_at: { gte: since } },
      _count: { keyword: true },
      _avg: { results_count: true },
      orderBy: { _count: { keyword: 'desc' } },
      take: 10,
    }),
    prisma.userBehavior.groupBy({
      by: ['keyword'],
      where: {
        event_type: 'search',
        keyword: { not: null },
        results_count: 0,
        created_at: { gte: since },
      },
      _count: { keyword: true },
      orderBy: { _count: { keyword: 'desc' } },
      take: 10,
    }),
    prisma.userBehavior.groupBy({
      by: ['product_id'],
      where: { event_type: 'view', product_id: { not: null }, created_at: { gte: since } },
      _count: { product_id: true },
      orderBy: { _count: { product_id: 'desc' } },
      take: 8,
    }),
  ]);

  const viewedProductIds = topViewedRows.map((r) => r.product_id).filter(Boolean);
  const viewedProducts =
    viewedProductIds.length > 0
      ? await prisma.product.findMany({
          where: { product_id: { in: viewedProductIds } },
          select: {
            product_id: true,
            product_name: true,
            slug: true,
            thumbnail_url: true,
            category: { select: { category_name: true } },
            brand: { select: { brand_name: true } },
          },
        })
      : [];
  const viewedMap = new Map(viewedProducts.map((p) => [String(p.product_id), p]));

  return {
    period_days: Number(days) || 30,
    summary: {
      total_behaviors: totalBehaviors,
      active_profiles: totalProfiles,
      total_searches: totalSearches,
      zero_result_searches: zeroResultSearches,
      zero_result_rate:
        totalSearches > 0 ? Number(((zeroResultSearches / totalSearches) * 100).toFixed(1)) : 0,
    },
    top_keywords: topKeywordRows.map((r) => ({
      keyword: r.keyword,
      search_count: r._count.keyword,
      avg_results: Math.round(r._avg.results_count || 0),
    })),
    zero_result_keywords: zeroKeywordRows.map((r) => ({
      keyword: r.keyword,
      search_count: r._count.keyword,
    })),
    top_viewed_products: topViewedRows
      .map((r) => {
        const prod = viewedMap.get(String(r.product_id));
        if (!prod) return null;
        return {
          product_id: Number(prod.product_id),
          product_name: prod.product_name,
          slug: prod.slug,
          thumbnail_url: prod.thumbnail_url,
          category_name: prod.category?.category_name || null,
          brand_name: prod.brand?.brand_name || null,
          view_count: r._count.product_id,
        };
      })
      .filter(Boolean),
  };
}

module.exports = {
  computeTextMatchScore,
  searchProducts,
  getSearchSuggestions,
  getSearchAndBehaviorAnalytics,
};
