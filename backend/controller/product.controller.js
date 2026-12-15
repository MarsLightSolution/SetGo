// controllers/product.controller.js
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const Product = require("../models/product.model");
const User = require("../models/user");
const Shop = require("../models/Shop"); // ✅ NEW: Import Shop model
const mongoose = require("mongoose");
const logger = require("../utils/logger");
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const {
  validateProductInput,
  uploadedPictures,
  checkPictures,
  removeUploadedFiles,
  lookupPostalCode,
  DEFAULT_COORDINATES,
} = require("../utils/productValidation");
require("dotenv").config();

// SECURITY: who may change a product — its owner, or an admin.
const isAdmin = (req) => req.user?.role === "admin";
const assertCanModify = (product, req) => {
  if (isAdmin(req)) return;
  if (!product.owner || String(product.owner) !== String(req.user?._id)) {
    throw new ApiError(403, "You can only change your own ads.");
  }
};
// A shop the given user owns (admins may use any shop); throws otherwise.
const assertOwnShop = async (shopId, ownerId, req) => {
  if (!mongoose.Types.ObjectId.isValid(String(shopId))) throw new ApiError(400, "Invalid shop ID.");
  const shopDoc = await Shop.findById(shopId);
  if (!shopDoc) throw new ApiError(400, "Shop not found.");
  if (!isAdmin(req) && String(shopDoc.owner) !== String(ownerId)) {
    throw new ApiError(403, "You can only list products in your own shop.");
  }
  return shopDoc;
};
const escapeRegexText = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Reply 400 with every field problem at once; uploaded files are removed by the caller.
const rejectInvalid = (errors) => {
  const fields = Object.keys(errors);
  throw new ApiError(400, errors[fields[0]], errors);
};

// Removes the files multer saved when the request fails, so rejected posts leave
// nothing behind in uploads/.
const withUploadCleanup = (handler) => asyncHandler(async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    removeUploadedFiles(req);
    throw error;
  }
});

// Text sent as "Lamp" or { en: "Lamp" } -> "Lamp".
const plainText = (value) => (typeof value === "string" ? value.trim() : String(value?.en || Object.values(value || {})[0] || "").trim());

