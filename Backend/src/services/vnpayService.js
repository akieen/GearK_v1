const crypto = require('crypto');
const qs = require('qs');
const { transitionOrder } = require('./orderStatusService');
const { runTransaction } = require('./transactionService');

const RESERVATION_MS = 15 * 60 * 1000;
const CALLBACK_GRACE_MS = 5 * 60 * 1000;
function sortObject(obj) {
  return Object.fromEntries(Object.keys(obj).sort().map((key) => [key, encodeURIComponent(obj[key]).replace(/%20/g, '+')]));
}
function sign(params, secret) {
  return crypto.createHmac('sha512', secret).update(qs.stringify(sortObject(params), { encode: false })).digest('hex');
}
function verifyCallback(query, secret, merchant) {
  if (!secret || !merchant) throw new Error('VNPay configuration missing');
  const params = {};
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith('vnp_') || typeof value !== 'string') return null;
    if (!['vnp_SecureHash', 'vnp_SecureHashType'].includes(key)) params[key] = value;
  }
  const hash = query.vnp_SecureHash;
  if (!/^[a-fA-F0-9]{128}$/.test(hash || '') || !crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(sign(params, secret), 'hex'))) return null;
  if (params.vnp_TmnCode !== merchant || !/^[a-zA-Z0-9_-]{1,100}$/.test(params.vnp_TxnRef || '') ||
      !/^\d{1,16}$/.test(params.vnp_Amount || '') || !/^\d{2}$/.test(params.vnp_ResponseCode || '') ||
      !/^\d{2}$/.test(params.vnp_TransactionStatus || '')) return null;
  return params;
}
// Compare decimal money without floating-point rounding or accepting exponent notation.
function amountInMinorUnits(amount) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) throw new Error('Invalid stored payment amount');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0'));
}
const reply = (RspCode, Message) => ({ RspCode, Message });

async function processCallback(prisma, params) {
  return runTransaction(prisma, async (tx) => {
    const record = await tx.vNPayTransaction.findUnique({ where: { txn_ref: params.vnp_TxnRef } });
    if (!record) return reply('01', 'Order not found');
    if (amountInMinorUnits(record.amount) !== BigInt(params.vnp_Amount)) return reply('04', 'Invalid amount');
    const paid = params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00';
    if (['success', 'reconciliation_required'].includes(record.status) || (!paid && record.status !== 'pending')) return reply('02', 'Already confirmed');
    // Claim before touching order/stock. Concurrent callbacks cannot both win.
    const claimed = await tx.vNPayTransaction.updateMany({
      where: { txn_ref: record.txn_ref, status: record.status },
      data: { status: 'processing' },
    });
    if (claimed.count !== 1) return reply('02', 'Already confirmed');
    let status = paid ? 'success' : 'failed';
    const order = record.order_id ? await tx.order.findUnique({ where: { order_id: record.order_id } }) : null;
    if (paid) {
      // Legacy, cancelled or expired reservations require reconciliation, never a second order.
      if (!order || record.status !== 'pending' || order.order_status !== 'pending' || order.payment_status !== 'unpaid' ||
          amountInMinorUnits(order.total_amount) !== amountInMinorUnits(record.amount)) {
        status = 'reconciliation_required';
      } else {
        const updated = await tx.order.updateMany({
          where: { order_id: order.order_id, order_status: 'pending', payment_status: 'unpaid' },
          data: { order_status: 'confirmed', payment_status: 'paid' },
        });
        if (updated.count !== 1) throw Object.assign(new Error('Concurrent order update'), { code: 'P2034' });
        await tx.orderStatusHistory.create({ data: { order_id: order.order_id, changed_by: record.user_id, old_status: 'pending', new_status: 'confirmed' } });
        const cart = await tx.cart.findUnique({ where: { user_id: record.user_id } });
        if (cart) {
          const items = await tx.orderItem.findMany({ where: { order_id: order.order_id } });
          for (const item of items) {
            // Preserve a cart line changed by the customer while the gateway was open.
            await tx.cartItem.deleteMany({ where: { cart_id: cart.cart_id, variant_id: item.variant_id, quantity: item.quantity } });
          }
            if (cart.pc_build && order.pc_build_snapshot) {
              const current = JSON.parse(cart.pc_build);
              const paid = JSON.parse(order.pc_build_snapshot);
              // Do not detach a different build saved while the payment page was open.
              if (JSON.stringify(current.build) === JSON.stringify(paid.build)) {
                await tx.cart.updateMany({ where: { cart_id: cart.cart_id, pc_build: cart.pc_build }, data: { pc_build: null } });
              }
            }
        }
      }
      // Even if fulfilment was cancelled, retain the verified receipt for reconciliation.
      if (order) await tx.payment.updateMany({
        where: { order_id: order.order_id, payment_method: 'VNPay' },
        data: { payment_status: 'success', paid_at: new Date() },
      });
    } else if (order && order.order_status === 'pending' && order.payment_status === 'unpaid') {
      await transitionOrder(tx, { orderId: order.order_id, actorId: record.user_id, orderStatus: 'cancelled' });
    }
    await tx.vNPayTransaction.update({ where: { txn_ref: record.txn_ref }, data: {
      status, vnp_response_code: params.vnp_ResponseCode, vnp_transaction_no: params.vnp_TransactionNo || null,
    } });
    return { ...reply('00', 'Confirm success'), ...(status === 'success' ? { paidOrderId: record.order_id } : {}) };
  });
}

async function expireReservations(prisma, now = new Date()) {
  const cutoff = new Date(now.getTime() - RESERVATION_MS - CALLBACK_GRACE_MS);
  const stale = await prisma.vNPayTransaction.findMany({ where: { status: 'pending', created_at: { lt: cutoff } }, take: 100, orderBy: { created_at: 'asc' } });
  for (const record of stale) {
    await runTransaction(prisma, async (tx) => {
      const claimed = await tx.vNPayTransaction.updateMany({ where: { txn_ref: record.txn_ref, status: 'pending' }, data: { status: 'expired' } });
      if (!claimed.count || !record.order_id) return;
      const order = await tx.order.findUnique({ where: { order_id: record.order_id } });
      if (order?.order_status === 'pending' && order.payment_status === 'unpaid') {
        await transitionOrder(tx, { orderId: record.order_id, actorId: record.user_id, orderStatus: 'cancelled' });
      }
    });
  }
  return stale.length;
}
module.exports = { RESERVATION_MS, sortObject, sign, verifyCallback, amountInMinorUnits, processCallback, expireReservations };
