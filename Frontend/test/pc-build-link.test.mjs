import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePcBuild, decodePcBuild } from '../src/utils/pcBuildLink.js';
test('PC links preserve string BigInt identifiers, owned items and budget', () => {
  const build = { mode: 'upgrade', budget: 5000000, items: [{ variant_id: '18446744073709551615', quantity: 2, source: 'owned' }] };
  assert.deepEqual(decodePcBuild(encodePcBuild(build)), build);
});
test('PC links reject malformed, repeated and oversized inputs without trusting extra facts', () => {
  const good = { v: 1, mode: 'new', budget: 0, items: [{ variant_id: '1', quantity: 1, source: 'catalog', facts: { compatible: true } }] };
  assert.equal(decodePcBuild(JSON.stringify(good)).items[0].facts, undefined);
  for (const raw of ['bad', 'x'.repeat(8001), JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, items: [...good.items, ...good.items] }), JSON.stringify({ ...good, items: [{ variant_id: '1', quantity: 1.5, source: 'catalog' }] }), JSON.stringify({ ...good, items: [{ variant_id: '1', quantity: 1, source: 'owned' }] })]) assert.throws(() => decodePcBuild(raw));
});
