import i18n from 'i18next';

/**
 * Text stored per language ({ en, az, ru }) in the app's current language, falling back to
 * the other languages. Plain strings are returned as they are.
 * Screens kept their own copies that always picked English first; use this instead.
 */
export function localizedText(field, lang = i18n.language) {
  if (!field) return '';
  if (typeof field === 'string') return field;
  if (typeof field !== 'object') return String(field);
  const code = String(lang || '').slice(0, 2);
  return field[code] || field.en || field.az || field.ru || Object.values(field).find((v) => typeof v === 'string' && v) || '';
}

export default localizedText;
