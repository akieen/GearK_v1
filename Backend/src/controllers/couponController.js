const { validateCouponValues } = require('../utils/commerceValidation');
const { parseId } = require('../utils/parseId');
const prisma = require('../config/prisma');
const { successResponse, errorResponse } = require('../utils/helpers');
const { normalizeConditions, validateScope, resolveCouponLines, evaluateCoupon } = require('../services/couponService');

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
async function getScopeOptions(req, res, next) {
  try {
    const products = req.query.type === 'products';
    if (!products && req.query.type !== 'categories') return errorResponse(res, 'Phạm vi không hợp lệ', 400);
    const ids = req.query.ids ? String(req.query.ids).split(',') : [];
    if (ids.length > 500) return errorResponse(res, 'Tối đa 500 mục', 400);
    const idField = products ? 'product_id' : 'category_id';
    const nameField = products ? 'product_name' : 'category_name';
    const model = prisma[products ? 'product' : 'category'];
    const select = { [idField]: true, [nameField]: true };
    const [selected, matches] = await Promise.all([
      ids.length ? model.findMany({ where: { [idField]: { in: ids.map(parseId) } }, select }) : [],
      model.findMany({ where: { [nameField]: { contains: String(req.query.search || '').slice(0, 255) } }, select, take: 50, orderBy: { [nameField]: 'asc' } }),
    ]);
    const unique = new Map([...selected, ...matches].map((row) => [String(row[idField]), { id: String(row[idField]), label: row[nameField] }]));
    return successResponse(res, [...unique.values()]);
  } catch (error) { next(error); }
}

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
    const { coupon_code, items } = req.body;
    if (typeof coupon_code !== 'string' || !coupon_code.trim()) return errorResponse(res, 'Vui lòng nhập mã giảm giá', 400);
    const coupon = await prisma.coupon.findUnique({ where: { coupon_code: coupon_code.trim().toUpperCase() } });
    if (!coupon) return errorResponse(res, 'Mã giảm giá không tồn tại', 404);
    let cartItems = items;
    if (cartItems === undefined && req.user?.user_id) {
      const cart = await prisma.cart.findUnique({ where: { user_id: parseId(req.user.user_id) }, include: { items: true } });
      cartItems = cart?.items;
    }
    const lines = await resolveCouponLines(prisma, cartItems);
    const amounts = await evaluateCoupon(prisma, coupon, lines, req.user?.user_id);
    return successResponse(res, { ...coupon, ...amounts }, 'Áp dụng mã giảm giá thành công');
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

    const conditions = normalizeConditions(req.body);
    await validateScope(prisma, conditions);
    const created = await prisma.coupon.create({
      data: {
        coupon_code: cleanCode,
        ...conditions,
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

    const conditions = normalizeConditions(req.body, existing);
    await validateScope(prisma, conditions);
    await prisma.coupon.update({
      where: { coupon_id: couponId },
      data: {
        coupon_code: cleanCode,
        ...conditions,
        revision: { increment: 1 },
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
      revision: { increment: 1 },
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
  getScopeOptions,
  getCoupons,
  validateCoupon,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  incrementCouponUsage,
};
