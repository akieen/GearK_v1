// Explicit integration command: creates and drops ONLY a unique local audit DB.
// Never migrate, seed, truncate or reset the application's configured database.
require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');
const { runTransaction } = require('../src/services/transactionService');
const { transitionOrder } = require('../src/services/orderStatusService');
const { processCallback, expireReservations } = require('../src/services/vnpayService');

async function main() {
  const source = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(source.hostname), 'Only local database hosts are allowed');
  const name = `geark_audit_${crypto.randomBytes(8).toString('hex')}`;
  assert.match(name, /^geark_audit_[a-f0-9]{16}$/);
  const connection = await mysql.createConnection({ host: source.hostname, port: Number(source.port) || 3306, user: decodeURIComponent(source.username), password: decodeURIComponent(source.password), connectTimeout: 5000 });
  let db;
  let created = false;
  try {
    await connection.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    source.pathname = `/${name}`;
    process.env.DATABASE_URL = source.toString();
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate'], { env: process.env, stdio: 'pipe' });
    db = new PrismaClient({ datasourceUrl: source.toString() });
    // Import after redirecting DATABASE_URL so module-level Prisma clients are isolated too.
    const { executeOrderCreation } = require('../src/controllers/orderController');
    const user = await db.user.create({ data: { full_name: 'Kiểm thử độc lập', email: 'audit@example.test', password_hash: 'not-a-login-password' } });
    const address = await db.address.create({ data: { user_id: user.user_id, recipient_name: 'Audit', recipient_phone: '0900000000', street_address: 'Test only' } });
    const category = await db.category.create({ data: { category_name: 'Audit', slug: 'audit' } });
    const product = await db.product.create({ data: { category_id: category.category_id, product_name: 'Audit', slug: 'audit', status: 'active' } });
    const variant = await db.productVariant.create({ data: { product_id: product.product_id, sku: 'AUDIT', variant_name: 'Test', price: 10000, stock: 1 } });
    const coupon = await db.coupon.create({ data: { coupon_code: 'AUDIT', discount_type: 'fixed', discount_value: 1000, usage_limit: 1, start_date: null } });
    const options = { userId: user.user_id, address_id: address.address_id, items: [{ variant_id: variant.variant_id, quantity: 1 }] };
    const create = (extra = {}) => runTransaction(db, (tx) => executeOrderCreation(tx, { ...options, ...extra }));
    let results = await Promise.allSettled([create(), create()]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 0);
    console.log('PASS concurrent last-stock checkout');
    await db.productVariant.update({ where: { variant_id: variant.variant_id }, data: { stock: 2 } });
    results = await Promise.allSettled([create({ coupon_code: 'AUDIT' }), create({ coupon_code: 'AUDIT' })]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await db.coupon.findUnique({ where: { coupon_id: coupon.coupon_id } })).used_count, 1);
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 1);
    console.log('PASS concurrent last-coupon checkout and rollback');
    const purchased = results.find((r) => r.status === 'fulfilled').value;
    const cancel = () => runTransaction(db, (tx) => transitionOrder(tx, { orderId: purchased.order_id, actorId: user.user_id, customer: true, orderStatus: 'cancelled' }));
    await Promise.allSettled([cancel(), cancel()]);
    await cancel();
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 2);
    assert.equal((await db.coupon.findUnique({ where: { coupon_id: coupon.coupon_id } })).used_count, 0);
    console.log('PASS concurrent cancellation releases stock/quota once');
    const beforeOrders = await db.order.count();
    await assert.rejects(runTransaction(db, async (tx) => { await executeOrderCreation(tx, { ...options, coupon_code: 'AUDIT' }); throw new Error('Injected rollback'); }));
    assert.equal(await db.order.count(), beforeOrders);
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 2);
    assert.equal((await db.coupon.findUnique({ where: { coupon_id: coupon.coupon_id } })).used_count, 0);
    console.log('PASS injected failure rolls back order, stock and coupon');
    // A customer's quota must hold even when the global quota is unlimited.
    const personal = await db.coupon.create({ data: { coupon_code: 'PERSONAL', discount_type: 'percent', discount_value: 50,
      per_user_limit: 1, min_order_amount: 10000, max_discount_amount: 2000,
      scope_type: 'categories', scope_ids: [String(category.category_id)], start_date: null } });
    results = await Promise.allSettled([create({ coupon_code: 'PERSONAL' }), create({ coupon_code: 'PERSONAL', payment_method: 'VNPay', clearCart: false })]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const personalOrder = results.find((r) => r.status === 'fulfilled').value;
    assert.equal(Number(personalOrder.total_amount), 8000);
    await assert.rejects(create({ coupon_code: 'PERSONAL' }), /hết lượt/);
    await runTransaction(db, (tx) => transitionOrder(tx, { orderId: personalOrder.order_id, actorId: user.user_id, customer: true, orderStatus: 'cancelled' }));
    const reused = await create({ coupon_code: 'PERSONAL', payment_method: 'VNPay', clearCart: false });
    assert.equal(Number(reused.discount_amount), 2000);
    await db.vNPayTransaction.create({ data: { txn_ref: 'quota-expired', user_id: user.user_id, order_id: reused.order_id,
      amount: 8000, order_data: '{}', created_at: new Date(Date.now() - 3600000) } });
    await expireReservations(db);
    assert.equal((await db.coupon.findUnique({ where: { coupon_id: personal.coupon_id } })).used_count, 0);
    assert.equal(await db.orderCoupon.count({ where: { coupon_id: personal.coupon_id, order: { order_status: { not: 'cancelled' } } } }), 0);
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 2);
    console.log('PASS scoped/capped voucher, concurrent customer limit, cancellation and VNPay expiry release');
    const reservation = await create({ payment_method: 'VNPay', clearCart: false });
    await db.vNPayTransaction.create({ data: { txn_ref: 'audit-payment', user_id: user.user_id, order_id: reservation.order_id, amount: 10000, order_data: '{}' } });
    const params = { vnp_TxnRef: 'audit-payment', vnp_Amount: '1000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00' };
    results = await Promise.all([processCallback(db, params), processCallback(db, params)]);
    assert.deepEqual(results.map((r) => r.RspCode).sort(), ['00', '02']);
    assert.equal((await db.order.findUnique({ where: { order_id: reservation.order_id } })).payment_status, 'paid');
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 1);
    console.log('PASS simultaneous VNPay callbacks confirm one existing order');
    const expired = await create({ payment_method: 'VNPay', clearCart: false });
    await db.vNPayTransaction.create({ data: { txn_ref: 'audit-expired', user_id: user.user_id, order_id: expired.order_id, amount: 10000, order_data: '{}', created_at: new Date(Date.now() - 3600000) } });
    await Promise.all([expireReservations(db), expireReservations(db)]);
    await processCallback(db, { ...params, vnp_TxnRef: 'audit-expired' });
    assert.equal((await db.vNPayTransaction.findUnique({ where: { txn_ref: 'audit-expired' } })).status, 'reconciliation_required');
    assert.equal((await db.productVariant.findUnique({ where: { variant_id: variant.variant_id } })).stock, 1);
    assert.equal((await db.order.findUnique({ where: { order_id: expired.order_id } })).order_status, 'cancelled');
    console.log('PASS expiration + late payment preserves released inventory and records reconciliation');
  } finally {
    if (db) await db.$disconnect();
    if (created) await connection.query(`DROP DATABASE \`${name}\``);
    await connection.end();
    console.log('Temporary audit database cleaned up');
  }
}
main().then(() => process.exit(0)).catch((error) => { console.error('FAIL audit database:', error.code || error.name, error instanceof assert.AssertionError ? error.message : 'See isolated test step; credentials omitted'); process.exit(1); });
