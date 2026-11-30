import { useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import {
    ActivityIndicator,
    Dimensions,
    FlatList,
    RefreshControl,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
    StatusBar,
    Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTranslation } from 'react-i18next';
import { IMAGE_BASE_URL } from '../../config/api';
import { useShopsList } from '../../hooks/useShopQuery';
import { localizedText } from '../../utils/localizedText';
import { AdGridSkeleton } from '../../Components/Skeleton';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2; // 2 columns with padding

// Values sent to the server ('' = all) and their label keys.
const CATEGORIES = [
  { value: '', key: 'all' },
  { value: 'Electronics', key: 'electronics' },
  { value: 'Clothing & Fashion', key: 'clothing' },
  { value: 'Home & Garden', key: 'homeGarden' },
  { value: 'Vehicles', key: 'vehicles' },
  { value: 'Sports & Outdoors', key: 'sports' },
  { value: 'Books & Media', key: 'books' },
  { value: 'Services', key: 'services' },
  { value: 'General', key: 'general' },
  { value: 'Other', key: 'other' },
];
const CATEGORY_KEYS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.key]));
/** A shop's category in the app language (unknown ones as they are). */
const categoryLabel = (t, value) => {
  const key = CATEGORY_KEYS[value || 'General'];
  return key ? t(`shops.categories.${key}`) : value;
};

