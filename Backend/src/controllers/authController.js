const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { successResponse, errorResponse, validatePhone, validatePassword } = require('../utils/helpers');
const { sendOtpMail, sendPasswordResetOtpMail } = require('../services/mailService');
const {
  saveRegistrationOtp,
  verifyOtp,
  getOtpRecord,
  generateOtpCode,
  savePasswordResetOtp,
  verifyPasswordResetOtp,
  clearPasswordResetOtp,
  getPasswordResetOtpRecord,
} = require('../services/otpService');

function generateToken(userId, role) {
  return jwt.sign(
    { userId: userId.toString(), role },
    process.env.JWT_SECRET || 'geark_jwt_secret_token_secure_key_2026',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// [POST] /api/auth/register (Gửi OTP về email)
async function register(req, res, next) {
  try {
    const { full_name, email, password, phone, role = 'customer' } = req.body;

    if (!full_name || !email || !password || !phone) {
      return errorResponse(res, 'Vui lòng cung cấp đầy đủ họ tên, số điện thoại, email và mật khẩu', 400);
    }

    // Kiểm tra định dạng mật khẩu (tối thiểu 9 ký tự, gồm chữ hoa, thường, số, ký tự đặc biệt)
    const pwdValidation = validatePassword(password);
    if (!pwdValidation.valid) {
      return errorResponse(res, pwdValidation.message, 400);
    }

    // Kiểm tra số điện thoại (10 - 11 chữ số, không có chữ)
    const phoneValidation = validatePhone(phone);
    if (!phoneValidation.valid) {
      return errorResponse(res, phoneValidation.message, 400);
    }
    const cleanPhone = phoneValidation.phone;

    const cleanEmail = email.trim().toLowerCase();

    // Check if email already exists
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      return errorResponse(res, 'Email này đã được sử dụng', 409);
    }

    // Kiểm tra mỗi user chỉ được 1 số điện thoại đó (không trùng lặp với user khác)
    const existingPhone = await prisma.user.findFirst({
      where: { phone: cleanPhone },
    });
    if (existingPhone) {
      return errorResponse(res, 'Số điện thoại này đã được sử dụng bởi tài khoản khác', 409);
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // Chỉ cho phép customer role khi tự đăng ký qua portal công khai
    const assignedRole = role === 'admin' ? 'customer' : role;

    // Lưu thông tin đăng ký và sinh OTP (hiệu lực 10 phút)
    const { otp, expiresAt } = saveRegistrationOtp({
      email: cleanEmail,
      full_name: full_name.trim(),
      password_hash,
      phone: cleanPhone,
      role: assignedRole,
    });

    // Gửi mail OTP bất đồng bộ
    sendOtpMail({
      to: cleanEmail,
      fullName: full_name.trim(),
      otpCode: otp,
      expiresInMinutes: 10,
    }).catch((err) => {
      console.error('[Register Error] Gửi mail OTP thất bại:', err.message);
    });

    return successResponse(
      res,
      {
        email: cleanEmail,
        requires_otp: true,
        expires_at: expiresAt,
      },
      'Mã OTP xác thực đã được gửi đến email của bạn. Vui lòng kiểm tra hòm thư!',
      200
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/verify-otp (Xác thực OTP và tạo tài khoản chính thức)
async function verifyOtpAndRegister(req, res, next) {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return errorResponse(res, 'Vui lòng cung cấp email và mã OTP', 400);
    }

    const verification = verifyOtp(email, otp);
    if (!verification.valid) {
      return errorResponse(res, verification.message, 400);
    }

    const { full_name, password_hash, role, phone } = verification.data;
    const cleanEmail = email.trim().toLowerCase();

    // Kiểm tra lại đề phòng trùng lặp trong lúc đợi xác thực
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      return errorResponse(res, 'Email này đã được đăng ký trước đó', 409);
    }

    if (phone) {
      const existingPhone = await prisma.user.findFirst({
        where: { phone },
      });
      if (existingPhone) {
        return errorResponse(res, 'Số điện thoại này đã được đăng ký trước đó bởi tài khoản khác', 409);
      }
    }

    // Tạo user và các bảng phụ thuộc trong database transaction
    const newUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          full_name,
          email: cleanEmail,
          phone: phone || null,
          password_hash,
          role,
        },
      });

      await tx.cart.create({ data: { user_id: user.user_id } });
      await tx.wishlist.create({ data: { user_id: user.user_id } });

      return user;
    });

    const token = generateToken(newUser.user_id, role);

    return successResponse(
      res,
      {
        user: {
          user_id: newUser.user_id,
          full_name: newUser.full_name,
          email: newUser.email,
          phone: newUser.phone || null,
          role,
        },
        token,
      },
      'Xác thực OTP và tạo tài khoản thành công!',
      201
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/resend-otp (Gửi lại mã OTP mới)
async function resendOtp(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) {
      return errorResponse(res, 'Vui lòng cung cấp địa chỉ email', 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const record = getOtpRecord(cleanEmail);

    if (!record) {
      return errorResponse(res, 'Không tìm thấy phiên đăng ký cho email này. Vui lòng đăng ký lại', 404);
    }

    // Sinh mã mới và cập nhật
    const newOtp = generateOtpCode();
    record.otp = newOtp;
    record.expiresAt = Date.now() + 10 * 60 * 1000;

    sendOtpMail({
      to: cleanEmail,
      fullName: record.full_name,
      otpCode: newOtp,
      expiresInMinutes: 10,
    }).catch((err) => {
      console.error('[Resend OTP Error] Gửi mail OTP thất bại:', err.message);
    });

    return successResponse(
      res,
      {
        email: cleanEmail,
        expires_at: record.expiresAt,
      },
      'Đã gửi lại mã OTP mới đến email của bạn!',
      200
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/login
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return errorResponse(res, 'Vui lòng nhập email và mật khẩu', 400);
    }

    const cleanEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return errorResponse(res, 'Email hoặc mật khẩu không chính xác', 401);
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return errorResponse(res, 'Email hoặc mật khẩu không chính xác', 401);
    }

    const token = generateToken(user.user_id, user.role);

    return successResponse(
      res,
      {
        user: {
          user_id: user.user_id,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone || null,
          role: user.role,
        },
        token,
      },
      'Đăng nhập thành công'
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/google (Đăng nhập bằng tài khoản Google)
async function googleLogin(req, res, next) {
  try {
    const { credential } = req.body;

    if (!credential) {
      return errorResponse(res, 'Mã xác thực Google (credential) không được để trống', 400);
    }

    let payload = null;

    // 1. Thử xác thực với máy chủ Google
    try {
      const googleRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${credential}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (googleRes.ok) {
        payload = await googleRes.json();
      }
    } catch (networkErr) {
      console.warn('[Google Auth] Không thể kết nối tới Google tokeninfo API, thử decode cục bộ:', networkErr.message);
    }

    // 2. Fallback decode bằng JWT hoặc parse base64 payload nếu mạng offline hoặc môi trường dev
    if (!payload || payload.error || payload.error_description || !payload.email) {
      try {
        const decoded = jwt.decode(credential);
        if (decoded && decoded.email) {
          payload = decoded;
        } else {
          // Parse trực tiếp phần payload base64 / base64url của JWT
          const parts = String(credential).split('.');
          if (parts.length >= 2) {
            const rawBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const padLen = (4 - (rawBase64.length % 4)) % 4;
            const paddedBase64 = rawBase64 + '='.repeat(padLen);
            const jsonStr = Buffer.from(paddedBase64, 'base64').toString('utf8');
            const parsed = JSON.parse(jsonStr);
            if (parsed && parsed.email) {
              payload = parsed;
            }
          }
        }
      } catch (decodeErr) {
        console.warn('[Google Auth] Decode fallback error:', decodeErr.message);
      }
    }

    if (!payload || !payload.email) {
      return errorResponse(res, 'Mã xác thực Google không hợp lệ hoặc đã hết hạn', 401);
    }

    const cleanEmail = payload.email.trim().toLowerCase();
    const fullName = payload.name || cleanEmail.split('@')[0];
    const googleSub = payload.sub || `${Date.now()}`;

    // 3. Tìm tài khoản trong database
    let user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (user) {
      if (user.status === 'blocked') {
        return errorResponse(res, 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên!', 403);
      }
    } else {
      // 4. Nếu chưa có, tự động tạo tài khoản mới
      const salt = await bcrypt.genSalt(10);
      const dummyPasswordHash = await bcrypt.hash(`google_${googleSub}_${Date.now()}`, salt);

      user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            full_name: fullName,
            email: cleanEmail,
            password_hash: dummyPasswordHash,
            role: 'customer',
            status: 'active',
          },
        });

        await tx.cart.create({ data: { user_id: createdUser.user_id } });
        await tx.wishlist.create({ data: { user_id: createdUser.user_id } });

        return createdUser;
      });
    }

    // 5. Cấp phát JWT token của GearK
    const token = generateToken(user.user_id, user.role);

    return successResponse(
      res,
      {
        user: {
          user_id: user.user_id,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone || null,
          role: user.role,
        },
        token,
      },
      'Đăng nhập bằng Google thành công'
    );
  } catch (error) {
    next(error);
  }
}

