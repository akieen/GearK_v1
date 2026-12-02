const { validateCouponValues } = require('../utils/commerceValidation');
const { parseId } = require('../utils/parseId');
const prisma = require('../config/prisma');
const { successResponse, errorResponse } = require('../utils/helpers');
const { COMBO_COUPON_CODE, checkComboCouponEligibility } = require('../utils/comboHelper');

// Helper to parse date params safely into Date object
function parseDateParam(dateInput, isEndOfDay = false) {
  if (!dateInput) return null;
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (!trimmed) return null;
    if (trimmed.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed);
      if (isEndOfDay) d.setHours(23, 59, 59, 999);
      else d.setHours(0, 0, 0, 0);
      return d;
    }
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      if (isEndOfDay) d.setHours(23, 59, 59, 999);
      else d.setHours(0, 0, 0, 0);
      return d;
    }
  }
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    return dateInput;
  }
  return null;
}

// [GET] /api/coupons (Admin only or public list)
async function getCoupons(req, res, next) {
  try {
    const coupons = await prisma.coupon.findMany({
      orderBy: { coupon_id: 'desc' },
    });
    return successResponse(res, coupons, 'Danh sách mã giảm giá');
  } catch (error) {
    next(error);
  }
}

// [POST] /api/coupons/validate
async function validateCoupon(req, res, next) {
  try {
    const { coupon_code, total_amount = 0, items, variant_ids } = req.body;

    if (!coupon_code) {
      return errorResponse(res, 'Vui lòng nhập mã giảm giá', 400);
    }

    const normalizedCode = coupon_code.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({
      where: { coupon_code: normalizedCode },
    });

    if (!coupon) {
      return errorResponse(res, 'Mã giảm giá không hợp lệ hoặc không tồn tại', 404);
    }

    validateCouponValues(coupon.discount_type, coupon.discount_value, coupon.usage_limit);
    const now = new Date();

    // 1. Kiểm tra ngày bắt đầu hiệu lực
    if (coupon.start_date && new Date(coupon.start_date) > now) {
      return errorResponse(res, `Mã giảm giá chưa đến ngày có hiệu lực (bắt đầu từ ${new Date(coupon.start_date).toLocaleDateString('vi-VN')})`, 400);
    }

    // 2. Kiểm tra ngày hết hạn
    if (coupon.end_date && new Date(coupon.end_date) < now) {
      return errorResponse(res, `Mã giảm giá đã hết hạn sử dụng (hết hạn lúc ${new Date(coupon.end_date).toLocaleDateString('vi-VN')})`, 400);
    }

    // 3. Kiểm tra giới hạn lượt dùng
    if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
      return errorResponse(res, 'Mã giảm giá đã hết lượt sử dụng', 400);
    }

    // 4. Nếu là mã Combo Góc Gaming (GEARKCOMBO), kiểm tra bắt buộc phải có >= 3 hạng mục thiết bị khác nhau
    if (normalizedCode === COMBO_COUPON_CODE) {
      let targetVariantIds = [];
      if (Array.isArray(variant_ids) && variant_ids.length > 0) {
        targetVariantIds = variant_ids;
      } else if (Array.isArray(items) && items.length > 0) {
        targetVariantIds = items.map((it) => it?.variant_id).filter(Boolean);
      } else if (req.user?.user_id) {
        const userCart = await prisma.cart.findFirst({
          where: { user_id: parseId(req.user.user_id) },
          orderBy: { cart_id: 'desc' },
          include: { items: { select: { variant_id: true } } },
        });
        targetVariantIds = (userCart?.items || []).map((it) => it.variant_id);
      }

      const comboCheck = await checkComboCouponEligibility(prisma, targetVariantIds);
      if (!comboCheck.eligible) {
        return errorResponse(res, comboCheck.message, 400);
      }
    }

    const subtotal = Number(total_amount);
    if (!Number.isFinite(subtotal) || subtotal < 0) {
      return errorResponse(res, 'Tổng tiền không hợp lệ', 400);
    }
    let discountAmount = 0;

    if (coupon.discount_type === 'percent') {
      discountAmount = (subtotal * Number(coupon.discount_value)) / 100;
    } else {
      discountAmount = Number(coupon.discount_value);
    }

    discountAmount = Math.min(discountAmount, subtotal);

    return successResponse(res, {
      coupon_id: coupon.coupon_id,
      coupon_code: coupon.coupon_code,
      discount_type: coupon.discount_type,
      discount_value: coupon.discount_value,
      discount_amount: discountAmount,
      final_amount: Math.max(0, subtotal - discountAmount),
      used_count: coupon.used_count,
      usage_limit: coupon.usage_limit,
      start_date: coupon.start_date,
      end_date: coupon.end_date,
    }, 'Áp dụng mã giảm giá thành công');
  } catch (error) {
    next(error);
  }
}

