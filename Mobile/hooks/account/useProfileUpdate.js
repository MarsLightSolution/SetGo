/**
 * useProfileUpdate Hook
 *
 * Manages profile update operations (username, email, addresses).
 * Extracted from app/AccountManagement/Accountsetting.jsx.
 */

import { useState } from 'react';
import { t } from 'i18next';
import { Alert } from 'react-native';
import { accountService } from '../../services/accountService';
import { saveAccountUser } from './saveAccountUser';

/**
 * Custom hook for profile update operations
 *
 * @param {Object} userData - Current user data
 * @param {Function} setUserData - Function to update user data
 * @param {Object} formData - Form data state
 * @param {Function} setFormData - Function to update form data
 * @returns {Object} Profile update methods and loading state
 */
export const useProfileUpdate = (userData, setUserData, formData, setFormData) => {
  const [loading, setLoading] = useState(false);

  /**
   * Update username
   *
   * @param {string} tempUsername - New username
   * @param {Function} onSuccess - Callback on success
   */
  const updateUsername = async (tempUsername, onSuccess) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    if (!tempUsername || tempUsername.trim() === '') {
      Alert.alert(t('account.error'), t('account.username.required'));
      return;
    }

    setLoading(true);
    try {
      const updatedUser = await accountService.updateProfileName(userData._id, tempUsername);

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);
      setFormData({ ...formData, username: tempUsername });

      Alert.alert(t('account.success'), t('account.username.updated'));
      if (onSuccess) onSuccess();
    } catch (error) {
      Alert.alert(t('account.error'), error?.response?.data?.message || error.message || t('account.username.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Update email with password verification
   *
   * @param {Function} onSuccess - Callback on success
   */
  const updateEmail = async (onSuccess) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    if (!formData.newEmail || !formData.emailPassword) {
      Alert.alert(t('account.error'), t('account.fillAll'));
      return;
    }

    setLoading(true);
    try {
      const newEmail = formData.newEmail.trim().toLowerCase();
      const result = await accountService.verifyEmail(
        userData._id,
        formData.emailPassword,
        newEmail
      );

      let updatedUser = result;
      if (!result._id) {
        updatedUser = { ...userData, email: newEmail };
      }

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);
      setFormData({
        ...formData,
        email: newEmail,
        currentEmail: newEmail,
        newEmail: '',
        emailPassword: '',
      });

      Alert.alert(t('account.success'), t('account.email.updated'));
      if (onSuccess) onSuccess();
    } catch (error) {
      Alert.alert(t('account.error'), error?.response?.data?.message || error.message || t('account.email.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Update delivery address
   *
   * @param {Function} onSuccess - Callback on success
   */
  const updateDeliveryAddress = async (onSuccess) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    const { firstName, lastName, street, houseNumber, postalCode, location } =
      formData.deliveryAddress;

    if (!firstName || !lastName || !street || !houseNumber || !postalCode || !location) {
      Alert.alert(t('account.error'), t('account.fillRequired'));
      return;
    }

    setLoading(true);
    try {
      const addressString = `${formData.deliveryAddress.firstName} ${formData.deliveryAddress.lastName}${
        formData.deliveryAddress.suffix ? ', ' + formData.deliveryAddress.suffix : ''
      }, ${formData.deliveryAddress.street} ${formData.deliveryAddress.houseNumber}, ${
        formData.deliveryAddress.postalCode
      }, ${formData.deliveryAddress.location}`;

      const updatedUser = await accountService.updateDeliveryAddress(userData._id, addressString);

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);
      setFormData({ ...formData, deliveryAddress: formData.deliveryAddress });

      Alert.alert(t('account.success'), t('account.address.updated'));
      if (onSuccess) onSuccess();
    } catch (error) {
      Alert.alert(t('account.error'), error?.response?.data?.message || error.message || t('account.address.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Update billing address
   *
   * @param {Function} onSuccess - Callback on success
   */
  const updateBillingAddress = async (onSuccess) => {
    if (!userData || !userData._id) {
      Alert.alert(t('account.error'), t('account.userNotFound'));
      return;
    }

    if (!formData.billingAddress || formData.billingAddress.trim() === '') {
      Alert.alert(t('account.error'), t('account.billing.required'));
      return;
    }

    setLoading(true);
    try {
      const result = await accountService.updateBillingAddress(
        userData._id,
        formData.billingAddress
      );

      let updatedUser = result;
      if (!result._id) {
        updatedUser = { ...userData, billingAddress: formData.billingAddress };
      }

      await saveAccountUser(updatedUser);
      setUserData(updatedUser);

      Alert.alert(t('account.success'), t('account.billing.updated'));
      if (onSuccess) onSuccess();
    } catch (error) {
      Alert.alert(t('account.error'), error?.response?.data?.message || error.message || t('account.billing.updateFailed'));
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    updateUsername,
    updateEmail,
    updateDeliveryAddress,
    updateBillingAddress,
  };
};
