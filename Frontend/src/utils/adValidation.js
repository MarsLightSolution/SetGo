// Client-side checks for posting / editing an ad. They mirror the server rules in
// backend/utils/productValidation.js so users see problems before uploading.

export const CONDITIONS = ["New", "Like New", "Used", "Defective / Needs Repair"];
export const MAX_QUANTITY = 10000;

// "1000", "AZ1000", "az 1000", "AZ-1000"
export const POSTAL_CODE_PATTERN = /^(AZ[\s-]*)?\d{4}$/i;
// "25", "25.5", "25,50"
export const PRICE_PATTERN = /^\d+([.,]\d{1,2})?$/;

const text = (value) => String(value ?? "").trim();

export function validateTitle(value, t, max) {
  const title = text(value);
  if (!title) return t("form.titleRequired");
  if (title.length < 3) return t("form.titleMinError");
  if (title.length > max) return t("form.titleLengthError");
  return null;
}

export function validatePrice(value, t) {
  const price = text(value);
  if (!price) return t("form.priceRequired");
  if (!PRICE_PATTERN.test(price) || Number(price.replace(",", ".")) > 1e9) return t("form.priceNumbersOnly");
  return null;
}

export function validatePostalCode(value, t) {
  const code = text(value);
  if (!code) return t("form.postalCodeRequired");
  if (!POSTAL_CODE_PATTERN.test(code)) return t("form.postalCodeFormatError");
  return null;
}

export function validateQuantity(value, t) {
  const raw = text(value);
  const quantity = Number(raw);
  if (!raw || Number.isNaN(quantity)) return t("form.quantityMinError");
  if (!Number.isInteger(quantity)) return t("form.quantityWholeNumber");
  if (quantity < 1) return t("form.quantityMinError");
  if (quantity > MAX_QUANTITY) return t("form.quantityMaxError");
  return null;
}

// Returns { field: message } for every problem in the new-ad form.
export function validateAdForm(formData, t, { maxTitle, maxDescription }) {
  const errors = {};
  const add = (field, message) => {
    if (message) errors[field] = message;
  };

  add("title", validateTitle(formData.title, t, maxTitle));
  if (!text(formData.category)) add("category", t("form.categoryRequired"));
  add("price", validatePrice(formData.price, t));
  add("quantity", validateQuantity(formData.quantity, t));
  if (!CONDITIONS.includes(formData.condition)) add("condition", t("form.conditionRequired"));

  const description = text(formData.description);
  if (!description) add("description", t("form.descriptionRequired"));
  else if (description.length > maxDescription) add("description", t("form.descriptionLengthError", { max: maxDescription }));

  add("postalCode", validatePostalCode(formData.postalCode, t));
  if (text(formData.location).length > 50) add("location", t("form.locationLengthError"));
  if (!formData.pictures?.length) add("pictures", t("form.picturesRequired"));
  if (!formData.termsAccepted) add("termsAccepted", t("form.termsRequired"));
  return errors;
}