// [POST] /api/coupons (Admin / Staff)
async function createCoupon(req, res, next) {
  try {
    const { coupon_code, discount_type, discount_value, usage_limit, start_date, end_date } = req.body;

    if (!coupon_code || !discount_type || discount_value === undefined) {
      return errorResponse(res, 'Vui lòng điền mã voucher, loại giảm giá (percent/fixed) và giá trị giảm', 400);
    }

    if (!['percent', 'fixed'].includes(discount_type)) {
      return errorResponse(res, 'Loại giảm giá phải là "percent" hoặc "fixed"', 400);
    }

    const cleanCode = coupon_code.trim().toUpperCase();

    // Kiểm tra trùng mã coupon
    const existing = await prisma.coupon.findUnique({
      where: { coupon_code: cleanCode },
    });
    if (existing) {
      return errorResponse(res, `Mã giảm giá "${cleanCode}" đã tồn tại trên hệ thống. Vui lòng chọn mã khác!`, 400);
    }

    const limitValue = (usage_limit !== undefined && usage_limit !== null && usage_limit !== '')
      ? Number(usage_limit)
      : null;

    validateCouponValues(discount_type, discount_value, limitValue);

    const startDateVal = parseDateParam(start_date, false);
    const endDateVal = parseDateParam(end_date, true);

    if (startDateVal && endDateVal && new Date(startDateVal) > new Date(endDateVal)) {
      return errorResponse(res, 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu', 400);
    }

    const created = await prisma.coupon.create({
      data: {
        coupon_code: cleanCode,
        discount_type,
        discount_value: Number(discount_value),
        usage_limit: limitValue,
        start_date: startDateVal,
        end_date: endDateVal,
      },
    });

    return successResponse(res, { coupon_id: created.coupon_id, coupon_code: cleanCode }, 'Tạo mã giảm giá thành công', 201);
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/coupons/:id (Admin / Staff)
async function updateCoupon(req, res, next) {
  try {
    const couponId = parseId(req.params.id);
    const { coupon_code, discount_type, discount_value, usage_limit, start_date, end_date } = req.body;

    const existing = await prisma.coupon.findUnique({
      where: { coupon_id: couponId },
    });
    if (!existing) {
      return errorResponse(res, 'Mã giảm giá không tồn tại', 404);
    }

    const cleanCode = coupon_code ? coupon_code.trim().toUpperCase() : existing.coupon_code;

    // Kiểm tra trùng mã code với coupon khác
    const duplicate = await prisma.coupon.findFirst({
      where: {
        coupon_code: cleanCode,
        NOT: { coupon_id: couponId },
      },
    });
    if (duplicate) {
      return errorResponse(res, `Mã giảm giá "${cleanCode}" đã tồn tại trên hệ thống. Vui lòng chọn mã khác!`, 400);
    }

    let startDateVal = existing.start_date;
    if (start_date !== undefined) {
      startDateVal = parseDateParam(start_date, false);
    }

    let endDateVal = existing.end_date;
    if (end_date !== undefined) {
      endDateVal = parseDateParam(end_date, true);
    }

    if (startDateVal && endDateVal && new Date(startDateVal) > new Date(endDateVal)) {
      return errorResponse(res, 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu', 400);
    }

    const type = discount_type || existing.discount_type;
    const val = discount_value !== undefined ? Number(discount_value) : existing.discount_value;
    const limit = usage_limit === undefined ? existing.usage_limit
      : usage_limit === null || usage_limit === '' ? null : Number(usage_limit);
    validateCouponValues(type, val, limit);

    await prisma.coupon.update({
      where: { coupon_id: couponId },
      data: {
        coupon_code: cleanCode,
        discount_type: type,
        discount_value: val,
        usage_limit: limit,
        start_date: startDateVal,
        end_date: endDateVal,
      },
    });

    return successResponse(res, null, 'Cập nhật mã giảm giá thành công');
  } catch (error) {
    next(error);
  }
}

// [POST] /api/coupons/:id/use (Internal - tăng used_count sau khi đặt hàng)
async function incrementCouponUsage(couponId) {
  await prisma.coupon.update({
    where: { coupon_id: parseId(couponId) },
    data: {
      used_count: {
        increment: 1,
      },
    },
  });
}

// [DELETE] /api/coupons/:id (Admin / Staff)
async function deleteCoupon(req, res, next) {
  try {
    const couponId = parseId(req.params.id);

    const existing = await prisma.coupon.findUnique({
      where: { coupon_id: couponId },
    });
    if (!existing) {
      return errorResponse(res, 'Mã giảm giá không tồn tại', 404);
    }

    // Keep order_coupons as immutable evidence; the FK rejects deletion of used coupons.
    await prisma.coupon.delete({ where: { coupon_id: couponId } });

    return successResponse(res, null, `Đã xóa mã giảm giá "${existing.coupon_code}" thành công`);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getCoupons,
  validateCoupon,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  incrementCouponUsage,
};
