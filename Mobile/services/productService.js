import { API_ENDPOINTS, fetchV2OrLegacy } from '../config/api';
import logger from '../utils/logger';

const log = logger.create('Product');

export const productService = {
  async getProducts(params = {}) {
    try {
      const queryParams = new URLSearchParams();
      
      Object.keys(params).forEach(key => {
        if (params[key] !== null && params[key] !== undefined && params[key] !== '') {
          queryParams.append(key, params[key]);
        }
      });

      // v2 feed when the server has it: category/search in any language, `lang` only picks the
      // language of the texts (same as the website). The old route matches the category in
      // the `lang` language only, and the app's categories are English names, so it gets no
      // `lang` (it answers in English, as before).
      const legacyParams = new URLSearchParams(queryParams);
      legacyParams.delete('lang');
      const init = { method: 'GET', headers: { 'Content-Type': 'application/json' } };
      const response = await fetchV2OrLegacy(
        `${API_ENDPOINTS.CATALOG_PRODUCTS}?${queryParams.toString()}`,
        `${API_ENDPOINTS.GET_PRODUCTS}?${legacyParams.toString()}`,
        init
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      return result.data || {};
    } catch (error) {
      log.error('Error fetching products:', error);
      throw error;
    }
  },

  async getPriorityProducts() {
    try {
      const response = await fetch(API_ENDPOINTS.PRIORITY_PRODUCTS, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      return result.data || {};
    } catch (error) {
      log.error('Error fetching priority products:', error);
      throw error;
    }
  }
};