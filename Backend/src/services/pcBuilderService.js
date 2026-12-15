const { normalizeBuild, componentType, profileFromSpecs } = require('./pcBuilderSchema');
const { evaluateBuild } = require('./pcBuilderRules');
const { parseId } = require('../utils/parseId');
const include = { product: { include: { category: true } } };
const conflict = message => Object.assign(new Error(message), { status: 409 });
async function validateBuild(db, input) {
  const build = normalizeBuild(input);
  const variants = await db.productVariant.findMany({ where: { variant_id: { in: build.items.map(i => parseId(i.variant_id)) } }, include });
  return { build, result: evaluateBuild(build, variants) };
}
function requirePurchasable(result, acknowledged) {
  if (!result.can_add) throw conflict('Cấu hình thiếu linh kiện hoặc có xung đột. Vui lòng kiểm tra lại trong Build PC.');
  if (result.requires_acknowledgement && acknowledged !== true) throw conflict('Cấu hình còn thông tin chưa xác minh. Hãy xác nhận đã đọc các mục cần kiểm tra kỹ thuật.');
}
async function saveBuildToCart(tx, userId, input) {
  normalizeBuild(input);
  const user_id = parseId(userId);
  // Acquire the cart lock BEFORE any consistent reads establish a MySQL
  // repeatable-read snapshot. Prisma's read-then-upsert can retain a stale snapshot.
  await tx.$executeRaw`INSERT INTO carts (user_id, created_at, updated_at) VALUES (${user_id}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE updated_at = CURRENT_TIMESTAMP`;
  const cart = await tx.cart.findUnique({ where: { user_id } });
  const { build, result } = await validateBuild(tx, input);
  requirePurchasable(result, input.acknowledge_unknown);
  // The cart write serializes builder requests; set at least the requested quantities
  // instead of incrementing, so retrying the same build never duplicates its items.
  if (cart.pc_build) {
    const previous = JSON.parse(cart.pc_build);
    if (JSON.stringify(previous.build) !== JSON.stringify(build)) throw conflict('Giỏ đã có bộ PC khác. Hãy bỏ liên kết bộ cũ ở thanh toán trước khi thêm bộ mới.');
  }
  for (const item of build.items.filter(i => i.source === 'catalog')) {
    const variant_id = parseId(item.variant_id);
    const where = { cart_id_variant_id: { cart_id: cart.cart_id, variant_id } };
    const existing = await tx.cartItem.findUnique({ where });
    const quantity = Math.max(existing?.quantity || 0, item.quantity);
    const variant = await tx.productVariant.findUnique({ where: { variant_id } });
    if (!variant || quantity > variant.stock) throw conflict('Số lượng linh kiện trong giỏ vượt tồn kho.');
    await tx.cartItem.upsert({ where, create: { cart_id: cart.cart_id, variant_id, quantity }, update: { quantity } });
  }
  await tx.cart.update({ where: { cart_id: cart.cart_id }, data: { pc_build: JSON.stringify({ build, acknowledged: input.acknowledge_unknown === true }) } });
  return result;
}
async function checkCartBuild(db, userId, orderItems = null) {
  const cart = await db.cart.findUnique({ where: { user_id: parseId(userId) }, select: { cart_id: true, pc_build: true } });
  if (!cart?.pc_build) return null;
  const saved = JSON.parse(cart.pc_build);
  const lines = orderItems || await db.cartItem.findMany({ where: { cart_id: cart.cart_id } });
  const counts = new Map();
  for (const item of lines) counts.set(String(item.variant_id), (counts.get(String(item.variant_id)) || 0) + Number(item.quantity));
  const evaluated = await validateBuild(db, saved.build);
  const missing = saved.build.items.filter(i => i.source === 'catalog' && (counts.get(i.variant_id) || 0) < i.quantity);
  if (missing.length) {
    evaluated.result.status = 'incomplete';
    evaluated.result.can_add = false;
    evaluated.result.checks.push({ rule_id: 'CART-001', result: 'fail', severity: 'error', variant_ids: missing.map(i => i.variant_id), message: 'Giỏ hàng đã thay đổi, không còn đủ các linh kiện của bộ PC đã lưu.' });
  }
  return { ...evaluated, acknowledged: saved.acknowledged, cart_id: cart.cart_id };
}
function catalogItem(v) {
  return { variant_id: String(v.variant_id), sku: v.sku, variant_name: v.variant_name, product_name: v.product.product_name, image: v.product.thumbnail_url, type: componentType(v), stock: v.stock, price: Number(v.sale_price ?? v.price), verified: profileFromSpecs(v.specifications)?.verified === true };
}
module.exports = { include, validateBuild, requirePurchasable, saveBuildToCart, checkCartBuild, catalogItem };
