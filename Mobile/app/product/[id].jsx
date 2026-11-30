import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  Alert,
  Share,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { like, unlike } from '../../Store/wishSlice';
import { useAuthStore } from '../../Store/authStore';
import { withErrorBoundary } from '../../Components/ErrorBoundary';
import { Ionicons } from '@expo/vector-icons';
import SkeletonLoader from '../../Components/SkeletonLoader';
import PaymentDialog from '../../Components/PaymentDialog';
import logger from '../../utils/logger';
import api from '../../services/api';
import {
  useProductDetail,
  useRelatedProducts,
  useInvalidateShop,
  useShopDetail,
  useFollowsUser,
  productKeys,
} from '../../hooks/useProductQuery';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { enqueue, flush } from '../../services/mutationQueue';

// New Components
import { ReviewSection } from '../../Components/reviews';
import { ShopBanner } from '../../Components/shop';
import { StockBadge } from '../../Components/product';
import { ProductLocationMap } from '../../Components/map';

const { width } = Dimensions.get('window');
import { API_ENDPOINTS, IMAGE_BASE_URL, WEB_LINKS } from '../../config/api';
import { localizedText } from '../../utils/localizedText';
import { conditionLabel, conditionTitle } from '../../utils/conditionLabel';

const getLocalizedText = (field) => localizedText(field);

// Memoized Image Component — expo-image gives disk caching (RN's Image only
// caches in memory per-session), so repeat visits to a product load instantly
// and use less data instead of re-downloading every photo each time.
const ProductImage = React.memo(function ProductImage({ uri, style, resizeMode }) {
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit={resizeMode}
      transition={200}
      cachePolicy="disk"
    />
  );
});

