const { OAuth2Client } = require('google-auth-library');
const client = new OAuth2Client();

async function verifyGoogleCredential(credential) {
  const audience = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!audience) {
    throw Object.assign(new Error('Đăng nhập Google chưa được cấu hình'), { status: 503 });
  }
  if (typeof credential !== 'string' || !credential || credential.length > 16384) {
    throw Object.assign(new Error('Mã xác thực Google không hợp lệ'), { status: 400 });
  }
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience });
    payload = ticket.getPayload();
  } catch {
    throw Object.assign(new Error('Mã xác thực Google không hợp lệ hoặc đã hết hạn'), { status: 401 });
  }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw Object.assign(new Error('Email Google chưa được xác minh'), { status: 401 });
  }
  // Linking by email is safe only when Google is authoritative for that email.
  // Other Google accounts must use the existing password/OTP flow.
  if (!payload.email.toLowerCase().endsWith('@gmail.com') && !payload.hd) {
    throw Object.assign(new Error('Vui lòng đăng nhập bằng mật khẩu để xác minh địa chỉ email này'), { status: 401 });
  }
  return payload;
}

module.exports = { verifyGoogleCredential };