const addProduct = withUploadCleanup(async (req, res) => {
  const { user, shop, listingType, showFullAddress, subscribe, isBuy, isSell, offerType } = req.body;

  logger.info("[AddProduct] Request received", { fields: Object.keys(req.body || {}), files: uploadedPictures(req).length });

  // 1. Check everything before any paid Google call.
  const { errors, value } = validateProductInput(req.body);
  const picturesRaw = uploadedPictures(req);
  checkPictures(errors, picturesRaw, { required: true });
  if (Object.keys(errors).length) {
    logger.warn("[AddProduct] Rejected", { errors });
    rejectInvalid(errors);
  }

  // SECURITY: the owner is the logged-in user, never a "user" id from the body.
  const ownerId = req.user._id;
  if (user && String(user) !== String(ownerId)) {
    logger.warn(`[AddProduct] Ignoring body user id that differs from the token`, { bodyUser: user, ownerId });
  }

  // Shop listing: the shop must belong to the poster.
  let validShopId = null;
  if (shop && listingType === "shop") {
    await assertOwnShop(shop, ownerId, req);
    validShopId = shop;
  }

  // 2. Postal code: format is already checked. Google is only used to place the ad
  // on the map when the browser sent no location; an unknown code is accepted.
  let coordinates = value.coordinates;
  if (!coordinates) {
    const postal = await lookupPostalCode(value.postalCode);
    coordinates = postal.coordinates || DEFAULT_COORDINATES;
  }

  const pictures = picturesRaw.map((f) => f.path.replace(/\\/g, "/"));

  // 3. Translate the text fields into all languages (in parallel).
  const targetLanguages = ["en", "az", "ru"];
  const sourceLanguage = value.inputLanguage;

  const translateText = async (text, targetLang) => {
    if (targetLang === sourceLanguage) {
      return text;
    }
    try {
      const response = await axios.post(
        "https://translation.googleapis.com/language/translate/v2",
        { q: text, target: targetLang, format: "text", source: sourceLanguage },
        { params: { key: process.env.GOOGLE_MAPS_API_KEY }, headers: { "Content-Type": "application/json" }, timeout: 10000 }
      );
      return response.data.data.translations[0].translatedText;
    } catch (error) {
      logger.warn(
        `[Translation] Failed to translate from ${sourceLanguage} to ${targetLang}. Using the original text.`,
        { error: error.message }
      );
      return text;
    }
  };
  const translateAll = async (text) => {
    const translated = await Promise.all(targetLanguages.map((lang) => translateText(text, lang)));
    return Object.fromEntries(targetLanguages.map((lang, i) => [lang, translated[i]]));
  };

  const [productTitle, productCategory, productDescription] = await Promise.all([
    translateAll(plainText(req.body.title)),
    translateAll(plainText(req.body.category)),
    translateAll(plainText(req.body.description)),
  ]);
  // A person's name is not translated.
  const sellerName = plainText(req.body.name || "") || req.user.username || "Seller";
  const productName = { en: sellerName, az: sellerName, ru: sellerName };

  const quantity = value.quantity;
  const product = await Product.create({
    title: productTitle,
    category: productCategory,
    price: value.price,
    description: productDescription,
    condition: value.condition,
    pictures,
    location: {
      type: "Point",
      coordinates: [coordinates.longitude, coordinates.latitude],
    },
    postalCode: value.postalCode,
    street: value.street || "",
    name: productName,
    termsAccepted: true,
    offerType,
    showFullAddress: showFullAddress === "true" || showFullAddress === true,
    subscribe: subscribe === "true" || subscribe === true,
    isBuy: isBuy === "true" || isBuy === true,
    isSell: isSell === "true" || isSell === true,
    quantity,
    owner: ownerId,
    shop: validShopId,
    listingType: validShopId ? "shop" : "individual",
  });
  logger.info("[AddProduct] Created", { productId: product._id, pictures: pictures.length, shopId: validShopId });

  if (validShopId) {
    await Shop.findByIdAndUpdate(validShopId, {
      $inc: { totalProducts: 1 }
    });
    logger.info(`[AddProduct] Updated shop totalProducts`, { shopId: validShopId });
  }

  const pushObject = {};

  if (product.isBuy) {
    pushObject.buy = {
      productId: product._id,
      purchasedAt: new Date(),
      quantity,
      price: value.price,
    };
  }

  if (product.isSell) {
    pushObject.sell = {
      productId: product._id,
      listedAt: new Date(),
      quantity,
      price: value.price,
      isSold: false,
    };
  }

  if (Object.keys(pushObject).length) {
    await User.findByIdAndUpdate(ownerId, { $push: pushObject }, { new: true });
  }

  res
    .status(201)
    .json(new ApiResponse(201, product, "Product added successfully."));
});

