import { useQuery, useQueryClient } from '@tanstack/react-query';
import { API_ENDPOINTS, fetchV2OrLegacy } from '../config/api';
import api from '../services/api';

// ==================== QUERY KEYS ====================
// Centralised so invalidations are consistent across the app.

export const productKeys = {
  detail: (id) => ['product', 'detail', id],
  related: (category, excludeId) => ['product', 'related', category, excludeId],
  shop: (shopId) => ['shop', 'detail', shopId],
  followsUser: (followerId, followingId) => ['follow', 'user', followerId, followingId],
};

// Lists whose cached ads can stand in for a product page until it loads.
const LIST_ROOTS = new Set(['feed', 'shop', 'product', 'user']);

/** The ad with this id from a list already on the phone (home feed, a shop, related, my ads). */
function findCachedAd(queryClient, id) {
  const seen = new Set();
  const look = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > 4 || seen.has(value)) return null;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && item._id === id && item.title !== undefined && item.price !== undefined) return item;
        const found = look(item, depth + 1);
        if (found) return found;
      }
      return null;
    }
    for (const key of ['products', 'data', 'pages', 'ads']) {
      const found = look(value[key], depth + 1);
      if (found) return found;
    }
    return null;
  };
  for (const query of queryClient.getQueryCache().getAll()) {
    if (!LIST_ROOTS.has(query.queryKey[0]) || query.queryKey[1] === 'detail') continue;
    const found = look(query.state.data, 0);
    if (found) return found;
  }
  return undefined;
}

// ==================== FETCHERS ====================

const fetchProduct = async (id) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(`${API_ENDPOINTS.GET_PRODUCT(id)}?lang=en`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error(`Failed to fetch product: ${res.status}`);

    const result = await res.json();
    if (result.success === false || !result.data) {
      throw new Error(result.message || 'Product not found');
    }
    return result.data;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
};

const fetchRelatedProducts = async ({ category, excludeId }) => {
  if (!category) return [];
  const query = '?lang=en&limit=5'; // one extra in case the current product is in the list
  const res = await fetchV2OrLegacy(
    `${API_ENDPOINTS.CATALOG_CATEGORY(category)}${query}`,
    `${API_ENDPOINTS.PRODUCTS_BY_CATEGORY(category)}${query}`
  );
  const json = await res.json();
  return json.data?.filter((p) => p._id !== excludeId).slice(0, 4) || [];
};

const fetchShop = async (shopId) => {
  const res = await fetchV2OrLegacy(API_ENDPOINTS.CATALOG_SHOP(shopId), API_ENDPOINTS.GET_SHOP(shopId));
  if (!res.ok) throw new Error('Failed to fetch shop');
  const data = await res.json();
  // The API answers { success, data: shop }; returning the envelope gave callers no shop fields.
  return data?.data || data?.shop || data;
};

// ==================== HOOKS ====================

/**
 * Fetches and caches a product by ID.
 * Stale for 5 min — revisiting a product page is instant.
 */
export const useProductDetail = (id) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => fetchProduct(id),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
    // The tapped card's ad (title, price, photo) shows at once while the full ad loads
    // (isPlaceholderData is true until then).
    placeholderData: () => findCachedAd(queryClient, id),
  });
};

/**
 * Whether the logged-in user follows another user. Cached, so the product page's Follow
 * button is right at once on the next visit.
 */
export const useFollowsUser = (followerId, followingId) =>
  useQuery({
    queryKey: productKeys.followsUser(followerId, followingId),
    queryFn: async () => {
      const { data } = await api.get(API_ENDPOINTS.CHECK_FOLLOW(followerId, followingId));
      return !!data?.isFollowing;
    },
    enabled: !!followerId && !!followingId && followerId !== followingId,
    staleTime: 5 * 60 * 1000,
  });

/**
 * Fetches related products by category, excluding the current product.
 * Lower priority — enabled only after the product is loaded.
 */
export const useRelatedProducts = (category, excludeId) =>
  useQuery({
    queryKey: productKeys.related(category, excludeId),
    queryFn: () => fetchRelatedProducts({ category, excludeId }),
    enabled: !!category && !!excludeId,
    staleTime: 10 * 60 * 1000,
  });

/**
 * Fetches shop details (used for follow status check).
 * Cached for 1 hour — shop metadata changes rarely.
 */
export const useShopDetail = (shopId) =>
  useQuery({
    queryKey: productKeys.shop(shopId),
    queryFn: () => fetchShop(shopId),
    enabled: !!shopId,
    staleTime: 60 * 60 * 1000,
  });

/**
 * Helper — call after a follow/unfollow to update the cached shop followers
 * without a full refetch.
 */
export const useInvalidateShop = () => {
  const queryClient = useQueryClient();
  return (shopId) => queryClient.invalidateQueries({ queryKey: productKeys.shop(shopId) });
};
