// Item condition. Ads store one of these English values (the product model only accepts
// them); pages show the translated label.
export const CONDITION_OPTIONS = [
  { value: "New", key: "form.conditionNew" },
  { value: "Like New", key: "form.conditionLikeNew" },
  { value: "Used", key: "form.conditionUsed" },
  { value: "Defective / Needs Repair", key: "form.conditionDefective" },
];

const squash = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");

/** Translated label for a stored condition; unknown values are shown as they are. */
export function conditionLabel(t, value) {
  if (!value) return "";
  const s = squash(value);
  const option = CONDITION_OPTIONS.find((o) => squash(o.value) === s) ||
    (s.startsWith("defective") ? CONDITION_OPTIONS[3] : null);
  return option ? t(option.key) : String(value);
}
