// Opt-in local MySQL integration. Creates and drops ONLY its own random database.
require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const mysql = require('mysql2/promise');

async function main() {
  const base = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : new URL(`mysql://${encodeURIComponent(process.env.DB_USER || 'root')}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '3306'}/${process.env.DB_NAME || 'geark_db'}`);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Integration tests are local only');
  const database = `geark_pc_test_${randomBytes(8).toString('hex')}`;
  if (!/^geark_pc_test_[a-f0-9]{16}$/.test(database)) throw new Error('Unsafe test database name');
  const connection = await mysql.createConnection({ host: base.hostname, port: Number(base.port) || 3306, user: decodeURIComponent(base.username), password: decodeURIComponent(base.password), multipleStatements: true });
  let created = false, prisma, server;
  try {
    await connection.query(`CREATE DATABASE \`${database}\``); created = true;
    base.pathname = `/${database}`; process.env.DATABASE_URL = base.toString();
    const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', path.resolve(__dirname, '../prisma/schema.prisma'), '--script'], { encoding: 'utf8', env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    await connection.changeUser({ database }); await connection.query(sql);
    prisma = require('../src/config/prisma');
    const { runTransaction } = require('../src/services/transactionService');
    const { saveBuildToCart } = require('../src/services/pcBuilderService');
    const { executeOrderCreation } = require('../src/controllers/orderController');
    const user = await prisma.user.create({ data: { full_name: 'PC integration fixture', email: 'pc@example.test', password_hash: 'not-a-login-hash' } });
    const address = await prisma.address.create({ data: { user_id: user.user_id, recipient_name: 'Test', recipient_phone: '0900000000', street_address: 'Test fixture only' } });
    const items = [];
    for (const type of ['cpu', 'motherboard', 'ram', 'storage', 'psu', 'case']) {
      const category = await prisma.category.create({ data: { category_name: type, slug: type } });
      const product = await prisma.product.create({ data: { category_id: category.category_id, product_name: `TEST ${type}`, slug: `test-${type}`, status: 'active' } });
      const variant = await prisma.productVariant.create({ data: { product_id: product.product_id, variant_name: type, sku: type.toUpperCase(), price: 1000, stock: 10, specifications: JSON.stringify({ pc_compatibility: { schema_version: 1, type, verified: false, source: '', facts: {} } }) } });
      items.push({ variant_id: String(variant.variant_id), quantity: 1, source: 'catalog' });
    }
    const build = { mode: 'new', budget: 10000, items, acknowledge_unknown: true };
    await assert.rejects(runTransaction(prisma, async tx => {
      let writes = 0;
      const wrapped = new Proxy(tx, { get(target, key) {
        if (key !== 'cartItem') return target[key];
        return new Proxy(target.cartItem, { get(model, method) {
          if (method !== 'upsert') return model[method];
          return async args => { if (++writes === 2) throw new Error('Injected mid-batch failure'); return model.upsert(args); };
        } });
      } });
      await saveBuildToCart(wrapped, user.user_id, build);
    }), /Injected mid-batch/);
    assert.equal(await prisma.cartItem.count(), 0);
    assert.equal(await prisma.cart.count(), 0);
    console.log('PASS: mid-batch failure rolls back cart and all item writes');
    await prisma.cart.create({ data: { user_id: user.user_id } });
    await Promise.all([1, 2].map(() => runTransaction(prisma, tx => saveBuildToCart(tx, user.user_id, build))));
    assert.equal(await prisma.cartItem.count(), 6);
    assert((await prisma.cartItem.findMany()).every(i => i.quantity === 1));
    console.log('PASS: concurrent identical adds do not duplicate quantities');
    const cpu = await prisma.productVariant.findUnique({ where: { variant_id: BigInt(items[0].variant_id) } });
    await prisma.productVariant.update({ where: { variant_id: cpu.variant_id }, data: { specifications: JSON.stringify({ pc_compatibility: { schema_version: 1, type: 'cpu', verified: true, source: 'synthetic', facts: { included_cooler: false } } }) } });
    await assert.rejects(runTransaction(prisma, tx => executeOrderCreation(tx, { userId: user.user_id, address_id: address.address_id, items })), { status: 409 });
    assert.equal(await prisma.order.count(), 0);
    assert.equal((await prisma.productVariant.findUnique({ where: { variant_id: cpu.variant_id } })).stock, 10);
    console.log('PASS: checkout revalidates fresh technical facts before any stock/order writes');
    await prisma.productVariant.update({ where: { variant_id: cpu.variant_id }, data: { specifications: cpu.specifications } });
    const order = await runTransaction(prisma, tx => executeOrderCreation(tx, { userId: user.user_id, address_id: address.address_id, items }));
    const stored = await prisma.order.findUnique({ where: { order_id: order.order_id } });
    assert.equal(JSON.parse(stored.pc_build_snapshot).evaluation.status, 'needs_information');
    assert.equal((await prisma.cart.findUnique({ where: { user_id: user.user_id } })).pc_build, null);
    assert.equal(await prisma.cartItem.count(), 0);
    assert.equal(await prisma.orderItem.count(), 6);
    assert.equal((await prisma.productVariant.findUnique({ where: { variant_id: cpu.variant_id } })).stock, 9);
    console.log('PASS: COD stores the build snapshot, writes inventory and detaches the purchased build');
    await runTransaction(prisma, tx => saveBuildToCart(tx, user.user_id, build));
    const reserved = await runTransaction(prisma, tx => executeOrderCreation(tx, { userId: user.user_id, address_id: address.address_id, items, payment_method: 'VNPay', clearCart: false }));
    await prisma.vNPayTransaction.create({ data: { txn_ref: 'pc-test-payment', user_id: user.user_id, amount: reserved.total_amount, order_id: reserved.order_id, order_data: '{}', status: 'pending' } });
    const { processCallback } = require('../src/services/vnpayService');
    const callback = { vnp_TxnRef: 'pc-test-payment', vnp_Amount: String(reserved.total_amount * 100), vnp_ResponseCode: '00', vnp_TransactionStatus: '00' };
    assert.equal((await processCallback(prisma, callback)).RspCode, '00');
    assert.equal((await prisma.cart.findUnique({ where: { user_id: user.user_id } })).pc_build, null);
    assert.equal((await processCallback(prisma, callback)).RspCode, '02');
    console.log('PASS: VNPay retains the order snapshot and detaches only the paid build, once');
    const app = require('../src/app');
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const catalog = await fetch(`${origin}/api/pc-builder/catalog`).then(r => r.json());
    assert.equal(catalog.data.items.length, 6);
    const response = await fetch(`${origin}/api/pc-builder/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(build) });
    assert.equal(response.status, 200); assert.equal((await response.json()).data.status, 'needs_information');
    assert.equal((await fetch(`${origin}/api/pc-builder/cart`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(build) })).status, 401);
    assert.equal((await fetch(`${origin}/api/pc-builder/profiles/1`)).status, 401);
    const { generateToken } = require('../src/config/auth');
    const customerToken = generateToken(user);
    assert.equal((await fetch(`${origin}/api/pc-builder/profiles/1`, { headers: { Authorization: `Bearer ${customerToken}` } })).status, 403);
    const staff = await prisma.user.update({ where: { user_id: user.user_id }, data: { role: 'staff' } });
    const staffToken = generateToken(staff);
    const profileResponse = await fetch(`${origin}/api/pc-builder/profiles/1`, { method: 'PUT', headers: { Authorization: `Bearer ${staffToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { schema_version: 1, type: 'cpu', verified: true, source: 'synthetic test', facts: { socket: 'fixture' } } }) });
    assert.equal(profileResponse.status, 200);
    assert.equal(JSON.parse((await prisma.productVariant.findUnique({ where: { variant_id: 1n } })).specifications).pc_compatibility.facts.socket, 'FIXTURE');
    console.log('PASS: HTTP catalog/validation work; cart/profile endpoints require authentication');
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (prisma) await prisma.$disconnect();
    if (created) { await connection.query(`DROP DATABASE \`${database}\``); console.log('Removed the isolated test database'); }
    await connection.end();
  }
}
main().catch(e => { console.error('PC integration failed:', e.code || e.message); process.exitCode = 1; });