const getProducts = asyncHandler(async (req, res) => {
  const {
    category,
    page = 1,
    limit = 10,
    userId,
    minPrice = 0,
    maxPrice = 1000000,
    lang = "en",
    condition,
    city,
    latitude,
    longitude,
    radiusInKm,
    search,
    postalCode,
    shopId,         // ✅ NEW: Filter by shop
    listingType,    // ✅ NEW: Filter by listing type ("individual" or "shop")
  } = req.query;

  const validLangs = ["en", "az", "ru"];
  const selectedLang = validLangs.includes(lang) ? lang : "en";

  // ✅ Escape regex helper
  const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  logger.info("[GetProducts] Query Params", {
    category,
    page,
    limit,
    userId,
    minPrice,
    maxPrice,
    lang: selectedLang,
    condition,
    city,
    latitude,
    longitude,
    radiusInKm,
    search,
    postalCode,
    shopId,
    listingType,
  });

  const pipeline = [];

  // ✅ Category filter
  if (category?.trim() && category !== "All Products") {
    pipeline.push({
      $match: {
        [`category.${selectedLang}`]: new RegExp(`^${escapeRegexText(category.trim())}$`, "i"),
      },
    });
  }

  // ✅ Search filter on title & description
  if (search) {
    const safeSearch = escapeRegex(search);
    pipeline.push({
      $match: {
        $or: [
          { [`title.${selectedLang}`]: { $regex: safeSearch, $options: "i" } },
          { [`description.${selectedLang}`]: { $regex: safeSearch, $options: "i" } },
        ],
      },
    });
  }

  // ✅ General filter stage
  const matchStage = {
    isSell: false,
    quantity: { $gt: 0 }, // ✅ NEW: Only show products with quantity > 0
    price: {
      $gte: Number(minPrice),
      $lte: Number(maxPrice),
    },
  };

  if (condition) matchStage.condition = condition;

  // ✅ Exclude user's own products
  if (userId) {
    if (mongoose.Types.ObjectId.isValid(userId)) {
      matchStage.owner = { $ne: new mongoose.Types.ObjectId(userId) };
    } else {
      matchStage.owner = { $ne: userId.toString() };
    }
  }

  // ✅ NEW: Filter by shop
  if (shopId && mongoose.Types.ObjectId.isValid(shopId)) {
    matchStage.shop = new mongoose.Types.ObjectId(shopId);
  }

  // ✅ NEW: Filter by listing type
  if (listingType && ["individual", "shop"].includes(listingType)) {
    matchStage.listingType = listingType;
  }

  // ✅ Geolocation or city filtering
  if (latitude && longitude && radiusInKm) {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    const radiusMeters = parseFloat(radiusInKm) * 1000;

    matchStage["location.coordinates"] = {
      $geoWithin: {
        $centerSphere: [[lng, lat], radiusMeters / 6378137],
      },
    };
  } else if (city) {
    matchStage["location.city"] = new RegExp(`^${escapeRegex(city.trim())}$`, "i");
  }

  // ✅ Postal code filter
  if (postalCode?.trim()) {
    matchStage["postalCode"] = new RegExp(`^${escapeRegex(postalCode.trim())}$`, "i");
  }

  pipeline.push({ $match: matchStage });

  // ✅ NEW: Lookup shop details
  pipeline.push({
    $lookup: {
      from: "shops",
      localField: "shop",
      foreignField: "_id",
      as: "shopDetails",
      pipeline: [
        { $project: { shopName: 1, slug: 1, logo: 1, isVerified: 1 } }
      ]
    }
  });

  pipeline.push({
    $unwind: {
      path: "$shopDetails",
      preserveNullAndEmptyArrays: true
    }
  });

  // ✅ Sort by latest creation date
  pipeline.push({ $sort: { createdAt: -1 } });

  // ✅ Projection
  pipeline.push({
    $project: {
      _id: 1,
      title: { $ifNull: [`$title.${selectedLang}`, "$title.en"] },
      category: { $ifNull: [`$category.${selectedLang}`, "$category.en"] },
      description: { $ifNull: [`$description.${selectedLang}`, "$description.en"] },
      name: { $ifNull: [`$name.${selectedLang}`, "$name.en"] },
      price: 1,
      condition: 1,
      pictures: 1,
      location: 1,
      termsAccepted: 1,
      owner: 1,
      isBuy: 1,
      isSell: 1,
      quantity: 1,          // ✅ NEW: Include quantity
      createdAt: 1,
      updatedAt: 1,
      shop: 1,              // ✅ NEW
      listingType: 1,       // ✅ NEW
      shopDetails: 1,       // ✅ NEW: Include shop info
    },
  });

  // Pagination options
  const options = {
    page: Number(page) > 0 ? Number(page) : 1,
    limit: Number(limit) > 0 ? Number(limit) : 10,
    customLabels: {
      docs: "products",
      totalDocs: "totalProducts",
      page: "currentPage",
      totalPages: "totalPages",
      hasPrevPage: "hasPrevPage",
      hasNextPage: "hasNextPage",
      prevPage: "prevPage",
      nextPage: "nextPage",
    },
  };

  // Execute aggregation pipeline with pagination
  const result = await Product.aggregatePaginate(Product.aggregate(pipeline), options);

  logger.info("[GetProducts] Products fetched", {
    total: result.totalProducts,
    currentPage: result.currentPage,
    totalPages: result.totalPages,
  });

  // Respond with paginated results
  res
    .status(200)
    .json(new ApiResponse(200, result, "Filtered products with pagination."));
});



