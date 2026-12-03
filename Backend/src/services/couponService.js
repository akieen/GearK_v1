const { parseId } = require('../utils/parseId');
const { validatePrices, validateCouponValues } = require('../utils/commerceValidation');
const { COMBO_COUPON_CODE, checkComboCouponEligibility } = require('../utils/comboHelper');

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

function normalizeConditions(input, existing = {}) {
  const result = {};
  for (const field of ['min_order_amount', 'max_discount_amount', 'per_user_limit']) {
    const raw = input[field] === undefined ? existing[field] : input[field];
    const value = raw === '' || raw === null || raw === undefined ? null : Number(raw);
    if (value !== null && (typeof raw === 'boolean' || Array.isArray(raw) || !Number.isFinite(value) || value < 0 || value >= 1e13 ||
      (field !== 'per_user_limit' && Math.abs(value * 100 - Math.round(value * 100)) > 0.001) ||
      (field !== 'min_order_amount' && value === 0) ||
      (field === 'per_user_limit' && (!Number.isSafeInteger(value) || value > 2147483647)))) {
      fail(field === 'per_user_limit' ? 'Giới hạn mỗi khách phải là số nguyên lớn hơn 0' : 'Điều kiện số tiền không hợp lệ');
    }
    result[field] = field === 'min_order_amount' ? value ?? 0 : value;
  }
  result.scope_type = input.scope_type ?? existing.scope_type ?? 'all';
  if (!['all', 'products', 'categories'].includes(result.scope_type)) fail('Phạm vi voucher không hợp lệ');
  const rawIds = input.scope_ids == null ? existing.scope_ids ?? [] : input.scope_ids;
  if (!Array.isArray(rawIds) || rawIds.length > 500) fail('Danh sách áp dụng không hợp lệ (tối đa 500 mục)');
  result.scope_ids = result.scope_type === 'all' ? [] : [...new Set(rawIds.map((id) => parseId(id).toString()))];
  if (result.scope_type !== 'all' && !result.scope_ids.length) fail('Vui lòng chọn ít nhất một sản phẩm hoặc danh mục');
  return result;
}

async function validateScope(db, conditions) {
  if (conditions.scope_type === 'all') return;
  const products = conditions.scope_type === 'products';
  const count = await db[products ? 'product' : 'category'].count({ where: {
    [products ? 'product_id' : 'category_id']: { in: conditions.scope_ids.map((id) => parseId(id)) },
  } });
  if (count !== conditions.scope_ids.length) fail('Có sản phẩm hoặc danh mục không còn tồn tại. Vui lòng chọn lại');
}

// Only database-priced lines enter the calculator; never use client totals or prices.
async function resolveCouponLines(db, items) {
  if (!Array.isArray(items) || !items.length || items.length > 500) fail('Vui lòng chọn sản phẩm để kiểm tra voucher');
  const quantities = new Map();
  for (const item of items) {
    const id = parseId(item?.variant_id).toString();
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647) fail('Số lượng sản phẩm không hợp lệ');
    const total = (quantities.get(id) || 0) + quantity;
    if (total > 2147483647) fail('Số lượng sản phẩm vượt giới hạn');
    quantities.set(id, total);
  }
  const variants = await db.productVariant.findMany({
    where: { variant_id: { in: [...quantities.keys()].map((id) => parseId(id)) } },
    include: { product: { select: { category_id: true, status: true } } },
  });
  if (variants.length !== quantities.size) fail('Có sản phẩm không còn tồn tại');
  return variants.map((variant) => {
    if (variant.product.status !== 'active') fail('Có sản phẩm ngừng bán');
    const quantity = quantities.get(String(variant.variant_id));
    if (variant.stock < quantity) fail('Có sản phẩm không đủ tồn kho');
    validatePrices(variant.price, variant.sale_price);
    return { variant_id: variant.variant_id, product_id: variant.product_id, category_id: variant.product.category_id,
      line_total: Number(variant.sale_price ?? variant.price) * quantity };
  });
}

function calculateDiscount(coupon, lines) {
  const conditions = normalizeConditions(coupon);
  const subtotal = lines.reduce((sum, line) => sum + Number(line.line_total), 0);
  if (!Number.isFinite(subtotal) || subtotal <= 0 || subtotal >= 1e13) fail('Tổng tiền hàng không hợp lệ');
  if (subtotal < conditions.min_order_amount) fail(`Đơn hàng cần tối thiểu ${conditions.min_order_amount.toLocaleString('vi-VN')} ₫ để dùng mã này`);
  const ids = new Set(conditions.scope_ids);
  const eligible = lines.filter((line) => conditions.scope_type === 'all' ||
    ids.has(String(line[conditions.scope_type === 'products' ? 'product_id' : 'category_id'])));
  const eligibleSubtotal = eligible.reduce((sum, line) => sum + Number(line.line_total), 0);
  if (eligibleSubtotal <= 0) fail('Giỏ hàng chưa có sản phẩm thuộc phạm vi áp dụng của mã');
  const raw = coupon.discount_type === 'percent' ? eligibleSubtotal * Number(coupon.discount_value) / 100 : Number(coupon.discount_value);
  const discountAmount = Math.round(Math.min(raw, eligibleSubtotal, conditions.max_discount_amount ?? Infinity) * 100) / 100;
  if (discountAmount <= 0) fail('Giá trị giảm giá quá nhỏ để áp dụng');
  return { subtotal, eligible_subtotal: eligibleSubtotal, discount_amount: discountAmount,
    final_amount: Math.round((subtotal - discountAmount) * 100) / 100 };
}

async function evaluateCoupon(db, coupon, lines, userId) {
  validateCouponValues(coupon.discount_type, coupon.discount_value, coupon.usage_limit);
  const now = new Date();
  if (coupon.start_date && new Date(coupon.start_date) > now) fail('Mã giảm giá chưa đến ngày có hiệu lực');
  if (coupon.end_date && new Date(coupon.end_date) < now) fail('Mã giảm giá đã hết hạn sử dụng');
  if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) fail('Mã giảm giá đã hết lượt sử dụng');
  if (coupon.per_user_limit != null) {
    if (!userId) fail('Vui lòng đăng nhập để sử dụng mã giới hạn theo khách hàng');
    const used = await db.orderCoupon.count({ where: { coupon_id: coupon.coupon_id,
      order: { user_id: parseId(userId), order_status: { not: 'cancelled' } } } });
    if (used >= coupon.per_user_limit) fail('Bạn đã dùng hết lượt của mã giảm giá này');
  }
  if (coupon.coupon_code === COMBO_COUPON_CODE) {
    const combo = await checkComboCouponEligibility(db, lines.map((line) => line.variant_id));
    if (!combo.eligible) fail(combo.message);
  }
  return calculateDiscount(coupon, lines);
}

module.exports = { normalizeConditions, validateScope, resolveCouponLines, calculateDiscount, evaluateCoupon };
