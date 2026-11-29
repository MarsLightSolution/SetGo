import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { API_ENDPOINTS } from '../config/api';
import { useAuthStore } from '../Store/authStore';
import { productService } from '../services/productService';

// ==================== QUERY KEYS ====================

export const feedKeys = {
  products: (filters) => ['feed', 'products', filters],
  gallery: () => ['feed', 'gallery'],
  shops: () => ['feed', 'shops'],
};

// ==================== FETCHERS ====================

const fetchFeedProducts = async (filters) => {
  const { searchQuery, radius, ...rest } = filters || {};
  const params = { page: 1, limit: 12, ...rest };
  // The server reads `search` and `radiusInKm`. The app sent `searchQuery` / `radius`, which
  // the server ignored, so typing in the home search box never filtered anything.
  if (typeof searchQuery === 'string' && searchQuery.trim()) params.search = searchQuery.trim();
  if (Number(radius) > 0 && params.latitude != null && params.longitude != null) params.radiusInKm = Number(radius);
  // A min above the max matched nothing: swap them.
  if (params.minPrice != null && params.maxPrice != null && Number(params.minPrice) > Number(params.maxPrice)) {
    [params.minPrice, params.maxPrice] = [params.maxPrice, params.minPrice];
  }
  // Strip empty values
  Object.keys(params).forEach((k) => {
    if (params[k] === '' || params[k] == null) delete params[k];
  });
  return productService.getProducts(params);
};

const fetchGalleryProducts = async () => {
  return productService.getPriorityProducts();
};

const fetchShops = async () => {
  const res = await fetch(`${API_ENDPOINTS.GET_SHOPS}?limit=10`);
  if (!res.ok) throw new Error('Failed to fetch shops');
  const data = await res.json();
  if (!data.success) throw new Error(data.message || 'Failed to fetch shops');
  return data.data || [];
};

// ==================== HOOKS ====================

/**
 * Home feed products — refetches when filters change.
 * Stale for 5 min.
 */
export const useFeedProducts = (filters = {}) => {
  // Like the website: texts in the app language, and the user's own ads left out of their feed.
  const { i18n } = useTranslation();
  const userId = useAuthStore((s) => s.user?._id || s.user?.userId || null);
  const query = { ...filters, lang: String(i18n.language || 'en').slice(0, 2), userId };
  return useQuery({
    queryKey: feedKeys.products(query),
    queryFn: () => fetchFeedProducts(query),
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev, // keep old data visible while new page loads
  });
};

/**
 * Priority/gallery products shown in the hero section.
 * Stale for 10 min — changes infrequently.
 */
export const useGalleryProducts = () =>
  useQuery({
    queryKey: feedKeys.gallery(),
    queryFn: fetchGalleryProducts,
    staleTime: 10 * 60 * 1000,
  });

/**
 * Shops strip on the home screen.
 * Stale for 15 min — shop list changes rarely.
 */
export const useShops = () =>
  useQuery({
    queryKey: feedKeys.shops(),
    queryFn: fetchShops,
    staleTime: 15 * 60 * 1000,
  });
