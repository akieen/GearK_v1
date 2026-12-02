// Bounded per-process limiter. Multi-worker deployments must also rate-limit at
// the trusted ingress until the shared security store migration is deployed.
function rateLimit({ limit, windowMs, clock = Date.now }) {
  const entries = new Map();
  return (req, res, next) => {
    const now = clock();
    for (const [key, value] of entries) if (value.resetAt <= now) entries.delete(key);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= 5000) return res.status(429).json({ success: false, message: 'Hệ thống đang bận, vui lòng thử lại sau' });
      entry = { count: 0, resetAt: now + windowMs };
      entries.set(key, entry);
    }
    if (++entry.count > limit) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ success: false, message: 'Quá nhiều yêu cầu, vui lòng thử lại sau' });
    }
    next();
  };
}
module.exports = { rateLimit };
