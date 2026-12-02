const crypto = require('crypto');
const qs = require('qs');
const prisma = require('../config/prisma');
const { parseId } = require('../utils/parseId');
const { executeOrderCreation } = require('./orderController');
const { invalidateCatalogCache } = require('../services/productCatalogCache');
const { runTransaction } = require('../services/transactionService');
const { RESERVATION_MS, sortObject, sign, verifyCallback, amountInMinorUnits, processCallback } = require('../services/vnpayService');

function gatewayDate(date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date).replace(/\D/g, '');
}
async function createPayment(req, res, next) {
  try {
    const { VNP_TMN_CODE: merchant, VNP_HASH_SECRET: secret, VNP_URL: gateway, VNP_RETURN_URL: returnUrl } = process.env;
    if (!merchant || !secret || !gateway || !returnUrl) throw new Error('VNPay configuration missing');
    for (const value of [gateway, returnUrl]) if (!['https:', 'http:'].includes(new URL(value).protocol)) throw new Error('Invalid VNPay URL');
    const txnRef = crypto.randomUUID().replaceAll('-', '');
    const now = new Date();
    const expires = new Date(now.getTime() + RESERVATION_MS);
    const order = await runTransaction(prisma, async (tx) => {
      const created = await executeOrderCreation(tx, {
        userId: req.user.user_id, address_id: req.body.address_id,
        recipient_name: req.body.recipient_name, recipient_phone: req.body.recipient_phone,
        street_address: req.body.street_address, coupon_code: req.body.coupon_code,
        items: req.body.items, payment_method: 'VNPay', payment_status: 'unpaid', order_status: 'pending', clearCart: false,
      });
      if (amountInMinorUnits(created.total_amount) <= 0n) throw Object.assign(new Error('VNPay yêu cầu số tiền lớn hơn 0'), { status: 400 });
      await tx.vNPayTransaction.create({ data: {
        txn_ref: txnRef, user_id: parseId(req.user.user_id), amount: created.total_amount,
        order_id: created.order_id, order_data: JSON.stringify({ version: 2, expires_at: expires.toISOString() }), status: 'pending',
      } });
      return created;
    });
    invalidateCatalogCache();
    const params = {
      vnp_Version: '2.1.0', vnp_Command: 'pay', vnp_TmnCode: merchant,
      vnp_Locale: (req.body.language || req.body.locale) === 'en' ? 'en' : 'vn', vnp_CurrCode: 'VND',
      vnp_TxnRef: txnRef, vnp_OrderInfo: `Thanh toan don ${order.order_code}`, vnp_OrderType: 'other',
      vnp_Amount: amountInMinorUnits(order.total_amount).toString(), vnp_ReturnUrl: returnUrl,
      vnp_IpAddr: (req.ip || '127.0.0.1').replace(/^::ffff:/, '').replace(/^::1$/, '127.0.0.1'),
      vnp_CreateDate: gatewayDate(now), vnp_ExpireDate: gatewayDate(expires),
    };
    const paymentUrl = `${gateway}?${qs.stringify(sortObject(params), { encode: false })}&vnp_SecureHash=${sign(params, secret)}`;
    return res.json({ status: 200, success: true, payment_url: paymentUrl, txn_ref: txnRef, expires_at: expires.toISOString() });
  } catch (error) { next(error); }
}
async function handleCallback(query) {
  const params = verifyCallback(query, process.env.VNP_HASH_SECRET, process.env.VNP_TMN_CODE);
  if (!params) return { RspCode: '97', Message: 'Invalid signature or parameters' };
  const result = await processCallback(prisma, params);
  invalidateCatalogCache();
  if (result.paidOrderId) {
    // Best effort notification after commit; duplicate callbacks never send it again.
    void sendPaymentMail(result.paidOrderId).catch(() => console.error('[VNPay] Confirmation email failed'));
  }
  return { RspCode: result.RspCode, Message: result.Message };
}
async function sendPaymentMail(orderId) {
  const order = await prisma.order.findUnique({ where: { order_id: orderId }, include: { user: true, address: true, items: true, coupons: true } });
  if (!order?.user?.email) return;
  await require('../services/mailService').sendOrderSuccessMail({
    to: order.user.email, recipientName: order.address?.recipient_name || order.user.full_name,
    recipientPhone: order.address?.recipient_phone, shippingAddress: order.address?.street_address,
    orderCode: order.order_code, totalAmount: Number(order.total_amount),
    discountAmount: order.coupons.reduce((sum, item) => sum + Number(item.discount_amount), 0),
    paymentMethod: 'VNPay', paymentStatus: 'paid', items: order.items,
  });
}
async function vnpayIpn(req, res) {
  try { return res.json(await handleCallback(req.query)); }
  catch { return res.json({ RspCode: '99', Message: 'Temporary processing error' }); }
}
async function vnpayReturn(req, res, next) {
  try {
    const result = await handleCallback(req.query);
    if (req.headers.accept?.includes('application/json')) return res.json(result);
    // This is the full frontend return URL, independent from CORS_ORIGINS.
    const target = new URL(process.env.URL_FRONTEND);
    if (!['https:', 'http:'].includes(target.protocol)) throw new Error('Invalid frontend return URL');
    target.searchParams.set('vnp_TxnRef', typeof req.query.vnp_TxnRef === 'string' ? req.query.vnp_TxnRef : '');
    return res.redirect(target.toString());
  } catch (error) { next(error); }
}
module.exports = { createPayment, vnpayReturn, vnpayIpn, sortObject };
