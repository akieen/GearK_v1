const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeBuild, validateProfile, componentType } = require('../src/services/pcBuilderSchema');
const { evaluateBuild } = require('../src/services/pcBuilderRules');
const { validateBuild, saveBuildToCart, checkCartBuild, requirePurchasable } = require('../src/services/pcBuilderService');
const { suggestBuild } = require('../src/services/pcBuilderSuggest');

function fixture() {
  const definitions = [
    ['cpu', { socket: 'S1', integrated_graphics: true, included_cooler: true, power_w: 60 }],
    ['motherboard', { socket: 'S1', supported_cpu_skus: ['CPU'], bios_cpu_skus: ['CPU'], ram_type: 'DDR-X', ram_slots: 4, max_ram_gb: 128, form_factor: 'ATX', storage_interfaces: ['SATA'], storage_slots: 4, display_output: true, power_w: 30, power_connectors: { atx_24: 1, eps_8: 1 } }],
    ['ram', { ram_type: 'DDR-X', modules: 2, capacity_gb: 32, power_w: 8 }],
    ['storage', { interface: 'SATA', power_w: 5 }],
    ['psu', { watts: 500, form_factor: 'ATX', power_connectors: { atx_24: 1, eps_8: 1 } }],
    ['case', { motherboard_forms: ['ATX'], psu_forms: ['ATX'], max_gpu_mm: 300, max_cooler_mm: 160, layout_verified: true }],
    ['gpu', { length_mm: 250, power_w: 100, power_connectors: { pcie_8: 1 }, display_output: true }],
  ];
  const variants = definitions.map(([type, facts], i) => ({ variant_id: BigInt(i + 1), sku: type.toUpperCase(), variant_name: type, stock: 20, price: 100, sale_price: null, product: { status: 'active', product_name: type, category: { slug: type } }, specifications: JSON.stringify({ pc_compatibility: { schema_version: 1, type, verified: true, source: 'Synthetic test fixture, not real hardware', facts } }) }));
  const build = { mode: 'new', budget: 0, items: variants.slice(0, 6).map(v => ({ variant_id: String(v.variant_id), quantity: 1, source: 'catalog' })) };
  function change(type, patch, verified = true) {
    const v = variants.find(v => v.sku === type.toUpperCase());
    const p = JSON.parse(v.specifications); Object.assign(p.pc_compatibility.facts, patch); p.pc_compatibility.verified = verified; v.specifications = JSON.stringify(p);
  }
  return { build, variants, change };
}
const check = (result, id) => result.checks.find(c => c.rule_id === id);
test('empty and partial builds never report compatible; complete builds retain physical-layout unknowns', () => {
  const f = fixture();
  assert.equal(evaluateBuild({ ...f.build, items: [] }, f.variants).status, 'incomplete');
  const result = evaluateBuild(f.build, f.variants);
  assert.equal(result.status, 'needs_information');
  assert.equal(result.can_add, true);
  assert.equal(check(result, 'PC-LANE-01').result, 'unknown');
  assert.throws(() => requirePurchasable(result, false), { status: 409 });
});
test('matching socket alone does not prove CPU support or BIOS support', () => {
  const f = fixture(); f.change('motherboard', { supported_cpu_skus: ['OTHER'] });
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-CPU-01').result, 'fail');
  f.change('motherboard', { supported_cpu_skus: ['CPU'], bios_cpu_skus: null });
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-BIOS-01').result, 'unknown');
});
test('unverified and malformed profiles cannot provide trusted facts', () => {
  const f = fixture(); f.change('cpu', {}, false);
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-CPU-01').result, 'unknown');
  f.variants[0].specifications = '{broken';
  assert.equal(componentType(f.variants[0]), 'cpu');
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-CPU-01').result, 'unknown');
});
test('RAM kit quantities count modules and total kit capacity independently', () => {
  const f = fixture(); f.build.items[2].quantity = 3;
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-RAM-02').result, 'fail');
  f.build.items[2].quantity = 1; f.change('ram', { ram_type: 'OTHER' });
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-RAM-01').result, 'fail');
});
test('sufficient PSU watts do not override missing connectors or GPU clearance', () => {
  const f = fixture(); f.build.items.push({ variant_id: '7', quantity: 1, source: 'catalog' });
  let result = evaluateBuild(f.build, f.variants);
  assert.equal(check(result, 'PC-PSU-01').result, 'pass');
  assert.equal(check(result, 'PC-PSU-02').result, 'fail');
  f.change('gpu', { length_mm: 350 });
  result = evaluateBuild(f.build, f.variants);
  assert.equal(check(result, 'PC-GPU-01').result, 'fail');
  assert.equal(result.can_add, false);
});
test('owned items cost nothing and require current BIOS verification; they may be out of stock', () => {
  const f = fixture(); f.build.mode = 'upgrade'; f.build.items[1].source = 'owned'; f.variants[1].stock = 0;
  const result = evaluateBuild(f.build, f.variants);
  assert.equal(result.subtotal, 500);
  assert.equal(result.can_add, true);
  assert.equal(check(result, 'PC-BIOS-01').result, 'unknown');
});
test('unknown is distinct from false; no graphics path and no cooling are hard failures', () => {
  const f = fixture(); f.change('cpu', { integrated_graphics: null, included_cooler: null });
  assert.equal(check(evaluateBuild(f.build, f.variants), 'PC-DISPLAY-01').result, 'unknown');
  f.change('cpu', { integrated_graphics: false, included_cooler: false });
  const result = evaluateBuild(f.build, f.variants);
  assert.equal(check(result, 'PC-DISPLAY-01').result, 'fail');
  assert.equal(check(result, 'PC-COOL-01').result, 'fail');
});
test('sale failures and duplicate singleton slots block; budget is only a warning', () => {
  const f = fixture(); f.build.budget = 100;
  assert.equal(evaluateBuild(f.build, f.variants).can_add, true);
  f.build.items[0].quantity = 2;
  assert.equal(evaluateBuild(f.build, f.variants).can_add, false);
  f.build.items[0].quantity = 1; f.variants[0].stock = 0;
  assert.equal(evaluateBuild(f.build, f.variants).status, 'incompatible');
});
test('typed profile input rejects fake booleans, numeric strings, unsupported fields and missing provenance', () => {
  const profile = { schema_version: 1, type: 'cpu', verified: true, source: 'test', facts: { socket: ' s1 ', integrated_graphics: false } };
  assert.equal(validateProfile(profile).facts.socket, 'S1');
  for (const p of [{ ...profile, source: '' }, { ...profile, facts: { integrated_graphics: 'false' } }, { ...profile, facts: { power_w: '60' } }, { ...profile, facts: { fake: true } }, { ...profile, type: '__proto__' }]) assert.throws(() => validateProfile(p), { status: 400 });
});
test('build input rejects duplicates, overflow IDs and invalid quantities; ignores client prices/facts', () => {
  const line = { variant_id: '18446744073709551615', quantity: 1, source: 'catalog', price: 1, facts: { socket: 'FAKE' } };
  assert.deepEqual(normalizeBuild({ items: [line] }).items[0], { variant_id: line.variant_id, quantity: 1, source: 'catalog' });
  for (const items of [[line, line], [{ ...line, quantity: 1.5 }], [{ ...line, variant_id: '18446744073709551616' }], [{ ...line, source: 'owned' }], Array(25).fill(line)]) assert.throws(() => normalizeBuild({ items }), { status: 400 });
});
function store(f) {
  const state = { cart: { cart_id: 1n, pc_build: null }, lines: [] };
  const tx = {
    $executeRaw: async () => 1,
    productVariant: { findMany: async () => f.variants, findUnique: async ({ where }) => f.variants.find(v => v.variant_id === where.variant_id) },
    cart: {
      upsert: async () => state.cart,
      findUnique: async () => state.cart,
      update: async ({ data }) => Object.assign(state.cart, data),
    },
    cartItem: {
      findUnique: async ({ where }) => state.lines.find(l => l.variant_id === where.cart_id_variant_id.variant_id),
      findMany: async () => state.lines,
      upsert: async ({ create, update }) => { const old = state.lines.find(l => l.variant_id === create.variant_id); if (old) Object.assign(old, update); else state.lines.push(create); },
    },
  };
  return { state, tx };
}
test('replayed add-to-cart sets quantities idempotently and stores server normalized build', async () => {
  const f = fixture(), { state, tx } = store(f);
  await saveBuildToCart(tx, '1', { ...f.build, acknowledge_unknown: true });
  await saveBuildToCart(tx, '1', { ...f.build, acknowledge_unknown: true });
  assert.equal(state.lines.length, 6);
  assert(state.lines.every(l => l.quantity === 1));
  assert.equal(JSON.parse(state.cart.pc_build).build.items.length, 6);
});
test('checkout detects removed items and fresh technical changes even if client omits build flags', async () => {
  const f = fixture(), { state, tx } = store(f);
  await saveBuildToCart(tx, '1', { ...f.build, acknowledge_unknown: true });
  state.lines.pop();
  let result = await checkCartBuild(tx, '1');
  assert.equal(result.result.can_add, false);
  await assert.rejects(saveBuildToCart(tx, '1', { ...f.build, items: f.build.items.slice(0, 5), acknowledge_unknown: true }), { status: 409 });
  f.change('cpu', { socket: 'OTHER' });
  result = await checkCartBuild(tx, '1', f.build.items);
  assert.equal(result.result.status, 'incompatible');
});
test('a client compatible flag never bypasses database stock validation', async () => {
  const f = fixture(), { state, tx } = store(f); f.variants[0].stock = 0;
  const evaluated = await validateBuild(tx, { ...f.build, compatible: true });
  assert.equal(evaluated.result.can_add, false);
  await assert.rejects(saveBuildToCart(tx, '1', { ...f.build, acknowledge_unknown: true, compatible: true }), { status: 409 });
  assert.equal(state.lines.length, 0);
});
test('owned components never become cart lines', async () => {
  const f = fixture(), { state, tx } = store(f); f.build.mode = 'upgrade'; f.build.items[0].source = 'owned';
  await saveBuildToCart(tx, '1', { ...f.build, acknowledge_unknown: true });
  assert.equal(state.lines.length, 5);
  assert(!state.lines.some(l => l.variant_id === 1n));
});
test('bounded suggestions preserve chosen items, respect budget and disclose unknowns', () => {
  const f = fixture();
  const res = suggestBuild({ items: [f.build.items[0]], budget: 600 }, f.variants);
  assert.equal(res.found, true);
  assert(res.build.items.some(i => i.variant_id === '1'));
  assert.equal(res.result.subtotal, 600);
  assert.equal(res.result.status, 'needs_information');
  assert.equal(suggestBuild({ items: [], budget: 599 }, f.variants).found, false);
  assert.equal(suggestBuild({ items: [] }, [], 2).found, false);
  assert(suggestBuild({ items: [] }, f.variants, 2).visited <= 2);
});
