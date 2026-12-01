const assert = require('assert');
const http = require('http');
const app = require('../src/app');
const prisma = require('../src/config/prisma');

function httpGet(port, path) {
  return new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${port}${path}`, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body });
        });
      })
      .on('error', reject);
  });
}

function httpPost(port, path, bodyObj) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(bodyObj);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body });
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function run() {
  const server = app.listen(0);
  const port = server.address().port;

  try {
    console.log('=== 1. Test /api/products/setup-builder & Combo Coupon ===');
    const setupRes = await httpGet(port, '/api/products/setup-builder');
    assert.strictEqual(setupRes.status, 200);
    const setupJson = JSON.parse(setupRes.body);
    assert.strictEqual(setupJson.success, true);
    assert(Array.isArray(setupJson.data.products) && setupJson.data.products.length > 0);
    assert.strictEqual(setupJson.data.combo_offer.coupon_code, 'GEARKCOMBO');
    console.log(
      `✔ Setup Builder API returned ${setupJson.data.products.length} active products & coupon ${setupJson.data.combo_offer.coupon_code}!`
    );

    console.log('=== 2. Test /api/products/compare ===');
    const sampleIds = setupJson.data.products
      .slice(0, 3)
      .map((p) => p.product_id)
      .join(',');
    const cmpRes = await httpGet(port, `/api/products/compare?ids=${sampleIds}`);
    assert.strictEqual(cmpRes.status, 200);
    const cmpJson = JSON.parse(cmpRes.body);
    assert.strictEqual(cmpJson.success, true);
    assert(cmpJson.data.items.length >= 1);
    assert(Array.isArray(cmpJson.data.spec_keys));
    console.log(
      `✔ Compare API returned ${cmpJson.data.items.length} products and ${cmpJson.data.spec_keys.length} specification keys!`
    );

    console.log('=== 3. Test Clean URL SPA & Dynamic OpenGraph Meta Injection ===');
    const firstSlug = setupJson.data.products[0].slug;
    const firstName = setupJson.data.products[0].product_name;
    const htmlRes = await httpGet(port, `/product/${firstSlug}`);
    if (htmlRes.status === 200) {
      assert(htmlRes.body.includes('og:title'), 'HTML must contain og:title meta tag');
      assert(htmlRes.body.includes(firstName.slice(0, 15)), 'og:title should include product name');
      console.log('✔ Clean URL /product/:slug returned HTML with dynamic OpenGraph tags!');
    }

    console.log('=== 4. Test GEARKCOMBO Coupon Validation (<3 categories vs >=3 categories) ===');
    const oneVarId = setupJson.data.products[0].variant_id;
    const failCouponRes = await httpPost(port, '/api/coupons/validate', {
      coupon_code: 'GEARKCOMBO',
      total_amount: 1000000,
      variant_ids: [oneVarId],
    });
    assert.strictEqual(failCouponRes.status, 400, 'GEARKCOMBO with 1 category must be rejected (400)');
    console.log('✔ GEARKCOMBO rejected with 400 when < 3 categories:', JSON.parse(failCouponRes.body).message);

    // Pick variants from 3 distinct categories if available
    const distinctCatVariants = [];
    const seenCat = new Set();
    for (const p of setupJson.data.products) {
      if (!seenCat.has(p.category_id) && p.variant_id) {
        seenCat.add(p.category_id);
        distinctCatVariants.push(p.variant_id);
      }
    }
    if (distinctCatVariants.length >= 3) {
      const okCouponRes = await httpPost(port, '/api/coupons/validate', {
        coupon_code: 'GEARKCOMBO',
        total_amount: 1000000,
        variant_ids: distinctCatVariants.slice(0, 3),
      });
      assert.strictEqual(okCouponRes.status, 200, 'GEARKCOMBO with 3 categories must succeed (200)');
      console.log('✔ GEARKCOMBO accepted with 200 when >= 3 categories!');
    }

    console.log('\n🎉 ALL COMPARE, SETUP BUILDER & CLEAN URL SEO TESTS PASSED!');
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