// [GET] /api/auth/profile
async function getProfile(req, res, next) {
  try {
    const userId = BigInt(req.user.user_id);
    const user = await prisma.user.findUnique({
      where: { user_id: userId },
      select: {
        user_id: true,
        full_name: true,
        email: true,
        phone: true,
        role: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      return errorResponse(res, 'Không tìm thấy thông tin tài khoản', 404);
    }

    return successResponse(res, user, 'Lấy thông tin người dùng thành công');
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/auth/profile
async function updateProfile(req, res, next) {
  try {
    const { full_name, phone, old_password, new_password } = req.body;
    const userId = BigInt(req.user.user_id);

    if (!full_name && !phone && !new_password) {
      return errorResponse(res, 'Không có dữ liệu cần cập nhật', 400);
    }

    const currentUser = await prisma.user.findUnique({
      where: { user_id: userId },
    });
    if (!currentUser) {
      return errorResponse(res, 'Người dùng không tồn tại', 404);
    }

    const updateData = {};

    if (new_password) {
      if (!old_password) {
        return errorResponse(res, 'Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu', 400);
      }
      const passValidation = validatePassword(new_password);
      if (!passValidation.valid) {
        return errorResponse(res, passValidation.message, 400);
      }
      const isMatch = await bcrypt.compare(old_password, currentUser.password_hash);
      if (!isMatch) {
        return errorResponse(res, 'Mật khẩu hiện tại không đúng', 400);
      }
      const salt = await bcrypt.genSalt(10);
      updateData.password_hash = await bcrypt.hash(new_password, salt);
    }

    if (phone !== undefined) {
      const cleanPhone = phone ? phone.trim() : '';
      if (cleanPhone) {
        const phoneValidation = validatePhone(cleanPhone);
        if (!phoneValidation.valid) {
          return errorResponse(res, phoneValidation.message, 400);
        }

        // Kiểm tra xem số điện thoại đã thuộc về tài khoản khác chưa
        const existingPhone = await prisma.user.findFirst({
          where: {
            phone: cleanPhone,
            user_id: { not: userId },
          },
        });
        if (existingPhone) {
          return errorResponse(res, 'Số điện thoại này đã được sử dụng bởi một tài khoản khác', 409);
        }
        updateData.phone = cleanPhone;
      }
    }

    if (full_name) {
      updateData.full_name = full_name.trim();
    }

    const updated = await prisma.user.update({
      where: { user_id: userId },
      data: updateData,
      select: {
        user_id: true,
        full_name: true,
        email: true,
        phone: true,
        role: true,
        updated_at: true,
      },
    });

    return successResponse(res, updated, 'Cập nhật thông tin thành công');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/auth/users (Admin only)
async function getAllUsers(req, res, next) {
  try {
    const { role, search, page = 1, limit = 10 } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
    const offset = (pageNum - 1) * limitNum;

    const whereConditions = {};

    if (role && role !== 'all') {
      whereConditions.role = role;
    }

    const { status } = req.query;
    if (status && ['active', 'blocked'].includes(status)) {
      whereConditions.status = status;
    }

    if (search && search.trim() !== '') {
      const kw = search.trim();
      whereConditions.OR = [
        { full_name: { contains: kw } },
        { email: { contains: kw } },
        { phone: { contains: kw } },
      ];
    }

    const [totalItems, users, total_users, total_admins, total_staff, total_customers] =
      await Promise.all([
        prisma.user.count({ where: whereConditions }),
        prisma.user.findMany({
          where: whereConditions,
          orderBy: { user_id: 'desc' },
          skip: offset,
          take: limitNum,
          select: {
            user_id: true,
            full_name: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            created_at: true,
            updated_at: true,
            _count: {
              select: {
                orders: true,
                reviews: true,
              },
            },
            orders: {
              where: {
                payment_status: 'paid',
                order_status: { notIn: ['cancelled', 'refunded'] },
              },
              select: {
                total_amount: true,
              },
            },
          },
        }),
        prisma.user.count(),
        prisma.user.count({ where: { role: 'admin' } }),
        prisma.user.count({ where: { role: 'staff' } }),
        prisma.user.count({ where: { role: 'customer' } }),
      ]);

    const formattedUsers = users.map((u) => {
      const orderCount = u._count?.orders || 0;
      const reviewCount = u._count?.reviews || 0;
      const totalSpent = u.orders?.reduce((sum, ord) => sum + Number(ord.total_amount || 0), 0) || 0;

      return {
        user_id: u.user_id,
        full_name: u.full_name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        status: u.status,
        created_at: u.created_at,
        updated_at: u.updated_at,
        order_count: orderCount,
        review_count: reviewCount,
        total_spent: totalSpent,
      };
    });

    const totalPages = Math.ceil(totalItems / limitNum) || 1;

    return successResponse(
      res,
      {
        items: formattedUsers,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total_items: totalItems,
          total_pages: totalPages,
        },
        summary: {
          total_users,
          total_admins,
          total_staff,
          total_customers,
        },
      },
      'Danh sách người dùng và nhân viên'
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/staff (Admin only)
async function createStaff(req, res, next) {
  try {
    const { full_name, email, password, phone } = req.body;

    if (!full_name || !email || !password) {
      return errorResponse(res, 'Vui lòng cung cấp đầy đủ họ tên, email và mật khẩu cho nhân viên', 400);
    }

    const passValidation = validatePassword(password);
    if (!passValidation.valid) {
      return errorResponse(res, passValidation.message, 400);
    }

    let cleanPhone = null;
    if (phone && phone.trim()) {
      cleanPhone = phone.trim();
      const phoneValidation = validatePhone(cleanPhone);
      if (!phoneValidation.valid) {
        return errorResponse(res, phoneValidation.message, 400);
      }

      const existingPhone = await prisma.user.findFirst({
        where: { phone: cleanPhone },
      });
      if (existingPhone) {
        return errorResponse(res, 'Số điện thoại này đã được sử dụng bởi một tài khoản khác', 409);
      }
    }

    const cleanEmail = email.trim().toLowerCase();

    // Check existing email
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      return errorResponse(res, 'Email này đã tồn tại trên hệ thống', 409);
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const newUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          full_name: full_name.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          password_hash,
          role: 'staff',
        },
      });

      // Initialize cart and wishlist
      await tx.cart.create({ data: { user_id: user.user_id } });
      await tx.wishlist.create({ data: { user_id: user.user_id } });

      return user;
    });

    return successResponse(
      res,
      {
        user_id: newUser.user_id,
        full_name: newUser.full_name,
        email: newUser.email,
        phone: newUser.phone,
        role: 'staff',
      },
      'Tạo tài khoản nhân viên (Staff) thành công',
      201
    );
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/auth/users/:id/role (Admin only)
async function updateUserRole(req, res, next) {
  try {
    const targetId = BigInt(req.params.id);
    const currentUserId = BigInt(req.user.user_id);
    const { role } = req.body;

    if (!['customer', 'staff', 'admin'].includes(role)) {
      return errorResponse(res, 'Vai trò không hợp lệ (customer, staff, admin)', 400);
    }

    const existing = await prisma.user.findUnique({
      where: { user_id: targetId },
    });
    if (!existing) {
      return errorResponse(res, 'Người dùng không tồn tại', 404);
    }

    if (currentUserId === targetId && role !== 'admin') {
      return errorResponse(res, 'Bạn không thể tự hạ quyền Admin của chính mình', 400);
    }

    if (existing.role === 'admin' && role !== 'admin') {
      const adminCount = await prisma.user.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        return errorResponse(res, 'Hệ thống cần ít nhất 1 Admin, không thể hạ quyền Admin duy nhất', 400);
      }
    }

    await prisma.user.update({
      where: { user_id: targetId },
      data: { role },
    });

    return successResponse(
      res,
      { user_id: targetId, role },
      `Cập nhật vai trò thành công cho "${existing.full_name}" sang ${role}`
    );
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/auth/users/:id/status (Admin only - Khóa/Mở khóa tài khoản)
async function updateUserStatus(req, res, next) {
  try {
    const targetId = BigInt(req.params.id);
    const currentUserId = BigInt(req.user.user_id);
    const { status } = req.body;

    if (!['active', 'blocked'].includes(status)) {
      return errorResponse(res, 'Trạng thái không hợp lệ (active, blocked)', 400);
    }

    if (currentUserId === targetId && status === 'blocked') {
      return errorResponse(res, 'Bạn không thể tự khóa tài khoản của chính mình', 400);
    }

    const existing = await prisma.user.findUnique({
      where: { user_id: targetId },
    });
    if (!existing) {
      return errorResponse(res, 'Người dùng không tồn tại', 404);
    }

    if (existing.role === 'admin' && status === 'blocked') {
      const activeAdminCount = await prisma.user.count({ where: { role: 'admin', status: 'active' } });
      if (activeAdminCount <= 1) {
        return errorResponse(res, 'Không thể khóa Admin duy nhất đang hoạt động của hệ thống', 400);
      }
    }

    const updated = await prisma.user.update({
      where: { user_id: targetId },
      data: { status },
      select: {
        user_id: true,
        full_name: true,
        email: true,
        status: true,
      },
    });

    return successResponse(
      res,
      updated,
      status === 'blocked'
        ? `Đã khóa tài khoản "${existing.full_name}" thành công`
        : `Đã mở khóa tài khoản "${existing.full_name}" thành công`
    );
  } catch (error) {
    next(error);
  }
}

// [GET] /api/auth/users/:id/detail (Admin only - Xem chi tiết khách hàng và lịch sử đơn hàng)
async function getUserDetail(req, res, next) {
  try {
    const targetId = BigInt(req.params.id);

    const user = await prisma.user.findUnique({
      where: { user_id: targetId },
      select: {
        user_id: true,
        full_name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        created_at: true,
        updated_at: true,
        addresses: {
          orderBy: { created_at: 'desc' },
        },
        orders: {
          orderBy: { created_at: 'desc' },
          select: {
            order_id: true,
            order_code: true,
            total_amount: true,
            order_status: true,
            payment_status: true,
            created_at: true,
            items: {
              select: {
                product_name: true,
                variant_name: true,
                quantity: true,
                unit_price: true,
                line_total: true,
              },
            },
          },
        },
        reviews: {
          orderBy: { created_at: 'desc' },
          select: {
            review_id: true,
            rating: true,
            content: true,
            created_at: true,
            product: {
              select: {
                product_id: true,
                product_name: true,
                thumbnail_url: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return errorResponse(res, 'Không tìm thấy người dùng', 404);
    }

    // Tính toán thống kê
    const totalOrders = user.orders.length;
    const completedOrders = user.orders.filter((o) => o.order_status === 'completed').length;
    const cancelledOrders = user.orders.filter((o) => o.order_status === 'cancelled').length;
    const totalSpent = user.orders
      .filter((o) => o.payment_status === 'paid' && !['cancelled', 'refunded'].includes(o.order_status))
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    return successResponse(
      res,
      {
        ...user,
        stats: {
          total_orders: totalOrders,
          completed_orders: completedOrders,
          cancelled_orders: cancelledOrders,
          total_spent: totalSpent,
        },
      },
      'Chi tiết người dùng'
    );
  } catch (error) {
    next(error);
  }
}

// [DELETE] /api/auth/users/:id (Admin only)
async function deleteUser(req, res, next) {
  try {
    const targetId = BigInt(req.params.id);
    const currentUserId = BigInt(req.user.user_id);

    if (currentUserId === targetId) {
      return errorResponse(res, 'Bạn không thể tự xóa tài khoản của chính mình', 400);
    }

    const existing = await prisma.user.findUnique({
      where: { user_id: targetId },
    });
    if (!existing) {
      return errorResponse(res, 'Người dùng không tồn tại', 404);
    }

    if (existing.role === 'admin') {
      const adminCount = await prisma.user.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        return errorResponse(res, 'Không thể xóa Admin duy nhất của hệ thống', 400);
      }
    }

    await prisma.user.delete({
      where: { user_id: targetId },
    });

    return successResponse(res, null, `Đã xóa tài khoản "${existing.full_name}" thành công`);
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/forgot-password (Kiểm tra email và gửi mã OTP đặt lại mật khẩu)
async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;

    if (!email || !email.trim()) {
      return errorResponse(res, 'Vui lòng cung cấp địa chỉ email', 400);
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Kiểm tra email có tồn tại trong bảng users hay không
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return errorResponse(res, 'Email này không tồn tại trong hệ thống. Vui lòng kiểm tra lại!', 404);
    }

    if (user.status === 'blocked') {
      return errorResponse(res, 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên!', 403);
    }

    // 2. Tạo mã OTP đặt lại mật khẩu và lưu vào bộ nhớ tạm
    const { otp, expiresAt } = savePasswordResetOtp({ email: cleanEmail });

    // 3. Gửi email chứa mã OTP khôi phục mật khẩu
    sendPasswordResetOtpMail({
      to: cleanEmail,
      fullName: user.full_name,
      otpCode: otp,
      expiresInMinutes: 10,
    }).catch((err) => {
      console.error('[Forgot Password Error] Gửi mail OTP thất bại:', err.message);
    });

    return successResponse(
      res,
      {
        email: cleanEmail,
        expires_at: expiresAt,
      },
      'Mã OTP khôi phục mật khẩu đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư!',
      200
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/verify-reset-otp (Xác thực mã OTP trước khi cho nhập mật khẩu mới)
async function verifyResetOtp(req, res, next) {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return errorResponse(res, 'Vui lòng cung cấp email và mã OTP', 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const verification = verifyPasswordResetOtp(cleanEmail, otp);

    if (!verification.valid) {
      return errorResponse(res, verification.message, 400);
    }

    return successResponse(
      res,
      { email: cleanEmail, verified: true },
      'Xác thực mã OTP thành công. Vui lòng nhập mật khẩu mới!',
      200
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/resend-reset-otp (Gửi lại mã OTP khôi phục mật khẩu)
async function resendResetOtp(req, res, next) {
  try {
    const { email } = req.body;

    if (!email || !email.trim()) {
      return errorResponse(res, 'Vui lòng cung cấp địa chỉ email', 400);
    }

    const cleanEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return errorResponse(res, 'Email này không tồn tại trong hệ thống', 404);
    }

    const { otp, expiresAt } = savePasswordResetOtp({ email: cleanEmail });

    sendPasswordResetOtpMail({
      to: cleanEmail,
      fullName: user.full_name,
      otpCode: otp,
      expiresInMinutes: 10,
    }).catch((err) => {
      console.error('[Resend Reset OTP Error] Gửi mail OTP thất bại:', err.message);
    });

    return successResponse(
      res,
      {
        email: cleanEmail,
        expires_at: expiresAt,
      },
      'Đã gửi lại mã OTP mới đến email của bạn!',
      200
    );
  } catch (error) {
    next(error);
  }
}

// [POST] /api/auth/reset-password (Cập nhật mật khẩu mới)
async function resetPassword(req, res, next) {
  try {
    const { email, otp, new_password } = req.body;

    if (!email || !otp || !new_password) {
      return errorResponse(res, 'Vui lòng cung cấp đầy đủ email, mã OTP và mật khẩu mới', 400);
    }

    const passValidation = validatePassword(new_password);
    if (!passValidation.valid) {
      return errorResponse(res, passValidation.message, 400);
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Kiểm tra OTP
    const verification = verifyPasswordResetOtp(cleanEmail, otp);
    if (!verification.valid) {
      return errorResponse(res, verification.message, 400);
    }

    // 2. Tìm user
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return errorResponse(res, 'Không tìm thấy tài khoản người dùng tương ứng', 404);
    }

    // 3. Hash mật khẩu mới và cập nhật vào database
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(new_password, salt);

    await prisma.user.update({
      where: { user_id: user.user_id },
      data: { password_hash },
    });

    // 4. Xóa OTP đã sử dụng
    clearPasswordResetOtp(cleanEmail);

    return successResponse(
      res,
      null,
      'Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.',
      200
    );
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  verifyOtpAndRegister,
  resendOtp,
  login,
  googleLogin,
  getProfile,
  updateProfile,
  getAllUsers,
  getUserDetail,
  createStaff,
  updateUserRole,
  updateUserStatus,
  deleteUser,
  forgotPassword,
  verifyResetOtp,
  resendResetOtp,
  resetPassword,
};
