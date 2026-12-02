const { parseId } = require('../utils/parseId');
const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
function normalizeInventoryItems(items, withCost = false) {
  if (!Array.isArray(items) || !items.length || items.length > 100) fail('Phiếu kho cần từ 1 đến 100 dòng');
  const grouped = new Map();
  for (const item of items) {
    const id = parseId(item.variant_id);
    const quantity = Number(item.quantity);
    const cost = Number(item.unit_cost ?? 0);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647) fail('Số lượng kho phải là số nguyên dương');
    if (withCost && (!Number.isFinite(cost) || cost < 0 || cost >= 1e13 || Math.abs(Math.round(cost * 100) - cost * 100) > 0.001)) fail('Giá nhập không hợp lệ');
    const previous = grouped.get(String(id));
    if (previous && withCost && previous.unit_cost !== cost) fail('Một biến thể không được có nhiều giá nhập trong cùng phiếu');
    const total = (previous?.quantity || 0) + quantity;
    if (total > 2147483647 || (withCost && total * cost >= 1e13)) fail('Tổng số lượng hoặc giá trị nhập vượt giới hạn');
    grouped.set(String(id), { variant_id: id, quantity: total, unit_cost: cost });
  }
  return [...grouped.values()].sort((a, b) => String(a.variant_id).localeCompare(String(b.variant_id)));
}
module.exports = { normalizeInventoryItems };
