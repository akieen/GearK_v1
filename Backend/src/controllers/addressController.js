const { parseId } = require('../utils/parseId');
const prisma = require('../config/prisma');
const { successResponse, errorResponse, validatePhone } = require('../utils/helpers');

// [GET] /api/addresses
async function getAddresses(req, res, next) {
  try {
    const userId = parseId(req.user.user_id);
    const rows = await prisma.address.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
    });
    return successResponse(res, rows, 'Danh sách địa chỉ');
  } catch (error) {
    next(error);
  }
}

// [POST] /api/addresses
async function createAddress(req, res, next) {
  try {
    const userId = parseId(req.user.user_id);
    const { recipient_name, recipient_phone, street_address } = req.body;

    if (!recipient_name || !recipient_phone || !street_address) {
      return errorResponse(res, 'Vui lòng điền đầy đủ họ tên người nhận, số điện thoại và địa chỉ giao hàng', 400);
    }

    const cleanPhone = recipient_phone.trim();
    const phoneValidation = validatePhone(cleanPhone);
    if (!phoneValidation.valid) {
      return errorResponse(res, phoneValidation.message, 400);
    }

    // 1. Kiểm tra số điện thoại không được thuộc về người dùng khác
    const otherUser = await prisma.user.findFirst({
      where: {
        phone: cleanPhone,
        user_id: { not: userId },
      },
    });
    if (otherUser) {
      return errorResponse(res, 'Số điện thoại này đã được tài khoản khác sử dụng', 409);
    }

    // 2. Quy tắc: mỗi user chỉ có duy nhất 1 số điện thoại
    const currentUser = await prisma.user.findUnique({
      where: { user_id: userId },
    });

    if (currentUser?.phone) {
      if (currentUser.phone !== cleanPhone) {
        return errorResponse(
          res,
          `Mỗi tài khoản chỉ được sử dụng 1 số điện thoại duy nhất (${currentUser.phone}). Vui lòng dùng đúng số điện thoại của bạn!`,
          400
        );
      }
    } else {
      // Nếu user chưa có số điện thoại trong hồ sơ, tự động đồng bộ số điện thoại này vào user
      await prisma.user.update({
        where: { user_id: userId },
        data: { phone: cleanPhone },
      });
    }

    const newAddress = await prisma.address.create({
      data: {
        user_id: userId,
        recipient_name: recipient_name.trim(),
        recipient_phone: cleanPhone,
        street_address: street_address.trim(),
      },
    });

    return successResponse(
      res,
      {
        address_id: newAddress.address_id,
        recipient_name: newAddress.recipient_name,
        recipient_phone: newAddress.recipient_phone,
        street_address: newAddress.street_address,
      },
      'Thêm địa chỉ giao hàng thành công',
      201
    );
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/addresses/:id
async function updateAddress(req, res, next) {
  try {
    const userId = parseId(req.user.user_id);
    const addressId = parseId(req.params.id);
    const { recipient_name, recipient_phone, street_address } = req.body;
    const updateData = {};
    for (const [key, value] of Object.entries({ recipient_name, street_address })) {
      if (value === undefined) continue;
      if (typeof value !== 'string' || !value.trim()) {
        return errorResponse(res, 'Họ tên và địa chỉ không được để trống', 400);
      }
      updateData[key] = value.trim();
    }
    if (recipient_phone !== undefined) {
      if (typeof recipient_phone !== 'string') return errorResponse(res, 'Số điện thoại không hợp lệ', 400);
      const validation = validatePhone(recipient_phone.trim());
      if (!validation.valid) return errorResponse(res, validation.message, 400);
      updateData.recipient_phone = validation.phone;
    }
    await prisma.$transaction(async (tx) => {
      const address = await tx.address.findFirst({ where: { address_id: addressId, user_id: userId } });
      if (!address) throw Object.assign(new Error('Địa chỉ không tồn tại'), { status: 404 });
      if (await tx.order.count({ where: { address_id: addressId } })) {
        throw Object.assign(new Error('Địa chỉ đã gắn với đơn hàng. Vui lòng tạo địa chỉ mới để giữ lịch sử giao hàng.'), { status: 409 });
      }
      await tx.address.update({ where: { address_id: addressId }, data: updateData });
    }, { isolationLevel: 'Serializable' });
    return successResponse(res, null, 'Cập nhật địa chỉ thành công');
  } catch (error) { next(error); }
}

// Ordered addresses are immutable until order address snapshots are available.
async function deleteAddress(req, res, next) {
  try {
    const userId = parseId(req.user.user_id);
    const addressId = parseId(req.params.id);
    await prisma.$transaction(async (tx) => {
      const address = await tx.address.findFirst({ where: { address_id: addressId, user_id: userId } });
      if (!address) throw Object.assign(new Error('Địa chỉ không tồn tại'), { status: 404 });
      if (await tx.order.count({ where: { address_id: addressId } })) {
        throw Object.assign(new Error('Không thể xoá địa chỉ đã gắn với đơn hàng'), { status: 409 });
      }
      await tx.address.delete({ where: { address_id: addressId } });
    }, { isolationLevel: 'Serializable' });
    return successResponse(res, null, 'Xóa địa chỉ thành công');
  } catch (error) { next(error); }
}

module.exports = {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};
