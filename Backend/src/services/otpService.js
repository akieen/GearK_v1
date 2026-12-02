const { randomInt, timingSafeEqual } = require('crypto');

// Bộ nhớ tạm thời lưu mã OTP đăng ký: Map<email, { otp, expiresAt, full_name, password_hash, role } >
const otpStore = new Map();

// Bộ nhớ tạm thời lưu mã OTP khôi phục mật khẩu: Map<email, { otp, expiresAt, email } >
const resetPasswordOtpStore = new Map();

/**
 * Sinh mã OTP ngẫu nhiên 6 chữ số
 */
function generateOtpCode() {
  return randomInt(100000, 1000000).toString();
}

function prepareSave(store, email) {
  const now = Date.now();
  for (const [key, record] of store) if (record.expiresAt <= now) store.delete(key);
  const previous = store.get(email);
  if (previous && now - previous.sentAt < 60000) throw Object.assign(new Error('Vui lòng chờ 60 giây trước khi gửi lại mã'), { status: 429 });
  if (!previous && store.size >= 5000) throw Object.assign(new Error('Hệ thống đang bận, vui lòng thử lại sau'), { status: 429 });
}
function matchesOtp(record, input) {
  if ((record.attempts || 0) >= 5) return false;
  const value = String(input ?? '').trim();
  const valid = /^\d{6}$/.test(value) && timingSafeEqual(Buffer.from(record.otp), Buffer.from(value));
  if (!valid) record.attempts = (record.attempts || 0) + 1;
  return valid;
}
const cleanupTimer = setInterval(() => {
  for (const store of [otpStore, resetPasswordOtpStore]) for (const [key, record] of store) if (record.expiresAt <= Date.now()) store.delete(key);
}, 60000);
cleanupTimer.unref();

/**
 * Lưu thông tin đăng ký và mã OTP tạm thời (hiệu lực 10 phút)
 */
function saveRegistrationOtp({ email, full_name, password_hash, role = 'customer', phone = null }) {
  const cleanEmail = email.trim().toLowerCase();
  prepareSave(otpStore, cleanEmail);
  const otp = generateOtpCode();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 phút

  otpStore.set(cleanEmail, {
    sentAt: Date.now(), attempts: 0,
    otp,
    expiresAt,
    full_name: full_name.trim(),
    password_hash,
    role,
    phone: phone ? phone.trim() : null,
  });

  return { otp, expiresAt };
}

/**
 * Lưu mã OTP đặt lại mật khẩu tạm thời (hiệu lực 10 phút)
 */
function savePasswordResetOtp({ email }) {
  const cleanEmail = email.trim().toLowerCase();
  prepareSave(resetPasswordOtpStore, cleanEmail);
  const otp = generateOtpCode();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 phút

  resetPasswordOtpStore.set(cleanEmail, {
    sentAt: Date.now(), attempts: 0,
    otp,
    expiresAt,
    email: cleanEmail,
  });

  return { otp, expiresAt };
}

/**
 * Xác minh mã OTP đặt lại mật khẩu
 */
function verifyPasswordResetOtp(email, inputOtp, { consume = false } = {}) {
  const cleanEmail = email.trim().toLowerCase();
  const record = resetPasswordOtpStore.get(cleanEmail);

  if (!record) {
    return { valid: false, message: 'Yêu cầu đặt lại mật khẩu không tồn tại hoặc đã hết hạn. Vui lòng thử lại!' };
  }

  if (Date.now() > record.expiresAt) {
    resetPasswordOtpStore.delete(cleanEmail);
    return { valid: false, message: 'Mã OTP đã hết hạn, vui lòng yêu cầu gửi lại mã mới' };
  }

  if (!matchesOtp(record, inputOtp)) {
    return { valid: false, message: 'Mã OTP không chính xác, vui lòng thử lại' };
  }

  if (consume) resetPasswordOtpStore.delete(cleanEmail);
  return { valid: true, data: { email: cleanEmail } };
}

/**
 * Xóa mã OTP đặt lại mật khẩu sau khi hoàn tất
 */
function clearPasswordResetOtp(email) {
  const cleanEmail = email.trim().toLowerCase();
  resetPasswordOtpStore.delete(cleanEmail);
}

/**
 * Lấy thông tin OTP đặt lại mật khẩu hiện tại (phục vụ resend)
 */
function getPasswordResetOtpRecord(email) {
  const cleanEmail = email.trim().toLowerCase();
  return resetPasswordOtpStore.get(cleanEmail) || null;
}

/**
 * Xác minh mã OTP đăng ký tài khoản
 */
function verifyOtp(email, inputOtp) {
  const cleanEmail = email.trim().toLowerCase();
  const record = otpStore.get(cleanEmail);

  if (!record) {
    return { valid: false, message: 'Yêu cầu xác thực OTP không tồn tại hoặc đã hết hạn' };
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(cleanEmail);
    return { valid: false, message: 'Mã OTP đã hết hạn, vui lòng gửi lại mã mới' };
  }

  if (!matchesOtp(record, inputOtp)) {
    return { valid: false, message: 'Mã OTP không chính xác, vui lòng thử lại' };
  }

  // OTP hợp lệ -> trả về dữ liệu và xóa khỏi store để tránh dùng lại
  otpStore.delete(cleanEmail);
  return {
    valid: true,
    data: {
      email: cleanEmail,
      full_name: record.full_name,
      password_hash: record.password_hash,
      role: record.role,
      phone: record.phone || null,
    },
  };
}

/**
 * Lấy thông tin OTP hiện tại (phục vụ resend)
 */
function getOtpRecord(email) {
  const cleanEmail = email.trim().toLowerCase();
  return otpStore.get(cleanEmail) || null;
}

module.exports = {
  generateOtpCode,
  saveRegistrationOtp,
  verifyOtp,
  getOtpRecord,
  savePasswordResetOtp,
  verifyPasswordResetOtp,
  clearPasswordResetOtp,
  getPasswordResetOtpRecord,
};

