const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Ensure upload directories exist
const ensureDir = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

// ---------- Product Uploads (./uploads) ----------
// The saved extension comes from the checked type, never from the uploaded name, so
// a file called "x.html" can't be stored (and later served) as HTML.
const IMAGE_EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const productStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDir("./uploads");
    cb(null, "./uploads");
  },
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + (IMAGE_EXTENSIONS[file.mimetype] || ".img"));
  },
});

const uploadPictures = multer({
  storage: productStorage,
  limits: { files: 8, fileSize: 10 * 1024 * 1024 }, // 8 pictures, 10 MB each
  fileFilter: (req, file, cb) => {
    if (IMAGE_EXTENSIONS[file.mimetype]) {
      cb(null, true);
    } else {
      const error = new Error("Only .jpg, .jpeg, .png, and .webp images are allowed");
      error.statusCode = 400;
      cb(error, false);
    }
  },
});

// Runs a multer middleware and answers upload problems (too many / too large /
// wrong type) with 400 and a clear message, removing any files already saved.
const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: "Each picture must be 10 MB or smaller.",
  LIMIT_FILE_COUNT: "You can upload at most 8 pictures.",
  LIMIT_UNEXPECTED_FILE: "You can upload at most 8 pictures.",
};
const handleUpload = (middleware) => (req, res, next) => {
  middleware(req, res, (err) => {
    if (!err) return next();
    for (const file of Object.values(req.files || {}).flat()) {
      if (file?.path) fs.unlink(file.path, () => {});
    }
    if (err instanceof multer.MulterError || err.statusCode === 400) {
      const message = MULTER_MESSAGES[err.code] || err.message;
      return res.status(400).json({ success: false, message, errors: { pictures: message } });
    }
    return next(err);
  });
};

// ---------- Chat Uploads (./uploads/chat) ----------
const chatStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDir("./uploads/chat");
    cb(null, "./uploads/chat");
  },
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});

const uploadChatFiles = multer({
  storage: chatStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
});

// ---------- Shop Uploads (./uploads/shop) - NEW ----------
const shopStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDir("./uploads/shop");
    cb(null, "./uploads/shop");
  },
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});

const shopUpload = multer({
  storage: shopStorage,
  limits: { 
    fileSize: 5 * 1024 * 1024, // 5MB per file
  },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only .jpg, .jpeg, .png, and .webp images are allowed"), false);
    }
  },
});

// Shop images: logo and banner
const uploadShopImages = shopUpload.fields([
  { name: "logo", maxCount: 1 },
  { name: "banner", maxCount: 1 },
]);
// ---------- Concern Uploads (./uploads/concerns) - NEW ----------
const concernStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDir("./uploads/concerns");
    cb(null, "./uploads/concerns");
  },
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});

const uploadConcernImages = multer({
  storage: concernStorage,
  limits: { 
    fileSize: 2 * 1024 * 1024, // 2MB per file
  },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only .jpg, .jpeg, .png, and .webp images are allowed"), false);
    }
  },
});

// ---------- Ad Uploads (./uploads/ads) ----------
const adStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDir("./uploads/ads");
    cb(null, "./uploads/ads");
  },
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "ad-" + unique + path.extname(file.originalname));
  },
});

const uploadAdImage = multer({
  storage: adStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only .jpg, .jpeg, .png, and .webp images are allowed"), false);
    }
  },
}).single("image");

module.exports = {
  uploadPictures,     // for product routes
  handleUpload,
  uploadChatFiles,    // for chat routes
  uploadShopImages,
  uploadConcernImages,
  uploadAdImage,      // for ad routes
};
