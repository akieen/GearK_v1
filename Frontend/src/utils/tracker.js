import request from '../api/client';

const GUEST_ID_KEY = 'geark_guest_id';

export function getGuestId() {
  try {
    let guestId = localStorage.getItem(GUEST_ID_KEY);
    if (!guestId) {
      const rand = Math.random().toString(36).substring(2, 10);
      const ts = Date.now().toString(36);
      guestId = `g_${ts}_${rand}`;
      localStorage.setItem(GUEST_ID_KEY, guestId);
    }
    return guestId;
  } catch {
    return null;
  }
}

export async function trackBehavior(payload = {}) {
  try {
    if (!payload.event_type) return null;
    return await request('/tracking/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Không làm gián đoạn trải nghiệm người dùng nếu tracking thất bại
    return null;
  }
}

export function trackProductView(product) {
  if (!product?.product_id) return;
  const price =
    product.min_sale_price ||
    product.min_price ||
    product.variants?.[0]?.sale_price ||
    product.variants?.[0]?.price ||
    null;

  trackBehavior({
    event_type: 'view',
    product_id: product.product_id,
    category_id: product.category_id || null,
    brand_id: product.brand_id || null,
    price_snapshot: price,
  });
}

export function trackSearchClick(product, keyword = '') {
  if (!product?.product_id) return;
  trackBehavior({
    event_type: 'search_click',
    product_id: product.product_id,
    category_id: product.category_id || null,
    brand_id: product.brand_id || null,
    keyword: keyword ? keyword.trim() : null,
    price_snapshot: product.min_sale_price || product.min_price || null,
  });
}

export async function mergeGuestProfileOnLogin() {
  try {
    const guestId = getGuestId();
    if (!guestId) return null;
    return await request('/tracking/merge-guest', {
      method: 'POST',
      body: JSON.stringify({ guest_id: guestId }),
    });
  } catch {
    return null;
  }
}
