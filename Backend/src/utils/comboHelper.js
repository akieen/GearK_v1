const COMBO_COUPON_CODE = 'GEARKCOMBO';
const COMBO_MIN_SLOTS = 3;

/**
 * Kiểm tra danh sách variant_id có đủ tối thiểu 3 hạng mục Góc Gaming (root categories) khác nhau hay không.
 */
async function checkComboCouponEligibility(db, variantIds = []) {
  const cleanIds = Array.from(
    new Set(
      (variantIds || [])
        .map((id) => {
          try {
            return BigInt(id);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    )
  );

  if (cleanIds.length === 0) {
    return {
      eligible: false,
      distinctSlots: 0,
      requiredSlots: COMBO_MIN_SLOTS,
      message: `Mã ${COMBO_COUPON_CODE} chỉ áp dụng khi bạn chọn đủ từ ${COMBO_MIN_SLOTS} hạng mục thiết bị Góc Gaming khác nhau trở lên (hiện có 0/${COMBO_MIN_SLOTS} hạng mục).`,
    };
  }

  const [variants, categories] = await Promise.all([
    db.productVariant.findMany({
      where: { variant_id: { in: cleanIds } },
      select: {
        variant_id: true,
        product: { select: { category_id: true } },
      },
    }),
    db.category.findMany({
      select: { category_id: true, parent_id: true },
    }),
  ]);

  const catById = new Map(categories.map((c) => [String(c.category_id), c]));
  const getRootCategoryId = (catId) => {
    let cur = catById.get(String(catId));
    let guard = 0;
    while (cur?.parent_id && catById.has(String(cur.parent_id)) && guard < 5) {
      cur = catById.get(String(cur.parent_id));
      guard++;
    }
    return cur ? String(cur.category_id) : String(catId);
  };

  const rootCategorySet = new Set();
  for (const v of variants) {
    if (v.product?.category_id) {
      rootCategorySet.add(getRootCategoryId(v.product.category_id));
    }
  }

  const distinctSlots = rootCategorySet.size;
  const eligible = distinctSlots >= COMBO_MIN_SLOTS;

  return {
    eligible,
    distinctSlots,
    requiredSlots: COMBO_MIN_SLOTS,
    message: eligible
      ? 'Đủ điều kiện áp dụng Combo Góc Gaming'
      : `Mã ${COMBO_COUPON_CODE} chỉ áp dụng cho Combo Góc Gaming từ ${COMBO_MIN_SLOTS} hạng mục thiết bị khác nhau trở lên (hiện mới có ${distinctSlots}/${COMBO_MIN_SLOTS} hạng mục).`,
  };
}

module.exports = {
  COMBO_COUPON_CODE,
  COMBO_MIN_SLOTS,
  checkComboCouponEligibility,
};
