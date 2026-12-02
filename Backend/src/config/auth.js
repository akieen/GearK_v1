const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 32 || secret === 'geark_jwt_secret_token_secure_key_2026') {
    throw new Error('JWT_SECRET must be a unique secret with at least 32 characters');
  }
  return secret;
}

// Bind a session to credentials and role without exposing the password hash in JWTs.
// Existing tokens without this claim must sign in again after deployment.
function credentialVersion(user) {
  return crypto.createHmac('sha256', getJwtSecret())
    .update(JSON.stringify([String(user.user_id), user.password_hash, user.role]))
    .digest('hex');
}

function generateToken(user) {
  return jwt.sign({ userId: String(user.user_id), role: user.role, cv: credentialVersion(user) },
    getJwtSecret(), { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
}

function matchesSession(decoded, user) {
  if (!user || user.status !== 'active' || typeof decoded.cv !== 'string') return false;
  const expected = Buffer.from(credentialVersion(user));
  const actual = Buffer.from(decoded.cv);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = { getJwtSecret, generateToken, matchesSession };
