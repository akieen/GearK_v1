const { parseId } = require('../utils/parseId');
const prisma = require('../config/prisma');
const { successResponse, errorResponse } = require('../utils/helpers');
const { createPayment, vnpayReturn, vnpayIpn, sortObject } = require('./vnpayController');

// [GET] /api/payment/vnpay/check-status/:txnRef
const checkTransactionStatus = async (req, res, next) => {
  try {
    const { txnRef } = req.params;
    const tx = await prisma.vNPayTransaction.findUnique({
      where: { txn_ref: txnRef },
      include: {
        order: {
          select: {
            order_code: true,
            order_status: true,
            payment_status: true,
            total_amount: true,
          },
        },
      },
    });

    if (!tx || String(tx.user_id) !== String(req.user.user_id)) {
      return errorResponse(res, 'Không tìm thấy thông tin giao dịch', 404);
    }

    const formatted = {
      txn_ref: tx.txn_ref,
      user_id: tx.user_id,
      amount: tx.amount,
      status: tx.status,
      vnp_response_code: tx.vnp_response_code,
      vnp_transaction_no: tx.vnp_transaction_no,
      order_id: tx.order_id,
      created_at: tx.created_at,
      updated_at: tx.updated_at,
      order_code: tx.order?.order_code || null,
      order_status: tx.order?.order_status || null,
      payment_status: tx.order?.payment_status || null,
      total_amount: tx.order?.total_amount || null,
    };

    return successResponse(res, formatted, 'Thông tin giao dịch VNPay');
  } catch (err) {
    next(err);
  }
};

async function getReconciliationTransactions(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) return errorResponse(res, 'Trang không hợp lệ', 400);
    const where = { status: { in: ['reconciliation_required', 'error_creating_order'] } };
    const [items, total] = await Promise.all([
      prisma.vNPayTransaction.findMany({ where, skip: (page - 1) * 50, take: 50, orderBy: { created_at: 'desc' }, select: {
        txn_ref: true, user_id: true, order_id: true, amount: true, status: true,
        vnp_response_code: true, vnp_transaction_no: true, created_at: true,
      } }), prisma.vNPayTransaction.count({ where }),
    ]);
    return successResponse(res, { items, pagination: { page, limit: 50, total, totalPages: Math.ceil(total / 50) } });
  } catch (error) { next(error); }
}
module.exports = {
  getReconciliationTransactions,
  createPayment,
  vnpayReturn,
  vnpayIpn,
  checkTransactionStatus,
  sortObject,
};
