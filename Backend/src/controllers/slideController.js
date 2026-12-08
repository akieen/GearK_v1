const prisma = require('../config/prisma');
const { successResponse, errorResponse } = require('../utils/helpers');

const SLIDES_SETTING_KEY = 'home_hero_slides';

const DEFAULT_SLIDES = [
  {
    id: 'default_1',
    tag: 'SIÊU PHẨM ESPORTS 2026',
    title: 'Chuột Siêu Nhẹ Razer Viper V3 Pro',
    desc: 'Trọng lượng chỉ 54g, cảm biến Focus Pro 35K Gen-2 & tần số gửi tín hiệu 8000Hz không dây siêu tốc.',
    image: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=1200&q=80',
    btnText: 'Xem chi tiết ngay',
    product_id: null,
    fallback_slug: 'razer-viper-v3-pro',
    is_active: true,
    sort_order: 0,
  },
  {
    id: 'default_2',
    tag: 'ĐỈNH CAO HI-END DISPLAY',
    title: 'Màn Hình Asus ROG Swift OLED PG27AQDM',
    desc: 'Tấm nền OLED 2K 240Hz, phản hồi 0.03ms GTG, tản nhiệt buồng hơi tùy chỉnh chống burn-in độc quyền.',
    image: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=1200&q=80',
    btnText: 'Khám phá ngay',
    product_id: null,
    fallback_slug: 'asus-rog-swift-oled-pg27aqdm',
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'default_3',
    tag: 'BÀN PHÍM CƠ TỪ TÍNH RAPID TRIGGER',
    title: 'Corsair K70 MAX RGB Magnetic-Mechanical',
    desc: 'Switch CORSAIR MGX từ tính tùy biến điểm nhận phím từ 0.4mm đến 3.6mm, tần số đáp ứng 8000Hz.',
    image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1200&q=80',
    btnText: 'Mua với giá ưu đãi',
    product_id: null,
    fallback_slug: 'corsair-k70-max-rgb',
    is_active: true,
    sort_order: 2,
  },
];

async function readRawSlides() {
  const row = await prisma.systemSetting.findUnique({
    where: { setting_key: SLIDES_SETTING_KEY },
  });

  if (!row || !row.setting_value) {
    return DEFAULT_SLIDES;
  }

  try {
    const parsed = JSON.parse(row.setting_value);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Fallback if invalid JSON
  }
  return DEFAULT_SLIDES;
}

async function saveRawSlides(slides) {
  const serialized = JSON.stringify(slides);
  await prisma.systemSetting.upsert({
    where: { setting_key: SLIDES_SETTING_KEY },
    update: { setting_value: serialized },
    create: {
      setting_key: SLIDES_SETTING_KEY,
      setting_value: serialized,
    },
  });
}

async function hydrateSlidesWithProducts(slides, { onlyActiveSlides = false, onlyActiveProducts = false } = {}) {
  const filtered = onlyActiveSlides
    ? slides.filter((s) => s.is_active !== false && s.image)
    : slides;

  const sorted = [...filtered].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));

  const productIds = [];
  const fallbackSlugs = [];

  for (const s of sorted) {
    if (s.product_id !== null && s.product_id !== undefined && String(s.product_id).trim() !== '') {
      try {
        productIds.push(BigInt(s.product_id));
      } catch {
        // Ignore invalid bigint
      }
    } else if (s.fallback_slug) {
      fallbackSlugs.push(String(s.fallback_slug));
    }
  }

  const productMapById = new Map();
  const productMapBySlug = new Map();

  if (productIds.length > 0 || fallbackSlugs.length > 0) {
    const orConditions = [];
    if (productIds.length > 0) orConditions.push({ product_id: { in: productIds } });
    if (fallbackSlugs.length > 0) orConditions.push({ slug: { in: fallbackSlugs } });

    const products = await prisma.product.findMany({
      where: {
        OR: orConditions,
        ...(onlyActiveProducts ? { status: 'active' } : {}),
      },
      select: {
        product_id: true,
        product_name: true,
        slug: true,
        thumbnail_url: true,
        status: true,
      },
    });

    for (const p of products) {
      const normalized = {
        product_id: p.product_id.toString(),
        product_name: p.product_name,
        slug: p.slug,
        thumbnail_url: p.thumbnail_url,
        status: p.status,
      };
      productMapById.set(p.product_id.toString(), normalized);
      productMapBySlug.set(p.slug, normalized);
    }
  }

  return sorted.map((s, idx) => {
    let product = null;
    if (s.product_id !== null && s.product_id !== undefined && String(s.product_id).trim() !== '') {
      product = productMapById.get(String(s.product_id)) || null;
    } else if (s.fallback_slug) {
      product = productMapBySlug.get(String(s.fallback_slug)) || null;
    }

    const resolvedLink = product?.slug
      ? `product/${product.slug}`
      : null;

    return {
      id: String(s.id || `slide_${idx + 1}`),
      tag: s.tag || '',
      title: s.title || '',
      desc: s.desc || '',
      image: s.image || '',
      btnText: s.btnText || 'Xem chi tiết ngay',
      product_id: product ? product.product_id : (s.product_id ? String(s.product_id) : null),
      product,
      link: resolvedLink,
      is_active: s.is_active !== false,
      sort_order: Number.isFinite(Number(s.sort_order)) ? Number(s.sort_order) : idx,
    };
  });
}

