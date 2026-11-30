/**
 * useUserData Hook
 *
 * Manages user data loading, initialization, and user ads.
 * Extracted from app/AccountManagement/Accountsetting.jsx.
 */

import { useState, useEffect } from 'react';
import { t } from 'i18next';
import { Alert } from 'react-native';
import { getUserData } from '../../utils/storage';
import { accountService } from '../../services/accountService';
import logger from '../../utils/logger';

const log = logger.create('UserData');

/**
 * The delivery address is saved as one line of text (the website and checkout use it as text):
 * "First Last[, Suffix], Street No, PostalCode, City" — the format the address form saves.
 * It used to be read with JSON.parse, which always failed, so the form opened empty every time.
 * Text in another shape (typed on the website) goes into Street for the user to complete.
 */
export function parseDeliveryAddress(value) {
  if (!value || value === 'NA') return {};
  if (typeof value === 'object') return value;
  const text = String(value).trim();
  try {
    const obj = JSON.parse(text);
    if (obj && typeof obj === 'object') return obj;
  } catch (_e) {
    // not JSON: the normal case
  }
  const parts = text.split(',').map((p) => p.trim());
  if (parts.length === 4 || parts.length === 5) {
    const [name, ...rest] = parts;
    const suffix = parts.length === 5 ? rest.shift() : '';
    const [streetLine, postalCode, location] = rest;
    const nameWords = name.split(/\s+/);
    const streetWords = streetLine.split(/\s+/);
    return {
      firstName: nameWords[0] || '',
      lastName: nameWords.slice(1).join(' '),
      suffix,
      street: streetWords.length > 1 ? streetWords.slice(0, -1).join(' ') : streetLine,
      houseNumber: streetWords.length > 1 ? streetWords[streetWords.length - 1] : '',
      postalCode: postalCode || '',
      location: location || '',
    };
  }
  return { street: text };
}

/**
 * Custom hook for managing user data and initialization
 *
 * @returns {Object} User data state and methods
 * @property {Object|null} userData - Current user data
 * @property {Function} setUserData - Update user data
 * @property {Array} userAds - User's posted ads
 * @property {Function} setUserAds - Update user ads
 * @property {boolean} initialLoading - Initial loading state
 * @property {Object} formData - Form data state
 * @property {Function} setFormData - Update form data
 * @property {Function} loadUserAds - Load user's ads
 * @property {Function} initializeApp - Initialize app data
 */
export const useUserData = () => {
  const [userData, setUserData] = useState(null);
  const [userAds, setUserAds] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    currentEmail: '',
    newEmail: '',
    emailPassword: '',
    phoneNumber: '',
    countryCode: '+994', // Azerbaijan
    otp: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    deliveryAddress: {
      firstName: '',
      lastName: '',
      suffix: '',
      street: '',
      houseNumber: '',
      postalCode: '',
      location: '',
    },
    billingAddress: '',
    newsletter: false,
    messageforuser: false,
  });

  /**
   * Load user's posted ads
   *
   * @param {string} userId - User ID
   */
  const loadUserAds = async (userId) => {
    try {
      const ads = await accountService.getUserAds(userId);
      setUserAds(ads);
    } catch (error) {
      log.error('Load ads error:', error);
      setUserAds([]);
    }
  };

  /**
   * Initialize app by loading user data from storage
   */
  const initializeApp = async () => {
    try {
      setInitialLoading(true);

      const storedUserData = await getUserData();

      if (!storedUserData) {
        Alert.alert(t('account.noUserData'), t('account.loginFirst'), [{ text: 'OK' }]);
        setInitialLoading(false);
        return;
      }

      setUserData(storedUserData);

      // Parse delivery address
      let parsedDeliveryAddress = {
        firstName: '',
        lastName: '',
        suffix: '',
        street: '',
        houseNumber: '',
        postalCode: '',
        location: '',
      };

      if (storedUserData.deliveryAddress && storedUserData.deliveryAddress !== 'NA') {
        parsedDeliveryAddress = { ...parsedDeliveryAddress, ...parseDeliveryAddress(storedUserData.deliveryAddress) };
      }

      // Update form data with stored user data
      setFormData((prev) => ({
        ...prev,
        username: storedUserData.username || storedUserData.chatDisplayName || '',
        email: storedUserData.email || '',
        currentEmail: storedUserData.email || '',
        phoneNumber: storedUserData.phoneNumber || '',
        deliveryAddress: parsedDeliveryAddress,
        billingAddress: storedUserData.billingAddress || '',
        newsletter: storedUserData.newsletter || false,
        messageforuser: storedUserData.messageforuser || false,
      }));

      // Load user ads if user ID exists
      if (storedUserData._id) {
        loadUserAds(storedUserData._id);
      }
    } catch (error) {
      log.error('Initialize app error:', error);
      Alert.alert(t('account.error'), t('account.loadFailed'));
    } finally {
      setInitialLoading(false);
    }
  };

  // Initialize app on mount
  useEffect(() => {
    initializeApp();
  }, []);

  return {
    userData,
    setUserData,
    userAds,
    setUserAds,
    initialLoading,
    formData,
    setFormData,
    loadUserAds,
    initializeApp,
  };
};
