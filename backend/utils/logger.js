// Structured application logger.
//
// Every line is one JSON object, so logs can be searched with `jq` on the server
// and shipped as-is to any log service later (CloudWatch, Loki, Better Stack...).
//
//   logs/app.log     info, warn, error   (what the app did)
//   logs/error.log   error only          (what to look at first)
//   logs/access.log  one line per HTTP request (written by utils/requestLogger.js)
//
// Each line carries the request id of the request it belongs to (see
// utils/requestContext.js), so `grep <id> logs/*.log` shows one request end to end.
// Secrets (passwords, tokens, cookies, signatures) are masked before anything is written.
//
// Size is capped by /etc/logrotate.d/setgo-backend on the server (50 MB x 3, compressed).
// Development keeps the readable coloured console output.

const fs = require('fs');
const path = require('path');
const winston = require('winston');
const { getContext } = require('./requestContext');

const LOG_DIR = path.join(__dirname, '../logs');
const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;

const levels = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
winston.addColors({ error: 'red', warn: 'yellow', info: 'green', http: 'magenta', debug: 'blue' });

// Keys whose values must never reach a log file. Matched case-insensitively against
// the key name with "-" and "_" removed, at any depth.
const SECRET_KEYS = new Set([
  'password', 'oldpassword', 'newpassword', 'confirmpassword', 'currentpassword',
  'token', 'accesstoken', 'refreshtoken', 'resettoken', 'idtoken', 'pushtoken', 'fcmtoken',
  'authorization', 'cookie', 'setcookie', 'otp', 'verificationcode', 'resetcode', 'secret', 'apikey',
  'psign', 'cvv', 'cvc', 'cardnumber', 'pan', 'privatekey',
]);
const MASK = '[redacted]';
const MAX_DEPTH = 6;
const MAX_STRING = 2000;

function isSecretKey(key) {
  return SECRET_KEYS.has(String(key).toLowerCase().replace(/[-_]/g, ''));
}

function redact(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…[truncated]` : value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack, ...(value.code && { code: value.code }) };
  if (Buffer.isBuffer(value)) return `[buffer ${value.length} bytes]`;
  if (typeof value.toHexString === 'function') return value.toHexString(); // Mongo ObjectId
  if (seen.has(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[too deep]';
  seen.add(value);

  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redact(item, depth + 1, seen));

  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isSecretKey(key) ? MASK : redact(inner, depth + 1, seen);
  }
  return out;
}

// Mask "?token=..." style secrets inside URLs.
function redactUrl(url) {
  if (typeof url !== 'string' || !url.includes('?')) return url;
  const [base, query] = url.split('?', 2);
  const params = query.split('&').map((pair) => {
    const [key] = pair.split('=', 1);
    return isSecretKey(decodeURIComponentSafe(key)) ? `${key}=${MASK}` : pair;
  });
  return `${base}?${params.join('&')}`;
}

function decodeURIComponentSafe(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

// Adds the request id (and user id, once known) of the current request, then masks
// secrets in everything except the fixed fields.
const enrich = winston.format((info) => {
  const context = getContext();
  if (context) {
    if (info.requestId === undefined) info.requestId = context.requestId;
    if (info.userId === undefined && context.userId) info.userId = context.userId;
  }
  for (const key of Object.keys(info)) {
    if (key === 'level' || key === 'message' || key === 'timestamp') continue;
    info[key] = isSecretKey(key) ? MASK : redact(info[key]);
  }
  if (typeof info.message === 'object' && info.message !== null) {
    // logger.error({ message, url, ... }) — flatten the object into the line.
    const { message, ...rest } = redact(info.message);
    Object.assign(info, rest);
    info.message = message === undefined ? '' : String(message);
  }
  return info;
});

const only = (level) => winston.format((info) => (info.level === level ? info : false))();

const jsonFormat = winston.format.combine(
  winston.format.errors({ stack: true }),
  enrich(),
  winston.format.timestamp(),
  winston.format.json(),
);

const consoleFormat = winston.format.combine(
  winston.format.errors({ stack: true }),
  enrich(),
  winston.format.colorize(),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, stack, service, env, ...meta }) => {
    const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} ${level}: ${message}${extra}${stack ? `\n${stack}` : ''}`;
  }),
);

const defaultLevel = isProduction ? 'http' : 'debug';
const level = process.env.LOG_LEVEL || defaultLevel;

const transports = [];
if (isTest) {
  // Tests stay quiet unless LOG_LEVEL is set.
  transports.push(new winston.transports.Console({ format: consoleFormat, silent: !process.env.LOG_LEVEL }));
} else {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  transports.push(
    new winston.transports.File({ filename: path.join(LOG_DIR, 'app.log'), level: 'info', format: jsonFormat }),
    new winston.transports.File({ filename: path.join(LOG_DIR, 'error.log'), level: 'error', format: jsonFormat }),
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'access.log'),
      level: 'http',
      format: winston.format.combine(only('http'), jsonFormat),
    }),
  );
  // In production PM2 already writes stdout to its own files; only send problems
  // there so the same lines are not stored twice.
  transports.push(new winston.transports.Console({ format: consoleFormat, level: isProduction ? 'warn' : level }));
}

const logger = winston.createLogger({
  levels,
  level,
  defaultMeta: { service: 'setgo-backend', env: process.env.NODE_ENV || 'development' },
  transports,
  exitOnError: false,
});

// Named loggers for a module: logger.child({ module: 'payments' }).
logger.redact = redact;
logger.redactUrl = redactUrl;
logger.jsonFormat = jsonFormat;

module.exports = logger;