// [GET] /api/slides (Public - Storefront HomePage)
async function getPublicSlides(req, res, next) {
  try {
    const raw = await readRawSlides();
    const slides = await hydrateSlidesWithProducts(raw, {
      onlyActiveSlides: true,
      onlyActiveProducts: true,
    });
    return successResponse(res, slides, 'Danh sách slide trang chủ');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/slides/admin (Staff/Admin)
async function getAdminSlides(req, res, next) {
  try {
    const raw = await readRawSlides();
    const slides = await hydrateSlidesWithProducts(raw, {
      onlyActiveSlides: false,
      onlyActiveProducts: false,
    });
    return successResponse(res, slides, 'Danh sách slide quản trị');
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/slides/admin (Staff/Admin - Lưu toàn bộ danh sách slide)
async function updateAdminSlides(req, res, next) {
  try {
    const { slides } = req.body || {};

    if (!Array.isArray(slides)) {
      return errorResponse(res, 'Dữ liệu danh sách slide không hợp lệ', 400);
    }

    if (slides.length > 20) {
      return errorResponse(res, 'Chỉ hỗ trợ tối đa 20 slide trên trang chủ', 400);
    }

    const sanitized = [];
    for (let i = 0; i < slides.length; i++) {
      const item = slides[i] || {};
      const image = typeof item.image === 'string' ? item.image.trim() : '';
      if (!image) {
        return errorResponse(res, `Slide thứ ${i + 1} chưa có đường dẫn ảnh`, 400);
      }

      let productId = null;
      if (item.product_id !== null && item.product_id !== undefined && String(item.product_id).trim() !== '') {
        const pidStr = String(item.product_id).trim();
        if (!/^\d+$/.test(pidStr)) {
          return errorResponse(res, `ID sản phẩm của slide thứ ${i + 1} không hợp lệ`, 400);
        }
        productId = pidStr;
      }

      sanitized.push({
        id: item.id ? String(item.id) : `slide_${Date.now()}_${i}`,
        tag: typeof item.tag === 'string' ? item.tag.trim().slice(0, 120) : '',
        title: typeof item.title === 'string' ? item.title.trim().slice(0, 200) : '',
        desc: typeof item.desc === 'string' ? item.desc.trim().slice(0, 500) : '',
        image,
        btnText: typeof item.btnText === 'string' && item.btnText.trim()
          ? item.btnText.trim().slice(0, 80)
          : 'Xem chi tiết ngay',
        product_id: productId,
        is_active: item.is_active !== false,
        sort_order: i,
      });
    }

    await saveRawSlides(sanitized);

    const hydrated = await hydrateSlidesWithProducts(sanitized, {
      onlyActiveSlides: false,
      onlyActiveProducts: false,
    });

    return successResponse(res, hydrated, 'Cập nhật danh sách slide trang chủ thành công!');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getPublicSlides,
  getAdminSlides,
  updateAdminSlides,
};
