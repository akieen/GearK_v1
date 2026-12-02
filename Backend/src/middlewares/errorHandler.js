function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: 'Không tìm thấy endpoint' });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const knownErrors = {
    P2002: [409, 'Dữ liệu đã tồn tại'],
    ER_DUP_ENTRY: [409, 'Dữ liệu đã tồn tại'],
    P2003: [409, 'Dữ liệu đang được tham chiếu hoặc tham chiếu không hợp lệ'],
    ER_NO_REFERENCED_ROW_2: [409, 'Tham chiếu dữ liệu không hợp lệ'],
    ER_ROW_IS_REFERENCED_2: [409, 'Dữ liệu đang được sử dụng, không thể xoá'],
    P2025: [404, 'Không tìm thấy dữ liệu'],
    P2034: [409, 'Dữ liệu vừa thay đổi, vui lòng thử lại'],
  };
  const known = knownErrors[err.code];
  const requestedStatus = err.statusCode ?? err.status;
  const status = known?.[0] ?? (Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599 ? requestedStatus : 500);
  // Never log the error object: Prisma/SMTP/payment errors can contain secrets.
  if (status >= 500) console.error('[API error]', { status, request_id: req.requestId, type: err.name, code: /^[A-Z0-9_]{1,40}$/.test(err.code || '') ? err.code : undefined });
  const message = known?.[1] || (status >= 500 ? 'Lỗi hệ thống máy chủ, vui lòng thử lại sau' :
    err.type === 'entity.parse.failed' ? 'Nội dung JSON không hợp lệ' : err.message || 'Yêu cầu không hợp lệ');
  return res.status(status).json({ success: false, message });
}

module.exports = { notFoundHandler, errorHandler };