const getProductById = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, "Invalid product ID");
  }

  // ✅ NEW: Populate shop details
  const product = await Product.findById(id)
    .populate({
      path: "shop",
      select: "shopName slug logo isVerified category"
    });

  if (!product) {
    throw new ApiError(404, "Product not found");
  }

  res.status(200).json(new ApiResponse(200, product, "Fetched product by ID"));
});

const markProductAsSold = asyncHandler(async (req, res) => {
  const { productId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    logger.warn(`[MarkProductAsSold] Invalid product ID`, { productId });
    throw new ApiError(400, "Invalid product ID");
  }

  const product = await Product.findById(productId);

  if (!product) {
    logger.warn(`[MarkProductAsSold] Product not found`, { productId });
    throw new ApiError(404, "Product not found");
  }
  assertCanModify(product, req);

  // Toggle the status
  product.isSell = !product.isSell;
  await product.save();

  // ✅ NEW: Update shop totalProducts if product belongs to a shop
  if (product.shop) {
    // If marked as sold (isSell = true), decrement count
    // If marked as available (isSell = false), increment count
    const increment = product.isSell ? -1 : 1;
    await Shop.findByIdAndUpdate(product.shop, {
      $inc: { totalProducts: increment }
    });
    logger.info(`[MarkProductAsSold] Updated shop totalProducts by ${increment}`, { shopId: product.shop });
  }

  logger.info(`[MarkProductAsSold] Product toggled to ${product.isSell ? "sold" : "available"}`, { productId });

  res.status(200).json(
    new ApiResponse(
      200,
      product,
      `Product marked as ${product.isSell ? "sold" : "available"}.`
    )
  );
});

const getProductsByCategory = asyncHandler(async (req, res) => {
  const { category } = req.params;

  if (!category) {
    throw new ApiError(400, "Category is required");
  }

  logger.info(`[getProductsByCategory] Fetching for category: ${category}`);

  // ✅ NEW: Populate shop details
  const products = await Product.find({
    category: new RegExp(`^${escapeRegexText(category.trim())}$`, "i"),
    isSell: false,
    quantity: { $gt: 0 }, // ✅ NEW: Only show products with quantity > 0
  })
    .populate({
      path: "shop",
      select: "shopName slug logo isVerified"
    })
    .sort({ createdAt: -1 });

  res
    .status(200)
    .json(new ApiResponse(200, products, "Fetched products by category"));
});

const getProductsByUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new ApiError(400, "Invalid user ID");
  }

  // ✅ NEW: Populate shop details
  const userProducts = await Product.find({ owner: userId })
    .populate({
      path: "shop",
      select: "shopName slug logo isVerified"
    })
    .sort({ createdAt: -1 });

  res
    .status(200)
    .json(
      new ApiResponse(200, userProducts, "Fetched user's ads successfully.")
    );
});

const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, "Invalid product ID");
  }

  const product = await Product.findById(id);
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  assertCanModify(product, req);

  // ✅ NEW: Update shop totalProducts if product belongs to a shop (and not already sold)
  if (product.shop && !product.isSell) {
    await Shop.findByIdAndUpdate(product.shop, {
      $inc: { totalProducts: -1 }
    });
    logger.info(`[DeleteProduct] Decremented shop totalProducts`, { shopId: product.shop });
  }

  // Delete associated images from filesystem
  if (product.pictures && product.pictures.length > 0) {
    product.pictures.forEach((imgPath) => {
      const fullPath = path.join(__dirname, "..", imgPath);
      fs.unlink(fullPath, (err) => {
        if (err) logger.warn('Failed to delete image', { path: fullPath, error: err.message });
      });
    });
  }

  await Product.findByIdAndDelete(id);

  res
    .status(200)
    .json(new ApiResponse(200, null, "Product deleted successfully."));
});

