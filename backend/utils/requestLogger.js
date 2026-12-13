// One JSON line per HTTP request in logs/access.log (replaces morgan).
// Slow requests and 5xx answers are also written to app.log / error.log so they
// show up where problems are looked for.

const logger = require('./logger');

const SLOW_MS = Number(process.env.LOG_SLOW_REQUEST_MS) || 2000;
// Static files are served by Express but are not interesting one by one.
const SKIP_PREFIXES = ['/uploads/', '/api/assets/'];

function requestLogger(req, res, next) {
  if (SKIP_PREFIXES.some((prefix) => req.originalUrl.startsWith(prefix))) return next();

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10;
    const status = res.statusCode;
    const userId = req.user?._id || req.user?.id || req.userId;
    const line = {
      requestId: req.id,
      method: req.method,
      url: logger.redactUrl(req.originalUrl),
      status,
      durationMs,
      bytes: Number(res.getHeader('content-length')) || undefined,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      ...(userId && { userId: String(userId) }),
    };

    logger.http('request', line);
    if (status >= 500) {
      logger.error('Request failed', line);
    } else if (durationMs >= SLOW_MS) {
      logger.warn('Slow request', line);
    }
  });
  next();
}

module.exports = requestLogger;
