const assert = require('assert');
const http = require('http');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const { pool, prisma } = require('../src/config/db');

function httpRequest(port, method, path, bodyObj = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj !== null ? JSON.stringify(bodyObj) : null;
    const headers = {
      ...(payload !== null
        ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
          }
        : {}),
      ...extraHeaders,
    };

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers,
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
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function run() {
  // Đảm bảo xóa thử setting chatbot_enabled trước khi test để kiểm chứng trạng thái mặc định = false
  await pool.query("DELETE FROM system_settings WHERE setting_key = 'chatbot_enabled'").catch(() => {});

  const [adminRows] = await pool.query(
    "SELECT user_id, role FROM users WHERE role = 'admin' LIMIT 1"
  );
  assert(adminRows.length > 0, 'Cần ít nhất 1 tài khoản admin trong DB để test');
  const adminToken = jwt.sign(
    { userId: adminRows[0].user_id, role: 'admin' },
    process.env.JWT_SECRET || 'geark_jwt_secret_token_secure_key_2026',
    { expiresIn: '1h' }
  );

  const server = app.listen(0);
  const port = server.address().port;

  try {
    console.log('=== 1. Kiểm tra mặc định Chatbot phải ở trạng thái TẮT (enabled = false) ===');
    const cfgRes1 = await httpRequest(port, 'GET', '/api/chatbot/config');
    assert.strictEqual(cfgRes1.status, 200);
    const cfgJson1 = JSON.parse(cfgRes1.body);
    assert.strictEqual(cfgJson1.success, true);
    assert.strictEqual(cfgJson1.data.enabled, false, 'Mặc định chatbot phải tắt');
    console.log('✔ Mặc định GET /api/chatbot/config trả về enabled = false');

    console.log('=== 2. Kiểm tra khi đang TẮT thì khách hàng thường bị chặn 403 ===');
    const blockedRes = await httpRequest(port, 'POST', '/api/chatbot/ask', {
      message: 'Tư vấn chuột FPS dưới 2 triệu',
    });
    assert.strictEqual(blockedRes.status, 403);
    console.log('✔ Khách hàng gọi /api/chatbot/ask khi đang tắt bị chặn 403 đúng thiết kế');

    console.log('=== 3. Kiểm tra Admin vẫn dùng thử (admin_preview) được khi đang TẮT ===');
    const previewRes = await httpRequest(
      port,
      'POST',
      '/api/chatbot/ask',
      {
        message: 'Tư vấn chuột FPS cầm Claw dưới 2 triệu',
        admin_preview: true,
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.strictEqual(previewRes.status, 200);
    const previewJson = JSON.parse(previewRes.body);
    assert.strictEqual(previewJson.success, true);
    assert(typeof previewJson.data.reply === 'string' && previewJson.data.reply.length > 10);
    console.log('✔ Admin Preview hoạt động mượt ngay cả khi Chatbot đang tắt với khách hàng');

    console.log('=== 4. Kiểm tra Admin BẬT Chatbot & Khách hàng nhận tư vấn tồn kho thật ===');
    const toggleOnRes = await httpRequest(
      port,
      'PUT',
      '/api/chatbot/admin/settings',
      { enabled: true },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.strictEqual(toggleOnRes.status, 200);
    assert.strictEqual(JSON.parse(toggleOnRes.body).data.enabled, true);

    const cfgRes2 = await httpRequest(port, 'GET', '/api/chatbot/config');
    assert.strictEqual(JSON.parse(cfgRes2.body).data.enabled, true);

    const askRes = await httpRequest(
      port,
      'POST',
      '/api/chatbot/ask',
      {
        message: 'Tư vấn bàn phím cơ switch linear êm làm văn phòng tầm 2 triệu',
        history: [],
      },
      { 'X-Guest-Id': 'g_test_advisor_01' }
    );
    assert.strictEqual(askRes.status, 200);
    const askJson = JSON.parse(askRes.body);
    assert.strictEqual(askJson.success, true);
    assert(Array.isArray(askJson.data.products));
    for (const prod of askJson.data.products) {
      assert(
        Number(prod.total_stock) > 0,
        `Sản phẩm gợi ý ${prod.product_name} phải có total_stock > 0`
      );
      assert(prod.slug, 'Sản phẩm gợi ý phải có slug');
    }
    console.log(
      `✔ Tư vấn khách hàng trả về ${askJson.data.products.length} thẻ sản phẩm (100% có total_stock > 0, nguồn: ${askJson.data.source})`
    );

    console.log('=== 5. Khôi phục trạng thái mặc định TẮT (enabled = false) theo yêu cầu ===');
    const toggleOffRes = await httpRequest(
      port,
      'PUT',
      '/api/chatbot/admin/settings',
      { enabled: false },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.strictEqual(toggleOffRes.status, 200);
    assert.strictEqual(JSON.parse(toggleOffRes.body).data.enabled, false);
    console.log('✔ Đã đặt lại trạng thái mặc định enabled = false thành công!');
  } finally {
    server.close();
    await prisma.$disconnect().catch(() => {});
    await pool.end().catch(() => {});
  }
}

run().catch((err) => {
  console.error('❌ Chatbot test failed:', err);
  process.exit(1);
});
