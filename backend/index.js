// index.js
const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const helmet = require("helmet");
const mongoSanitize = require("express-mongo-sanitize");

const mongoose = require("./config/mongoose");
const logger = require("./utils/logger");
const { requestContext } = require("./utils/requestContext");
const requestLogger = require("./utils/requestLogger");
const initSocket = require("./controller/Socketcontroller");
const uploadPictures = require("./middlewares/multer.middleware");
const { validateEnvVariables } = require("./utils/validateEnv");
// Rate limiters are applied at the route level (auth, payment, upload, product creation)
// instead of globally, to avoid blocking legitimate mobile users who make many API calls

// Load environment variables first
dotenv.config();

// SECURITY: Validate environment variables before starting server
try {
  validateEnvVariables();
} catch (error) {
  logger.error('Environment validation failed. Server cannot start.', { message: error.message });
  process.exit(1);
}

const app = express();

// nginx sits directly in front of Express as a single reverse-proxy hop and forwards
// X-Forwarded-For. Without this, express-rate-limit can't safely read client IPs from
// that header and throws ERR_ERL_UNEXPECTED_X_FORWARDED_FOR on every request that hits
// a rate limiter. `1` = trust exactly one hop (nginx), not the whole forwarded chain.
app.set('trust proxy', 1);

// ------------------- Logging -------------------
// Request id first, so every later log line of the request (CORS rejections included)
// carries it. One JSON line per request goes to logs/access.log.
app.use(requestContext);
app.use(requestLogger);

// ------------------- SECURITY MIDDLEWARE -------------------
// SECURITY: Helmet.js - Sets various HTTP headers for security
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  crossOriginEmbedderPolicy: false, // Needed for some third-party services
  crossOriginResourcePolicy: { policy: "cross-origin" }, // Allow frontend to load images/static assets
}));

// SECURITY: MongoDB injection prevention
app.use(mongoSanitize());

// Bank-facing payment routes (callback, browser return, mock bank) — before CORS, see the file.
app.use("/api/payments", require("./Routes/azericard.routes"));

// ------------------- CORS -------------------
// SECURITY: Use environment-based CORS configuration
const allowedOrigins = process.env.NODE_ENV === 'production'
  ? [
      process.env.FRONTEND_URL,
      "https://tiwari.shop",
      "https://www.tiwari.shop",
    ].filter(Boolean) // Remove undefined values
  : [
      "http://localhost:5173",
      "http://localhost:8080",  // For serve build testing
      "http://localhost:8081",
      "http://172.20.10.2:8081",
      "http://51.20.123.49",
      "http://10.113.84.234:8080",
      "http://10.175.186.234:8080",
      "http://10.137.164.234:8080",
      "http://192.168.29.86:8080",
      "http://192.168.1.3:8080",
      
    ];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      logger.warn(`CORS blocked request from origin: ${origin}`);
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  maxAge: 86400, // Cache preflight requests for 24 hours
};

app.use(cors(corsOptions));


// ------------------- Static Assets -------------------
app.use("/api/assets", express.static(path.join(__dirname, "assets")));
app.use("/uploads", express.static(path.resolve("uploads")));

// ------------------- Middleware -------------------
app.use(express.json({ limit: "50mb" }));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// ------------------- Routes -------------------
app.use("/", require("./Routes"));

// ------------------- GLOBAL ERROR HANDLER -------------------
// SECURITY: Centralized error handling
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Log error details for debugging
  logger.error('Unhandled request error', {
    error: err,
    url: logger.redactUrl(req.originalUrl),
    method: req.method,
    ip: req.ip,
  });

  // Rate limit error
  if (err.message && err.message.includes('Too many requests')) {
    return res.status(429).json({
      error: 'Too many requests',
      message: err.message,
    });
  }

  // CORS error
  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({
      error: 'CORS Error',
      message: 'Origin not allowed',
    });
  }

  // Validation errors
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Validation Error',
      message: err.message,
      details: err.errors,
    });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      error: 'Authentication Error',
      message: 'Invalid token',
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: 'Authentication Error',
      message: 'Token expired',
    });
  }

  // MongoDB duplicate key error
  if (err.code === 11000) {
    return res.status(409).json({
      error: 'Duplicate Entry',
      message: 'Resource already exists',
    });
  }

  // Default error response
  const statusCode = err.statusCode || err.status || 500;
  const message = process.env.NODE_ENV === 'production'
    ? 'Internal Server Error'
    : err.message;

  res.status(statusCode).json({
    error: 'Server Error',
    message: message,
    requestId: req.id,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ------------------- SOCKET.IO -------------------
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"], // ensure websocket works behind proxies
});

// Socket JWT handshake — verify access token before any event fires
const jwt = require("jsonwebtoken");
io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token) return next(new Error("Authentication required"));
  try {
    const clean = token.replace(/^Bearer\s+/i, "");
    const decoded = jwt.verify(clean, process.env.ACCESS_TOKEN_SECRET);
    socket.userId = decoded.id;
    next();
  } catch {
    next(new Error("Invalid or expired token"));
  }
});

// Init socket controller
initSocket(io);

// Log connections (userId available after handshake)
io.on("connection", (socket) => {
  logger.info('Socket connected', { socketId: socket.id, userId: socket.userId });
  socket.on("disconnect", () => {
    logger.info('Socket disconnected', { socketId: socket.id });
  });
});

// ------------------- Crash logging -------------------
// Record what killed the process before PM2 restarts it.
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason : { value: String(reason) } });
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception, exiting', { error: err });
  // Give the file transports a moment to flush, then let PM2 restart a clean process.
  setTimeout(() => process.exit(1), 500).unref();
});

// ------------------- Start Server -------------------
const port = process.env.PORT || 8080;
server.listen(port, (err) => {
  if (err) {
    logger.error('Error starting server', { message: err.message, stack: err.stack });
  } else {
    logger.info('Server running', { port });
    require('./services/cardPayments').startReconciliationLoop();
  }
});
