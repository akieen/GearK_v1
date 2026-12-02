const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sign, verifyCallback, amountInMinorUnits, processCallback, expireReservations } = require('../src/services/vnpayService');
const { runTransaction } = require('../src/services/transactionService');
const callback = (extra = {}) => ({ vnp_TmnCode: 'TEST', vnp_TxnRef: 'abc', vnp_Amount: '1000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00', ...extra });

test('VNPay signature rejects tampering, arrays, wrong merchant and malformed status', () => {
  const params = callback();
  const signed = { ...params, vnp_SecureHash: sign(params, 'secret') };
  assert.deepEqual(verifyCallback(signed, 'secret', 'TEST'), params);
  for (const change of [{ vnp_Amount: '1' }, { vnp_TxnRef: ['abc'] }, { vnp_SecureHash: 'short' }]) assert.equal(verifyCallback({ ...signed, ...change }, 'secret', 'TEST'), null);
  assert.equal(verifyCallback(signed, 'secret', 'OTHER'), null);
  const missing = callback({ vnp_TransactionStatus: '' });
  assert.equal(verifyCallback({ ...missing, vnp_SecureHash: sign(missing, 'secret') }, 'secret', 'TEST'), null);
  assert.equal(amountInMinorUnits('123.45'), 12345n);
  assert.equal(amountInMinorUnits('9999999999999.99'), 999999999999999n);
});

function fixture({ status = 'pending', orderStatus = 'pending', orderId = 9n } = {}) {
  const record = { txn_ref: 'abc', amount: '10000.00', user_id: 1n, order_id: orderId, status, created_at: new Date(0) };
  const order = { order_id: 9n, user_id: 1n, order_status: orderStatus, payment_status: 'unpaid', total_amount: '10000.00', items: [], coupons: [], payments: [{ payment_method: 'VNPay' }] };
  let histories = 0;
  let paymentWrites = 0;
  const tx = {
    vNPayTransaction: {
      findUnique: async () => ({ ...record }), findMany: async () => record.status === 'pending' ? [{ ...record }] : [],
      updateMany: async ({ where, data }) => { if (record.status !== where.status) return { count: 0 }; Object.assign(record, data); return { count: 1 }; },
      update: async ({ data }) => Object.assign(record, data),
    },
    order: { findUnique: async () => ({ ...order }), findFirst: async () => ({ ...order }), updateMany: async ({ where, data }) => {
      if (order.order_status !== where.order_status || order.payment_status !== where.payment_status) return { count: 0 };
      Object.assign(order, data); return { count: 1 };
    } },
    orderStatusHistory: { create: async () => histories++ },
    payment: { updateMany: async () => { paymentWrites++; return { count: 1 }; } },
    cart: { findUnique: async () => null },
  };
  return { prisma: { ...tx, $transaction: async (fn) => fn(tx) }, record, order, counts: () => ({ histories, paymentWrites }) };
}
test('amount mismatch leaves order and transaction untouched', async () => {
  const f = fixture();
  assert.equal((await processCallback(f.prisma, callback({ vnp_Amount: '1' }))).RspCode, '04');
  assert.equal(f.record.status, 'pending');
  assert.equal(f.order.payment_status, 'unpaid');
});
test('concurrent and repeated callbacks confirm once; failure cannot overwrite success', async () => {
  const f = fixture();
  const results = await Promise.all([processCallback(f.prisma, callback()), processCallback(f.prisma, callback())]);
  assert.deepEqual(results.map((r) => r.RspCode).sort(), ['00', '02']);
  assert.equal((await processCallback(f.prisma, callback({ vnp_ResponseCode: '24' }))).RspCode, '02');
  assert.equal(f.record.status, 'success');
  assert.equal(f.order.payment_status, 'paid');
  assert.deepEqual(f.counts(), { histories: 1, paymentWrites: 1 });
});
test('both gateway success fields are required; failed payment cancels reservation once', async () => {
  const f = fixture();
  await processCallback(f.prisma, callback({ vnp_TransactionStatus: '02' }));
  assert.equal(f.record.status, 'failed');
  assert.equal(f.order.order_status, 'cancelled');
  await processCallback(f.prisma, callback({ vnp_TransactionStatus: '02' }));
  assert.equal(f.counts().histories, 1);
});
test('late paid and legacy payments enter reconciliation without creating a new order', async () => {
  for (const options of [{ status: 'expired', orderStatus: 'cancelled' }, { orderId: null }]) {
    const f = fixture(options);
    assert.equal((await processCallback(f.prisma, callback())).RspCode, '00');
    assert.equal(f.record.status, 'reconciliation_required');
    assert.equal(f.counts().histories, 0);
    assert.equal((await processCallback(f.prisma, callback())).RspCode, '02');
  }
});
test('expiry cancels a pending reservation once and never cancels a paid transaction', async () => {
  const f = fixture();
  await expireReservations(f.prisma);
  await expireReservations(f.prisma);
  assert.equal(f.record.status, 'expired');
  assert.equal(f.order.order_status, 'cancelled');
  assert.equal(f.counts().histories, 1);
  const paid = fixture({ status: 'success' });
  await expireReservations(paid.prisma);
  assert.equal(paid.counts().histories, 0);
});
test('deadlock retry is bounded and never retries other failures', async () => {
  let tries = 0;
  const db = { $transaction: async () => { tries++; throw Object.assign(new Error('conflict'), { code: 'P2034' }); } };
  await assert.rejects(runTransaction(db, () => {}));
  assert.equal(tries, 3);
  tries = 0;
  await assert.rejects(runTransaction({ $transaction: async () => { tries++; throw new Error('unknown'); } }, () => {}));
  assert.equal(tries, 1);
});
