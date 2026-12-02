const { randomUUID } = require('crypto');
function securityHeaders(req, res, next) {
  req.requestId = randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
}
function corsOptions(value = '') {
  const origins = value.split(',').map((v) => v.trim()).filter(Boolean).map((value) => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('CORS_ORIGINS must contain origins without paths');
    return url.origin;
  });
  return {
    origin(origin, callback) {
      if (!origin || origins.includes(origin)) return callback(null, true);
      callback(Object.assign(new Error('Origin không được phép truy cập API'), { status: 403 }));
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Guest-Id'],
    exposedHeaders: ['X-Request-Id'], credentials: false, optionsSuccessStatus: 204,
  };
}
module.exports = { securityHeaders, corsOptions };
