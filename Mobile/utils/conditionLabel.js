import { t } from 'i18next';

/**
 * Item condition. Ads store one of these English values (the server only accepts them, the
 * same as the website); screens show the translated label (post.conditions.*).
 */
export const CONDITION_OPTIONS = [
  { value: 'New', key: 'new' },
  { value: 'Like New', key: 'likeNew' },
  { value: 'Used', key: 'used' },
  { value: 'Defective / Needs Repair', key: 'defective' },
];

const squash = (v) => String(v || '').toLowerCase().replace(/[^a-z]/g, '');

/** The stored value for a known spelling (e.g. "used", "Defective/Need Repair"), or ''. */
export function normalizeCondition(value) {
  const s = squash(value);
  if (!s) return '';
  const option = CONDITION_OPTIONS.find((o) => squash(o.value) === s) ||
    (s.startsWith('defective') ? CONDITION_OPTIONS[3] : null);
  return option ? option.value : '';
}

/** Translated label for a stored condition; unknown values are shown as they are. */
export function conditionLabel(value) {
  if (!value) return '';
  const stored = normalizeCondition(value);
  const option = CONDITION_OPTIONS.find((o) => o.value === stored);
  return option ? t(`post.conditions.${option.key}`, { defaultValue: option.value }) : String(value);
}

/** The word "Condition" in the app language (for screens without the translation hook). */
export const conditionTitle = () => t('post.conditionLabel', { defaultValue: 'Condition' });

export default conditionLabel;
