const prisma = require('../config/prisma');
const { normalizeVietnamese } = require('../utils/helpers');

const CACHE_TTL_MS = 60 * 1000; // 60 giây
let cachedCatalog = null;
let cacheExpiresAt = 0;

function extractSpecsText(variants = []) {
  const parts = [];
  for (const v of variants) {
    if (v.variant_name) parts.push(v.variant_name);
    if (v.sku) parts.push(v.sku);
    if (v.specifications) {
      let specObj = v.specifications;
      if (typeof specObj === 'string') {
        try {
          specObj = JSON.parse(specObj);
        } catch {
          parts.push(specObj);
          specObj = null;
        }
      }
      if (specObj && typeof specObj === 'object') {
        Object.entries(specObj).forEach(([k, val]) => {
          if (k) parts.push(String(k));
          if (val !== null && val !== undefined) parts.push(String(val));
        });
      }
    }
  }
  return parts.join(' ');
}

function buildProductSearchText({
  product_name = '',
  brand_name = '',
  category_name = '',
  description = '',
  variants = [],
}) {
  const raw = [
    product_name,
    brand_name,
    category_name,
    extractSpecsText(variants),
    description ? description.slice(0, 300) : '',
  ]
    .filter(Boolean)
    .join(' ');

  return normalizeVietnamese(raw);
}

async function refreshProductSearchText(productId) {
  try {
    const id = BigInt(productId);
    const product = await prisma.product.findUnique({
      where: { product_id: id },
      include: {
        category: { select: { category_name: true } },
        brand: { select: { brand_name: true } },
        variants: { select: { variant_name: true, sku: true, specifications: true } },
      },
    });
    if (!product) return null;

    const searchText = buildProductSearchText({
      product_name: product.product_name,
      brand_name: product.brand?.brand_name || '',
      category_name: product.category?.category_name || '',
      description: product.description || '',
      variants: product.variants || [],
    });

    await prisma.product.update({
      where: { product_id: id },
      data: { search_text: searchText },
    });

    invalidateCatalogCache();
    return searchText;
  } catch (err) {
    console.warn('[CatalogCache] Không thể cập nhật search_text:', err.message);
    return null;
  }
}

function invalidateCatalogCache() {
  cachedCatalog = null;
  cacheExpiresAt = 0;
}

async function getActiveProductsCatalog(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCatalog && now < cacheExpiresAt) {
    return cachedCatalog;
  }

  const [products, soldStats] = await Promise.all([
    prisma.product.findMany({
      where: { status: 'active' },
      orderBy: { created_at: 'desc' },
      include: {
        category: { select: { category_id: true, category_name: true, slug: true } },
        brand: { select: { brand_id: true, brand_name: true, slug: true } },
        variants: {
          select: {
            variant_id: true,
            variant_name: true,
            sku: true,
            price: true,
            sale_price: true,
            stock: true,
            specifications: true,
          },
        },
        reviews: { select: { rating: true } },
      },
    }),
    prisma.orderItem.groupBy({
      by: ['variant_id'],
      _sum: { quantity: true },
      where: {
        order: {
          order_status: { notIn: ['cancelled', 'refunded'] },
        },
      },
    }),
  ]);

  const variantSoldMap = new Map();
  for (const s of soldStats) {
    if (s.variant_id) {
      variantSoldMap.set(String(s.variant_id), Number(s._sum?.quantity || 0));
    }
  }

  const formatted = products.map((p) => {
    const variantPrices = p.variants.map((v) => Number(v.price)).filter((n) => !Number.isNaN(n));
    const salePrices = p.variants
      .map((v) => (v.sale_price !== null ? Number(v.sale_price) : Number(v.price)))
      .filter((n) => !Number.isNaN(n));

    const min_price = variantPrices.length > 0 ? Math.min(...variantPrices) : 0;
    const max_price = variantPrices.length > 0 ? Math.max(...variantPrices) : 0;
    const min_sale_price = salePrices.length > 0 ? Math.min(...salePrices) : min_price;
    const total_stock = p.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
    const variant_count = p.variants.length;
    const variant_id = p.variants.length > 0 ? Number(p.variants[0].variant_id) : null;

    const review_count = p.reviews.length;
    const avg_rating =
      review_count > 0
        ? Number((p.reviews.reduce((sum, r) => sum + r.rating, 0) / review_count).toFixed(1))
        : 0;

    const sold_count = p.variants.reduce(
      (sum, v) => sum + (variantSoldMap.get(String(v.variant_id)) || 0),
      0
    );

    const searchText =
      p.search_text ||
      buildProductSearchText({
        product_name: p.product_name,
        brand_name: p.brand?.brand_name || '',
        category_name: p.category?.category_name || '',
        description: p.description || '',
        variants: p.variants,
      });

    const norm_name = normalizeVietnamese(p.product_name);
    const norm_brand = normalizeVietnamese(p.brand?.brand_name || '');
    const norm_category = normalizeVietnamese(p.category?.category_name || '');
    const search_tokens = Array.from(new Set(searchText.split(' ').filter(Boolean)));

    return {
      product_id: Number(p.product_id),
      product_name: p.product_name,
      slug: p.slug,
      description: p.description,
      thumbnail_url: p.thumbnail_url,
      status: p.status,
      created_at: p.created_at,
      updated_at: p.updated_at,
      category_id: Number(p.category_id),
      category_name: p.category?.category_name || null,
      category_slug: p.category?.slug || null,
      brand_id: p.brand_id ? Number(p.brand_id) : null,
      brand_name: p.brand?.brand_name || null,
      brand_slug: p.brand?.slug || null,
      variant_id,
      min_price,
      max_price,
      min_sale_price,
      total_stock,
      variant_count,
      avg_rating,
      review_count,
      sold_count,
      _search: {
        search_text: searchText,
        norm_name,
        norm_brand,
        norm_category,
        tokens: search_tokens,
      },
    };
  });

  cachedCatalog = formatted;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return cachedCatalog;
}

function stripInternalFields(product) {
  const { _search, ...publicFields } = product;
  return publicFields;
}

module.exports = {
  buildProductSearchText,
  refreshProductSearchText,
  invalidateCatalogCache,
  getActiveProductsCatalog,
  stripInternalFields,
};
