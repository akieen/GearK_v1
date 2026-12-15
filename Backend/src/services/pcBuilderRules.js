const { SLOTS, profileFromSpecs, componentType } = require('./pcBuilderSchema');
const RULESET_VERSION = 'pc-build/1.0.0';
const known = value => value !== undefined && value !== null;

// Pure evaluator: only trusted catalog facts enter here; no database/network calls.
function evaluateBuild(build, variants) {
  const byId = new Map(variants.map(v => [String(v.variant_id), v]));
  const groups = {};
  const checks = [];
  const add = (rule_id, result, message, refs = [], severity = 'error') => checks.push({ rule_id, result, message, severity, variant_ids: refs.map(x => x.id) });
  let total = 0;
  for (const line of build.items) {
    const v = byId.get(line.variant_id);
    if (!v) { add('SALE-001', 'fail', 'Linh kiện không còn tồn tại trong catalog.', [{ id: line.variant_id }]); continue; }
    const profile = profileFromSpecs(v.specifications);
    const type = componentType(v);
    const item = { id: line.variant_id, sku: v.sku.toUpperCase(), qty: line.quantity, source: line.source, facts: profile?.verified ? profile.facts : {} };
    if (!type) { add('BUILD-001', 'fail', `${v.variant_name}: chưa phân loại linh kiện PC.`, [item]); continue; }
    (groups[type] ||= []).push(item);
    if (!profile?.verified) add('DATA-001', 'unknown', `${v.variant_name}: thông số kỹ thuật chưa được xác minh.`, [item]);
    if (line.source === 'catalog') {
      total += Number(v.sale_price ?? v.price) * line.quantity;
      add('SALE-001', v.product.status === 'active' && v.stock >= line.quantity ? 'pass' : 'fail', `${v.variant_name}: kiểm tra đang bán và số lượng tồn kho.`, [item]);
    }
  }
  const get = type => groups[type]?.[0];
  for (const slot of SLOTS) {
    const count = (groups[slot.id] || []).reduce((n, i) => n + i.qty, 0);
    if (count > slot.max_quantity) add('BUILD-001', 'fail', `${slot.label}: vượt số lượng cho phép (${slot.max_quantity}).`, groups[slot.id]);
  }
  const missing = ['cpu', 'motherboard', 'ram', 'storage', 'psu', 'case'].filter(t => !get(t));
  if (missing.length) add('PC-COMPLETE-01', 'unknown', `Chưa chọn: ${missing.map(t => SLOTS.find(s => s.id === t).label).join(', ')}.`);
  const cpu = get('cpu'), board = get('motherboard'), gpu = get('gpu'), psu = get('psu'), chassis = get('case'), cooler = get('cooler');
  function check(id, refs, values, predicate, message) {
    if (refs.some(x => !x)) return;
    add(id, values.every(known) ? (predicate() ? 'pass' : 'fail') : 'unknown', message, refs);
  }
  check('PC-CPU-01', [cpu, board], [cpu?.facts.socket, board?.facts.socket, board?.facts.supported_cpu_skus], () => cpu.facts.socket === board.facts.socket && board.facts.supported_cpu_skus.includes(cpu.sku), 'CPU phải đúng socket và nằm trong danh sách mainboard hỗ trợ.');
  check('PC-BIOS-01', [cpu, board], [board?.source === 'owned' ? null : board?.facts.bios_cpu_skus], () => board.facts.bios_cpu_skus.includes(cpu.sku), 'CPU phải được hỗ trợ bởi BIOS đã xác minh; mainboard khách đã có cần kiểm tra BIOS thực tế.');
  for (const ram of groups.ram || []) check('PC-RAM-01', [ram, board], [ram.facts.ram_type, board?.facts.ram_type], () => ram.facts.ram_type === board.facts.ram_type, 'Loại RAM phải phù hợp với mainboard.');
  if (board && groups.ram) {
    const ram = groups.ram;
    check('PC-RAM-02', [board, ...ram], [board.facts.ram_slots, board.facts.max_ram_gb, ...ram.flatMap(r => [r.facts.modules, r.facts.capacity_gb])], () => ram.reduce((n, r) => n + r.qty * r.facts.modules, 0) <= board.facts.ram_slots && ram.reduce((n, r) => n + r.qty * r.facts.capacity_gb, 0) <= board.facts.max_ram_gb, 'Tổng số module và dung lượng các kit RAM không vượt giới hạn mainboard.');
  }
  check('PC-CASE-01', [board, chassis], [board?.facts.form_factor, chassis?.facts.motherboard_forms], () => chassis.facts.motherboard_forms.includes(board.facts.form_factor), 'Case phải hỗ trợ form factor của mainboard.');
  check('PC-PSU-03', [psu, chassis], [psu?.facts.form_factor, chassis?.facts.psu_forms], () => chassis.facts.psu_forms.includes(psu.facts.form_factor), 'Case phải hỗ trợ form factor của nguồn.');
  check('PC-GPU-01', [gpu, chassis], [gpu?.facts.length_mm, chassis?.facts.max_gpu_mm], () => gpu.facts.length_mm <= chassis.facts.max_gpu_mm, 'Chiều dài GPU phải nằm trong khoảng trống của case.');
  if (chassis) add('PC-LAYOUT-01', chassis.facts.layout_verified === true ? 'pass' : 'unknown', 'Cần xác minh bố trí thực tế, khoảng hở GPU/PSU/tản/RAM và phụ kiện lắp.', [chassis]);
  if (cpu && cooler) {
    check('PC-COOL-01', [cpu, cooler], [cpu.facts.socket, cooler.facts.sockets, cooler.facts.supported_cpu_skus], () => cooler.facts.sockets.includes(cpu.facts.socket) && cooler.facts.supported_cpu_skus.includes(cpu.sku), 'Tản cần bộ gá phù hợp và CPU trong danh sách đã kiểm chứng.');
    check('PC-COOL-02', [cooler, chassis], [cooler.facts.height_mm, chassis?.facts.max_cooler_mm], () => cooler.facts.height_mm <= chassis.facts.max_cooler_mm, 'Chiều cao tản phải phù hợp case (MVP hỗ trợ tản khí).');
  } else if (cpu) add('PC-COOL-01', cpu.facts.included_cooler === true ? 'pass' : known(cpu.facts.included_cooler) ? 'fail' : 'unknown', 'Cần tản riêng hoặc tản đi kèm đã xác minh phù hợp CPU.', [cpu]);
  if (cpu && board) {
    const display = gpu ? gpu.facts.display_output : known(cpu.facts.integrated_graphics) && known(board.facts.display_output) ? cpu.facts.integrated_graphics && board.facts.display_output : null;
    add('PC-DISPLAY-01', known(display) ? display ? 'pass' : 'fail' : 'unknown', 'Cần một phương án xuất hình đã xác minh.', gpu ? [gpu] : [cpu, board]);
  }
  for (const disk of groups.storage || []) check('PC-STO-01', [disk, board], [disk.facts.interface, board?.facts.storage_interfaces], () => board.facts.storage_interfaces.includes(disk.facts.interface), 'Giao tiếp ổ lưu trữ phải được mainboard hỗ trợ.');
  if (board && groups.storage) {
    check('PC-STO-02', [board, ...groups.storage], [board.facts.storage_slots], () => groups.storage.reduce((n, d) => n + d.qty, 0) <= board.facts.storage_slots, 'Số ổ lưu trữ không vượt số vị trí đã xác minh.');
    // No blanket boolean can prove shared lanes/form factors for an arbitrary set.
    add('PC-LANE-01', 'unknown', 'Cần kỹ thuật xác minh vị trí/kích thước ổ và tài nguyên khe/cổng chia sẻ cho bộ đã chọn.', [board, ...groups.storage]);
  }
  if (psu && cpu && board) {
    const loads = ['cpu', 'motherboard', 'ram', 'gpu', 'storage', 'cooler'].flatMap(t => groups[t] || []);
    check('PC-PSU-01', [psu, ...loads], [psu.facts.watts, ...loads.map(x => x.facts.power_w)], () => psu.facts.watts >= Math.ceil(loads.reduce((n, x) => n + x.qty * x.facts.power_w, 0) * 1.3), 'Ước tính nguồn: tổng công suất khai báo × 1,3; cần kỹ thuật xác nhận tải và cáp thực tế.');
    const powered = [board, gpu].filter(Boolean);
    check('PC-PSU-02', [psu, ...powered], [psu.facts.power_connectors, ...powered.map(x => x.facts.power_connectors)], () => {
      const required = Object.create(null);
      for (const part of powered) for (const [key, n] of Object.entries(part.facts.power_connectors)) required[key] = (required[key] || 0) + n * part.qty;
      return Object.entries(required).every(([key, n]) => (psu.facts.power_connectors[key] || 0) >= n);
    }, 'Nguồn phải đủ loại và số lượng đầu nối đã xác minh; không mặc định hỗ trợ adapter.');
  }
  if (build.budget) add('PREF-001', total <= build.budget ? 'pass' : 'fail', 'Ngân sách chỉ tính linh kiện mua mới, trước voucher và phí giao hàng.', [], 'warning');
  const blocking = checks.some(c => c.result === 'fail' && c.severity === 'error');
  const status = blocking ? 'incompatible' : missing.length || !build.items.length ? 'incomplete' : checks.some(c => c.result === 'unknown') ? 'needs_information' : checks.some(c => c.result === 'fail') ? 'compatible_with_warnings' : 'compatible';
  return { status, ruleset_version: RULESET_VERSION, checks, missing_slots: missing, subtotal: total, can_add: !blocking && !missing.length && build.items.some(i => i.source === 'catalog'), requires_acknowledgement: status === 'needs_information', checked_at: new Date().toISOString(), scope: 'Kiểm tra sơ bộ trên thông số đã xác minh; bố trí, firmware thực tế và hiệu năng cần kỹ thuật kiểm tra trước lắp máy.' };
}
module.exports = { evaluateBuild, RULESET_VERSION };