// Memoized Related Product Item
const RelatedProductItem = React.memo(function RelatedProductItem({ item, onPress, displayPostalCode }) {
  return (
    <TouchableOpacity style={styles.relatedItem} onPress={onPress}>
      <ProductImage
        uri={`${IMAGE_BASE_URL}/${item.pictures?.[0]?.replace(/\\/g, '/') || 'uploads/placeholder.jpg'}`}
        style={styles.relatedImage}
        resizeMode="cover"
      />
      <View style={styles.relatedInfo}>
        <Text style={styles.relatedTitle} numberOfLines={2}>
          {getLocalizedText(item.title)}
        </Text>
        <Text style={styles.relatedPrice}>₼ {item.price?.toLocaleString()}</Text>
        <View style={styles.relatedMeta}>
          <Ionicons name="location-outline" size={12} color="#6b7280" />
          <Text style={styles.relatedLocation}>
            {item.postalCode || displayPostalCode}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

// Thumbnail Gallery Component
const ThumbnailGallery = React.memo(function ThumbnailGallery({ pictures, currentIndex, onSelect }) {
  if (!pictures || pictures.length <= 1) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.thumbnailContainer}
    >
      {pictures.map((pic, idx) => (
        <TouchableOpacity
          key={idx}
          onPress={() => onSelect(idx)}
          style={[
            styles.thumbnail,
            currentIndex === idx && styles.thumbnailActive,
          ]}
        >
          <Image
            source={{ uri: `${IMAGE_BASE_URL}/${pic.replace(/\\/g, '/')}` }}
            style={styles.thumbnailImage}
            contentFit="cover"
            cachePolicy="disk"
          />
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
});

function ProductDetail() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { t } = useTranslation();
  const dispatch = useDispatch();

  const { wishlist } = useSelector((state) => state.wishlist);
  const { user, isAuthenticated, updateUser } = useAuthStore();

  const {
    data: product,
    isPending: loading,
    // Showing the tapped card's ad while the full ad loads: buying, messaging and following
    // wait for the full ad (owner, stock).
    isPlaceholderData: partial,
    isError,
    error: productError,
    refetch: refetchProduct,
  } = useProductDetail(id);
  const queryClient = useQueryClient();

  const [refreshing, setRefreshing] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);

  const invalidateShop = useInvalidateShop();
  const { isOffline, wasOffline } = useNetworkStatus();

  // Flush queued follow mutations when connection is restored
  useEffect(() => {
    if (!wasOffline || !user) return;

    flush({
      SHOP_FOLLOW_TOGGLE: async ({ shopId }) => {
        await api.post(API_ENDPOINTS.FOLLOW_SHOP(shopId));
        invalidateShop(shopId);
      },
    });
  }, [wasOffline, user]);

  const isWishlisted = useMemo(
    () => wishlist.some((item) => item._id === product?._id),
    [wishlist, product?._id]
  );

  // Related products — enabled once we have the product category
  const categoryName = product?.category ? getLocalizedText(product.category) : null;
  const { data: relatedProducts = [] } = useRelatedProducts(categoryName, id);

  // Pull to refresh — invalidates cache and re-fetches
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetchProduct();
    setRefreshing(false);
  }, [refetchProduct]);

  // Show error alert when product fetch fails
  useEffect(() => {
    if (isError && productError) {
      const msg = productError.name === 'AbortError'
        ? t('product.timeout')
        : productError.message || t('product.loadFailed');
      Alert.alert(t('product.errorTitle'), msg);
    }
  }, [isError, productError]);

  const ownerId = useMemo(
    () => product?.owner?._id || product?.owner || null,
    [product?.owner]
  );
  // Defined before the handlers below use it (it was declared after them).
  const isShopProduct = !!(product?.listingType === 'shop' && product?.shop);
  const followShopId = !partial && isShopProduct ? product.shop._id : null;

  // Follow status, cached (the shop's followers, or the user-follows-user check).
  const { data: followedShop } = useShopDetail(user ? followShopId : null);
  const { data: followsOwner } = useFollowsUser(
    !partial && !isShopProduct ? user?._id : null,
    ownerId
  );
  useEffect(() => {
    if (!user) return;
    if (followShopId && followedShop) {
      const followers = followedShop.followers || [];
      setIsFollowing(followers.some((f) => (f._id || f) === user._id));
    } else if (!followShopId && followsOwner !== undefined) {
      setIsFollowing(followsOwner);
    }
  }, [user, followShopId, followedShop, followsOwner]);

  // After a follow/unfollow: the server's answer, also kept in the cache.
  const checkFollowStatus = useCallback(async (followerId, followingId) => {
    try {
      const { data } = await api.get(API_ENDPOINTS.CHECK_FOLLOW(followerId, followingId));
      const following = !!data?.isFollowing;
      setIsFollowing(following);
      queryClient.setQueryData(productKeys.followsUser(followerId, followingId), following);
    } catch (err) {
      logger.error('Error checking follow status', err);
    }
  }, [queryClient]);

  // Refresh user data (wallet balance, etc.)
  const refreshUserData = useCallback(async () => {
    if (!user?._id) return;

    try {
      const { data } = await api.get(API_ENDPOINTS.USER_DATA(user._id));
      // /userdata/:id responds { message, data: user }
      const freshUser = data?.data || data?.user;
      if (freshUser?._id) {
        updateUser?.(freshUser);
      }
    } catch (err) {
      logger.error('Failed to refresh user data:', err);
    }
  }, [user?._id, updateUser]);

  // Memoized handlers
  const handleAddToWatchlist = useCallback(() => {
    if (!isAuthenticated) {
      Alert.alert(
        t('wishlist.loginRequired'),
        t('product.loginToWatchlist'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('auth.loginTab'), onPress: () => router.push('/auth') }
        ]
      );
      return;
    }

    if (isWishlisted) {
      dispatch(unlike(product));
      Alert.alert(t('myAds.successTitle'), t('product.removedFromWatchlist'));
    } else {
      dispatch(like(product));
      Alert.alert(t('myAds.successTitle'), t('product.addedToWatchlist'));
    }
  }, [isAuthenticated, isWishlisted, product, dispatch, router]);

  // Enhanced handleBuyNow with validation
  const handleBuyNow = useCallback(() => {
    if (!isAuthenticated) {
      Alert.alert(
        t('wishlist.loginRequired'),
        t('product.loginToBuy'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('auth.loginTab'), onPress: () => router.push('/auth') }
        ]
      );
      return;
    }

    if (!product) {
      Alert.alert(t('product.errorTitle'), t('product.notAvailable'));
      return;
    }

    const productOwnerId = product?.owner?._id || product?.owner;
    if (!productOwnerId) {
      Alert.alert(t('product.errorTitle'), t('product.sellerMissing'));
      return;
    }

    if (user._id === productOwnerId) {
      Alert.alert(t('product.noticeTitle'), t('product.ownProductBuy'));
      return;
    }

    if (!product.price || product.price <= 0) {
      Alert.alert(t('product.errorTitle'), t('product.invalidPrice'));
      return;
    }

    // Check stock
    if (product.quantity !== undefined && product.quantity <= 0) {
      Alert.alert(t('product.outOfStock'), t('product.outOfStockMessage'));
      return;
    }

    setShowPaymentDialog(true);
  }, [isAuthenticated, product, user, router]);

  // Enhanced payment success handler
  const handlePaymentSuccess = useCallback(async (amount) => {
    logger.log('Payment successful for amount:', amount);

    Alert.alert(
      `🎉 ${t('product.paymentSuccessTitle')}`,
      t('product.paymentSuccessMessage', { amount: amount.toLocaleString() }),
      [
        {
          text: t('myAds.ok'),
          onPress: () => {
            refreshUserData();
          }
        }
      ]
    );

    setShowPaymentDialog(false);

    setTimeout(() => {
      refetchProduct();
    }, 500);
  }, [refreshUserData, refetchProduct]);

  const handleSendMessage = useCallback(async () => {
    if (!isAuthenticated) {
      Alert.alert(
        t('wishlist.loginRequired'),
        t('product.loginToMessage'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('auth.loginTab'), onPress: () => router.push('/auth') }
        ]
      );
      return;
    }

    const productOwnerId = product?.owner?._id || product?.owner;
    if (!productOwnerId) {
      Alert.alert(t('product.errorTitle'), t('product.sellerMissing'));
      return;
    }

    if (user._id === productOwnerId) {
      Alert.alert(t('product.noticeTitle'), t('product.ownProductMessage'));
      return;
    }

    try {
      const { data } = await api.post(API_ENDPOINTS.CHAT_GET_OR_CREATE, {
        senderId: user._id,
        receiverId: productOwnerId,
      });

      if (!data.success) {
        Alert.alert(t('product.errorTitle'), data.message || t('product.chatFailed'));
        return;
      }

      const conversationId = data.conversation._id;

      await api.post(API_ENDPOINTS.CHAT_SEND_MESSAGE, {
        conversationId,
        senderId: user._id,
        text: t('product.chatFirstMessage', { title: getLocalizedText(product.title) }),
      });

      router.push({
        pathname: '/Chat/chat',
        params: {
          conversationId,
          receiverUsername: product.owner?.username || productOwnerId
        }
      });
    } catch (err) {
      logger.error('Error starting chat:', err);
      Alert.alert(t('product.errorTitle'), t('product.chatFailed'));
    }
  }, [isAuthenticated, product, user, router]);

  const handleFollowToggle = useCallback(async () => {
    if (!isAuthenticated || !ownerId) {
      Alert.alert(
        t('wishlist.loginRequired'),
        t('product.loginToFollow'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('auth.loginTab'), onPress: () => router.push('/auth') }
        ]
      );
      return;
    }

    setFollowLoading(true);

    try {
      if (isShopProduct && product?.shop?._id) {
        // Offline — queue for when connection returns, optimistically update UI
        if (isOffline) {
          await enqueue('SHOP_FOLLOW_TOGGLE', { shopId: product.shop._id });
          setIsFollowing((prev) => !prev);
          Alert.alert(t('product.savedOffline'), t('product.savedOfflineMessage'));
          return;
        }

        const { data: result } = await api.post(API_ENDPOINTS.FOLLOW_SHOP(product.shop._id));

        if (result.success !== false) {
          setIsFollowing(result.isFollowing);
          invalidateShop(product.shop._id);
          Alert.alert(t('myAds.successTitle'), result.isFollowing ? t('product.followed') : t('product.unfollowed'));
        } else {
          Alert.alert(t('product.errorTitle'), result.message || t('product.followFailed'));
        }
      } else {
        const endpoint = isFollowing
          ? API_ENDPOINTS.UNFOLLOW(ownerId)
          : API_ENDPOINTS.FOLLOW(ownerId);

        const { data: result } = await api.post(endpoint, { followerId: user._id });

        if (result.success !== false) {
          await checkFollowStatus(user._id, ownerId);
          Alert.alert(t('myAds.successTitle'), isFollowing ? t('product.unfollowed') : t('product.followed'));
        } else {
          Alert.alert(t('product.errorTitle'), result.message || t('product.followFailed'));
        }
      }
    } catch (err) {
      logger.error('Follow/Unfollow error:', err);
      Alert.alert(t('product.errorTitle'), t('product.genericError'));
    } finally {
      setFollowLoading(false);
    }
  }, [isAuthenticated, ownerId, isFollowing, isShopProduct, isOffline, product?.shop?._id, user, checkFollowStatus, invalidateShop, router]);

  const handleShare = useCallback(async () => {
    try {
      const productTitle = getLocalizedText(product.title);
      // Website page (the API URL used before opened raw JSON).
      const productUrl = WEB_LINKS.product(id);

      await Share.share({
        message: `${t('product.shareMessage', { title: productTitle, price: product.price?.toLocaleString() })}\n\n${productUrl}`,
        title: productTitle,
      });
    } catch (error) {
      logger.error('Error sharing:', error);
    }
  }, [product, id]);

  const handleRelatedProductPress = useCallback((itemId) => {
    router.push(`/product/${itemId}`);
  }, [router]);

  const handleThumbnailSelect = useCallback((index) => {
    setCurrentImageIndex(index);
  }, []);

  if (loading) {
    return <SkeletonLoader />;
  }


  if (!product) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <StatusBar barStyle="dark-content" backgroundColor="#f3f4f6" />
        <Ionicons name="alert-circle-outline" size={64} color="#ef4444" />
        <Text style={styles.errorText}>
          {productError?.message || t('product.notFound')}
        </Text>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Text style={styles.backButtonText}>{t('shop.goBack')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.backButton, styles.retryButton]}
          onPress={() => refetchProduct()}
        >
          <Ionicons name="refresh-outline" size={18} color="#fff" />
          <Text style={styles.backButtonText}>{t('common.retry')}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const ownerRawName = product.owner?.name || product.name;
  const ownerName =
    typeof ownerRawName === 'object'
      ? getLocalizedText(ownerRawName)
      : ownerRawName || t('home.unknownSeller');
  const ownerInitial = ownerName.charAt(0).toUpperCase();

  const displayPostalCode =
    product.postalCode || product.location?.postalCode || t('product.unknownLocation');

  const isOwnProduct = user?._id === ownerId;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={50}
        initialNumToRender={5}
        windowSize={10}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#16a34a']}
            tintColor="#16a34a"
          />
        }
      >
        {/* Header with Back and Share */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color="#111827" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerButton} onPress={handleShare}>
            <Ionicons name="share-outline" size={24} color="#111827" />
          </TouchableOpacity>
        </View>

        {/* Image Carousel */}
        <View style={styles.imageContainer}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => {
              const index = Math.round(e.nativeEvent.contentOffset.x / width);
              setCurrentImageIndex(index);
            }}
            removeClippedSubviews={true}
          >
            {product.pictures?.length > 0 ? (
              product.pictures.map((pic, index) => (
                <ProductImage
                  key={index}
                  uri={`${IMAGE_BASE_URL}/${pic.replace(/\\/g, '/')}`}
                  style={styles.productImage}
                  resizeMode="contain"
                />
              ))
            ) : (
              <ProductImage
                uri={`${IMAGE_BASE_URL}/uploads/placeholder.jpg`}
                style={styles.productImage}
                resizeMode="contain"
              />
            )}
          </ScrollView>

          {product.pictures?.length > 1 && (
            <View style={styles.pagination}>
              {product.pictures.map((_, index) => (
                <View
                  key={index}
                  style={[
                    styles.paginationDot,
                    currentImageIndex === index && styles.paginationDotActive,
                  ]}
                />
              ))}
            </View>
          )}
        </View>

        {/* Thumbnail Gallery */}
        <ThumbnailGallery
          pictures={product.pictures}
          currentIndex={currentImageIndex}
          onSelect={handleThumbnailSelect}
        />

        {/* Shop Banner - NEW */}
        {isShopProduct && (
          <View style={styles.shopBannerWrapper}>
            <ShopBanner shop={product.shop} listingType={product.listingType} />
          </View>
        )}

        {/* Product Info Card */}
        <View style={styles.card}>
          <Text style={styles.title}>
            {getLocalizedText(product.title) || t('home.noTitle')}
          </Text>
          <View style={styles.priceRow}>
            <Text style={styles.price}>₼ {product.price?.toLocaleString()}</Text>
            <Text style={styles.negotiable}>{t('product.negotiable')}</Text>
          </View>

          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={16} color="#6b7280" />
              <Text style={styles.metaText}>{displayPostalCode}</Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={16} color="#6b7280" />
              <Text style={styles.metaText}>
                {new Date(product.createdAt).toLocaleDateString()}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="eye-outline" size={16} color="#6b7280" />
              <Text style={styles.metaText}>{product.views || 0}</Text>
            </View>
            {/* Shop Listing Badge */}
            {isShopProduct && (
              <View style={styles.metaItem}>
                <Ionicons name="storefront-outline" size={16} color="#16a34a" />
                <Text style={[styles.metaText, styles.shopBadgeText]}>{t('product.shopBadge')}</Text>
              </View>
            )}
          </View>

          {/* Stock Badge - NEW */}
          {product.quantity !== undefined && (
            <StockBadge quantity={product.quantity} />
          )}
        </View>

        {/* Action Buttons */}
        {!isOwnProduct && (
          <View style={styles.card}>
            <TouchableOpacity
              style={[styles.primaryButton, partial && styles.disabledButton]}
              onPress={handleSendMessage}
              disabled={partial}
            >
              <Ionicons name="chatbubble-outline" size={20} color="#fff" />
              <Text style={styles.primaryButtonText}>{t('product.writeMessage')}</Text>
            </TouchableOpacity>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={[styles.halfButton, isWishlisted && styles.halfButtonActive]}
                onPress={handleAddToWatchlist}
              >
                <Ionicons
                  name={isWishlisted ? "heart" : "heart-outline"}
                  size={20}
                  color={isWishlisted ? "#fff" : "#374151"}
                />
                <Text
                  style={[
                    styles.halfButtonText,
                    isWishlisted && styles.halfButtonTextActive,
                  ]}
                >
                  {isWishlisted ? t('product.saved') : t('product.watchlist')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.halfButton,
                  styles.buyNowButton,
                  (product.quantity === 0 || partial) && styles.disabledButton,
                ]}
                onPress={handleBuyNow}
                disabled={product.quantity === 0 || partial}
              >
                <Ionicons name="cart-outline" size={20} color="#fff" />
                <Text style={[styles.halfButtonText, styles.buyNowButtonText]}>
                  {product.quantity === 0 ? t('product.outOfStock') : t('product.buyNow')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {isOwnProduct && (
          <View style={styles.ownProductCard}>
            <Ionicons name="information-circle" size={24} color="#3b82f6" />
            <Text style={styles.ownProductText}>{t('product.yourProduct')}</Text>
          </View>
        )}

        {/* Seller Info */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {isShopProduct ? t('product.shopInfo') : t('product.sellerInfo')}
          </Text>
          <TouchableOpacity
            style={styles.sellerHeader}
            onPress={() => {
              if (isShopProduct && product.shop) {
                router.push(`/shop/${product.shop.slug || product.shop._id}`);
              }
            }}
            activeOpacity={isShopProduct ? 0.7 : 1}
            disabled={!isShopProduct}
          >
            <View style={[styles.avatar, isShopProduct && styles.shopAvatar]}>
              {isShopProduct && product.shop?.logo ? (
                <Image
                  source={{ uri: `${IMAGE_BASE_URL}${product.shop.logo}` }}
                  style={styles.avatarImage}
                  contentFit="cover"
                  cachePolicy="disk"
                />
              ) : (
                <Text style={styles.avatarText}>
                  {isShopProduct ? <Ionicons name="storefront" size={22} color="#fff" /> : ownerInitial}
                </Text>
              )}
            </View>
            <View style={styles.sellerInfo}>
              <View style={styles.sellerNameRow}>
                <Text style={styles.sellerName}>
                  {isShopProduct ? getLocalizedText(product.shop?.shopName) : ownerName}
                </Text>
                {isShopProduct && product.shop?.isVerified && (
                  <Ionicons name="checkmark-circle" size={18} color="#1976d2" style={styles.verifiedIcon} />
                )}
              </View>
              <Text style={styles.sellerType}>
                {isShopProduct ? t('product.verifiedShop') : t('product.privateUser')}
              </Text>
              <View style={styles.sellerMetaItem}>
                <Ionicons name="calendar-outline" size={14} color="#6b7280" />
                <Text style={styles.sellerMetaText}>
                  {t('product.activeSince', { date: new Date(product.createdAt).toLocaleDateString() })}
                </Text>
              </View>
            </View>
            {isShopProduct && (
              <View style={styles.shopArrow}>
                <Ionicons name="chevron-forward" size={20} color="#16a34a" />
              </View>
            )}
          </TouchableOpacity>

          {!isOwnProduct && (
            <TouchableOpacity
              style={[styles.followButton, isFollowing && styles.unfollowButton]}
              onPress={handleFollowToggle}
              disabled={followLoading || partial}
            >
              {followLoading ? (
                <ActivityIndicator size="small" color={isFollowing ? "#ef4444" : "#16a34a"} />
              ) : (
                <Text
                  style={[styles.followButtonText, isFollowing && styles.unfollowButtonText]}
                >
                  {isFollowing ? t('product.unfollow') : t('product.follow')}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Specifications */}
        {(product.type || product.brand || product.size || product.color || product.condition) && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('product.specifications')}</Text>
            <View style={styles.specsGrid}>
              {product.type && <SpecRow label={t('product.type')} value={product.type} />}
              {product.brand && <SpecRow label={t('product.brand')} value={product.brand} />}
              {product.size && <SpecRow label={t('product.size')} value={product.size} />}
              {product.color && <SpecRow label={t('product.color')} value={product.color} />}
              {product.condition && <SpecRow label={conditionTitle()} value={conditionLabel(product.condition)} />}
            </View>
          </View>
        )}

        {/* Description */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('product.description')}</Text>
          <Text style={styles.descriptionText}>
            {getLocalizedText(product.description) || t('product.noDescription')}
          </Text>
        </View>

        {/* Location Section - Embedded Map */}
        {product.location?.coordinates &&
         product.location.coordinates.length === 2 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('product.location')}</Text>
            <ProductLocationMap
              latitude={product.location.coordinates[1]}
              longitude={product.location.coordinates[0]}
              title={getLocalizedText(product.title)}
              postalCode={displayPostalCode}
              street={product.street}
            />
          </View>
        )}

        {/* Customer Reviews Section - NEW */}
        <ReviewSection
          productId={id}
          currentUserId={user?._id}
        />

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('product.mightLike')}</Text>
            {relatedProducts.map((item) => (
              <RelatedProductItem
                key={item._id}
                item={item}
                onPress={() => handleRelatedProductPress(item._id)}
                displayPostalCode={displayPostalCode}
              />
            ))}
          </View>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Payment Dialog Modal */}
      {showPaymentDialog && (
        <PaymentDialog
          isVisible={showPaymentDialog}
          product={product}
          user={user}
          onClose={() => setShowPaymentDialog(false)}
          onPaymentSuccess={handlePaymentSuccess}
        />
      )}
    </SafeAreaView>
  );
}

