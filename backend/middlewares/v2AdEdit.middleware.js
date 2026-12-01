// For PUT /api/v2/products/product/:id/edit — runs after multer and before the existing
// updateProduct (unchanged).
//
// - An edited text (title, description, name) is sent as a plain string in the language
//   given by `inputLanguage`; it is translated into en/az/ru, like a new ad. The old update
//   saved a plain string to English only and kept the old az/ru wording.
// - `category` is the English category name (both clients use English values); it is
//   translated from English.
// - isSell/isBuy are dropped: on the server isSell means "sold/paused" (mark-sold changes
//   it), and the edit forms sent isSell "true", so saving an edit hid the ad.
const { translateToAll } = require("../services/v2/translate");
const { CONDITIONS, normalizeCondition } = require("../services/v2/condition");

const TEXT_FIELDS = ["title", "description", "name"];

const translateEditedTexts = async (req, res, next) => {
  try {
    const body = req.body || {};
    delete body.isSell;
    delete body.isBuy;

    // Condition: one of the four standard values (other spellings never matched the filters).
    // Checked first, so a rejected edit costs no translation calls.
    if (body.condition !== undefined) {
      const condition = normalizeCondition(body.condition);
      if (!condition) {
        return res.status(400).json({
          success: false,
          message: `Condition must be one of: ${CONDITIONS.join(", ")}.`,
        });
      }
      body.condition = condition;
    }

    for (const field of TEXT_FIELDS) {
      const value = body[field];
      if (typeof value !== "string") continue; // not edited, or sent per language already
      const text = value.trim();
      if (!text) {
        delete body[field]; // empty text: keep what is saved
        continue;
      }
      body[field] = await translateToAll(text, body.inputLanguage);
    }

    if (typeof body.category === "string") {
      const category = body.category.trim();
      if (category) body.category = await translateToAll(category, "en");
      else delete body.category;
    }

    req.body = body;
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = { translateEditedTexts };