// The cards live outside the screen and are memoized, so typing in the search box or loading a
// page doesn't rebuild every card (they were defined inside the screen before).
const ShopCard = memo(function ShopCard({ shop, onPress }) {
  const { t } = useTranslation();
  const shopName = localizedText(shop.shopName);
  const shopDescription = localizedText(shop.description);
  const logoUri = shop.logo ? `${IMAGE_BASE_URL}${shop.logo}` : null;
  const bannerUri = shop.banner ? `${IMAGE_BASE_URL}${shop.banner}` : null;

  return (
    <TouchableOpacity
      style={styles.shopCard}
      onPress={() => onPress(shop)}
      activeOpacity={0.8}
    >
      {/* Banner */}
      <View style={styles.shopBanner}>
        {bannerUri ? (
          <Image source={{ uri: bannerUri }} style={styles.shopBannerImage} contentFit="cover" transition={150} />
        ) : (
          <View style={styles.shopBannerPlaceholder} />
        )}

        {/* Verified Badge */}
        {shop.isVerified && (
          <View style={styles.verifiedBadge}>
            <Icon name="check-circle" size={12} color="#FFFFFF" />
          </View>
        )}
      </View>

      {/* Content */}
      <View style={styles.shopContent}>
        {/* Logo */}
        <View style={styles.shopLogoContainer}>
          {logoUri ? (
            <Image source={{ uri: logoUri }} style={styles.shopLogo} contentFit="cover" transition={150} />
          ) : (
            <View style={styles.shopLogoPlaceholder}>
              <Icon name="shopping-bag" size={24} color="#FFFFFF" />
            </View>
          )}
        </View>

        {/* Shop Info */}
        <Text style={styles.shopName} numberOfLines={1}>
          {shopName}
        </Text>

        {/* Category Chip */}
        <View style={styles.categoryChip}>
          <Text style={styles.categoryChipText}>{categoryLabel(t, shop.category)}</Text>
        </View>

        {/* Description */}
        {shopDescription && (
          <Text style={styles.shopDescription} numberOfLines={2}>
            {shopDescription}
          </Text>
        )}

        {/* Stats Row */}
        <View style={styles.shopStats}>
          <View style={styles.statItem}>
            <Icon name="package" size={12} color="#6B7280" />
            <Text style={styles.statText}>{shop.totalProducts || 0}</Text>
          </View>
          <View style={styles.statItem}>
            <Icon name="users" size={12} color="#6B7280" />
            <Text style={styles.statText}>{shop.followerCount || 0}</Text>
          </View>
          {shop.address?.city && (
            <View style={styles.statItem}>
              <Icon name="map-pin" size={12} color="#6B7280" />
              <Text style={styles.statText} numberOfLines={1}>
                {shop.address.city}
              </Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const CategoryChip = memo(function CategoryChip({ label, isSelected, onPress }) {
  return (
    <TouchableOpacity
      style={[styles.filterChip, isSelected && styles.filterChipSelected]}
      onPress={onPress}
    >
      <Text style={[styles.filterChipText, isSelected && styles.filterChipTextSelected]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
});

export default function AllShopsScreen() {
  // Real status-bar / notch / Dynamic Island inset on iOS and Android (edge-to-edge).
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useTranslation();
  const [searchText, setSearchText] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [page, setPage] = useState(1);

  const {
    data,
    isFetching: loading,
    isRefetching,
    refetch,
  } = useShopsList(page, committedSearch, selectedCategory);

  const shops = data?.shops || [];
  const pagination = data?.pagination || {
    currentPage: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  };

  const onRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

  const handleSearch = () => {
    setPage(1);
    setCommittedSearch(searchText);
  };

  const handleCategorySelect = (category) => {
    setPage(1);
    setSelectedCategory(category);
  };

  const openShop = useCallback((shop) => router.push(`/shop/${shop._id}`), [router]);
  const renderShop = useCallback(({ item }) => <ShopCard shop={item} onPress={openShop} />, [openShop]);

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  const handleClearFilters = () => {
    setSearchText('');
    setCommittedSearch('');
    setSelectedCategory('');
    setPage(1);
  };

  // Plain elements, not components made inside the screen (the list remounted those on
  // every render).
  const emptyState = (
    <View style={styles.emptyState}>
      <Icon name="shopping-bag" size={64} color="#D1D5DB" />
      <Text style={styles.emptyTitle}>{t('shops.noShops')}</Text>
      <Text style={styles.emptySubtitle}>{t('shops.adjustSearch')}</Text>
      <TouchableOpacity
        style={styles.clearFiltersButton}
        onPress={() => {
          handleClearFilters();
        }}
      >
        <Text style={styles.clearFiltersText}>{t('shops.clearFilters')}</Text>
      </TouchableOpacity>
    </View>
  );

  const listHeader = (
    <View>
      {/* Categories */}
      <View style={styles.categoriesSection}>
        <Text style={styles.categoriesTitle}>{t('shops.categoriesTitle')}</Text>
        <FlatList
          horizontal
          data={CATEGORIES}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <CategoryChip
              label={t(`shops.categories.${item.key}`)}
              isSelected={item.value === selectedCategory}
              onPress={() => handleCategorySelect(item.value)}
            />
          )}
          contentContainerStyle={styles.categoriesList}
        />
      </View>

      {/* Results Count */}
      <View style={styles.resultsHeader}>
        <Text style={styles.resultsCount}>
          {t('shops.found', { count: shops.length })}
        </Text>
        {/* Another page/search loading: the current shops stay until it arrives. */}
        {loading && <ActivityIndicator size="small" color="#008235" />}
        {(searchText || selectedCategory) && (
          <TouchableOpacity
            onPress={handleClearFilters}
          >
            <Text style={styles.clearText}>{t('shops.clearAll')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  // Pagination
  const listFooter = shops.length === 0 ? null : (
      <View style={styles.pagination}>
        <TouchableOpacity
          disabled={!pagination.hasPrevPage}
          onPress={() => handlePageChange(pagination.currentPage - 1)}
          style={[
            styles.paginationButton,
            !pagination.hasPrevPage && styles.paginationButtonDisabled,
          ]}
        >
          <Icon
            name="chevron-left"
            size={20}
            color={pagination.hasPrevPage ? '#008235' : '#D1D5DB'}
          />
          <Text
            style={[
              styles.paginationText,
              !pagination.hasPrevPage && styles.paginationTextDisabled,
            ]}
          >
            {t('shops.previous')}
          </Text>
        </TouchableOpacity>

        <Text style={styles.paginationInfo}>
          {t('shops.page', { current: pagination.currentPage, total: pagination.totalPages })}
        </Text>

        <TouchableOpacity
          disabled={!pagination.hasNextPage}
          onPress={() => handlePageChange(pagination.currentPage + 1)}
          style={[
            styles.paginationButton,
            !pagination.hasNextPage && styles.paginationButtonDisabled,
          ]}
        >
          <Text
            style={[
              styles.paginationText,
              !pagination.hasNextPage && styles.paginationTextDisabled,
            ]}
          >
            {t('shops.next')}
          </Text>
          <Icon
            name="chevron-right"
            size={20}
            color={pagination.hasNextPage ? '#008235' : '#D1D5DB'}
          />
        </TouchableOpacity>
      </View>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Icon name="arrow-left" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('shops.title')}</Text>
          <View style={styles.headerPlaceholder} />
        </View>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Icon name="search" size={20} color="#9CA3AF" />
          <TextInput
            style={styles.searchInput}
            placeholder={t('shops.searchPlaceholder')}
            placeholderTextColor="#9CA3AF"
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          {searchText.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchText('');
                setCommittedSearch('');
                setPage(1);
              }}
            >
              <Icon name="x" size={20} color="#9CA3AF" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Content */}
      {loading && shops.length === 0 ? (
        <View style={styles.listContent} accessibilityLabel={t('home.loadingShops')}>
          <View style={styles.skeletonTop} />
          <AdGridSkeleton count={6} imageHeight={80} cardStyle={styles.skeletonCard} />
        </View>
      ) : (
        <FlatList
          data={shops}
          keyExtractor={(item) => item._id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          renderItem={renderShop}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
          ListEmptyComponent={emptyState}
          initialNumToRender={6}
          windowSize={7}
          removeClippedSubviews
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    backgroundColor: '#008235',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    padding: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 10 : 50,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerPlaceholder: {
    width: 32,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#1F2937',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#6B7280',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  skeletonTop: {
    height: 16,
  },
  skeletonCard: {
    width: CARD_WIDTH,
    borderRadius: 16,
  },
  categoriesSection: {
    marginTop: 16,
    marginBottom: 8,
  },
  categoriesTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 12,
  },
  categoriesList: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginRight: 8,
  },
  filterChipSelected: {
    backgroundColor: '#008235',
    borderColor: '#008235',
  },
  filterChipText: {
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '500',
  },
  filterChipTextSelected: {
    color: '#FFFFFF',
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 16,
  },
  resultsCount: {
    fontSize: 14,
    color: '#6B7280',
  },
  clearText: {
    fontSize: 14,
    color: '#008235',
    fontWeight: '500',
  },
  row: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  shopCard: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  shopBanner: {
    width: '100%',
    height: 80,
    position: 'relative',
  },
  shopBannerImage: {
    width: '100%',
    height: '100%',
  },
  shopBannerPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#008235',
  },
  verifiedBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#1976D2',
    borderRadius: 10,
    padding: 4,
  },
  shopContent: {
    padding: 12,
    paddingTop: 0,
  },
  shopLogoContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginTop: -28,
    marginBottom: 8,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 4,
  },
  shopLogo: {
    width: '100%',
    height: '100%',
  },
  shopLogoPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#008235',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shopName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 4,
  },
  categoryChip: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 8,
  },
  categoryChipText: {
    fontSize: 11,
    color: '#16A34A',
    fontWeight: '500',
  },
  shopDescription: {
    fontSize: 12,
    color: '#6B7280',
    lineHeight: 16,
    marginBottom: 8,
  },
  shopStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    fontSize: 11,
    color: '#6B7280',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },
  clearFiltersButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#008235',
    borderRadius: 8,
  },
  clearFiltersText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 20,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  paginationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#DCFCE7',
    borderRadius: 8,
  },
  paginationButtonDisabled: {
    backgroundColor: '#F3F4F6',
  },
  paginationText: {
    fontSize: 14,
    color: '#008235',
    fontWeight: '500',
  },
  paginationTextDisabled: {
    color: '#D1D5DB',
  },
  paginationInfo: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
  },
});