import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
  Switch,
  Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import CustomSelect from '../Components/CustomSelect';
import Icon from "react-native-vector-icons/Feather";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import Toast from "react-native-toast-message";
import { useTranslation } from 'react-i18next';
import { t as i18nT } from 'i18next';

// Toast helper functions
const showSuccessToast = (message) => {
  Toast.show({
    type: 'success',
    text1: i18nT('post.toast.success'),
    text2: message,
    position: 'top',
    visibilityTime: 3000,
  });
};

const showErrorToast = (message) => {
  Toast.show({
    type: 'error',
    text1: i18nT('post.toast.error'),
    text2: message,
    position: 'top',
    visibilityTime: 3500,
  });
};

const showInfoToast = (message) => {
  Toast.show({
    type: 'info',
    text1: i18nT('post.toast.info'),
    text2: message,
    position: 'top',
    visibilityTime: 3000,
  });
};
import { getAuthToken, getUserId, getUserData } from "../services/secureAuthService";
import { getFreshAuthToken } from "../services/api";
import logger from "../utils/logger";
import { API_ENDPOINTS } from "../config/api";
import { localizedText } from '../utils/localizedText';
import { CONDITION_OPTIONS, conditionLabel } from '../utils/conditionLabel';
import { invalidateAdCaches } from '../services/queryClient';

const log = logger.create('PostForm');

// "AZ1000" / "AZ 1000" / "1000" → "1000" (the field holds the 4 digits; the server stores those).
const toPostalDigits = (v) => String(v || "").trim().replace(/^AZ[\s-]*/i, "").replace(/\D/g, "").slice(0, 4);

