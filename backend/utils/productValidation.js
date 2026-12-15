// Validation for posting and editing an ad (product).
//
// All problems are collected at once and returned per field, so the form can show
// every error next to its input instead of one toast at a time. Checks run before
// any paid Google call (postal lookup, translation) is made.

const fs = require("fs");
const axios = require("axios");
const logger = require("./logger");

const LIMITS = {
  titleMin: 3,
  titleMax: 200,
  descriptionMax: 4000,
  nameMax: 100,
  categoryMax: 100,
  streetMax: 200,
  priceMax: 1_000_000_000,
  quantityMax: 10_000,
  picturesMax: 8,
  pictureBytesMax: 10 * 1024 * 1024,
};

const CONDITIONS = ["New", "Like New", "Used", "Defective / Needs Repair"];
const LANGUAGES = ["en", "az", "ru"];

// Baku city centre, used when neither the browser nor Google gave a location.
const DEFAULT_COORDINATES = { latitude: 40.4093, longitude: 49.8671 };

const isTrue = (value) => value === true || value === "true";
const isBlank = (value) => value === undefined || value === null || String(value).trim() === "";

// "1000", "AZ1000", "az 1000", "AZ-1000" -> "1000"; anything else -> null.
function normalizePostalCode(value) {
  const code = String(value ?? "").trim().toUpperCase().replace(/^AZ[\s-]*/, "");
  return /^\d{4}$/.test(code) ? code : null;
}

// "12", "12.5", "12,50" -> number with at most 2 decimals; anything else -> null.
function parsePrice(value) {
  const text = String(value ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const price = Number(text);
  return price <= LIMITS.priceMax ? price : null;
}

function parseQuantity(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const quantity = Number(text);
  return quantity >= 1 && quantity <= LIMITS.quantityMax ? quantity : null;
}

function parseCoordinate(value, max) {
  if (isBlank(value)) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= max ? number : null;
}

// Text field that may arrive as a string ("Lamp") or per language ({ en: "Lamp" }).
function readText(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out = {};
    for (const lang of LANGUAGES) {
      if (typeof value[lang] === "string") out[lang] = value[lang].trim();
    }
    return Object.keys(out).length ? out : null;
  }
  return typeof value === "string" ? value.trim() : null;
}

function checkText(errors, field, value, { required, min = 1, max, label }) {
  if (value === undefined) {
    if (required) errors[field] = `${label} is required.`;
    return;
  }
  const text = readText(value);
  if (text === null) {
    errors[field] = `${label} is required.`;
    return;
  }
  const values = typeof text === "string" ? [text] : Object.values(text);
  if (values.some((v) => v.length < min)) {
    errors[field] = min > 1 ? `${label} must be at least ${min} characters.` : `${label} is required.`;
  } else if (values.some((v) => v.length > max)) {
    errors[field] = `${label} must be at most ${max} characters.`;
  }
}

/**
 * Validate the body of POST /add (partial = false) or PUT /product/:id (partial = true).
 * In partial mode only the fields that were sent are checked.
 * Returns { errors, value }: errors is { field: message } (empty when valid),
 * value holds the parsed values of the fields that were sent.
 */