const updateProduct = withUploadCleanup(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, "Invalid product ID");
  }

  let product = await Product.findById(id);
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  assertCanModify(product, req);

  const {
    title,
    category,
    description,
    name,
    isBuy,
    isSell,
    shop,           // ✅ NEW: Allow updating shop
  } = req.body;

  // Only the fields that were sent are checked.
  const { errors, value } = validateProductInput(req.body, { partial: true });
  const picturesRaw = uploadedPictures(req);
  checkPictures(errors, picturesRaw, { required: false });
  if (Object.keys(errors).length) {
    logger.warn("[UpdateProduct] Rejected", { productId: id, errors });
    rejectInvalid(errors);
  }

  // ✅ Multilingual fields (merge or update en)
  const updateMultilingual = (field, input) => {
    if (input !== undefined && input !== "") {
      if (typeof input === "string") {
        product[field].en = input.trim();
      } else if (typeof input === "object") {
        const allowed = {};
        for (const lang of ["en", "az", "ru"]) {
          if (typeof input[lang] === "string") allowed[lang] = input[lang].trim();
        }
        product[field] = { ...product[field].toObject?.() || product[field], ...allowed };
      }
    }
  };

  updateMultilingual("title", title);
  updateMultilingual("category", category);
  updateMultilingual("description", description);
  updateMultilingual("name", name);

  // ✅ Scalars (already parsed and checked)
  if (value.price !== undefined) product.price = value.price;
  if (value.condition !== undefined) product.condition = value.condition;
  if (value.quantity !== undefined) product.quantity = value.quantity;

  // ✅ Pictures: replace the set; old files are removed only after the save succeeds.
  let oldPictures = [];
  if (picturesRaw.length > 0) {
    oldPictures = product.pictures || [];
    product.pictures = picturesRaw.map((file) =>
      file.path.replace(/\\/g, "/")
    );
  }

  // ✅ Location
  if (value.coordinates) {
    product.location = {
      type: "Point",
      coordinates: [value.coordinates.longitude, value.coordinates.latitude],
    };
  }
  if (value.postalCode !== undefined) product.postalCode = value.postalCode;
  if (value.street !== undefined) product.street = value.street;

  // ✅ Flags (convert to boolean properly)
  if (isBuy !== undefined) {
    product.isBuy = isBuy === "true" || isBuy === true;
  }
  if (isSell !== undefined) {
    product.isSell = isSell === "true" || isSell === true;
  }

  // ✅ NEW: Handle shop change
  if (shop !== undefined) {
    const oldShopId = product.shop ? product.shop.toString() : null;
    const newShopId = shop || null;
    if (newShopId && newShopId !== oldShopId) await assertOwnShop(newShopId, product.owner, req);

    // If shop changed and product is not sold, update product counts
    if (oldShopId !== newShopId && !product.isSell) {
      // Decrement old shop's count
      if (oldShopId) {
        await Shop.findByIdAndUpdate(oldShopId, { $inc: { totalProducts: -1 } });
        logger.info(`[UpdateProduct] Decremented old shop totalProducts`, { shopId: oldShopId });
      }
      // Increment new shop's count
      if (newShopId) {
        await Shop.findByIdAndUpdate(newShopId, { $inc: { totalProducts: 1 } });
        logger.info(`[UpdateProduct] Incremented new shop totalProducts`, { shopId: newShopId });
      }
    }

    product.shop = newShopId;
    product.listingType = newShopId ? "shop" : "individual";
  }

  // ✅ Save
  try {
    product = await product.save();
  } catch (err) {
    if (err.name !== "ValidationError") throw err;
    const fieldErrors = Object.fromEntries(Object.entries(err.errors || {}).map(([field, e]) => [field.split(".")[0], e.message]));
    logger.warn("[UpdateProduct] Save rejected", { productId: id, errors: fieldErrors });
    rejectInvalid(Object.keys(fieldErrors).length ? fieldErrors : { product: "Failed to update product." });
  }

  for (const imgPath of oldPictures) {
    const fullPath = path.join(__dirname, "..", imgPath);
    fs.unlink(fullPath, (err) => {
      if (err) logger.warn("Failed to delete old image", { path: fullPath, error: err.message });
    });
  }

  res
    .status(200)
    .json(new ApiResponse(200, product, "Product updated successfully."));
});

