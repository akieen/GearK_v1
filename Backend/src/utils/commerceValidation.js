function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function validatePrices(price, salePrice) {
  const base = Number(price);
  if (price === '' || price === null || !Number.isFinite(base) || base <= 0 || base >= 1e13) {
    invalid('Giá bán phải là số lớn hơn 0 và trong giới hạn cho phép');
  }
  if (salePrice !== undefined && salePrice !== null && salePrice !== '') {
    const sale = Number(salePrice);
    if (!Number.isFinite(sale) || sale <= 0 || sale > base) {
      invalid('Giá khuyến mãi phải lớn hơn 0 và không vượt giá bán');
    }
  }
}

function validateCouponValues(type, value, limit) {
  const discount = Number(value);
  if (!['percent', 'fixed'].includes(type) || value === null || value === '' || !Number.isFinite(discount) ||
      discount <= 0 || discount >= 1e13 || (type === 'percent' && discount > 100)) {
    invalid('Giá trị giảm giá phải lớn hơn 0; phần trăm không vượt 100');
  }
  if (limit !== null && limit !== undefined && (!Number.isSafeInteger(Number(limit)) || Number(limit) < 0 || Number(limit) > 2147483647)) {
    invalid('Giới hạn lượt dùng phải là số nguyên không âm');
  }
}

module.exports = { validatePrices, validateCouponValues };
