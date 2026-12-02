const { test } = require('node:test');
const assert = require('node:assert/strict');
const { transitionOrder } = require('../src/services/orderStatusService');

function fixture(overrides = {}) {
  const order = { order_id: 1n, user_id: 2n, order_code: 'TEST', order_status: 'pending', payment_status: 'unpaid',
    items: [{ variant_id: 3n, quantity: 2 }], coupons: [{ coupon_id: 4n }], payments: [{ payment_method: 'COD' }], ...overrides };
  const state = { stock: 8, quota: 1, ledger: [], history: [], paymentWrites: 0, conflict: false };
  const tx = {
    order: {
      findFirst: async ({ where }) => where.user_id && where.user_id !== order.user_id ? null : structuredClone(order),
      updateMany: async ({ data }) => { if (state.conflict) return { count: 0 }; Object.assign(order, data); return { count: 1 }; },
    },
    productVariant: { updateMany: async ({ data }) => { state.stock += data.stock.increment; return { count: 1 }; }, findUnique: async () => ({ stock: state.stock }) },
    inventoryTransaction: { create: async ({ data }) => state.ledger.push(data) },
    orderStatusHistory: { create: async ({ data }) => state.history.push(data) },
    coupon: { updateMany: async () => { state.quota--; return { count: 1 }; } },
    payment: { updateMany: async () => { state.paymentWrites++; return { count: 1 }; } },
  };
  return { tx, state, order };
}
const cancel = { orderId: 1n, actorId: 2n, customer: true, orderStatus: 'cancelled' };

test('cancellation returns inventory and coupon once, retaining audit history', async () => {
  const { tx, state } = fixture();
  await transitionOrder(tx, cancel);
  assert.equal(state.stock, 10);
  assert.equal(state.quota, 0);
  assert.equal(state.ledger[0].transaction_type, 'return');
  assert.equal(state.ledger[0].stock_after, 10);
  assert.equal(state.history.length, 1);
  assert.deepEqual(await transitionOrder(tx, cancel), { changed: false });
  assert.equal(state.stock, 10);
  assert.equal(state.ledger.length, 1);
});

test('lost state race stops before inventory, coupons or history writes', async () => {
  const { tx, state } = fixture(); state.conflict = true;
  await assert.rejects(transitionOrder(tx, cancel), { status: 409 });
  assert.equal(state.stock, 8); assert.equal(state.quota, 1); assert.equal(state.history.length, 0);
});

test('foreign customer cannot cancel; cancelled orders cannot be reopened', async () => {
  await assert.rejects(transitionOrder(fixture().tx, { ...cancel, actorId: 9n }), { status: 404 });
  await assert.rejects(transitionOrder(fixture({ order_status: 'cancelled' }).tx, { ...cancel, customer: false, orderStatus: 'pending' }), { status: 409 });
  await assert.rejects(transitionOrder(fixture({ order_status: 'shipping' }).tx, cancel), { status: 409 });
});

test('completion does not fabricate payment; verified online payment cannot be overwritten', async () => {
  const { tx, order, state } = fixture({ order_status: 'shipping' });
  await transitionOrder(tx, { orderId: 1n, actorId: 5n, orderStatus: 'completed' });
  assert.equal(order.payment_status, 'unpaid'); assert.equal(state.paymentWrites, 0);
  await assert.rejects(transitionOrder(fixture({ payments: [{ payment_method: 'VNPay' }] }).tx, { orderId: 1n, actorId: 5n, paymentStatus: 'paid' }), { status: 409 });
  await assert.rejects(transitionOrder(fixture({ payment_status: 'paid' }).tx, cancel), { status: 409 });
});

test('COD collection must be explicit; refund requires a dedicated workflow', async () => {
  const { tx, order, state } = fixture({ order_status: 'completed' });
  await transitionOrder(tx, { orderId: 1n, actorId: 5n, paymentStatus: 'paid' });
  assert.equal(order.payment_status, 'paid'); assert.equal(state.paymentWrites, 1);
  await assert.rejects(transitionOrder(tx, { orderId: 1n, actorId: 5n, orderStatus: 'refunded' }), { status: 409 });
});