const getNearbyProducts = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    minPrice,
    maxPrice,
    condition,
    city,
    search,
    category,
    latitude,
    longitude,
    radiusInKm,
  } = req.query;

  const pipeline = [];


  if (latitude && longitude) {
    const radiusInMeters = (radiusInKm || 10) * 1000; // Default 10km

    pipeline.push({
      $geoNear: {
        near: {
          type: "Point",
          coordinates: [parseFloat(longitude), parseFloat(latitude)],
        },
        distanceField: "distance", // Adds a 'distance' field to each doc
        maxDistance: radiusInMeters,
        spherical: true,
        distanceMultiplier: 0.001, // Optional: convert distance to km
      },
    });
  }

  // 2. Build the $match stage for all other filters
  const matchStage = {};

  if (minPrice && maxPrice) {
    matchStage.price = { $gte: Number(minPrice), $lte: Number(maxPrice) };
  }
  if (condition) {
    matchStage.condition = condition;
  }
  if (city) {
    matchStage.city = city; // Note: if using geo-search, city might be redundant
  }
  if (category) {
    matchStage["category.en"] = category; // Assuming you filter by English category name
  }
  if (search) {
    // Add your text search logic here, e.g., using a $text index
    matchStage.$text = { $search: search }; 
  }

  // 3. Add the $match stage to the pipeline if it has any filters
  if (Object.keys(matchStage).length > 0) {
    pipeline.push({ $match: matchStage });
  }

  // 4. Add a sort stage (e.g., sort by distance if location is used, otherwise by date)
  const sortStage = latitude && longitude ? { distance: 1 } : { createdAt: -1 };
  pipeline.push({ $sort: sortStage });

  // ✅ NEW: Lookup shop details
  pipeline.push({
    $lookup: {
      from: "shops",
      localField: "shop",
      foreignField: "_id",
      as: "shopDetails",
      pipeline: [
        { $project: { shopName: 1, slug: 1, logo: 1, isVerified: 1 } }
      ]
    }
  });

  pipeline.push({
    $unwind: {
      path: "$shopDetails",
      preserveNullAndEmptyArrays: true
    }
  });

  // 5. Execute aggregation with pagination
  const aggregate = Product.aggregate(pipeline);
  const options = {
    page: Number(page),
    limit: Number(limit),
    customLabels: {
      docs: "products",
      totalDocs: "totalProducts",
      page: "currentPage",
      totalPages: "totalPages",
    },
  };
  const result = await Product.aggregatePaginate(aggregate, options);

  res
    .status(200)
    .json(new ApiResponse(200, result, "Products fetched successfully."));
});

const getPriorityProducts = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    lang = "en",
    category,
    search,
    minPrice = 0,
    maxPrice = 1000000,
  } = req.query;

  const validLangs = ["en", "az", "ru"];
  const selectedLang = validLangs.includes(lang) ? lang : "en";

  const pipeline = [];

  // Category filter
  if (category?.trim() && category !== "All Products") {
    pipeline.push({
      $match: {
        [`category.${selectedLang}`]: new RegExp(`^${category.trim()}$`, "i"),
      },
    });
  }

  // Search filter
  if (search) {
    const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    pipeline.push({
      $match: {
        $or: [
          { [`title.${selectedLang}`]: { $regex: safeSearch, $options: "i" } },
          { [`description.${selectedLang}`]: { $regex: safeSearch, $options: "i" } },
        ],
      },
    });
  }

  // ✅ General filters (priority must be true)
  const matchStage = {
    price: { $gte: Number(minPrice), $lte: Number(maxPrice) },
    priority: true,
    quantity: { $gt: 0 }, // ✅ NEW: Only show products with quantity > 0
  };

  pipeline.push({ $match: matchStage });

  // ✅ NEW: Lookup shop details
  pipeline.push({
    $lookup: {
      from: "shops",
      localField: "shop",
      foreignField: "_id",
      as: "shopDetails",
      pipeline: [
        { $project: { shopName: 1, slug: 1, logo: 1, isVerified: 1 } }
      ]
    }
  });

  pipeline.push({
    $unwind: {
      path: "$shopDetails",
      preserveNullAndEmptyArrays: true
    }
  });

  // Sort
  pipeline.push({ $sort: { createdAt: -1 } });

  // Projection
  pipeline.push({
    $project: {
      _id: 1,
      title: { $ifNull: [`$title.${selectedLang}`, "$title.en"] },
      category: { $ifNull: [`$category.${selectedLang}`, "$category.en"] },
      description: { $ifNull: [`$description.${selectedLang}`, "$description.en"] },
      name: { $ifNull: [`$name.${selectedLang}`, "$name.en"] },
      price: 1,
      condition: 1,
      pictures: 1,
      location: 1,
      owner: 1,
      priority: 1,
      quantity: 1,          // ✅ NEW: Include quantity
      createdAt: 1,
      shop: 1,              // ✅ NEW
      listingType: 1,       // ✅ NEW
      shopDetails: 1,       // ✅ NEW
    },
  });

  const options = {
    page: Number(page),
    limit: Number(limit),
    customLabels: {
      docs: "products",
      totalDocs: "totalProducts",
      page: "currentPage",
      totalPages: "totalPages",
      hasPrevPage: "hasPrevPage",
      hasNextPage: "hasNextPage",
      prevPage: "prevPage",
      nextPage: "nextPage",
    },
  };

  const result = await Product.aggregatePaginate(Product.aggregate(pipeline), options);

  res.status(200).json(
    new ApiResponse(200, result, "Fetched only priority products.")
  );
});

