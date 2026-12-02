const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'audit-test-only-secret-not-for-deployment-123456';

// Load controllers with isolated dependency doubles; never connect to the user's DB.
function load(file, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const nativeRequire = createRequire(filename);
  const module = { exports: {} };
  const wrapper = vm.runInThisContext(`(function(require,module,exports){${fs.readFileSync(filename, 'utf8')}\n})`, { filename });
  wrapper((id) => Object.hasOwn(mocks, id) ? mocks[id] : id === 'dotenv' ? { config() {} } : nativeRequire(id), module, module.exports);
  return module.exports;
}
function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const noNext = (err) => { if (err) throw err; };
test('stock writes reject contention and report the stock returned after the write', async () => {
  const { changeStock } = require('../src/services/stockService');
  let state = 3;
  const tx = { productVariant: {
    updateMany: async ({ where, data }) => {
      if (where.stock.gte !== undefined && state < where.stock.gte) return { count: 0 };
      if (where.stock.lte !== undefined && state > where.stock.lte) return { count: 0 };
      state += data.stock.increment;
      return { count: 1 };
    },
    findUnique: async () => ({ stock: state }),
  } };
  assert.deepEqual(await changeStock(tx, 1n, -2), { before: 3, after: 1 });
  await assert.rejects(changeStock(tx, 1n, -2), { status: 409 });
  assert.equal(state, 1);
  assert.deepEqual(await changeStock(tx, 1n, 5), { before: 1, after: 6 });
  for (const delta of [0, 1.5, Infinity, NaN]) await assert.rejects(changeStock(tx, 1n, delta), { status: 400 });
  state = 2147483647;
  await assert.rejects(changeStock(tx, 1n, 1), { status: 409 });
});
const activeUser = { user_id: 1n, email: 'customer@example.test', full_name: 'Customer', role: 'customer', status: 'active', password_hash: 'test-hash' };

