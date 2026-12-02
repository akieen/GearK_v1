const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { getJwtSecret, matchesSession } = require('../config/auth');
const { parseId } = require('../utils/parseId');

function publicUser(user) {
  const { user_id, full_name, email, role } = user;
  return { user_id, full_name, email, role };
}

async function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Vui lòng cung cấp mã xác thực Bearer token (Unauthorized)'
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });

    // Check if user still exists
    const user = await prisma.user.findUnique({ where: { user_id: parseId(decoded.userId) } });

    if (!matchesSession(decoded, user)) {
      return res.status(401).json({
        success: false,
        message: 'Người dùng không tồn tại hoặc tài khoản đã bị khóa'
      });
    }

    req.user = publicUser(user);
    next();
  } catch (error) {
    if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name) && error.status !== 400) {
      return next(error);
    }
    return res.status(401).json({
      success: false,
      message: 'Token không hợp lệ hoặc đã hết hạn'
    });
  }
}

async function optionalToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      const user = await prisma.user.findUnique({ where: { user_id: parseId(decoded.userId) } });
      if (matchesSession(decoded, user)) {
        req.user = publicUser(user);
      }
    }
  } catch (err) {
    if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name) && err.status !== 400) {
      return next(err);
    }
  }

  // Extract optional anonymous guest ID from header or query for personalization
  const rawGuestId = req.headers['x-guest-id'] || req.query?.guest_id || req.body?.guest_id || '';
  const cleanGuestId = typeof rawGuestId === 'string'
    ? rawGuestId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
    : '';
  if (cleanGuestId) {
    req.guestId = cleanGuestId;
  }

  if (req.user && req.user.user_id) {
    req.actorKey = `user_${req.user.user_id}`;
  } else if (req.guestId) {
    req.actorKey = `guest_${req.guestId}`;
  } else {
    req.actorKey = null;
  }

  next();
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Bạn chưa đăng nhập'
      });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền thực hiện thao tác này (Forbidden)'
      });
    }
    next();
  };
}

module.exports = {
  verifyToken,
  optionalToken,
  requireRoles
};
