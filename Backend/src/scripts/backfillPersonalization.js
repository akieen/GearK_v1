const prisma = require('../config/prisma');
const { buildProductSearchText, invalidateCatalogCache } = require('../services/productCatalogCache');
const { recomputeUserProfile } = require('../services/personalizationService');

async function backfillSearchText() {
  const products = await prisma.product.findMany({
    include: {
      category: { select: { category_name: true } },
      brand: { select: { brand_name: true } },
      variants: { select: { variant_name: true, sku: true, specifications: true } },
    },
  });

  let updated = 0;
  for (const p of products) {
    const searchText = buildProductSearchText({
      product_name: p.product_name,
      brand_name: p.brand?.brand_name || '',
      category_name: p.category?.category_name || '',
      description: p.description || '',
      variants: p.variants || [],
    });
    await prisma.product.update({
      where: { product_id: p.product_id },
      data: { search_text: searchText },
    });
    updated++;
  }
  invalidateCatalogCache();
  console.log(`[Backfill] Đã cập nhật search_text cho ${updated} sản phẩm.`);
}

async function backfillUserBehaviorsAndProfiles() {
  const existingCount = await prisma.userBehavior.count();
  if (existingCount === 0) {
    // 1. Backfill từ đơn hàng cũ
    const orderItems = await prisma.orderItem.findMany({
      where: {
        order: { order_status: { notIn: ['cancelled', 'refunded'] } },
        variant_id: { not: null },
      },
      include: {
        order: { select: { user_id: true, created_at: true } },
        variant: {
          select: {
            product_id: true,
            product: { select: { category_id: true, brand_id: true } },
          },
        },
      },
    });

    const behaviorsToCreate = [];
    for (const oi of orderItems) {
      if (oi.order?.user_id && oi.variant?.product_id) {
        behaviorsToCreate.push({
          user_id: oi.order.user_id,
          event_type: 'purchase',
          product_id: oi.variant.product_id,
          category_id: oi.variant.product?.category_id || null,
          brand_id: oi.variant.product?.brand_id || null,
          price_snapshot: oi.unit_price,
          created_at: oi.order.created_at,
        });
      }
    }

    // 2. Backfill từ wishlist
    const wishlistItems = await prisma.wishlistItem.findMany({
      include: {
        wishlist: { select: { user_id: true } },
        variant: {
          select: {
            product_id: true,
            price: true,
            sale_price: true,
            product: { select: { category_id: true, brand_id: true } },
          },
        },
      },
    });

    for (const wi of wishlistItems) {
      if (wi.wishlist?.user_id && wi.variant?.product_id) {
        behaviorsToCreate.push({
          user_id: wi.wishlist.user_id,
          event_type: 'wishlist',
          product_id: wi.variant.product_id,
          category_id: wi.variant.product?.category_id || null,
          brand_id: wi.variant.product?.brand_id || null,
          price_snapshot: wi.variant.sale_price ?? wi.variant.price,
          created_at: wi.created_at,
        });
      }
    }

    // 3. Backfill từ giỏ hàng hiện tại
    const cartItems = await prisma.cartItem.findMany({
      include: {
        cart: { select: { user_id: true } },
        variant: {
          select: {
            product_id: true,
            price: true,
            sale_price: true,
            product: { select: { category_id: true, brand_id: true } },
          },
        },
      },
    });

    for (const ci of cartItems) {
      if (ci.cart?.user_id && ci.variant?.product_id) {
        behaviorsToCreate.push({
          user_id: ci.cart.user_id,
          event_type: 'add_to_cart',
          product_id: ci.variant.product_id,
          category_id: ci.variant.product?.category_id || null,
          brand_id: ci.variant.product?.brand_id || null,
          price_snapshot: ci.variant.sale_price ?? ci.variant.price,
          created_at: ci.created_at,
        });
      }
    }

    if (behaviorsToCreate.length > 0) {
      await prisma.userBehavior.createMany({ data: behaviorsToCreate });
      console.log(`[Backfill] Đã nhập ${behaviorsToCreate.length} hành vi nền từ orders/wishlist/cart.`);
    }
  }

  // Tính lại profile cho tất cả user có hành vi
  const distinctUsers = await prisma.userBehavior.findMany({
    where: { user_id: { not: null } },
    select: { user_id: true },
    distinct: ['user_id'],
  });

  for (const u of distinctUsers) {
    await recomputeUserProfile({ userId: u.user_id });
  }
  console.log(`[Backfill] Đã tổng hợp user_profiles cho ${distinctUsers.length} người dùng.`);
}

async function run() {
  try {
    await backfillSearchText();
    await backfillUserBehaviorsAndProfiles();
    console.log('[Backfill] Hoàn tất!');
  } catch (err) {
    console.error('[Backfill] Lỗi:', err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  run();
}

module.exports = { backfillSearchText, backfillUserBehaviorsAndProfiles };
