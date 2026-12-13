const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const verifyToken = require('../middlewares/auth.middlewares');
// Admin-only guard (after verifyToken, which sets req.user).
const adminOnly = (req, res, next) =>
  req.user?.role === 'admin' ? next() : res.status(403).json({ success: false, message: 'Admin access required' });
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { reportError, getErrors, resolveError } = require('../controller/errorLogController');

const ERROR_LOG_PATH = path.join(__dirname, '../logs/error.log');
// The file can be tens of MB; only its end is needed.
const TAIL_BYTES = 2 * 1024 * 1024;

function readTail(file, bytes) {
  const size = fs.statSync(file).size;
  const start = Math.max(0, size - bytes);
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(size - start);
    fs.readSync(fd, buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf-8').split('\n').filter(Boolean);
    if (start > 0) lines.shift(); // first line is cut in half
    return lines;
  } finally {
    fs.closeSync(fd);
  }
}

// Lines are JSON (utils/logger.js); older lines are "YYYY-MM-DD HH:mm:ss [LEVEL]: message".
function parseLine(line) {
  if (line.startsWith('{')) {
    try {
      const { timestamp, level, message, ...details } = JSON.parse(line);
      return { timestamp, level, message, details };
    } catch { /* fall through */ }
  }
  const match = line.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[(\w+)\]: (.+)$/);
  if (!match) return { raw: line };
  return { timestamp: match[1], level: match[2].toLowerCase(), message: match[3] };
}

// GET /api/logs/error
// Query params: lines (default 100), since (ISO date string)
// SECURITY: server/client error logs can contain user data — admins only (any login used to do).
router.get('/error', verifyToken, adminOnly, asyncHandler(async (req, res) => {
  if (!fs.existsSync(ERROR_LOG_PATH)) {
    return res.status(200).json(new ApiResponse(200, { entries: [] }, 'No error log found'));
  }

  const maxLines = Math.min(parseInt(req.query.lines) || 100, 1000);
  const since = req.query.since ? new Date(req.query.since) : null;

  const entries = readTail(ERROR_LOG_PATH, TAIL_BYTES)
    .slice(-maxLines)
    .map(parseLine)
    .filter((entry) => {
      if (!since || !entry.timestamp) return true;
      return new Date(entry.timestamp) >= since;
    });

  res.status(200).json(new ApiResponse(200, { total: entries.length, entries }, 'Error logs fetched'));
}));

// POST /api/logs/error — receive client-side error reports from mobile app (no auth)
// Public (errors happen before login) but rate limited so it can't be used to flood the DB.
const rateLimit = require('express-rate-limit');
const reportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
router.post('/error', reportLimiter, reportError);

// GET /api/logs/error/db — fetch MongoDB error logs (auth required)
router.get('/error/db', verifyToken, adminOnly, getErrors);

// PATCH /api/logs/error/:id/resolve — mark error resolved (auth required)
router.patch('/error/:id/resolve', verifyToken, adminOnly, resolveError);

module.exports = router;
