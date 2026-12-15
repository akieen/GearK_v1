const { SLOTS, normalizeBuild, componentType } = require('./pcBuilderSchema');
const { evaluateBuild } = require('./pcBuilderRules');

// Bounded first-feasible search, not a claim of global price/performance optimality.
function suggestBuild(input, variants, maxNodes = 1500) {
  const initial = normalizeBuild(input);
  const byId = new Map(variants.map(v => [String(v.variant_id), v]));
  const fixedTypes = new Set(initial.items.map(i => componentType(byId.get(i.variant_id) || {})).filter(Boolean));
  const slots = SLOTS.filter(s => !fixedTypes.has(s.id));
  const options = slots.map(slot => {
    const candidates = variants.filter(v => componentType(v) === slot.id && v.product.status === 'active' && v.stock > 0)
      .sort((a, b) => Number(a.sale_price ?? a.price) - Number(b.sale_price ?? b.price) || String(a.variant_id).localeCompare(String(b.variant_id)))
      .slice(0, 6).map(v => ({ variant_id: String(v.variant_id), quantity: 1, source: 'catalog' }));
    return ['gpu', 'cooler'].includes(slot.id) ? [null, ...candidates] : candidates;
  });
  let visited = 0;
  let found = null;
  function visit(depth, items) {
    if (visited >= maxNodes || found) return;
    visited++;
    const cost = items.reduce((n, item) => n + (item.source === 'owned' ? 0 : Number(byId.get(item.variant_id)?.sale_price ?? byId.get(item.variant_id)?.price ?? 0) * item.quantity), 0);
    if (initial.budget && cost > initial.budget) return;
    if (depth === slots.length) {
      const build = normalizeBuild({ ...initial, items });
      const result = evaluateBuild(build, variants);
      if (result.can_add) found = { build, result };
      return;
    }
    for (const choice of options[depth]) {
      visit(depth + 1, choice ? [...items, choice] : items);
      if (found || visited >= maxNodes) break;
    }
  }
  visit(0, initial.items);
  return { ...found, found: !!found, visited, search_limited: true, message: found ? 'Đã bổ sung các slot còn trống, giữ nguyên linh kiện bạn chọn. Đây là phương án đầu tiên đáp ứng kiểm tra sơ bộ và ngân sách trong tập tìm kiếm; hãy xem các mục chưa xác minh.' : 'Chưa tìm được bộ trong giới hạn tìm kiếm. Có thể thiếu linh kiện, thiếu ngân sách hoặc có xung đột; không có nghĩa mọi cấu hình đều không khả thi.' };
}
module.exports = { suggestBuild };
