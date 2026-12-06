import { t } from 'i18next';

// Support query issue types (stored as e.g. "order_issue") → label in the current language.
const ISSUE_TYPE_KEYS = {
  order_issue: 'support.type.order',
  payment_issue: 'support.type.payment',
  tracking_issue: 'support.type.tracking',
  cancellation_issue: 'support.type.cancellation',
  wallet_issue: 'support.type.wallet',
  seller_buyer_issue: 'support.type.sellerBuyer',
  ad_report: 'support.type.report',
  others: 'support.type.others',
};

export const issueTypeLabel = (type) => {
  if (!type) return t('support.unknown');
  if (ISSUE_TYPE_KEYS[type]) return t(ISSUE_TYPE_KEYS[type]);
  return type.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
};

// Query status (open / in_progress / resolved / closed) → label in the current language.
const STATUS_KEYS = {
  open: 'support.status.open',
  in_progress: 'support.status.inProgress',
  resolved: 'support.status.resolved',
  closed: 'support.status.closed',
};

export const queryStatusLabel = (status) => (STATUS_KEYS[status] ? t(STATUS_KEYS[status]) : status);
