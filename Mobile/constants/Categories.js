// Ad categories: `name` is the value stored on ads and sent to the server (English, the same
// as the post form and the website); `labelKey` is its translated label.
// "All products" is no filter (''): sending its name as a category matched no ad at all.
export const CATEGORIES = [
  { name: '', labelKey: 'filters.allCategories', icon: '📦', color: '#DCFCE7' },
  { name: 'Cars & Motorcycles', labelKey: 'post.categories.cars', icon: '🚗', color: '#DBEAFE' },
  { name: 'Real Estate', labelKey: 'post.categories.realEstate', icon: '🏠', color: '#E9D5FF' },
  { name: 'Jobs', labelKey: 'post.categories.jobs', icon: '💼', color: '#FED7AA' },
  { name: 'Household & Furniture', labelKey: 'post.categories.household', icon: '🛋️', color: '#FECACA' },
  { name: 'Electronics', labelKey: 'post.categories.electronics', icon: '📱', color: '#BAE6FD' },
  { name: 'Leisure, Hobby & Neighborhood', labelKey: 'post.categories.leisure', icon: '🎨', color: '#DDD6FE' },
  { name: 'Service', labelKey: 'post.categories.service', icon: '🔧', color: '#FDE68A' },
  { name: 'Other', labelKey: 'post.categories.other', icon: '🗂️', color: '#E5E7EB' },
];

// Same values as the post form and the website (the server accepts only these).
export const CONDITIONS = ['New', 'Like New', 'Used', 'Defective / Needs Repair'];
