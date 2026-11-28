// Checkout address for /api/v2 (issue #206).
//  - GET/PUT /api/v2/profile/shipping-address: the logged-in user's saved checkout address. If
//    none is saved yet, GET answers with a pre-fill built from the profile.
//  - prepareCheckout: runs before the existing POST /api/payments/initiate handler (reused
//    unchanged by /api/v2/payments/initiate). Checks the checkout details, writes the postal
//    code as AZ + 4 digits and, if asked, saves the address to the profile.
const User = require("../../models/user");
const logger = require("../../utils/logger");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 100, email: 254, address: 300, city: 100, phone: 20 };

/** "1000", "AZ1000", "az 1000", "AZ-1000" → "AZ1000"; anything else → null. */
const normalizePostalCode = (value) => {
  const m = /^(?:AZ[\s-]*)?(\d{4})$/i.exec(String(value ?? "").trim());
  return m ? `AZ${m[1]}` : null;
};

const clean = (v) => (typeof v === "string" ? v.trim() : "");
const known = (v) => (v && v !== "NA" ? v : "");

const POSTAL_MESSAGE = "Postal code must be AZ followed by 4 digits, e.g. AZ1000.";

/**
 * Checks an address; returns { value } or { error: { code, field, message } }.
 * `need` lists the required fields.
 */
const checkAddress = (input, need) => {
  const value = {};
  for (const f of ["name", "email", "phone", "address", "city"]) {
    const v = clean(input?.[f]);
    if (need.includes(f) && !v) return { error: { code: "MISSING_FIELDS", field: f, message: `${f} is required.` } };
    if (v.length > LIMITS[f]) return { error: { code: "TOO_LONG", field: f, message: `${f} is too long.` } };
    if (v) value[f] = v;
  }
  if (value.email && !EMAIL_RE.test(value.email)) {
    return { error: { code: "INVALID_EMAIL", field: "email", message: "Enter a valid email address." } };
  }
  const rawPostal = input?.postalCode ?? input?.pincode;
  if (clean(rawPostal) || need.includes("postalCode")) {
    const postalCode = normalizePostalCode(rawPostal);
    if (!postalCode) return { error: { code: "INVALID_POSTAL_CODE", field: "postalCode", message: POSTAL_MESSAGE } };
    value.postalCode = postalCode;
  }
  return { value };
};

const savedOrPrefill = (user) => {
  const s = user.shippingAddress || {};
  return {
    saved: Boolean(s.address || s.city || s.postalCode),
    name: s.name || user.profileName || user.username || "",
    email: user.email || "",
    phone: s.phone || user.phoneNumber || "",
    address: s.address || known(user.deliveryAddress),
    city: s.city || "",
    postalCode: s.postalCode || "",
  };
};

const toShipping = ({ name, phone, address, city, postalCode }) => ({
  name, phone, address, city, postalCode, updatedAt: new Date(),
});

exports.getShippingAddress = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("profileName username email phoneNumber deliveryAddress +shippingAddress").lean();
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    return res.json({ success: true, data: savedOrPrefill(user) });
  } catch (err) {
    logger.error("[v2 shipping] get failed", { message: err.message });
    return res.status(500).json({ success: false, message: "Could not load the address." });
  }
};

exports.saveShippingAddress = async (req, res) => {
  const { value, error } = checkAddress(req.body, ["name", "address", "city", "postalCode"]);
  if (error) return res.status(400).json({ success: false, ...error });
  try {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { shippingAddress: toShipping(value) } },
      { new: true, runValidators: true }
    ).select("profileName username email phoneNumber deliveryAddress +shippingAddress").lean();
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    return res.json({ success: true, message: "Address saved.", data: savedOrPrefill(user) });
  } catch (err) {
    logger.error("[v2 shipping] save failed", { message: err.message });
    return res.status(500).json({ success: false, message: "Could not save the address." });
  }
};

/** Middleware for POST /api/v2/payments/initiate; the existing handler runs after it. */
exports.prepareCheckout = async (req, res, next) => {
  const details = req.body?.checkoutDetails;
  const { value, error } = checkAddress(details, ["name", "email", "address", "city", "postalCode"]);
  if (error) {
    const field = error.field === "postalCode" ? "pincode" : error.field;
    return res.status(400).json({ success: false, ...error, field });
  }
  // What the existing handler and the Order model expect.
  req.body.checkoutDetails = {
    name: value.name, email: value.email, address: value.address, city: value.city, pincode: value.postalCode,
  };

  if (req.body.saveAddress === true) {
    try {
      await User.updateOne({ _id: req.user._id }, { $set: { shippingAddress: toShipping({ ...value, phone: clean(details?.phone) || undefined }) } });
    } catch (err) {
      // Saving is a convenience; never block the purchase on it.
      logger.warn("[v2 checkout] could not save the address", { message: err.message });
    }
  }
  delete req.body.saveAddress;
  return next();
};

exports.normalizePostalCode = normalizePostalCode;
