// Call only inside the transaction that records the corresponding ledger entry.
async function changeStock(tx, variantId, delta) {
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 2147483647) {
    throw Object.assign(new Error('Số lượng kho phải là số nguyên hợp lệ'), { status: 400 });
  }
  const changed = await tx.productVariant.updateMany({
    where: { variant_id: variantId, stock: delta < 0 ? { gte: -delta } : { lte: 2147483647 - delta } },
    data: { stock: { increment: delta } },
  });
  if (changed.count !== 1) {
    throw Object.assign(new Error('Tồn kho không đủ hoặc vượt giới hạn; vui lòng tải lại'), { status: 409 });
  }
  // The preceding write holds the row lock until the caller commits.
  const variant = await tx.productVariant.findUnique({ where: { variant_id: variantId }, select: { stock: true } });
  return { before: variant.stock - delta, after: variant.stock };
}

module.exports = { changeStock };
