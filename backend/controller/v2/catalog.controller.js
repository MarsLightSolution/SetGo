// /api/v2/catalog handlers: public reads. New code; the original controllers are unchanged.
const mongoose = require("mongoose");
const Shop = require("../../models/Shop");
const Product = require("../../models/product.model");
const logger = require("../../utils/logger");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LANGS = ["en", "az", "ru"];

// GET /api/v2/catalog/category/:category?limit=
// Same response as /api/products/category/:category, but:
// - the category text is matched as plain text (the old route built a regex from the URL,
//   so a crafted category could stall the server);
// - it matches category.en / .az / .ru (categories are stored per language; the old route
//   compared against the whole object and never matched).
exports.getProductsByCategory = async (req, res) => {
  try {
    const category = String(req.params.category || "").trim();
    if (!category || category.length > 100) {
      return res.status(400).json({ statusCode: 400, success: false, data: null, message: "Category is required" });
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const exact = new RegExp(`^${escapeRegex(category)}$`, "i");

    const products = await Product.find({
      $or: LANGS.map((l) => ({ [`category.${l}`]: exact })),
      isSell: false,
      quantity: { $gt: 0 },
    })
      .populate({ path: "shop", select: "shopName slug logo isVerified" })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.status(200).json({ statusCode: 200, success: true, data: products, message: "Fetched products by category" });
  } catch (err) {
    logger.error("[v2 catalog] getProductsByCategory", { message: err.message });
    return res.status(500).json({ statusCode: 500, success: false, data: null, message: "Failed to fetch products" });
  }
};

// GET /api/v2/catalog/products — the home feed. Same query parameters and response as
// /api/products/getProducts, except:
// - category is matched in any language (en/az/ru). The old route compared it with the
//   `lang` version only, so a client had to send exactly the stored translation (a machine
//   translation made when the ad was posted, which often differs from the names the apps
//   show), or the category filter returned nothing;
// - search looks in the title and description in every language, so an ad posted in one
//   language is found from an app set to another;
// - `lang` only picks the language of the texts in the response;
// - numbers are checked (limit capped at 50).
exports.getFeed = async (req, res) => {
  try {
    const q = req.query || {};
    const str = (v) => (typeof v === "string" ? v.trim() : "");
    const num = (v, fallback) => {
      const n = Number(v);
      return v !== undefined && v !== "" && Number.isFinite(n) ? n : fallback;
    };
    const lang = LANGS.includes(str(q.lang).slice(0, 2)) ? str(q.lang).slice(0, 2) : "en";
    const anyLang = (field, regex) => LANGS.map((l) => ({ [`${field}.${l}`]: regex }));

    const match = {
      isSell: false,
      quantity: { $gt: 0 },
      price: { $gte: num(q.minPrice, 0), $lte: num(q.maxPrice, 1000000) },
    };
    const and = [];

    const category = str(q.category);
    if (category && category !== "All Products" && category.length <= 100) {
      and.push({ $or: anyLang("category", new RegExp(`^${escapeRegex(category)}$`, "i")) });
    }
    const search = str(q.search).slice(0, 100);
    if (search) {
      const re = new RegExp(escapeRegex(search), "i");
      and.push({ $or: [...anyLang("title", re), ...anyLang("description", re)] });
    }
    if (and.length) match.$and = and;

    if (str(q.condition)) match.condition = str(q.condition);

    // The caller's own ads are left out of their feed.
    const userId = str(q.userId);
    if (userId && mongoose.Types.ObjectId.isValid(userId)) match.owner = { $ne: new mongoose.Types.ObjectId(userId) };

    const shopId = str(q.shopId);
    if (shopId && mongoose.Types.ObjectId.isValid(shopId)) match.shop = new mongoose.Types.ObjectId(shopId);
    if (["individual", "shop"].includes(str(q.listingType))) match.listingType = str(q.listingType);

    const lat = num(q.latitude, NaN);
    const lng = num(q.longitude, NaN);
    const radiusKm = num(q.radiusInKm, NaN);
    if (Number.isFinite(lat) && Number.isFinite(lng) && radiusKm > 0) {
      match["location.coordinates"] = { $geoWithin: { $centerSphere: [[lng, lat], (radiusKm * 1000) / 6378137] } };
    } else if (str(q.city)) {
      match["location.city"] = new RegExp(`^${escapeRegex(str(q.city))}$`, "i");
    }
    if (str(q.postalCode)) match.postalCode = new RegExp(`^${escapeRegex(str(q.postalCode))}$`, "i");

    const text = (field) => ({ $ifNull: [`$${field}.${lang}`, `$${field}.en`] });
    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: "shops", localField: "shop", foreignField: "_id", as: "shopDetails",
          pipeline: [{ $project: { shopName: 1, slug: 1, logo: 1, isVerified: 1 } }],
        },
      },
      { $unwind: { path: "$shopDetails", preserveNullAndEmptyArrays: true } },
      { $sort: { createdAt: -1 } },
      {
        $project: {
          _id: 1, title: text("title"), category: text("category"), description: text("description"), name: text("name"),
          price: 1, condition: 1, pictures: 1, location: 1, termsAccepted: 1, owner: 1, isBuy: 1, isSell: 1,
          quantity: 1, createdAt: 1, updatedAt: 1, shop: 1, listingType: 1, shopDetails: 1,
        },
      },
    ];

    const result = await Product.aggregatePaginate(Product.aggregate(pipeline), {
      page: Math.max(Math.floor(num(q.page, 1)), 1),
      limit: Math.min(Math.max(Math.floor(num(q.limit, 10)), 1), 50),
      customLabels: {
        docs: "products", totalDocs: "totalProducts", page: "currentPage", totalPages: "totalPages",
        hasPrevPage: "hasPrevPage", hasNextPage: "hasNextPage", prevPage: "prevPage", nextPage: "nextPage",
      },
    });

    return res.status(200).json({ statusCode: 200, success: true, data: result, message: "Filtered products with pagination." });
  } catch (err) {
    logger.error("[v2 catalog] getFeed", { message: err.message });
    return res.status(500).json({ statusCode: 500, success: false, data: null, message: "Failed to fetch products" });
  }
};

// GET /api/v2/catalog/shops/:idOrSlug
// Same response as /api/shops/:id, but the owner is shown by name only: the old route also
// sent the owner's personal email and phone number to anyone. The shop's own contact
// details (contactEmail / contactPhone) are still included.
exports.getShop = async (req, res) => {
  try {
    const id = String(req.params.id || "");
    const isObjectId = mongoose.Types.ObjectId.isValid(id) && /^[a-fA-F0-9]{24}$/.test(id);
    const query = isObjectId ? { _id: id } : { slug: id.toLowerCase() };

    const shop = await Shop.findOne({ ...query, status: { $ne: "closed" } })
      .populate("owner", "username profileName")
      .lean();
    if (!shop) return res.status(404).json({ success: false, message: "Shop not found." });

    Shop.findByIdAndUpdate(shop._id, { $inc: { totalViews: 1 } }).exec().catch(() => {});

    const products = await Product.find({ shop: shop._id, isSell: false })
      .sort({ createdAt: -1 })
      .limit(12)
      .select("title price pictures condition createdAt")
      .lean();

    return res.status(200).json({ success: true, data: { ...shop, products } });
  } catch (err) {
    logger.error("[v2 catalog] getShop", { message: err.message });
    return res.status(500).json({ success: false, message: "Failed to fetch shop." });
  }
};
