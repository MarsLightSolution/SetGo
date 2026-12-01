// Item condition: the four values the product model accepts (and the post forms send). The
// website edit form sent "Defective/Need Repair" and the app's edit form was free text, so
// those saves were rejected by the model; known spellings are mapped to the real value.
const CONDITIONS = ["New", "Like New", "Used", "Defective / Needs Repair"];

const squash = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");
const ALIASES = {
  new: "New",
  likenew: "Like New",
  used: "Used",
  defectiveneedsrepair: "Defective / Needs Repair",
  defectiveneedrepair: "Defective / Needs Repair",
  defective: "Defective / Needs Repair",
};

// The model's value for a known spelling, or null.
const normalizeCondition = (value) => ALIASES[squash(value)] || null;

module.exports = { CONDITIONS, normalizeCondition };