function validateProductInput(body = {}, { partial = false } = {}) {
  const errors = {};
  const value = {};
  const sent = (field) => body[field] !== undefined && !(partial && body[field] === "");
  const required = !partial;

  checkText(errors, "title", sent("title") ? body.title : undefined, { required, min: LIMITS.titleMin, max: LIMITS.titleMax, label: "Title" });
  checkText(errors, "description", sent("description") ? body.description : undefined, { required, max: LIMITS.descriptionMax, label: "Description" });
  checkText(errors, "category", sent("category") ? body.category : undefined, { required, max: LIMITS.categoryMax, label: "Category" });
  if (sent("name")) checkText(errors, "name", body.name, { max: LIMITS.nameMax, label: "Name" });

  if (sent("price")) {
    const price = parsePrice(body.price);
    if (price === null) errors.price = "Price must be a number between 0 and 1,000,000,000 with at most 2 decimals.";
    else value.price = price;
  } else if (required) {
    errors.price = "Price is required.";
  }

  if (sent("condition")) {
    if (!CONDITIONS.includes(body.condition)) errors.condition = `Condition must be one of: ${CONDITIONS.join(", ")}.`;
    else value.condition = body.condition;
  } else if (required) {
    errors.condition = "Condition is required.";
  }

  if (sent("quantity")) {
    const quantity = parseQuantity(body.quantity);
    if (quantity === null) errors.quantity = `Quantity must be a whole number from 1 to ${LIMITS.quantityMax.toLocaleString("en-US")}.`;
    else value.quantity = quantity;
  } else if (required) {
    value.quantity = 1;
  }

  if (sent("postalCode")) {
    const postalCode = normalizePostalCode(body.postalCode);
    if (!postalCode) errors.postalCode = "Postal code must be 4 digits, for example 1000 or AZ1000.";
    else value.postalCode = postalCode;
  } else if (required) {
    errors.postalCode = "Postal code is required.";
  }

  const street = body.streetNo ?? body.street;
  if (street !== undefined) {
    if (typeof street !== "string" || street.trim().length > LIMITS.streetMax) {
      errors.street = `Street must be at most ${LIMITS.streetMax} characters.`;
    } else {
      value.street = street.trim();
    }
  }

  const latitude = parseCoordinate(body.latitude, 90);
  const longitude = parseCoordinate(body.longitude, 180);
  if (latitude === null || longitude === null) {
    errors.location = "Location coordinates are invalid.";
  } else if ((latitude === undefined) !== (longitude === undefined)) {
    errors.location = "Send both latitude and longitude, or neither.";
  } else if (latitude !== undefined) {
    value.coordinates = { latitude, longitude };
  }

  if (!partial && !isTrue(body.termsAccepted)) {
    errors.termsAccepted = "You must accept the terms and conditions.";
  }

  value.inputLanguage = LANGUAGES.includes(body.inputLanguage) ? body.inputLanguage : "en";
  return { errors, value };
}

// Files multer accepted for the "pictures" field.
function uploadedPictures(req) {
  const pictures = req.files?.pictures;
  if (Array.isArray(pictures)) return pictures;
  return pictures ? [pictures] : [];
}

// The browser decides a file's Content-Type, so check the first bytes as well.
function looksLikeImage(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    const isPng = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP";
    return isJpeg || isPng || isWebp;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function checkPictures(errors, files, { required }) {
  if (!files.length) {
    if (required) errors.pictures = "Add at least one picture.";
    return;
  }
  if (files.length > LIMITS.picturesMax) {
    errors.pictures = `You can upload at most ${LIMITS.picturesMax} pictures.`;
  } else if (files.some((file) => !looksLikeImage(file.path))) {
    errors.pictures = "Pictures must be JPG, PNG or WebP images.";
  }
}

function removeUploadedFiles(req) {
  const groups = req.files ? Object.values(req.files) : [];
  for (const file of groups.flat()) {
    if (file?.path) fs.unlink(file.path, () => {});
  }
}

/**
 * Ask Google what it knows about an Azerbaijan postal code.
 * Google's list is incomplete, so an unknown code is NOT an error: the code was
 * already checked for format. Returns { known, coordinates? }; never throws.
 */
async function lookupPostalCode(postalCode) {
  if (!process.env.GOOGLE_MAPS_API_KEY) return { known: false };
  try {
    const response = await axios.get("https://maps.googleapis.com/maps/api/geocode/json", {
      params: { address: postalCode, components: "country:AZ", region: "az", key: process.env.GOOGLE_MAPS_API_KEY },
      timeout: 5000,
    });
    // Google falls back to a country-level result for unknown codes, so require
    // an actual postal_code result inside Azerbaijan.
    const match = (response.data?.results || []).find(
      (r) =>
        r.types?.includes("postal_code") &&
        (r.address_components || []).some((c) => c.types?.includes("country") && c.short_name === "AZ")
    );
    if (!match) return { known: false };
    const loc = match.geometry?.location;
    return {
      known: true,
      ...(loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) && { coordinates: { latitude: loc.lat, longitude: loc.lng } }),
    };
  } catch (error) {
    logger.warn("[PostalCode] Google lookup failed; accepting the code", { postalCode, error: error.message });
    return { known: false };
  }
}

module.exports = {
  LIMITS,
  CONDITIONS,
  DEFAULT_COORDINATES,
  validateProductInput,
  normalizePostalCode,
  uploadedPictures,
  checkPictures,
  looksLikeImage,
  removeUploadedFiles,
  lookupPostalCode,
};
