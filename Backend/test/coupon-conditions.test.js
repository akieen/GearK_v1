const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeConditions, validateScope, resolveCouponLines, calculateDiscount, evaluateCoupon } = require('../src/services/couponService');

const coupon = { coupon_id: 1n, coupon_code: 'TEST', discount_type: 'percent', discount_value: 20, usage_limit: null, used_count: 0 };
const lines = [
  { variant_id: 1n, product_id: 10n, category_id: 100n, line_total: 200000 },
  { variant_id: 2n, product_id: 20n, category_id: 200n, line_total: 800000 },
];

test('legacy vouchers keep their discount; nullable scope means all products', () => {
  assert.equal(calculateDiscount({ ...coupon, scope_ids: null }, lines).discount_amount, 200000);
  assert.equal(calculateDiscount({ ...coupon, discount_type: 'fixed', discount_value: 2000000 }, lines).discount_amount, 1000000);
});

test('minimum uses whole cart; scope and cap use only eligible merchandise', () => {
  const scoped = { ...coupon, min_order_amount: 1000000, scope_type: 'products', scope_ids: ['10'], max_discount_amount: 30000 };
  assert.deepEqual(calculateDiscount(scoped, lines), { subtotal: 1000000, eligible_subtotal: 200000, discount_amount: 30000, final_amount: 970000 });
  assert.throws(() => calculateDiscount({ ...scoped, min_order_amount: 1000001 }, lines), /tối thiểu/);
  assert.throws(() => calculateDiscount({ ...scoped, scope_ids: ['30'] }, lines), /phạm vi/);
  assert.equal(calculateDiscount({ ...scoped, discount_type: 'fixed', discount_value: 500000, max_discount_amount: null }, lines).discount_amount, 200000);
  assert.equal(calculateDiscount({ ...coupon, scope_type: 'categories', scope_ids: ['200'] }, lines).discount_amount, 160000);
});

test('condition validation preserves omitted fields, clears optional limits and rejects malformed scopes', async () => {
  const existing = { min_order_amount: 500000, max_discount_amount: 100000, per_user_limit: 2, scope_type: 'products', scope_ids: ['10'] };
  assert.deepEqual(normalizeConditions({}, existing), existing);
  assert.equal(normalizeConditions({ max_discount_amount: '', per_user_limit: null }, existing).max_discount_amount, null);
  assert.deepEqual(normalizeConditions({ scope_type: 'all' }, existing).scope_ids, []);
  for (const input of [{ per_user_limit: 0 }, { per_user_limit: 1.2 }, { per_user_limit: Infinity }, { max_discount_amount: -1 }, { max_discount_amount: 0 }, { min_order_amount: 0.001 }, { scope_type: 'invalid' }, { scope_type: 'products', scope_ids: [] }, { scope_type: 'products', scope_ids: ['x'] }]) {
    assert.throws(() => normalizeConditions(input), { status: 400 });
  }
  assert.deepEqual(normalizeConditions({ scope_type: 'products', scope_ids: [10, '10'] }).scope_ids, ['10']);
  await assert.rejects(validateScope({ product: { count: async () => 0 } }, existing), /không còn tồn tại/);
});

test('per-customer quota requires login and counts pending/paid orders, excluding only cancellations', async () => {
  const limited = { ...coupon, per_user_limit: 2 };
  await assert.rejects(evaluateCoupon({}, limited, lines), /đăng nhập/);
  const db = { orderCoupon: { count: async ({ where }) => {
    assert.equal(where.order.user_id, 7n);
    assert.deepEqual(where.order.order_status, { not: 'cancelled' });
    return 2;
  } } };
  await assert.rejects(evaluateCoupon(db, limited, lines, 7), /hết lượt/);
  db.orderCoupon.count = async () => 1;
  assert.equal((await evaluateCoupon(db, limited, lines, 7)).discount_amount, 200000);
});

test('dates and global quota remain enforced', async () => {
  await assert.rejects(evaluateCoupon({}, { ...coupon, end_date: new Date(0) }, lines), /hết hạn/);
  await assert.rejects(evaluateCoupon({}, { ...coupon, start_date: new Date(Date.now() + 60000) }, lines), /chưa đến/);
  await assert.rejects(evaluateCoupon({}, { ...coupon, usage_limit: 1, used_count: 1 }, lines), /hết lượt/);
});

test('preview resolves real sale prices and aggregates duplicate variants, never client price/category', async () => {
  const db = { productVariant: { findMany: async () => [{ variant_id: 1n, product_id: 10n, price: 300000, sale_price: 200000, stock: 3, product: { category_id: 100n, status: 'active' } }] } };
  const items = [{ variant_id: 1, quantity: 1, price: 1, category_id: 999 }, { variant_id: 1, quantity: 2 }];
  const resolved = await resolveCouponLines(db, items);
  assert.deepEqual(resolved, [{ variant_id: 1n, product_id: 10n, category_id: 100n, line_total: 600000 }]);
  assert.equal(calculateDiscount(coupon, resolved).discount_amount, 120000);
  await assert.rejects(resolveCouponLines(db, [{ variant_id: 1, quantity: 4 }]), /tồn kho/);
  for (const quantity of [-1, 0, 1.2, Infinity]) await assert.rejects(resolveCouponLines(db, [{ variant_id: 1, quantity }]), { status: 400 });
  await assert.rejects(resolveCouponLines(db, []), { status: 400 });
});
