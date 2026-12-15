const { parseId } = require('../utils/parseId');

const SLOTS = [
  ['cpu', 'CPU', 1], ['motherboard', 'Mainboard', 1], ['ram', 'RAM', 8],
  ['gpu', 'Card đồ họa', 1], ['storage', 'Ổ lưu trữ', 8], ['psu', 'Nguồn', 1],
  ['case', 'Case', 1], ['cooler', 'Tản CPU', 1],
].map(([id, label, max_quantity]) => ({ id, label, max_quantity }));
// Only these typed facts are accepted. Null always means unknown, never false/zero.
const FIELDS = {
  cpu: { socket: 'text', integrated_graphics: 'boolean', power_w: 'number', included_cooler: 'boolean' },
  motherboard: { socket: 'text', supported_cpu_skus: 'list', bios_cpu_skus: 'list', ram_type: 'text', ram_slots: 'integer', max_ram_gb: 'number', form_factor: 'text', storage_interfaces: 'list', storage_slots: 'integer', storage_layout_verified: 'boolean', display_output: 'boolean', power_w: 'number', power_connectors: 'counts' },
  ram: { ram_type: 'text', modules: 'integer', capacity_gb: 'number', power_w: 'number' },
  gpu: { length_mm: 'number', power_w: 'number', power_connectors: 'counts', display_output: 'boolean' },
  storage: { interface: 'text', power_w: 'number' },
  psu: { watts: 'number', form_factor: 'text', power_connectors: 'counts' },
  case: { motherboard_forms: 'list', psu_forms: 'list', max_gpu_mm: 'number', max_cooler_mm: 'number', layout_verified: 'boolean' },
  cooler: { sockets: 'list', height_mm: 'number', supported_cpu_skus: 'list', power_w: 'number' },
};
function bad(message) { throw Object.assign(new Error(message), { status: 400 }); }
function object(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function parseSpecs(value) {
  try { const parsed = typeof value === 'string' ? JSON.parse(value) : value; return object(parsed) ? parsed : {}; }
  catch { return {}; }
}
function validateProfile(value) {
  if (!object(value) || value.schema_version !== 1 || !Object.hasOwn(FIELDS, value.type)) bad('Hồ sơ PC cần schema_version = 1 và loại linh kiện hợp lệ');
  if (typeof value.verified !== 'boolean') bad('verified phải là true hoặc false');
  if (typeof value.source !== 'string' || value.source.length > 1000 || (value.verified && !value.source.trim())) bad('Cần nguồn kiểm chứng cho thông số PC');
  if (!object(value.facts)) bad('facts phải là một object');
  const facts = {};
  for (const [key, val] of Object.entries(value.facts)) {
    const kind = Object.hasOwn(FIELDS[value.type], key) ? FIELDS[value.type][key] : null;
    if (!kind) bad(`Trường thông số PC không hỗ trợ: ${key}`);
    if (val === null) { facts[key] = null; continue; }
    if (kind === 'text' && (typeof val !== 'string' || !val.trim() || val.length > 100)) bad(`${key}: cần chuỗi không rỗng`);
    if (kind === 'boolean' && typeof val !== 'boolean') bad(`${key}: cần true/false/null`);
    if (['number', 'integer'].includes(kind) && (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 100000 || (kind === 'integer' && !Number.isInteger(val)))) bad(`${key}: số không hợp lệ`);
    if (['modules', 'capacity_gb', 'watts', 'length_mm', 'height_mm'].includes(key) && val === 0) bad(`${key}: phải lớn hơn 0`);
    if (kind === 'list' && (!Array.isArray(val) || val.length > 500 || val.some(x => typeof x !== 'string' || !x.trim() || x.length > 100))) bad(`${key}: cần danh sách chuỗi`);
    if (kind === 'counts' && (!object(val) || Object.keys(val).length > 30 || Object.entries(val).some(([k, n]) => !/^[a-zA-Z0-9_-]{1,50}$/.test(k) || !Number.isInteger(n) || n < 0 || n > 100))) bad(`${key}: cần object loại đầu nối và số lượng`);
    facts[key] = typeof val === 'string' ? val.trim().toUpperCase() : Array.isArray(val) ? val.map(x => x.trim().toUpperCase()) : val;
  }
  return { schema_version: 1, type: value.type, verified: value.verified, source: value.source.trim(), facts };
}
function profileFromSpecs(specs) {
  try { return validateProfile(parseSpecs(specs).pc_compatibility); } catch { return null; }
}
const CATEGORY_TYPES = { cpu: 'cpu', 'bo-vi-xu-ly': 'cpu', mainboard: 'motherboard', motherboard: 'motherboard', 'bo-mach-chu': 'motherboard', ram: 'ram', 'card-do-hoa': 'gpu', gpu: 'gpu', vga: 'gpu', 'o-cung': 'storage', ssd: 'storage', hdd: 'storage', nguon: 'psu', psu: 'psu', case: 'case', 'tan-nhiet': 'cooler', 'tan-nhiet-cpu': 'cooler' };
function componentType(variant) {
  return profileFromSpecs(variant.specifications)?.type || CATEGORY_TYPES[variant.product?.category?.slug] || null;
}
function normalizeBuild(input) {
  if (!object(input) || !Array.isArray(input.items) || input.items.length > 24) bad('Cấu hình cần danh sách tối đa 24 linh kiện');
  const mode = input.mode || 'new';
  if (!['new', 'upgrade'].includes(mode)) bad('Chế độ cấu hình không hợp lệ');
  const keys = new Set();
  const items = input.items.map(item => {
    if (!object(item)) bad('Linh kiện không hợp lệ');
    const variant_id = parseId(item.variant_id).toString();
    const source = item.source || 'catalog';
    if (!['catalog', 'owned'].includes(source) || (source === 'owned' && mode !== 'upgrade')) bad('Linh kiện đã có chỉ dùng trong chế độ nâng cấp');
    if (keys.has(variant_id)) bad('Mỗi biến thể chỉ xuất hiện một lần trong cấu hình');
    keys.add(variant_id);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 8) bad('Số lượng linh kiện phải từ 1 đến 8');
    return { variant_id, quantity: item.quantity, source };
  });
  const budget = input.budget ?? 0;
  if (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget < 0 || budget > 10000000000) bad('Ngân sách không hợp lệ');
  items.sort((a, b) => a.variant_id.localeCompare(b.variant_id));
  return { mode, items, budget };
}
module.exports = { SLOTS, FIELDS, parseSpecs, validateProfile, profileFromSpecs, componentType, normalizeBuild };
