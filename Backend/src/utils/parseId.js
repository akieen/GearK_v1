function parseId(value) {
  if ((typeof value === 'number' && !Number.isSafeInteger(value)) ||
      !['string', 'number', 'bigint'].includes(typeof value) ||
      !/^[1-9]\d*$/.test(String(value))) {
    throw Object.assign(new Error('Mã định danh phải là số nguyên dương hợp lệ'), { status: 400 });
  }
  const id = BigInt(value);
  if (id > 18446744073709551615n) {
    throw Object.assign(new Error('Mã định danh vượt giới hạn cho phép'), { status: 400 });
  }
  return id;
}

module.exports = { parseId };
