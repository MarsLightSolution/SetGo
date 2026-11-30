import { t } from 'i18next';
import { CATEGORIES } from '../constants/Categories';

/** An ad category (stored in English) in the app language; unknown ones are shown as they are. */
export function categoryLabel(value) {
  if (!value) return '';
  const cat = CATEGORIES.find((c) => c.name === value);
  return cat ? t(cat.labelKey, { defaultValue: value }) : String(value);
}

export default categoryLabel;
