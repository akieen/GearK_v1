// Small, versioned URLs contain catalog identifiers only; never trust them as facts.
export function encodePcBuild(build) {
  return JSON.stringify({ v: 1, mode: build.mode, budget: build.budget, items: build.items });
}
export function decodePcBuild(value) {
  if (!value) return { mode: 'new', budget: 0, items: [] };
  if (value.length > 8000) throw new Error('Link cấu hình quá dài');
  const raw = JSON.parse(value);
  if (raw.v !== 1 || !['new', 'upgrade'].includes(raw.mode) || !Array.isArray(raw.items) || raw.items.length > 24 || !Number.isSafeInteger(raw.budget) || raw.budget < 0 || raw.budget > 1e10) throw new Error('Link cấu hình không hợp lệ');
  const seen = new Set();
  const items = raw.items.map(i => {
    if (!i || typeof i.variant_id !== 'string' || !/^[1-9]\d{0,19}$/.test(i.variant_id) || BigInt(i.variant_id) > 18446744073709551615n || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 8 || !['catalog', 'owned'].includes(i.source) || (i.source === 'owned' && raw.mode !== 'upgrade') || seen.has(i.variant_id)) throw new Error('Linh kiện trong link không hợp lệ');
    seen.add(i.variant_id);
    return { variant_id: i.variant_id, quantity: i.quantity, source: i.source };
  });
  return { mode: raw.mode, budget: raw.budget, items };
}