test('OTP locks after five failures, throttles resend and consumes reset codes once', () => {
  const otp = require('../src/services/otpService');
  const registration = otp.saveRegistrationOtp({ email: 'otp-audit@example.test', full_name: 'Audit', password_hash: 'test' });
  assert.match(registration.otp, /^\d{6}$/);
  assert.throws(() => otp.saveRegistrationOtp({ email: 'otp-audit@example.test', full_name: 'Audit', password_hash: 'test' }), { status: 429 });
  for (let i = 0; i < 5; i++) assert.equal(otp.verifyOtp('otp-audit@example.test', 'wrong').valid, false);
  assert.equal(otp.verifyOtp('otp-audit@example.test', registration.otp).valid, false);
  const reset = otp.savePasswordResetOtp({ email: 'reset-audit@example.test' });
  assert.equal(otp.verifyPasswordResetOtp('reset-audit@example.test', reset.otp).valid, true);
  assert.equal(otp.verifyPasswordResetOtp('reset-audit@example.test', reset.otp, { consume: true }).valid, true);
  assert.equal(otp.verifyPasswordResetOtp('reset-audit@example.test', reset.otp, { consume: true }).valid, false);
});
test('CORS allowlist is independent from payment return URL and rejects paths', () => {
  const { corsOptions } = require('../src/middlewares/security');
  const options = corsOptions('https://shop.example.test/');
  options.origin('https://shop.example.test', (error, allowed) => { assert.equal(error, null); assert.equal(allowed, true); });
  options.origin('https://evil.example.test', (error) => assert.equal(error.status, 403));
  assert.throws(() => corsOptions('https://shop.example.test/vnpay_return'));
});
test('rate limiter rejects bursts and releases expired buckets', () => {
  let now = 0;
  let passed = 0;
  const limiter = require('../src/middlewares/rateLimit').rateLimit({ limit: 2, windowMs: 1000, clock: () => now });
  const res = { ...response(), setHeader() {} };
  const req = { ip: '127.0.0.1' };
  limiter(req, res, () => passed++); limiter(req, res, () => passed++); limiter(req, res, () => passed++);
  assert.equal(passed, 2); assert.equal(res.statusCode, 429);
  now = 1001; limiter(req, res, () => passed++); assert.equal(passed, 3);
});
test('inventory consolidates duplicate variants and rejects invalid cost/type quantities', () => {
  const { normalizeInventoryItems } = require('../src/services/inventoryValidation');
  assert.deepEqual(normalizeInventoryItems([{ variant_id: 1, quantity: 2, unit_cost: 0.29 }, { variant_id: 1, quantity: 3, unit_cost: 0.29 }], true), [{ variant_id: 1n, quantity: 5, unit_cost: 0.29 }]);
  for (const item of [{ quantity: 1.5 }, { quantity: 1, unit_cost: -1 }, { quantity: 1, unit_cost: 'abc' }]) assert.throws(() => normalizeInventoryItems([{ variant_id: 1, ...item }], true), { status: 400 });
});
test('mail validates TLS, escapes untrusted HTML and keeps OTP out of subject', async () => {
  const original = { user: process.env.MAIL_USERNAME, pass: process.env.MAIL_PASSWORD };
  process.env.MAIL_USERNAME = 'audit@example.test'; process.env.MAIL_PASSWORD = 'test';
  let options, sent;
  const mail = load('services/mailService.js', { nodemailer: { createTransport: (value) => { options = value; return { sendMail: async (payload) => { sent = payload; return { messageId: 'test' }; } }; } } });
  try {
    await mail.sendOtpMail({ to: 'audit@example.test', fullName: '<img src=x onerror=alert(1)>', otpCode: '123456' });
    assert.equal(options.tls.rejectUnauthorized, true);
    assert.ok(!sent.subject.includes('123456'));
    assert.ok(!sent.html.includes('<img src=x'));
    assert.ok(sent.html.includes('&lt;img'));
  } finally {
    for (const [key, value] of [['MAIL_USERNAME', original.user], ['MAIL_PASSWORD', original.pass]]) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('JWT rejects missing/default secrets; binds session to password and role', () => {
  const { getJwtSecret, generateToken, matchesSession } = require('../src/config/auth');
  const original = process.env.JWT_SECRET;
  for (const value of ['', 'short', 'geark_jwt_secret_token_secure_key_2026']) {
    process.env.JWT_SECRET = value;
    assert.throws(getJwtSecret);
  }
  process.env.JWT_SECRET = original;
  const token = generateToken(activeUser);
  const decoded = jwt.verify(token, original);
  assert.equal(matchesSession(decoded, activeUser), true);
  assert.equal(matchesSession(decoded, { ...activeUser, password_hash: 'new-hash' }), false);
  assert.equal(matchesSession(decoded, { ...activeUser, role: 'admin' }), false);
  assert.equal(matchesSession(decoded, { ...activeUser, status: 'blocked' }), false);
  assert.equal(matchesSession({ userId: '1' }, activeUser), false);
  assert.equal(token.includes('test-hash'), false);
});

test('middleware rejects blocked/revoked users and does not turn DB failure into logout', async () => {
  const { generateToken } = require('../src/config/auth');
  const token = generateToken(activeUser);
  let user = activeUser;
  const middleware = load('middlewares/auth.js', { '../config/prisma': { user: { findUnique: async () => user } } });
  const req = () => ({ headers: { authorization: `Bearer ${token}` } });
  let nextCount = 0;
  const valid = req();
  await middleware.verifyToken(valid, response(), () => nextCount++);
  assert.equal(nextCount, 1);
  assert.equal(valid.user.password_hash, undefined);
  for (const changed of [null, { ...activeUser, status: 'blocked' }, { ...activeUser, password_hash: 'changed' }]) {
    user = changed;
    const res = response();
    await middleware.verifyToken(req(), res, noNext);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, undefined);
    const optionalReq = req();
    await middleware.optionalToken(optionalReq, response(), noNext);
    assert.equal(optionalReq.user, undefined);
  }
  const dbError = new Error('private DB details');
  const failing = load('middlewares/auth.js', { '../config/prisma': { user: { findUnique: async () => { throw dbError; } } } });
  let forwarded;
  await failing.verifyToken(req(), response(), (err) => { forwarded = err; });
  assert.equal(forwarded, dbError);
});

test('public registration ignores staff/admin role, including old OTP records', async () => {
  let saved;
  let created;
  const tx = {
    user: { create: async ({ data }) => { created = data; return { ...activeUser, ...data }; } },
    cart: { create: async () => ({}) }, wishlist: { create: async () => ({}) },
  };
  const controller = load('controllers/authController.js', {
    '../config/prisma': { user: { findUnique: async () => null, findFirst: async () => null }, $transaction: async (cb) => cb(tx) },
    bcryptjs: { genSalt: async () => 'salt', hash: async () => 'hash' },
    '../services/mailService': { sendOtpMail: async () => {} },
    '../services/googleAuthService': {},
    '../services/otpService': {
      saveRegistrationOtp: (data) => { saved = data; return { otp: '123456', expiresAt: 1 }; },
      verifyOtp: () => ({ valid: true, data: { full_name: 'Test', password_hash: 'hash', role: 'admin' } }),
    },
  });
  for (const role of ['staff', 'admin', 'anything']) {
    const res = response();
    await controller.register({ body: { full_name: 'Test', email: 'test@example.test', password: 'StrongPass123!', phone: '0912345678', role } }, res, noNext);
    assert.equal(res.statusCode, 200);
    assert.equal(saved.role, 'customer');
  }
  const res = response();
  await controller.verifyOtpAndRegister({ body: { email: 'test@example.test', otp: '123456' } }, res, noNext);
  assert.equal(created.role, 'customer');
  assert.equal(res.body.data.user.role, 'customer');
});

test('blocked users cannot login or request/reset passwords', async () => {
  const controller = load('controllers/authController.js', {
    '../config/prisma': { user: { findUnique: async () => ({ ...activeUser, status: 'blocked' }) } },
    '../services/mailService': {}, '../services/googleAuthService': {},
    '../services/otpService': { verifyPasswordResetOtp: () => ({ valid: true }) },
  });
  for (const action of ['login', 'forgotPassword', 'resendResetOtp', 'resetPassword']) {
    const res = response();
    await controller[action]({ body: { email: activeUser.email, password: 'StrongPass123!', new_password: 'StrongPass123!', otp: '123456' } }, res, noNext);
    assert.equal(res.statusCode, 403, action);
  }
});

test('Google validation fails closed before account lookup', async () => {
  let calls = 0;
  class OAuth2Client {
    async verifyIdToken(options) {
      calls++;
      assert.equal(options.audience, 'test-client');
      if (options.idToken === 'forged') throw new Error('bad signature');
      return { getPayload: () => ({ sub: '123', email: 'test@gmail.com', email_verified: options.idToken !== 'unverified' }) };
    }
  }
  const service = load('services/googleAuthService.js', { 'google-auth-library': { OAuth2Client } });
  const original = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  await assert.rejects(service.verifyGoogleCredential('forged'), { status: 503 });
  assert.equal(calls, 0);
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  await assert.rejects(service.verifyGoogleCredential('forged'), { status: 401 });
  await assert.rejects(service.verifyGoogleCredential('unverified'), { status: 401 });
  assert.equal((await service.verifyGoogleCredential('valid')).email, 'test@gmail.com');
  if (original === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = original;
});

test('review admin route denies customers; roles are checked by the server', () => {
  let handlers;
  const { requireRoles } = load('middlewares/auth.js', { '../config/prisma': {} });
  const router = { get: (url, ...rest) => { if (url === '/') handlers = rest; }, post() {}, delete() {} };
  load('routes/reviewRoutes.js', {
    express: { Router: () => router }, '../controllers/reviewController': {},
    '../middlewares/auth': { verifyToken() {}, requireRoles },
  });
  for (const role of ['customer', 'staff', 'admin']) {
    let allowed = false;
    const res = response();
    handlers[1]({ user: { role } }, res, () => { allowed = true; });
    assert.equal(allowed, role !== 'customer');
    if (!allowed) assert.equal(res.statusCode, 403);
  }
});

test('Google library verifies real signatures, audience, issuer and expiry without network', async () => {
  const { generateKeyPairSync } = require('node:crypto');
  const { OAuth2Client } = require('google-auth-library');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const originalCerts = OAuth2Client.prototype.getFederatedSignonCertsAsync;
  const originalClient = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'local-test-client';
  OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => ({ certs: { test: publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' });
  try {
    const { verifyGoogleCredential } = load('services/googleAuthService.js');
    const claims = { sub: 'google-user', email: 'test@gmail.com', email_verified: true, aud: 'local-test-client', iss: 'https://accounts.google.com' };
    const sign = (overrides = {}, expiresIn = '1h') => jwt.sign({ ...claims, ...overrides }, privateKey, { algorithm: 'RS256', keyid: 'test', expiresIn });
    assert.equal((await verifyGoogleCredential(sign())).sub, claims.sub);
    for (const invalid of [sign({ aud: 'wrong-client' }), sign({ iss: 'https://attacker.test' }), sign({}, -600), sign({ email_verified: false }), sign({ email: 'test@external.test' })]) {
      await assert.rejects(verifyGoogleCredential(invalid), { status: 401 });
    }
    const valid = sign();
    const parts = valid.split('.');
    parts[1] = Buffer.from(JSON.stringify({ ...claims, email: 'admin@gmail.com' })).toString('base64url');
    await assert.rejects(verifyGoogleCredential(parts.join('.')), { status: 401 });
  } finally {
    OAuth2Client.prototype.getFederatedSignonCertsAsync = originalCerts;
    if (originalClient === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = originalClient;
  }
});

test('transaction status is private and omits order_data', async () => {
  const controller = load('controllers/paymentController.js', {
    '../config/prisma': { vNPayTransaction: { findUnique: async () => ({ txn_ref: 'abc', user_id: 2n, order_data: 'private address' }) } },
    './orderController': {}, '../services/mailService': {},
  });
  const foreign = response();
  await controller.checkTransactionStatus({ params: { txnRef: 'abc' }, user: { user_id: 1n } }, foreign, noNext);
  assert.equal(foreign.statusCode, 404);
  const own = response();
  await controller.checkTransactionStatus({ params: { txnRef: 'abc' }, user: { user_id: 2n } }, own, noNext);
  assert.equal(own.statusCode, 200);
  assert.equal(own.body.data.order_data, undefined);
});

test('order creation rejects a foreign address before any mutation', async () => {
  const { executeOrderCreation } = load('controllers/orderController.js', {
    '../config/prisma': {}, '../services/mailService': {}, '../services/personalizationService': {}, '../services/productCatalogCache': {},
  });
  const tx = { address: { findFirst: async ({ where }) => { assert.equal(where.user_id, 1n); return null; } } };
  await assert.rejects(executeOrderCreation(tx, { userId: 1n, address_id: 2n }), { status: 404 });
});

test('review cannot attach another customers completed order item', async () => {
  let writes = 0;
  const controller = load('controllers/reviewController.js', {
    '../config/prisma': {
      review: { findFirst: async () => null, create: async () => { writes++; return { review_id: 1n }; } },
      orderItem: { findMany: async () => [{ order_item_id: 11n, order: { order_status: 'completed' } }] },
    }, '../services/productCatalogCache': { invalidateCatalogCache() {} },
  });
  const res = response();
  await controller.createReview({ user: { user_id: 1n }, body: { product_id: 1, rating: 5, order_item_id: 12 } }, res, noNext);
  assert.equal(res.statusCode, 403);
  assert.equal(writes, 0);
});

test('malformed IDs are 400; large valid IDs retain precision', () => {
  const { parseId } = require('../src/utils/parseId');
  for (const value of ['abc', '12.34', '-1', '0', '', null, true, [], {}, '1e3', Number.MAX_SAFE_INTEGER + 1, '18446744073709551616']) {
    assert.throws(() => parseId(value), { status: 400 });
  }
  assert.equal(parseId('9007199254740993'), 9007199254740993n);
});

test('create payment uses server total and never trusts client transaction reference', async () => {
  const original = { ...process.env };
  process.env.VNP_TMN_CODE = 'test-merchant';
  process.env.VNP_HASH_SECRET = 'test-payment-secret';
  process.env.VNP_URL = 'https://sandbox.example.test/pay';
  process.env.VNP_RETURN_URL = 'https://api.example.test/return';
  let saved;
  const controller = load('controllers/vnpayController.js', {
    '../config/prisma': { $transaction: async (fn) => fn({ vNPayTransaction: { create: async ({ data }) => { saved = data; } } }) },
    './orderController': { executeOrderCreation: async () => ({ order_id: 9n, order_code: 'TEST', total_amount: 23000 }) },
    '../services/productCatalogCache': { invalidateCatalogCache() {} },
  });
  try {
    const res = response();
    await controller.createPayment({ user: { user_id: 1n }, body: { amount: 10000, order_id: 'victim-reference' }, headers: {} }, res, noNext);
    assert.equal(res.statusCode, 200);
    assert.notEqual(saved.txn_ref, 'victim-reference');
    assert.equal(saved.user_id, 1n);
    assert.match(saved.txn_ref, /^[a-f0-9]{32}$/);
    assert.equal(saved.amount, 23000);
    assert.equal(saved.order_id, 9n);
    assert.equal(new URL(res.body.payment_url).searchParams.get('vnp_Amount'), '2300000');
  } finally {
    for (const key of ['VNP_TMN_CODE', 'VNP_HASH_SECRET', 'VNP_URL', 'VNP_RETURN_URL', 'TZ']) {
      if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key];
    }
  }
});

test('address history guards reject updates/deletes of ordered addresses', async () => {
  let mutations = 0;
  let count = 1;
  const tx = {
    address: { findFirst: async () => ({ address_id: 2n }), update: async () => mutations++, delete: async () => mutations++ },
    order: { count: async () => count },
  };
  const controller = load('controllers/addressController.js', {
    '../config/prisma': { $transaction: async (fn, options) => {
      assert.equal(options.isolationLevel, 'Serializable');
      return fn(tx);
    } },
  });
  for (const action of ['updateAddress', 'deleteAddress']) {
    await assert.rejects(controller[action]({ user: { user_id: 1n }, params: { id: 2 }, body: { recipient_name: 'New name' } }, response(), noNext), { status: 409 });
  }
  assert.equal(mutations, 0);
  count = 0;
  await controller.updateAddress({ user: { user_id: 1n }, params: { id: 2 }, body: { recipient_name: 'New name' } }, response(), noNext);
  assert.equal(mutations, 1);
});

test('variant endpoints cannot bypass the inventory ledger', async () => {
  let mutations = 0;
  const controller = load('controllers/variantController.js', {
    '../config/prisma': { productVariant: { findUnique: async () => ({ variant_id: 1n, stock: 5, price: 100, sale_price: null }), update: async () => mutations++, create: async () => mutations++ } },
    '../services/productCatalogCache': {},
  });
  const add = response();
  await controller.addVariant({ params: { id: 1 }, body: { variant_name: 'Test', price: 100, stock: 10 } }, add, noNext);
  assert.equal(add.statusCode, 400);
  const update = response();
  await controller.updateVariant({ params: { variantId: 1 }, body: { stock: 6 } }, update, noNext);
  assert.equal(update.statusCode, 400);
  const remove = response();
  await controller.deleteVariant({ params: { variantId: 1 } }, remove, noNext);
  assert.equal(remove.statusCode, 409);
  assert.equal(mutations, 0);
});

test('coupon deletion preserves order_coupons and relies on the FK', async () => {
  let deleted = false;
  const controller = load('controllers/couponController.js', {
    '../config/prisma': { coupon: { findUnique: async () => ({ coupon_code: 'TEST' }), delete: async () => { deleted = true; } } },
  });
  const res = response();
  await controller.deleteCoupon({ params: { id: 1 } }, res, noNext);
  assert.equal(deleted, true);
  assert.equal(res.statusCode, 200);
});

test('error handler maps business/Prisma errors without SQL or stack', () => {
  const { errorHandler } = require('../src/middlewares/errorHandler');
  for (const [extra, expected] of [[{ status: 400 }, 400], [{ status: 404 }, 404], [{ status: 409 }, 409], [{ code: 'P2002' }, 409], [{ code: 'P2003' }, 409], [{ code: 'P2025' }, 404], [{}, 500]]) {
    const res = response();
    errorHandler(Object.assign(new Error('SQL secret'), extra, { sqlMessage: 'private query' }), {}, res, noNext);
    assert.equal(res.statusCode, expected);
    assert.equal(res.body.stack, undefined);
    assert.equal(res.body.detail, undefined);
    if (extra.code || expected === 500) assert.equal(JSON.stringify(res.body).includes('SQL secret'), false);
  }
});

test('prices and discounts reject zero/negative/over-limit and non-finite values', () => {
  const { validatePrices, validateCouponValues } = require('../src/utils/commerceValidation');
  for (const [price, sale] of [[-1, null], [0, null], [100, 0], [100, -1], [100, 101], [Infinity, null], [100, 'abc']]) {
    assert.throws(() => validatePrices(price, sale), { status: 400 });
  }
  validatePrices('100', '90');
  validatePrices(100, null);
  for (const [type, value, limit] of [['percent', 101, null], ['fixed', -1, 1], ['fixed', Infinity, 1], ['percent', 10, 1.5], ['percent', 10, -1]]) {
    assert.throws(() => validateCouponValues(type, value, limit), { status: 400 });
  }
  validateCouponValues('percent', 100, 0);
});

test('coupon update preserves usage_limit when omitted, and rejects percent >100', async () => {
  let saved;
  const controller = load('controllers/couponController.js', {
    '../config/prisma': { coupon: {
      findUnique: async () => ({ coupon_id: 1n, coupon_code: 'KEEP', discount_type: 'percent', discount_value: 10, usage_limit: 25 }),
      findFirst: async () => null,
      update: async ({ data }) => { saved = data; },
    } },
  });
  await controller.updateCoupon({ params: { id: 1 }, body: { discount_value: 20 } }, response(), noNext);
  assert.equal(saved.usage_limit, 25);
  await assert.rejects(controller.updateCoupon({ params: { id: 1 }, body: { discount_value: 101 } }, response(), noNext), { status: 400 });
});