const updateProductPriority = asyncHandler(async (req, res) => {
  const { productId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(String(productId || ""))) {
    throw new ApiError(400, "Invalid product ID");
  }

  const product = await Product.findById(productId);

  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  assertCanModify(product, req);

  // Toggle boolean
  product.priority = !product.priority;
  await product.save();

  const action = product.priority ? "boosted" : "unboosted";

  return res
    .status(200)
    .json(new ApiResponse(200, product, `Product ${action} successfully`));
});
// ✅ NEW: Get products by shop ID
const getProductsByShop = asyncHandler(async (req, res) => {
  const { shopId } = req.params;
  const {
    page = 1,
    limit = 12,
    lang = "en",
    category,
    condition,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = req.query;

  if (!mongoose.Types.ObjectId.isValid(shopId)) {
    throw new ApiError(400, "Invalid shop ID");
  }

  const validLangs = ["en", "az", "ru"];
  const selectedLang = validLangs.includes(lang) ? lang : "en";

  const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const matchStage = {
    shop: new mongoose.Types.ObjectId(shopId),
    isSell: false,
    quantity: { $gt: 0 }, // ✅ NEW: Only show products with quantity > 0
  };

  if (category) {
    matchStage[`category.${selectedLang}`] = new RegExp(`^${escapeRegex(category)}$`, "i");
  }
  if (condition) {
    matchStage.condition = condition;
  }

  const pipeline = [
    { $match: matchStage },
    { $sort: { [sortBy]: sortOrder === "desc" ? -1 : 1 } },
    {
      $project: {
        _id: 1,
        title: { $ifNull: [`$title.${selectedLang}`, "$title.en"] },
        category: { $ifNull: [`$category.${selectedLang}`, "$category.en"] },
        description: { $ifNull: [`$description.${selectedLang}`, "$description.en"] },
        price: 1,
        condition: 1,
        pictures: 1,
        quantity: 1, // ✅ NEW: Include quantity
        createdAt: 1,
      },
    },
  ];

  const aggregate = Product.aggregate(pipeline);
  const result = await Product.aggregatePaginate(aggregate, {
    page: Number(page),
    limit: Number(limit),
    customLabels: {
      docs: "products",
      totalDocs: "totalProducts",
      page: "currentPage",
      totalPages: "totalPages",
      hasPrevPage: "hasPrevPage",
      hasNextPage: "hasNextPage",
    },
  });

  res.status(200).json(
    new ApiResponse(200, result, "Fetched shop products successfully.")
  );
});

module.exports = {
  addProduct,
  getProducts,
  getProductById,
  getProductsByUser,
  deleteProduct,
  updateProduct,
  markProductAsSold,
  getProductsByCategory,
  getNearbyProducts,
  getPriorityProducts,
  updateProductPriority,
  getProductsByShop,  // ✅ NEW
};
