// Translation for /api/v2: the same Google Translate call addProduct makes for new ads, so
// edited texts get the same treatment. New code; product.controller.js is unchanged.
const axios = require("axios");
const logger = require("../../utils/logger");

const LANGS = ["en", "az", "ru"];
const normalizeLang = (lang) => {
  const code = String(lang || "").slice(0, 2).toLowerCase();
  return LANGS.includes(code) ? code : "en";
};

// One text in one language → the same text in the other one. Falls back to the original
// text when translation fails, so a save never fails because of translation.
const translateOne = async (text, source, target) => {
  if (source === target || !text) return text;
  try {
    const response = await axios.post(
      "https://translation.googleapis.com/language/translate/v2",
      { q: text, target, format: "text", source },
      { params: { key: process.env.GOOGLE_MAPS_API_KEY }, headers: { "Content-Type": "application/json" } }
    );
    const translated = response?.data?.data?.translations?.[0]?.translatedText;
    return typeof translated === "string" && translated ? translated : text;
  } catch (error) {
    logger.warn(`[v2 translate] ${source}→${target} failed, keeping the original text`, { error: error.message });
    return text;
  }
};

// "text" written in sourceLang → { en, az, ru }. The source language keeps the text as typed.
const translateToAll = async (text, sourceLang) => {
  const source = normalizeLang(sourceLang);
  const entries = await Promise.all(LANGS.map(async (lang) => [lang, await translateOne(text, source, lang)]));
  return Object.fromEntries(entries);
};

module.exports = { LANGS, normalizeLang, translateToAll };