const SpecRow = React.memo(function SpecRow({ label, value }) {
  return (
    <View style={styles.specRow}>
      <Text style={styles.specLabel}>{label}</Text>
      <Text style={styles.specValue}>{value}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    flex: 1,
    backgroundColor: '#f3f4f6',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    padding: 20,
  },
  errorText: {
    fontSize: 18,
    color: '#ef4444',
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 20,
    fontWeight: '600',
    paddingHorizontal: 20,
  },
  backButton: {
    backgroundColor: '#16a34a',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retryButton: {
    backgroundColor: '#3b82f6',
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
  },
  headerButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#f9fafb',
  },
  imageContainer: {
    width: '100%',
    height: 320,
    backgroundColor: '#fff',
    position: 'relative',
  },
  productImage: {
    width: width,
    height: 320,
    backgroundColor: '#f9fafb',
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
  },
  paginationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    marginHorizontal: 4,
  },
  paginationDotActive: {
    backgroundColor: '#16a34a',
    width: 24,
  },
  // Thumbnail Gallery
  thumbnailContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    gap: 8,
  },
  thumbnail: {
    width: 60,
    height: 60,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#e5e7eb',
    overflow: 'hidden',
  },
  thumbnailActive: {
    borderColor: '#16a34a',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  // Shop Banner
  shopBannerWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  card: {
    backgroundColor: '#fff',
    padding: 16,
    marginTop: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
    lineHeight: 28,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 16,
  },
  price: {
    fontSize: 28,
    fontWeight: '700',
    color: '#16a34a',
    marginRight: 8,
  },
  negotiable: {
    fontSize: 14,
    fontWeight: '400',
    color: '#6b7280',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 14,
    color: '#6b7280',
  },
  shopBadgeText: {
    color: '#16a34a',
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: '#16a34a',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 12,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  halfButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d1d5db',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  halfButtonActive: {
    backgroundColor: '#16a34a',
    borderColor: '#16a34a',
  },
  buyNowButton: {
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
  },
  disabledButton: {
    backgroundColor: '#9ca3af',
    borderColor: '#9ca3af',
  },
  halfButtonText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
  },
  halfButtonTextActive: {
    color: '#fff',
  },
  buyNowButtonText: {
    color: '#fff',
  },
  ownProductCard: {
    backgroundColor: '#eff6ff',
    padding: 16,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 8,
    marginHorizontal: 8,
  },
  ownProductText: {
    fontSize: 16,
    color: '#3b82f6',
    fontWeight: '600',
  },
  sellerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  shopArrow: {
    justifyContent: 'center',
    alignSelf: 'center',
    marginLeft: 4,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#16a34a',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  shopAvatar: {
    backgroundColor: '#16a34a',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '700',
  },
  sellerInfo: {
    flex: 1,
  },
  sellerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  sellerName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
  },
  verifiedIcon: {
    marginLeft: 6,
  },
  sellerType: {
    fontSize: 14,
    color: '#6b7280',
    marginBottom: 6,
  },
  sellerMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sellerMetaText: {
    fontSize: 13,
    color: '#6b7280',
  },
  followButton: {
    borderWidth: 1.5,
    borderColor: '#16a34a',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  unfollowButton: {
    borderColor: '#ef4444',
  },
  followButtonText: {
    color: '#16a34a',
    fontSize: 15,
    fontWeight: '600',
  },
  unfollowButtonText: {
    color: '#ef4444',
  },
  specsGrid: {
    gap: 0,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  specLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  specValue: {
    fontSize: 14,
    color: '#6b7280',
  },
  descriptionText: {
    fontSize: 15,
    color: '#4b5563',
    lineHeight: 24,
  },
  relatedItem: {
    flexDirection: 'row',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#f9fafb',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  relatedImage: {
    width: 90,
    height: 90,
    borderRadius: 8,
    marginRight: 12,
    backgroundColor: '#e5e7eb',
  },
  relatedInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  relatedTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 6,
    lineHeight: 20,
  },
  relatedPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#16a34a',
    marginBottom: 4,
  },
  relatedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  relatedLocation: {
    fontSize: 12,
    color: '#6b7280',
  },
});

export default withErrorBoundary(ProductDetail);
