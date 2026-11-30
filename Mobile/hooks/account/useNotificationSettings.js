/**
 * useNotificationSettings Hook
 *
 * Manages notification preference toggles (newsletter, messages).
 * Extracted from app/AccountManagement/Accountsetting.jsx.
 */

import { useState } from 'react';
import { t } from 'i18next';
import { Alert } from 'react-native';
import { accountService } from '../../services/accountService';
import { saveAccountUser } from './saveAccountUser';

/**
 * Custom hook for notification settings
 *
 * @param {Object} userData - Current user data
 * @param {Function} setUserData - Function to update user data
 * @param {Object} formData - Form data state
 * @param {Function} setFormData - Function to update form data
 * @returns {Object} Notification toggle methods and loading states
 */
export const useNotificationSettings = (userData, setUserData, formData, setFormData) => {
  const [toggleLoading, setToggleLoading] = useState({
    newsletter: false,
    messageforuser: false,
  });

  /**
   * Toggle newsletter subscription
   *
   * @param {boolean} value - New newsletter value
   */
  const toggleNewsletter = async (value) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    setToggleLoading({ ...toggleLoading, newsletter: true });
    try {
      const result = await accountService.toggleNewsletter(userData._id);

      let updatedUser = result;
      if (!result._id) {
        updatedUser = { ...userData, newsletter: value };
      }

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);
      setFormData({ ...formData, newsletter: updatedUser.newsletter });
    } catch (error) {
      Alert.alert(t('account.error'), t('account.notifications.newsletterFailed'));
    } finally {
      setToggleLoading({ ...toggleLoading, newsletter: false });
    }
  };

  /**
   * Toggle message notifications
   *
   * @param {boolean} value - New message notification value
   */
  const toggleMessages = async (value) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    setToggleLoading({ ...toggleLoading, messageforuser: true });
    try {
      const result = await accountService.toggleMessages(userData._id);

      let updatedUser = result;
      if (!result._id) {
        updatedUser = { ...userData, messageforuser: value };
      }

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);
      setFormData({ ...formData, messageforuser: updatedUser.messageforuser });
    } catch (error) {
      Alert.alert(t('account.error'), t('account.notifications.messagesFailed'));
    } finally {
      setToggleLoading({ ...toggleLoading, messageforuser: false });
    }
  };

  return {
    toggleLoading,
    toggleNewsletter,
    toggleMessages,
  };
};
