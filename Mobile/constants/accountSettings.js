/**
 * Account Settings Constants
 *
 * Constants and configuration for the Account Management feature.
 * Extracted from app/AccountManagement/Accountsetting.jsx for better organization.
 */

/**
 * Menu items for the account settings main screen
 */
export const MENU_ITEMS = [
  {
    id: "profile",
    icon: "user",
    labelKey: "account.menu.profile",
    descKey: "account.menu.profileDesc",
    color: "#8B5CF6",
    bg: "#F5F3FF",
  },
  {
    id: "security",
    icon: "shield",
    labelKey: "account.menu.security",
    descKey: "account.menu.securityDesc",
    color: "#EF4444",
    bg: "#FEF2F2",
  },
  {
    id: "payments",
    icon: "credit-card",
    labelKey: "account.menu.payments",
    descKey: "account.menu.paymentsDesc",
    color: "#3B82F6",
    bg: "#EFF6FF",
  },
  {
    id: "notifications",
    icon: "bell",
    labelKey: "notifications.title",
    descKey: "account.menu.notificationsDesc",
    color: "#F59E0B",
    bg: "#FFFBEB",
  },
  {
    id: "privacy",
    icon: "lock",
    labelKey: "account.menu.privacy",
    descKey: "account.menu.privacyDesc",
    color: "#10B981",
    bg: "#ECFDF5",
  },
];

/**
 * AsyncStorage keys used for account data persistence
 */
export const STORAGE_KEYS = {
  USER_DATA: "userData",
};
