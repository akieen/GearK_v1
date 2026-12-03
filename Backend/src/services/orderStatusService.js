const { changeStock } = require('./stockService');

const transitions = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipping', 'cancelled'],
  shipping: ['completed'],
  completed: [], cancelled: [], refunded: [],
};
const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };

// All reads and writes must share the caller's transaction.
async function transitionOrder(tx, { orderId, actorId, customer = false, orderStatus, paymentStatus }) {
  const order = await tx.order.findFirst({
    where: { order_id: orderId, ...(customer ? { user_id: actorId } : {}) },
    include: { items: true, coupons: true, payments: true },
  });
  if (!order) fail('Không tìm thấy đơn hàng', 404);
  if (orderStatus !== undefined && !Object.hasOwn(transitions, orderStatus)) fail('Trạng thái đơn không hợp lệ', 400);
  if (paymentStatus !== undefined && !['unpaid', 'paid', 'failed', 'partially_paid', 'refunded'].includes(paymentStatus)) fail('Trạng thái thanh toán không hợp lệ', 400);
  const target = orderStatus ?? order.order_status;
  const targetPayment = paymentStatus ?? order.payment_status;
  if (customer && (target !== 'cancelled' || paymentStatus !== undefined)) fail('Yêu cầu huỷ đơn không hợp lệ', 400);
  if (target === order.order_status && targetPayment === order.payment_status) return { changed: false };
  if (customer && order.order_status !== 'pending') fail('Chỉ có thể huỷ đơn đang chờ xác nhận');
  if (target !== order.order_status && !transitions[order.order_status]?.includes(target)) fail('Không thể chuyển đơn sang trạng thái này');
  if (target !== 'cancelled' && target !== order.order_status && order.payments.some((p) => p.payment_method.toLowerCase() === 'vnpay') && order.payment_status !== 'paid') {
    fail('Đơn VNPay phải được cổng thanh toán xác nhận trước khi xử lý');
  }
  if (target === 'cancelled' && !['unpaid', 'failed'].includes(order.payment_status)) {
    fail('Đơn đã nhận tiền cần được xử lý hoàn tiền trước khi huỷ');
  }
  if (targetPayment !== order.payment_status) {
    // Online payment confirmation belongs to the verified gateway callback.
    const cod = order.payments.length > 0 && order.payments.every((p) => p.payment_method.toLowerCase() === 'cod');
    if (!cod || !['unpaid', 'failed'].includes(order.payment_status) || targetPayment !== 'paid' || ['cancelled', 'refunded'].includes(target)) {
      fail('Không thể cập nhật thanh toán bằng thao tác này');
    }
  }
  const updated = await tx.order.updateMany({
    where: { order_id: orderId, order_status: order.order_status, payment_status: order.payment_status },
    data: { order_status: target, payment_status: targetPayment },
  });
  if (updated.count !== 1) fail('Đơn vừa được cập nhật, vui lòng tải lại');
  if (target !== order.order_status) {
    await tx.orderStatusHistory.create({ data: {
      order_id: orderId, changed_by: actorId, old_status: order.order_status, new_status: target,
    } });
  }
  if (target === 'cancelled') {
    for (const item of [...order.items].sort((a, b) => String(a.variant_id).localeCompare(String(b.variant_id)))) {
      if (!item.variant_id) fail('Đơn thiếu phiên bản sản phẩm; cần đối soát kho trước khi huỷ');
      const stock = await changeStock(tx, item.variant_id, item.quantity);
      await tx.inventoryTransaction.create({ data: {
        variant_id: item.variant_id, created_by: actorId, transaction_type: 'return',
        quantity_delta: item.quantity, stock_after: stock.after, note: `Huỷ đơn ${order.order_code}`,
      } });
    }
    for (const coupon of order.coupons) {
      const released = await tx.coupon.updateMany({
        where: { coupon_id: coupon.coupon_id, used_count: { gt: 0 } },
        data: { used_count: { decrement: 1 }, revision: { increment: 1 } },
      });
      if (released.count !== 1) fail('Lượt dùng coupon không khớp; cần đối soát trước khi huỷ');
    }
    await tx.payment.updateMany({ where: { order_id: orderId, payment_status: 'pending' }, data: { payment_status: 'failed' } });
  }
  if (targetPayment !== order.payment_status) {
    await tx.payment.updateMany({ where: { order_id: orderId, payment_status: { in: ['pending', 'failed'] } }, data: { payment_status: 'success', paid_at: new Date() } });
  }
  return { changed: true };
}

module.exports = { transitionOrder };