const Form = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const maxDescriptionLength = 1000;

  // Auth check state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // User state
  const [userId, setUserId] = useState("");
  const [username, setUsername] = useState("");
  const [authToken, setAuthToken] = useState("");

  // Location permission state
  const [locationStatus, setLocationStatus] = useState("pending"); // pending, granted, denied

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionStatus, setSubmissionStatus] = useState("");

  // Shop state
  const [userShop, setUserShop] = useState(null);
  const [hasShop, setHasShop] = useState(false);
  const [loadingShop, setLoadingShop] = useState(true);
  const [postToShop, setPostToShop] = useState(true);

  // Form state
  const [formData, setFormData] = useState({
    title: "",
    category: "",
    condition: "",
    price: "",
    description: "",
    postalCode: "",
    location: "",
    streetNo: "",
    showFullAddress: false,
    name: "",
    termsAccepted: false,
    subscribe: false,
    pictures: [],
    latitude: "",
    longitude: "",
    inputLanguage: "en",
    quantity: 1,
  });

  const [errors, setErrors] = useState({});
  const [imagePreviews, setImagePreviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isBulkListing, setIsBulkListing] = useState(false);

  // Check auth and load user data
  useEffect(() => {
    const checkAuthAndLoadUser = async () => {
      try {
        setIsCheckingAuth(true);

        const storedToken = await getAuthToken();
        const storedUserId = await getUserId();

        // If no token or userId, redirect to login
        if (!storedToken || !storedUserId) {
          showErrorToast(t('post.msg.loginToPost'));
          router.replace("/auth");
          return;
        }

        setAuthToken(storedToken);
        setUserId(storedUserId);

        const userData = await getUserData();
        log.info("User data loaded:", userData);
        if (userData) {
          // Try different possible field names for username
          const name = userData.userName || userData.username || userData.name || userData.fullName || "";
          if (name) {
            setUsername(name);
            setFormData((prev) => ({ ...prev, name: name }));
            log.info("Username set to:", name);
          } else {
            log.warn("No username found in user data");
          }
          if (userData._id && !storedUserId) {
            setUserId(userData._id);
          }
        }
      } catch (error) {
        log.error("Error loading user data:", error);
        showErrorToast(t('post.msg.authError'));
        router.replace("/auth");
      } finally {
        setIsCheckingAuth(false);
      }
    };
    checkAuthAndLoadUser();
  }, []);

  // Fetch user's shop data
  useEffect(() => {
    const fetchUserShop = async () => {
      try {
        const token = await getAuthToken();
        if (!token) {
          setHasShop(false);
          setPostToShop(false);
          setLoadingShop(false);
          return;
        }

        const res = await fetch(API_ENDPOINTS.MY_SHOP, {
          method: "GET",
          credentials: "include",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Accept": "application/json",
          },
        });

        if (res.status === 401 || res.status === 404) {
          setHasShop(false);
          setPostToShop(false);
          setLoadingShop(false);
          return;
        }

        // Check if response is JSON before parsing
        const contentType = res.headers.get("content-type");
        if (!contentType || !contentType.includes("application/json")) {
          log.warn("Shop API did not return JSON, user may not have a shop");
          setHasShop(false);
          setPostToShop(false);
          setLoadingShop(false);
          return;
        }

        const data = await res.json();

        if (data.hasShop && data.data) {
          setUserShop(data.data);
          setHasShop(true);

          // Auto-fill form with shop data
          setFormData((prev) => ({
            ...prev,
            postalCode: toPostalDigits(data.data.address?.postalCode) || prev.postalCode,
            location: data.data.address?.city || prev.location,
            streetNo: data.data.address?.street || prev.streetNo,
            latitude: data.data.location?.coordinates?.[1] || prev.latitude,
            longitude: data.data.location?.coordinates?.[0] || prev.longitude,
          }));
        } else {
          setHasShop(false);
          setPostToShop(false);
        }
      } catch (error) {
        log.warn("Error fetching shop (user may not have one):", error.message);
        setHasShop(false);
        setPostToShop(false);
      } finally {
        setLoadingShop(false);
      }
    };

    fetchUserShop();
  }, []);

  // Get geolocation with explicit permission request
  useEffect(() => {
    if (formData.latitude && formData.longitude) {
      setLocationStatus("granted");
      return;
    }

    const requestLocationPermission = async () => {
      try {
        setLocationStatus("pending");

        // First check current permission status
        const { status: existingStatus } = await Location.getForegroundPermissionsAsync();

        if (existingStatus === "granted") {
          setLocationStatus("granted");
          await fetchCurrentLocation();
          return;
        }

        // Request permission with alert
        Alert.alert(
          t('post.location.title'),
          t('post.location.message'),
          [
            {
              text: t('post.location.notNow'),
              style: "cancel",
              onPress: () => {
                setLocationStatus("denied");
                showInfoToast(t('post.msg.locationLater'));
              },
            },
            {
              text: t('post.location.enable'),
              onPress: async () => {
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (status === "granted") {
                  setLocationStatus("granted");
                  showSuccessToast(t('post.msg.locationEnabled'));
                  await fetchCurrentLocation();
                } else {
                  setLocationStatus("denied");
                  showErrorToast(t('post.msg.locationDenied'));
                }
              },
            },
          ]
        );
      } catch (error) {
        log.error("Location permission error:", error);
        setLocationStatus("denied");
      }
    };

    const fetchCurrentLocation = async () => {
      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        setFormData((prev) => ({
          ...prev,
          latitude: prev.latitude || location.coords.latitude,
          longitude: prev.longitude || location.coords.longitude,
        }));
      } catch (error) {
        log.error("Geolocation fetch error:", error);
        showErrorToast(t('post.msg.locationFailed'));
      }
    };

    requestLocationPermission();
  }, [formData.latitude, formData.longitude]);

  // Photo/camera permissions are not requested when this screen opens (that showed two system
  // prompts plus "Permission Required" alerts before the user did anything, which App Review
  // flags). The gallery uses the system photo picker, which needs no permission on iOS 14+ and
  // Android 13+; the camera asks when the camera button is tapped (handleCamera).

  // Compress image
  const compressImage = async (uri) => {
    try {
      const manipulatedImage = await manipulateAsync(
        uri,
        [{ resize: { width: 1920 } }],
        { compress: 0.8, format: SaveFormat.JPEG }
      );
      return manipulatedImage;
    } catch (error) {
      log.error("Image compression error:", error);
      throw error;
    }
  };

  // Launch camera to take a photo
  const handleCamera = async () => {
    try {
      if (formData.pictures.length >= 8) {
        showErrorToast(t('post.msg.maxPictures'));
        return;
      }

      const { status } = await ImagePicker.getCameraPermissionsAsync();
      if (status !== "granted") {
        const { status: newStatus } = await ImagePicker.requestCameraPermissionsAsync();
        if (newStatus !== "granted") {
          showErrorToast(t('post.msg.cameraPermission'));
          return;
        }
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: true,
      });

      if (!result.canceled && result.assets?.length > 0) {
        setLoading(true);
        const asset = result.assets[0];

        try {
          const uri = asset.uri;

          if (asset.fileSize && asset.fileSize / 1024 / 1024 > 2) {
            showErrorToast(t('post.msg.imageTooBig'));
            setLoading(false);
            return;
          }

          const compressed = await compressImage(uri);
          const filename = uri.split('/').pop() || `photo_${Date.now()}.jpg`;

          const imageObject = {
            uri: Platform.OS === 'ios'
              ? compressed.uri.replace('file://', '')
              : compressed.uri,
            type: 'image/jpeg',
            name: filename,
            width: compressed.width,
            height: compressed.height,
          };

          setFormData((prev) => ({
            ...prev,
            pictures: [...prev.pictures, imageObject],
          }));
          setImagePreviews((prev) => [...prev, compressed.uri]);

          const totalImages = formData.pictures.length + 1;
          showSuccessToast(t('post.msg.photoTaken', { count: totalImages }));
        } catch (error) {
          log.warn("Error processing camera image:", error);
          showErrorToast(t('post.msg.photoFailed'));
        }

        setLoading(false);
      }
    } catch (error) {
      log.error("Camera error:", error);
      setLoading(false);
      showErrorToast(t('post.msg.photoFailed'));
    }
  };

  // Show picker options (camera or gallery)
  const handleAddImage = () => {
    if (formData.pictures.length >= 8) {
      showErrorToast(t('post.msg.maxPictures'));
      return;
    }

    Alert.alert(
      t('post.addPhoto'),
      t('post.addPhotoHow'),
      [
        { text: t('post.imagePick.takePhoto'), onPress: handleCamera },
        { text: t('post.imagePick.chooseGallery'), onPress: handleImagePicker },
        { text: t('post.imagePick.cancel'), style: "cancel" },
      ]
    );
  };

  // Handle image picker (gallery)
  const handleImagePicker = async () => {
    try {
      if (formData.pictures.length >= 8) {
        showErrorToast(t('post.msg.maxPictures'));
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets) {
        setLoading(true);
        const newImages = [];
        const newPreviews = [];

        for (const asset of result.assets) {
          if (formData.pictures.length + newImages.length >= 8) {
            showErrorToast(t('post.msg.maxPictures'));
            break;
          }

          try {
            const uri = asset.uri;

            // Check file size (2MB limit)
            if (asset.fileSize && asset.fileSize / 1024 / 1024 > 2) {
              showErrorToast(t('post.msg.imageTooBig'));
              continue;
            }

            // Check dimensions
            if (asset.width > 5000 || asset.height > 5000) {
              showErrorToast(t('post.msg.imageTooLarge'));
              continue;
            }

            // Compress the image
            const compressed = await compressImage(uri);

            const filename = uri.split('/').pop() || `photo_${Date.now()}.jpg`;
            const extension = filename.toLowerCase().split('.').pop();

            let mimeType = 'image/jpeg';
            if (extension === 'png') mimeType = 'image/png';
            else if (extension === 'webp') mimeType = 'image/webp';

            const imageObject = {
              uri: Platform.OS === 'ios'
                ? compressed.uri.replace('file://', '')
                : compressed.uri,
              type: mimeType,
              name: filename,
              width: compressed.width,
              height: compressed.height,
            };

            newImages.push(imageObject);
            newPreviews.push(compressed.uri);
          } catch (error) {
            log.warn("Error processing image:", error);
            showErrorToast(t('post.msg.imageFailed'));
          }
        }

        if (newImages.length > 0) {
          setFormData((prev) => ({
            ...prev,
            pictures: [...prev.pictures, ...newImages],
          }));
          setImagePreviews((prev) => [...prev, ...newPreviews]);

          // Show success feedback
          const totalImages = formData.pictures.length + newImages.length;
          showSuccessToast(t('post.msg.imagesAdded', { added: newImages.length, count: totalImages }));
          log.info(`Images added: ${newImages.length}, Total: ${totalImages}`);
        } else {
          showInfoToast(t('post.msg.noImagesAdded'));
        }

        setLoading(false);
      }
    } catch (error) {
      log.error("Image picker error:", error);
      setLoading(false);
      showErrorToast(t('post.msg.imageFailed'));
    }
  };

  const removeImage = (indexToRemove) => {
    const updatedPictures = formData.pictures.filter((_, idx) => idx !== indexToRemove);
    const updatedPreviews = imagePreviews.filter((_, idx) => idx !== indexToRemove);

    setFormData((prev) => ({ ...prev, pictures: updatedPictures }));
    setImagePreviews(updatedPreviews);
    showInfoToast(t('post.msg.imageRemoved', { count: updatedPictures.length }));
  };

  const handleChange = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handleCheckboxChange = (name) => {
    setFormData((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const handleSubmit = async () => {
    if (!userId) {
      showErrorToast(t('post.msg.loginToPost'));
      return;
    }

    // Validation
    const currentErrors = {};
    if (!formData.title.trim()) currentErrors.title = t('post.titleRequired');
    if (formData.title.length > 24) currentErrors.title = t('post.titleTooLong');
    if (!formData.category.trim()) currentErrors.category = t('post.categoryRequired');
    if (!formData.price.trim()) currentErrors.price = t('post.priceRequired');
    else if (!/^\d+$/.test(formData.price)) currentErrors.price = t('post.priceInvalid');
    if (!formData.description.trim()) currentErrors.description = t('post.descriptionRequired');
    if (!formData.postalCode.trim()) currentErrors.postalCode = t('post.postalCodeRequired');
    // Azerbaijani postal codes are 4 digits (AZ1000); the server rejects anything else. The app
    // used to require 6 digits, so no ad could be posted.
    else if (!/^\d{4}$/.test(formData.postalCode.trim())) currentErrors.postalCode = t('post.msg.postalCode4');
    if (formData.location.length > 50) currentErrors.location = t('post.msg.locationTooLong');

    // Quantity validation
    if (!formData.quantity || formData.quantity < 1) {
      currentErrors.quantity = t('post.msg.quantityMin');
    } else if (formData.quantity > 10000) {
      currentErrors.quantity = t('post.msg.quantityMax');
    }

    setErrors(currentErrors);

    if (Object.keys(currentErrors).length > 0) {
      showErrorToast(t('post.msg.fixErrors'));
      return;
    }

    if (!formData.termsAccepted) {
      showErrorToast(t('post.msg.acceptTerms'));
      return;
    }

    if (formData.pictures.length === 0) {
      showErrorToast(t('post.msg.addPicture'));
      return;
    }

    // Get the name - ensure it's not empty
    const sellerName = formData.name || username || "User";
    if (!sellerName || sellerName.trim() === "") {
      showErrorToast(t('post.msg.nameRequired'));
      return;
    }

    // Create FormData - matching backend controller requirements
    const submitData = new FormData();

    // Required fields for backend controller
    submitData.append("user", userId);
    submitData.append("title", formData.title);
    submitData.append("category", formData.category);
    submitData.append("price", formData.price);
    submitData.append("condition", formData.condition || "");
    submitData.append("description", formData.description);
    submitData.append("postalCode", formData.postalCode);
    submitData.append("streetNo", formData.streetNo || "");
    submitData.append("name", sellerName);
    submitData.append("termsAccepted", String(formData.termsAccepted));
    submitData.append("offerType", "offer");
    submitData.append("showFullAddress", String(formData.showFullAddress));
    submitData.append("subscribe", String(formData.subscribe));
    submitData.append("quantity", String(formData.quantity || 1));
    submitData.append("latitude", String(formData.latitude || ""));
    submitData.append("longitude", String(formData.longitude || ""));
    submitData.append("inputLanguage", formData.inputLanguage || "en");

    // Optional fields
    submitData.append("isBuy", "false");
    submitData.append("isSell", "false");

    // Add shop-related fields
    if (hasShop && postToShop && userShop) {
      submitData.append("shop", userShop._id);
      submitData.append("listingType", "shop");
    } else {
      submitData.append("listingType", "individual");
    }

    try {
      setLoading(true);
      setIsSubmitting(true);
      setSubmissionStatus(t('post.status.preparing'));

      log.info("=== SUBMIT START ===");
      log.info("Pictures count:", formData.pictures.length);

      // Append pictures - backend expects field name "pictures"
      for (let index = 0; index < formData.pictures.length; index++) {
        const pic = formData.pictures[index];
        setSubmissionStatus(t('post.status.processingN', { n: index + 1, total: formData.pictures.length }));
        log.info(`Image ${index}:`, {
          uri: pic.uri?.substring(0, 100),
          type: pic.type,
          name: pic.name,
          hasUri: !!pic.uri,
        });

        try {
          if (Platform.OS === 'web') {
            const response = await fetch(pic.uri);
            const blob = await response.blob();
            const file = new File([blob], pic.name, { type: pic.type });
            submitData.append("pictures", file);
          } else {
            // For React Native, ensure proper URI format
            // Keep file:// and Android content:// URIs as-is; only bare paths need the scheme.
            const imageUri = pic.uri.startsWith('/') ? `file://${pic.uri}` : pic.uri;
            submitData.append("pictures", {
              uri: imageUri,
              type: pic.type || 'image/jpeg',
              name: pic.name || `photo_${index}.jpg`,
            });
          }
          log.info(`Image ${index} appended to FormData`);
        } catch (imgError) {
          log.error(`CRASH at image ${index}:`, imgError.message, imgError);
          showErrorToast(t('post.msg.imageNFailed', { n: index + 1 }));
          setLoading(false);
          setIsSubmitting(false);
          return;
        }
      }

      log.info("All images appended, getting auth token...");
      setSubmissionStatus(t('post.uploadingServer'));

      // Fresh token (refreshed if it expired while the form was open)
      const currentToken = await getFreshAuthToken();

      // Headers for multipart/form-data - don't set Content-Type, let fetch handle it
      const headers = {};
      if (currentToken) {
        headers['Authorization'] = `Bearer ${currentToken}`;
      } else {
        log.error("No auth token available!");
        showErrorToast(t('post.msg.loginAgain'));
        setLoading(false);
        setIsSubmitting(false);
        return;
      }

      const endpoint = API_ENDPOINTS.ADD_PRODUCT;
      log.info("Submitting to:", endpoint);
      log.info("Form fields:", {
        user: userId,
        title: formData.title,
        category: formData.category,
        price: formData.price,
        pictureCount: formData.pictures.length,
        listingType: hasShop && postToShop ? "shop" : "individual",
        shopId: hasShop && postToShop ? userShop?._id : "none",
      });

      // Add timeout to prevent hanging
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        log.error("Upload timed out after 60s");
        controller.abort();
      }, 60000);

      log.info("Calling fetch...");
      const response = await fetch(endpoint, {
        method: "POST",
        headers: headers,
        body: submitData,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      log.info("Response received, status:", response.status);
      setSubmissionStatus(t('post.status.response'));

      const contentType = response.headers.get("content-type");
      log.info("Response content-type:", contentType);

      if (contentType && contentType.includes("application/json")) {
        const result = await response.json();
        log.info("Response JSON:", JSON.stringify(result).substring(0, 200));

        if (response.ok) {
          setSubmissionStatus(t('post.status.done'));
          const successMessage = hasShop && postToShop
            ? t('post.msg.addedToShop')
            : t('post.uploadSuccess');
          showSuccessToast(successMessage);
          invalidateAdCaches(); // the new ad shows in My Ads, the home feed and the shop now

          // Reset form
          setFormData({
            title: "",
            category: "",
            condition: "",
            price: "",
            description: "",
            postalCode: hasShop && userShop ? toPostalDigits(userShop.address?.postalCode) : "",
            location: hasShop && userShop ? userShop.address?.city || "" : "",
            streetNo: hasShop && userShop ? userShop.address?.street || "" : "",
            showFullAddress: false,
            name: username,
            termsAccepted: false,
            subscribe: false,
            pictures: [],
            latitude: formData.latitude,
            longitude: formData.longitude,
            inputLanguage: "en",
            quantity: 1,
          });
          setImagePreviews([]);
          setIsBulkListing(false);
          router.back();
        } else {
          log.error("Server error:", result);
          showErrorToast(result.message || t('post.msg.publishFailed'));
        }
      } else {
        const errorText = await response.text();
        log.error("Non-JSON response:", response.status, errorText?.substring(0, 300));
        showErrorToast(t('post.msg.serverError', { status: response.status }));
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        log.error("Upload timed out - server may be unreachable");
        showErrorToast(t('post.uploadTimeout'));
      } else {
        log.error("Submit CRASH:", error.message);
        log.error("Error stack:", error.stack);
        showErrorToast(t('post.msg.networkError'));
      }
    } finally {
      log.info("=== SUBMIT END ===");
      setLoading(false);
      setIsSubmitting(false);
      setSubmissionStatus("");
    }
  };

  // Loading state while checking auth or fetching shop
  if (isCheckingAuth || loadingShop) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#008235" />
        <Text style={styles.loadingText}>
          {isCheckingAuth ? "Checking authentication..." : "Loading..."}
        </Text>
      </View>
    );
  }

  return (
    <>
      {/* Submission Loading Overlay */}
      <Modal
        visible={isSubmitting}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        // Android back: ignore while the ad is uploading (the request can't be cancelled midway).
        onRequestClose={() => {}}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ActivityIndicator size="large" color="#008235" />
            <Text style={styles.modalTitle}>{t('post.publishingTitle')}</Text>
            <Text style={styles.modalStatus}>{submissionStatus}</Text>
            <Text style={styles.modalHint}>{t('post.publishingNote')}</Text>
          </View>
        </View>
      </Modal>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        // iOS: scroll the focused field above the keyboard (no-op on Android).
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Icon name="arrow-left" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('post.title')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.formContainer}>
        {/* Shop Toggle */}
        {hasShop && userShop && (
          <View style={styles.shopToggleSection}>
            <View style={styles.shopInfo}>
              <View style={styles.shopIconContainer}>
                <Ionicons name="storefront" size={24} color="#008235" />
              </View>
              <View style={styles.shopDetails}>
                <Text style={styles.shopName}>
                  {localizedText(userShop.shopName) || t('post.shop.yourShop')}
                </Text>
                <Text style={styles.shopHint}>
                  {postToShop
                    ? t('post.shop.toShop')
                    : t('post.shop.individually')}
                </Text>
              </View>
            </View>
            <View style={styles.toggleContainer}>
              <Text style={[styles.toggleLabel, !postToShop && styles.toggleLabelActive]}>
                {t('post.shop.individual')}
              </Text>
              <Switch
                value={postToShop}
                onValueChange={setPostToShop}
                trackColor={{ false: "#D1D5DB", true: "#86efac" }}
                thumbColor={postToShop ? "#008235" : "#9CA3AF"}
              />
              <Text style={[styles.toggleLabel, postToShop && styles.toggleLabelActive]}>
                {t('product.shopBadge')}
              </Text>
            </View>
          </View>
        )}

        {/* Ad Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('post.sectionAdDetails')}</Text>

          {/* Input Language */}
          <View style={styles.inputContainer}>
            <CustomSelect
              label={t('post.inputLanguageLabel')}
              value={formData.inputLanguage}
              onChange={(value) => handleChange("inputLanguage", value)}
              options={[
                { label: 'English', value: 'en' },
                { label: 'Azərbaycan', value: 'az' },
                { label: 'Русский', value: 'ru' },
              ]}
              placeholder={t('post.selectLanguage')}
            />
          </View>

          {/* Title */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>
              {t('post.fields.title')} <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={[styles.input, errors.title && styles.inputError]}
              value={formData.title}
              onChangeText={(text) => handleChange("title", text)}
              placeholder={t('post.titlePlaceholder')}
              placeholderTextColor="#9CA3AF"
              maxLength={24}
            />
            {errors.title && <Text style={styles.errorText}>{errors.title}</Text>}
            <Text style={styles.helperText}>{t('post.titleCharsLeft', { count: 24 - formData.title.length })}</Text>
          </View>

          {/* Category */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>
              {t('post.fields.category')} <Text style={styles.required}>*</Text>
            </Text>
            <CustomSelect
              value={formData.category}
              onChange={(value) => handleChange("category", value)}
              placeholder={t('post.categoryPlaceholder')}
              error={errors.category}
              options={[
                { label: t('post.categories.cars'),        value: 'Cars & Motorcycles' },
                { label: t('post.categories.realEstate'),  value: 'Real Estate' },
                { label: t('post.categories.jobs'),        value: 'Jobs' },
                { label: t('post.categories.household'),   value: 'Household & Furniture' },
                { label: t('post.categories.electronics'), value: 'Electronics' },
                { label: t('post.categories.leisure'),     value: 'Leisure, Hobby & Neighborhood' },
                { label: t('post.categories.service'),     value: 'Service' },
                { label: t('post.categories.other'),       value: 'Other' },
              ]}
            />
            {errors.category && <Text style={styles.errorText}>{errors.category}</Text>}
          </View>

          {/* Price */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>
              {t('post.fields.price')} <Text style={styles.required}>*</Text>
            </Text>
            <View style={styles.priceInputContainer}>
              <TextInput
                style={[styles.input, styles.priceInput, errors.price && styles.inputError]}
                value={formData.price}
                onChangeText={(text) => handleChange("price", text)}
                placeholder="0"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
              />
              <Text style={styles.currency}>₼</Text>
            </View>
            {errors.price && <Text style={styles.errorText}>{errors.price}</Text>}
          </View>

          {/* Quantity Section */}
          <View style={styles.quantitySection}>
            <View style={styles.quantityHeader}>
              <Text style={styles.quantityLabel}>{t('post.unitsLabel')}</Text>
              <View style={styles.bulkToggle}>
                <Text style={[styles.toggleLabel, !isBulkListing && styles.toggleLabelActive]}>
                  {t('post.single')}
                </Text>
                <Switch
                  value={isBulkListing}
                  onValueChange={(value) => {
                    setIsBulkListing(value);
                    if (!value) {
                      setFormData((prev) => ({ ...prev, quantity: 1 }));
                    }
                  }}
                  trackColor={{ false: "#D1D5DB", true: "#86efac" }}
                  thumbColor={isBulkListing ? "#008235" : "#9CA3AF"}
                />
                <Text style={[styles.toggleLabel, isBulkListing && styles.toggleLabelActive]}>
                  {t('post.bulk')}
                </Text>
              </View>
            </View>

            {isBulkListing ? (
              <View style={styles.inputContainer}>
                <TextInput
                  style={[styles.input, errors.quantity && styles.inputError]}
                  value={formData.quantity.toString()}
                  onChangeText={(text) => handleChange("quantity", parseInt(text) || 1)}
                  placeholder={t('post.unitsPlaceholder')}
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                />
                {errors.quantity && <Text style={styles.errorText}>{errors.quantity}</Text>}
                <Text style={styles.helperText}>{t('post.unitsHint')}</Text>
              </View>
            ) : (
              <View style={styles.singleUnitDisplay}>
                <View style={styles.unitBadge}>
                  <Text style={styles.unitBadgeText}>1</Text>
                </View>
                <Text style={styles.singleUnitText}>{t('post.unitNote')}</Text>
              </View>
            )}
          </View>

          {/* Condition */}
          <View style={styles.inputContainer}>
            <CustomSelect
              label={t('post.conditionLabel')}
              value={formData.condition}
              onChange={(value) => handleChange("condition", value)}
              placeholder={t('post.conditionPlaceholder')}
              options={CONDITION_OPTIONS.map((o) => ({ label: conditionLabel(o.value), value: o.value }))}
            />
          </View>

          {/* Description */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>
              {t('post.fields.description')} <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={[styles.input, styles.textArea, errors.description && styles.inputError]}
              value={formData.description}
              onChangeText={(text) => handleChange("description", text)}
              placeholder={t('post.descriptionPlaceholder')}
              placeholderTextColor="#9CA3AF"
              multiline
              numberOfLines={4}
              maxLength={maxDescriptionLength}
            />
            <Text style={styles.helperText}>
              {t('post.titleCharsLeft', { count: maxDescriptionLength - formData.description.length })}
            </Text>
            {errors.description && <Text style={styles.errorText}>{errors.description}</Text>}
          </View>
        </View>

        {/* Upload Pictures */}
        <View style={styles.section}>
          <View style={styles.picturesHeader}>
            <Text style={styles.label}>
              {t('post.fields.pictures')} <Text style={styles.required}>*</Text>
            </Text>
            {imagePreviews.length > 0 && (
              <View style={styles.imageCountBadge}>
                <Ionicons name="images" size={14} color="#008235" />
                <Text style={styles.imageCountText}>
                  {t('post.pics.attachedShort', { count: imagePreviews.length })}
                </Text>
              </View>
            )}
          </View>

          {/* Success Banner when images are attached */}
          {imagePreviews.length > 0 && (
            <View style={styles.imageSuccessBanner}>
              <Ionicons name="checkmark-circle" size={24} color="#008235" />
              <View style={styles.imageSuccessBannerText}>
                <Text style={styles.imageSuccessTitle}>
                  {t('post.pics.attached', { count: imagePreviews.length })}
                </Text>
                <Text style={styles.imageSuccessSubtitle}>
                  {t('post.pics.scrollHint')}
                </Text>
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.uploadBox,
              imagePreviews.length > 0 && styles.uploadBoxWithImages,
            ]}
            onPress={handleAddImage}
            disabled={loading}
          >
            {loading ? (
              <View style={styles.uploadContent}>
                <ActivityIndicator size="large" color="#008235" />
                <Text style={styles.uploadText}>{t('post.processingImages')}</Text>
              </View>
            ) : (
              <View style={styles.uploadContent}>
                <Icon
                  name={imagePreviews.length > 0 ? "plus-circle" : "upload-cloud"}
                  size={40}
                  color={imagePreviews.length > 0 ? "#008235" : "#9CA3AF"}
                />
                <Text
                  style={[
                    styles.uploadText,
                    imagePreviews.length > 0 && styles.uploadTextActive,
                  ]}
                >
                  {imagePreviews.length > 0
                    ? t('post.pics.addMore')
                    : t('post.pics.upload')}
                </Text>
                <Text style={styles.uploadSubtext}>
                  {imagePreviews.length > 0
                    ? t('post.pics.slotsLeft', { count: 8 - imagePreviews.length })
                    : t('post.pics.limits')}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {imagePreviews.length > 0 && (
            <>
              <View style={styles.attachedImagesHeader}>
                <Text style={styles.attachedImagesLabel}>{t('post.pics.previews')}</Text>
              </View>
              <View style={styles.imageGrid}>
                {imagePreviews.map((uri, idx) => (
                  <View key={idx} style={styles.imagePreviewContainer}>
                    <Image
                      source={{ uri }}
                      style={styles.imagePreview}
                      resizeMode="cover"
                      onError={(e) => log.warn('Image preview error:', e.nativeEvent?.error)}
                    />
                    <View style={styles.imageIndexBadge}>
                      <Text style={styles.imageIndexText}>{idx + 1}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeButton}
                      onPress={() => removeImage(idx)}
                    >
                      <Icon name="x" size={16} color="white" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          )}
        </View>

        {/* Location */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {t('product.location')}
            {hasShop && postToShop && (
              <Text style={styles.autoFillHint}> ({t('post.autoFilledShop')})</Text>
            )}
          </Text>

          <View style={styles.row}>
            <View style={[styles.inputContainer, styles.flex1]}>
              <Text style={styles.label}>
                {t('post.fields.postalCode')} <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[styles.input, errors.postalCode && styles.inputError]}
                value={formData.postalCode}
                onChangeText={(text) => handleChange("postalCode", toPostalDigits(text))}
                placeholder="1000"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                maxLength={4}
              />
              {errors.postalCode && <Text style={styles.errorText}>{errors.postalCode}</Text>}
            </View>

            <View style={[styles.inputContainer, styles.flex1]}>
              <Text style={styles.label}>{t('post.cityLabel')}</Text>
              <TextInput
                style={[styles.input, errors.location && styles.inputError]}
                value={formData.location}
                onChangeText={(text) => handleChange("location", text)}
                placeholder={t('post.cityPlaceholder')}
                placeholderTextColor="#9CA3AF"
                maxLength={50}
              />
              {errors.location && <Text style={styles.errorText}>{errors.location}</Text>}
            </View>
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>{t('post.streetLabel')}</Text>
            <TextInput
              style={styles.input}
              value={formData.streetNo}
              onChangeText={(text) => handleChange("streetNo", text)}
              placeholder={t('post.streetPlaceholder')}
              placeholderTextColor="#9CA3AF"
            />
          </View>

          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => handleCheckboxChange("showFullAddress")}
          >
            <View style={[styles.checkbox, formData.showFullAddress && styles.checkboxChecked]}>
              {formData.showFullAddress && <Icon name="check" size={16} color="white" />}
            </View>
            <Text style={styles.checkboxLabel}>{t('post.showFullAddress')}</Text>
          </TouchableOpacity>
        </View>

        {/* Your Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('post.yourDetails')}</Text>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>{t('post.nameLabel')}</Text>
            <TextInput
              style={[styles.input, styles.disabledInput]}
              value={username}
              editable={false}
            />
            <Text style={styles.helperText}>{t('post.nameNote')}</Text>
          </View>

          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => handleCheckboxChange("subscribe")}
          >
            <View style={[styles.checkbox, formData.subscribe && styles.checkboxChecked]}>
              {formData.subscribe && <Icon name="check" size={16} color="white" />}
            </View>
            <Text style={styles.checkboxLabel}>{t('post.subscribeUpdates')}</Text>
          </TouchableOpacity>
        </View>

        {/* Terms & Conditions */}
        <View style={[styles.section, styles.termsSection]}>
          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => handleCheckboxChange("termsAccepted")}
          >
            <View style={[styles.checkbox, formData.termsAccepted && styles.checkboxChecked]}>
              {formData.termsAccepted && <Icon name="check" size={16} color="white" />}
            </View>
            <Text style={styles.checkboxLabel}>{t('post.acceptTerms')}</Text>
          </TouchableOpacity>
          <Text style={styles.termsText}>
            {t('post.termsNote')}
          </Text>
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <View style={styles.submitButtonContent}>
              {hasShop && postToShop && (
                <Ionicons name="storefront" size={20} color="white" style={{ marginRight: 8 }} />
              )}
              <Text style={styles.submitButtonText}>
                {hasShop && postToShop ? t('post.publishToShop') : t('post.publishButton')}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Create Shop CTA */}
        {!hasShop && (
          <View style={styles.createShopCTA}>
            <View style={styles.shopIconContainer}>
              <Ionicons name="storefront" size={24} color="#008235" />
            </View>
            <View style={styles.createShopContent}>
              <Text style={styles.createShopTitle}>{t('post.shop.ctaTitle')}</Text>
              <Text style={styles.createShopText}>
                {t('post.shop.ctaText')}
              </Text>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  scrollContent: {
    paddingBottom: 120,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F9FAFB",
  },
  loadingText: {
    marginTop: 12,
    color: "#6B7280",
    fontSize: 14,
  },
  header: {
    backgroundColor: "#008235",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "bold",
  },
  formContainer: {
    padding: 16,
    maxWidth: 800,
    alignSelf: "center",
    width: "100%",
  },
  section: {
    backgroundColor: "white",
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    color: "#008235",
  },
  autoFillHint: {
    fontSize: 12,
    fontWeight: "400",
    color: "#6B7280",
  },
  shopToggleSection: {
    backgroundColor: "#ECFDF5",
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  shopInfo: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  shopIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#D1FAE5",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  shopDetails: {
    flex: 1,
  },
  shopName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1F2937",
  },
  shopHint: {
    fontSize: 13,
    color: "#6B7280",
    marginTop: 2,
  },
  toggleContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  toggleLabel: {
    fontSize: 13,
    color: "#9CA3AF",
    fontWeight: "500",
  },
  toggleLabelActive: {
    color: "#008235",
  },
  bulkToggle: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  quantitySection: {
    backgroundColor: "#ECFDF5",
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
  },
  quantityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  quantityLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1F2937",
  },
  singleUnitDisplay: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  unitBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#D1FAE5",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  unitBadgeText: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#008235",
  },
  singleUnitText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#374151",
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 8,
    color: "#374151",
  },
  required: {
    color: "#DC2626",
  },
  input: {
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: "white",
    color: "#1F2937",
  },
  inputError: {
    borderColor: "#DC2626",
  },
  disabledInput: {
    backgroundColor: "#F3F4F6",
    color: "#6B7280",
  },
  textArea: {
    height: 100,
    textAlignVertical: "top",
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "white",
  },
  picker: {
    height: 50,
  },
  priceInputContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  priceInput: {
    flex: 1,
  },
  currency: {
    marginLeft: 12,
    color: "#6B7280",
    fontSize: 18,
    fontWeight: "600",
  },
  errorText: {
    color: "#DC2626",
    fontSize: 12,
    marginTop: 4,
  },
  helperText: {
    color: "#6B7280",
    fontSize: 12,
    marginTop: 4,
  },
  uploadBox: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#D1D5DB",
    borderRadius: 12,
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 150,
    backgroundColor: "#FAFAFA",
  },
  uploadContent: {
    alignItems: "center",
  },
  uploadText: {
    color: "#6B7280",
    fontSize: 14,
    marginTop: 8,
  },
  uploadSubtext: {
    color: "#9CA3AF",
    fontSize: 12,
    marginTop: 4,
  },
  imageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },
  imagePreviewContainer: {
    width: "48%",
    aspectRatio: 1,
    position: "relative",
    borderRadius: 8,
    overflow: "hidden",
  },
  imagePreview: {
    width: "100%",
    height: "100%",
  },
  removeButton: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 2,
    borderColor: "#D1D5DB",
    borderRadius: 4,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: "#008235",
    borderColor: "#008235",
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 14,
    color: "#374151",
  },
  termsSection: {
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    paddingTop: 16,
  },
  termsText: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 8,
  },
  submitButton: {
    backgroundColor: "#008235",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginVertical: 16,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  submitButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  createShopCTA: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ECFDF5",
    padding: 16,
    borderRadius: 12,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  createShopContent: {
    flex: 1,
    marginLeft: 12,
  },
  createShopTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1F2937",
  },
  createShopText: {
    fontSize: 13,
    color: "#6B7280",
    marginTop: 2,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContent: {
    backgroundColor: "white",
    padding: 32,
    borderRadius: 16,
    alignItems: "center",
    marginHorizontal: 32,
    minWidth: 280,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1F2937",
    marginTop: 16,
    marginBottom: 8,
  },
  modalStatus: {
    fontSize: 14,
    color: "#008235",
    textAlign: "center",
    marginBottom: 8,
  },
  modalHint: {
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
  },
  // Pictures header styles
  picturesHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  imageCountBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  imageCountText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#008235",
    marginLeft: 4,
  },
  uploadBoxWithImages: {
    borderColor: "#008235",
    backgroundColor: "#F0FDF4",
  },
  uploadTextActive: {
    color: "#008235",
    fontWeight: "500",
  },
  attachedImagesHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    marginBottom: 8,
  },
  attachedImagesText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#008235",
    marginLeft: 6,
  },
  imageIndexBadge: {
    position: "absolute",
    bottom: 4,
    left: 4,
    backgroundColor: "rgba(0, 130, 53, 0.9)",
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  imageIndexText: {
    fontSize: 11,
    fontWeight: "bold",
    color: "white",
  },
  // Image success banner
  imageSuccessBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#D1FAE5",
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  imageSuccessBannerText: {
    marginLeft: 12,
    flex: 1,
  },
  imageSuccessTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#065F46",
  },
  imageSuccessSubtitle: {
    fontSize: 12,
    color: "#047857",
    marginTop: 2,
  },
  attachedImagesLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#374151",
  },
});

export default Form;
