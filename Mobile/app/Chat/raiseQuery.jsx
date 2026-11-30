import React, { useState, useEffect } from 'react';
import { t as i18nT } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';

// Toast helper functions
const showSuccessToast = (message) => {
  Toast.show({
    type: 'success',
    text1: i18nT('account.success'),
    text2: message,
    position: 'top',
    visibilityTime: 3000,
    autoHide: true,
    topOffset: 50,
  });
};

const showErrorToast = (message) => {
  Toast.show({
    type: 'error',
    text1: i18nT('account.error'),
    text2: message,
    position: 'top',
    visibilityTime: 4000,
    autoHide: true,
    topOffset: 50,
  });
};

import { API_ENDPOINTS } from '../../config/api';
import { getUserId, getAuthToken } from '../../services/secureAuthService';
import logger from '../../utils/logger';

const log = logger.create('RaiseQuery');

// Issue types the chatbot may pre-select (same values as `issueTypes` below).
const PREFILL_ISSUE_TYPES = [
  'order_issue', 'payment_issue', 'tracking_issue', 'cancellation_issue',
  'wallet_issue', 'seller_buyer_issue', 'ad_report', 'others',
];

export default function RaiseQuery() {
  useTranslation(); // redraw in the new language when it changes
  // Real status-bar / notch / Dynamic Island inset on iOS and Android (edge-to-edge).
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // Opened from the chatbot with the topic and order filled in: ?issueType=...&orderId=...
  const params = useLocalSearchParams();
  const [userId, setUserId] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);

  const [formData, setFormData] = useState(() => ({
    issueType: PREFILL_ISSUE_TYPES.includes(params.issueType) ? params.issueType : 'order_issue',
    orderId: /^[0-9a-f]{24}$/i.test(String(params.orderId || '')) ? String(params.orderId) : '',
    transactionId: '',
    walletId: '',
    sellerId: '',
    adId: '',
    // e.g. opened from the wallet's "Withdraw" button with the request already written
    message: typeof params.message === 'string' ? params.message.slice(0, 1000) : '',
    images: [],
  }));

  const [imageUris, setImageUris] = useState([]);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const issueTypes = [
    { value: 'order_issue', label: i18nT('support.type.order'), icon: '📦', requiresOrderId: true },
    { value: 'payment_issue', label: i18nT('support.type.payment'), icon: '💳', requiresTransactionId: true },
    { value: 'tracking_issue', label: i18nT('support.type.tracking'), icon: '📍', requiresOrderId: true },
    { value: 'cancellation_issue', label: i18nT('support.type.cancellation'), icon: '❌', requiresOrderId: true },
    { value: 'wallet_issue', label: i18nT('support.type.wallet'), icon: '💰', requiresWalletId: true },
    { value: 'seller_buyer_issue', label: i18nT('support.type.sellerBuyer'), icon: '👥', requiresSellerId: true },
    { value: 'ad_report', label: i18nT('support.type.report'), icon: '🚩', requiresAdId: true },
    { value: 'others', label: i18nT('support.type.others'), icon: '📝', requiresNothing: true },
  ];

  useEffect(() => {
    loadUserId();
    // No photo permission prompt here: the system photo picker (iOS 14+, Android 13+) needs
    // none, and asking before the user picks an image gets apps flagged in App Review.
  }, []);

  const loadUserId = async () => {
    try {
      const id = await getUserId();
      if (!id) {
        showErrorToast(i18nT('support.loginRequired'));
        router.replace('/auth');
        return;
      }
      setUserId(id);
      // There is no separate wallet number: the wallet is the account, so its id is the user id.
      setFormData((f) => (f.issueType === 'wallet_issue' && !f.walletId ? { ...f, walletId: String(id) } : f));
    } catch (error) {
      if (__DEV__) log.debug('Error loading userId:', error);
      showErrorToast(i18nT('account.loadFailed'));
    }
  };

  const handleChange = (field, value) => {
    setFormData({ ...formData, [field]: value });
  };

  const pickImage = async () => {
    if (imageUris.length >= 3) {
      showErrorToast(i18nT('support.maxImages'));
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], // ✅ Fixed deprecation warning
        allowsMultipleSelection: false,
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const imageUri = result.assets[0].uri;
        
        setImageUris([...imageUris, imageUri]);
        setFormData({
          ...formData,
          images: [...formData.images, imageUri],
        });
        
        showSuccessToast(i18nT('support.imageAdded'));
      }
    } catch (error) {
      // Silent error - only show user-friendly message
      if (__DEV__) log.debug('Image picker error:', error);
      showErrorToast(i18nT('support.imageFailed'));
    }
  };

  const removeImage = (index) => {
    Alert.alert(
      i18nT('support.removeImageTitle'),
      i18nT('support.removeImageText'),
      [
        { text: i18nT('common.cancel'), style: 'cancel' },
        {
          text: i18nT('support.remove'),
          style: 'destructive',
          onPress: () => {
            const newUris = imageUris.filter((_, i) => i !== index);
            const newImages = formData.images.filter((_, i) => i !== index);
            setImageUris(newUris);
            setFormData({ ...formData, images: newImages });
            showSuccessToast(i18nT('support.imageRemoved'));
          },
        },
      ]
    );
  };

  const validateForm = () => {
    const issue = formData.issueType;
    
    if (!userId) {
      showErrorToast(i18nT('support.userMissing'));
      return false;
    }

    if (issue === 'order_issue' && !formData.orderId.trim()) {
      showErrorToast(i18nT('support.orderIdRequired'));
      return false;
    }

    if (issue === 'tracking_issue' && !formData.orderId.trim()) {
      showErrorToast(i18nT('support.orderIdRequired'));
      return false;
    }

    if (issue === 'cancellation_issue' && !formData.orderId.trim()) {
      showErrorToast(i18nT('support.orderIdRequired'));
      return false;
    }

    if (issue === 'payment_issue' && !formData.transactionId.trim()) {
      showErrorToast(i18nT('support.transactionIdRequired'));
      return false;
    }

    if (issue === 'wallet_issue' && !formData.walletId.trim()) {
      showErrorToast(i18nT('support.walletIdRequired'));
      return false;
    }

    if (issue === 'seller_buyer_issue' && !formData.sellerId.trim()) {
      showErrorToast(i18nT('support.sellerIdRequired'));
      return false;
    }

    if (issue === 'ad_report' && !formData.adId.trim()) {
      showErrorToast(i18nT('support.adIdRequired'));
      return false;
    }

    if (!formData.message.trim()) {
      showErrorToast(i18nT('support.describeRequired'));
      return false;
    }

    if (formData.message.trim().length < 10) {
      showErrorToast(i18nT('support.descriptionMin'));
      return false;
    }

    if (formData.message.length > 500) {
      showErrorToast(i18nT('support.descriptionMax'));
      return false;
    }

    if (formData.images.length > 3) {
      showErrorToast(i18nT('support.maxImages'));
      return false;
    }

    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setLoading(true);

    try {
      const token = await getAuthToken();
      const { data } = await axios.post(
        API_ENDPOINTS.CONCERN_RAISE,
        {
          userId,
          issueType: formData.issueType,
          orderId: formData.orderId || null,
          transactionId: formData.transactionId || null,
          walletId: formData.walletId || null,
          sellerId: formData.sellerId || null,
          adId: formData.adId || null,
          message: formData.message,
          images: formData.images,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          timeout: 15000,
        }
      );

      // Silent logging (only in dev mode)
      if (__DEV__) log.debug('Backend response:', data);

      if (data.success) {
        setSuccess(true);
        showSuccessToast(i18nT('support.submitted'));
        
        if (data.estimatedResolutionTime) {
          setTimeout(() => {
            showSuccessToast(i18nT('support.expectedTime', { time: data.estimatedResolutionTime }));
          }, 1500);
        }

        setTimeout(() => {
          router.replace('/');
        }, 3000);
      } else {
        showErrorToast(data.message || i18nT('support.submitFailed'));
      }
    } catch (error) {
      // Silent error logging for debugging (only in dev mode)
      if (__DEV__) log.debug('Submit error:', error.code, error.response?.status);
      
      // Show only user-friendly messages
      if (error.code === 'ECONNABORTED') {
        showErrorToast(i18nT('product.timeout'));
      } else if (error.response) {
        const status = error.response.status;
        const message = error.response.data?.message;
        
        switch (status) {
          case 400:
            showErrorToast(message || i18nT('support.invalidData'));
            break;
          case 401:
            showErrorToast(i18nT('payment.sessionExpired'));
            setTimeout(() => router.replace('/auth'), 2000);
            break;
          case 404:
            showErrorToast(i18nT('support.notFound'));
            break;
          case 500:
            if (message && message.includes('Valid ID')) {
              showErrorToast(i18nT('support.invalidId'));
            } else {
              showErrorToast(message || i18nT('support.serverError'));
            }
            break;
          default:
            showErrorToast(message || i18nT('product.genericError'));
        }
      } else if (error.request) {
        showErrorToast(i18nT('support.noServer'));
      } else {
        showErrorToast(i18nT('product.genericError'));
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedIssue = issueTypes.find((t) => t.value === formData.issueType);

  const selectIssueType = (value) => {
    handleChange('issueType', value);
    setShowDropdown(false);
    
    setFormData({
      ...formData,
      issueType: value,
      orderId: '',
      transactionId: '',
      walletId: value === 'wallet_issue' && userId ? String(userId) : '',
      sellerId: '',
      adId: '',
    });
  };

  if (success) {
    return (
      <View style={styles.container}>
        <LinearGradient
          colors={['#059669', '#16a34a']}
          style={styles.successContainer}
        >
          <Ionicons name="checkmark-circle" size={80} color="#fff" />
          <Text style={styles.successTitle}>{i18nT('support.successTitle')}</Text>
          <Text style={styles.successText}>
            {i18nT('support.successText')}
          </Text>
          <TouchableOpacity
            style={styles.successButton}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.successButtonText}>{i18nT('support.backHome')}</Text>
          </TouchableOpacity>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <LinearGradient
        colors={['#059669', '#16a34a']}
        style={[styles.header, { paddingTop: insets.top + 10 }]}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{i18nT('chatbot.raiseQuery')}</Text>
      </LinearGradient>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        // iOS: scroll the focused field above the keyboard (no-op on Android).
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        {/* Issue Type Dropdown */}
        <View style={styles.card}>
          <Text style={styles.label}>
            🎯 {i18nT('support.helpWith')} <Text style={styles.required}>*</Text>
          </Text>
          
          <TouchableOpacity
            style={styles.dropdownButton}
            onPress={() => setShowDropdown(!showDropdown)}
            activeOpacity={0.7}
          >
            <View style={styles.dropdownButtonContent}>
              <Text style={styles.dropdownButtonIcon}>{selectedIssue?.icon}</Text>
              <Text style={styles.dropdownButtonText}>{selectedIssue?.label}</Text>
            </View>
            <Ionicons 
              name={showDropdown ? "chevron-up" : "chevron-down"} 
              size={20} 
              color="#059669" 
            />
          </TouchableOpacity>

          {showDropdown && (
            <View style={styles.dropdownMenu}>
              {issueTypes.map((type) => (
                <TouchableOpacity
                  key={type.value}
                  style={[
                    styles.dropdownItem,
                    formData.issueType === type.value && styles.dropdownItemActive,
                  ]}
                  onPress={() => selectIssueType(type.value)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.dropdownItemIcon}>{type.icon}</Text>
                  <Text style={styles.dropdownItemText}>{type.label}</Text>
                  {formData.issueType === type.value && (
                    <Ionicons name="checkmark-circle" size={20} color="#059669" />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Dynamic Input Fields */}
        <View style={styles.card}>
          {selectedIssue?.requiresOrderId && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                📦 {i18nT('support.orderId')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder={i18nT('support.orderIdPlaceholder')}
                placeholderTextColor="#9ca3af"
                value={formData.orderId}
                onChangeText={(text) => handleChange('orderId', text)}
              />
            </View>
          )}

          {selectedIssue?.requiresTransactionId && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                💳 {i18nT('support.transactionId')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder={i18nT('support.transactionIdPlaceholder')}
                placeholderTextColor="#9ca3af"
                value={formData.transactionId}
                onChangeText={(text) => handleChange('transactionId', text)}
              />
            </View>
          )}

          {selectedIssue?.requiresWalletId && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                💰 {i18nT('support.walletId')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder={i18nT('support.walletIdPlaceholder')}
                placeholderTextColor="#9ca3af"
                value={formData.walletId}
                onChangeText={(text) => handleChange('walletId', text)}
              />
            </View>
          )}

          {selectedIssue?.requiresSellerId && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                👤 {i18nT('support.sellerId')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder={i18nT('support.sellerIdPlaceholder')}
                placeholderTextColor="#9ca3af"
                value={formData.sellerId}
                onChangeText={(text) => handleChange('sellerId', text)}
              />
            </View>
          )}

          {selectedIssue?.requiresAdId && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                🏷️ {i18nT('support.adId')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder={i18nT('support.adIdPlaceholder')}
                placeholderTextColor="#9ca3af"
                value={formData.adId}
                onChangeText={(text) => handleChange('adId', text)}
              />
            </View>
          )}
        </View>

        {/* Message */}
        <View style={styles.card}>
          <Text style={styles.label}>
            ✍️ {i18nT('support.describe')} <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.textArea}
            placeholder={i18nT('support.messagePlaceholder')}
            placeholderTextColor="#9ca3af"
            value={formData.message}
            onChangeText={(text) => handleChange('message', text)}
            multiline
            numberOfLines={6}
            maxLength={500}
            textAlignVertical="top"
          />
          <View style={styles.charCount}>
            <Text
              style={[
                styles.charCountText,
                formData.message.length < 10 && styles.charCountError,
              ]}
            >
              {formData.message.length < 10
                ? i18nT('support.min10')
                : `${formData.message.length}/500`}
            </Text>
          </View>
        </View>

        {/* Image Upload */}
        <View style={styles.card}>
          <Text style={styles.label}>
            📸 {i18nT('support.uploadImages')} <Text style={styles.optional}>({i18nT('support.optionalMax3')})</Text>
          </Text>
          
          <TouchableOpacity 
            style={styles.uploadButton} 
            onPress={pickImage}
            activeOpacity={0.7}
            disabled={imageUris.length >= 3}
          >
            <Ionicons 
              name="cloud-upload-outline" 
              size={32} 
              color={imageUris.length >= 3 ? "#9ca3af" : "#059669"} 
            />
            <Text style={[
              styles.uploadText,
              imageUris.length >= 3 && styles.uploadTextDisabled
            ]}>
              {imageUris.length >= 3 ? i18nT('support.maxReached') : i18nT('post.pics.upload')}
            </Text>
            <Text style={styles.uploadSubtext}>{i18nT('support.formats')}</Text>
            {imageUris.length > 0 && (
              <Text style={styles.uploadCount}>{imageUris.length}/3 images selected</Text>
            )}
          </TouchableOpacity>

          {imageUris.length > 0 && (
            <View style={styles.imageGrid}>
              {imageUris.map((uri, index) => (
                <View key={index} style={styles.imagePreview}>
                  <TouchableOpacity
                    style={styles.removeImageButton}
                    onPress={() => removeImage(index)}
                  >
                    <Ionicons name="close-circle" size={24} color="#ef4444" />
                  </TouchableOpacity>
                  <Image 
                    source={{ uri: uri }} 
                    style={styles.imageDisplay}
                    resizeMode="cover"
                  />
                  <View style={styles.imageLabel}>
                    <Text style={styles.imageName}>Image {index + 1}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Info Box */}
        <View style={styles.infoBox}>
          <Ionicons name="information-circle" size={20} color="#059669" />
          <View style={styles.infoContent}>
            <Text style={styles.infoTitle}>{i18nT('support.tipsTitle')}</Text>
            <Text style={styles.infoText}>
              {i18nT('support.tips')}
            </Text>
          </View>
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={loading}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={loading ? ['#9ca3af', '#9ca3af'] : ['#059669', '#16a34a']}
            style={styles.submitGradient}
          >
            {loading ? (
              <>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.submitText}>{i18nT('support.submitting')}</Text>
              </>
            ) : (
              <>
                <Ionicons name="send" size={20} color="#fff" />
                <Text style={styles.submitText}>{i18nT('support.submit')}</Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>
    </View>


// ... (rest of your styles remain the same)
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 50 : StatusBar.currentHeight + 10,
    paddingBottom: 20,
    paddingHorizontal: 16,
  },
  backButton: {
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 8,
  },
  required: {
    color: '#ef4444',
  },
  optional: {
    color: '#9ca3af',
    fontSize: 12,
    fontWeight: 'normal',
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f0fdf4',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#d1fae5',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dropdownButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dropdownButtonIcon: {
    fontSize: 22,
  },
  dropdownButtonText: {
    fontSize: 15,
    color: '#047857',
    fontWeight: '600',
  },
  dropdownMenu: {
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1fae5',
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0fdf4',
    gap: 10,
  },
  dropdownItemActive: {
    backgroundColor: '#f0fdf4',
  },
  dropdownItemIcon: {
    fontSize: 20,
  },
  dropdownItemText: {
    flex: 1,
    fontSize: 14,
    color: '#047857',
    fontWeight: '500',
  },
  inputGroup: {
    marginBottom: 16,
  },
  input: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#d1fae5',
    color: '#1f2937',
  },
  textArea: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#d1fae5',
    color: '#1f2937',
    minHeight: 120,
  },
  charCount: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  charCountText: {
    fontSize: 12,
    color: '#6b7280',
  },
  charCountError: {
    color: '#ef4444',
    fontWeight: '600',
  },
  uploadButton: {
    backgroundColor: '#f0fdf4',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#d1fae5',
    borderStyle: 'dashed',
    paddingVertical: 32,
    alignItems: 'center',
  },
  uploadText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#047857',
    marginTop: 8,
  },
  uploadTextDisabled: {
    color: '#9ca3af',
  },
  uploadSubtext: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 4,
  },
  uploadCount: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '600',
    marginTop: 8,
  },
  imageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
  },
  imagePreview: {
    width: '30%',
    aspectRatio: 1,
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  imageDisplay: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  imageLabel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingVertical: 4,
    alignItems: 'center',
  },
  imageName: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '600',
  },
  removeImageButton: {
    position: 'absolute',
    top: -8,
    right: -8,
    zIndex: 10,
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 5,
  },
  infoBox: {
    backgroundColor: '#dbeafe',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#93c5fd',
  },
  infoContent: {
    flex: 1,
    marginLeft: 12,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e40af',
    marginBottom: 4,
  },
  infoText: {
    fontSize: 12,
    color: '#1e40af',
    lineHeight: 18,
  },
  submitButton: {
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 8,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  successContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  successTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginTop: 24,
    marginBottom: 12,
  },
  successText: {
    fontSize: 16,
    color: '#fff',
    textAlign: 'center',
    marginBottom: 32,
    opacity: 0.9,
  },
  successButton: {
    backgroundColor: '#fff',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
  },
  successButtonText: {
    color: '#059669',
    fontSize: 16,
    fontWeight: '700',
  },
});