import { createSlice } from '@reduxjs/toolkit';

const wishlistSlice = createSlice({
  name: 'wishlist',
  initialState: {
    wishlist: [],
    // Account the saved list belongs to. The list is kept on the phone (redux-persist), so
    // without this the next account to log in on the same phone saw the previous one's items.
    owner: null,
  },
  reducers: {
    like: (state, action) => {
      const exists = state.wishlist.find(item => item._id === action.payload._id);
      if (!exists) {
        state.wishlist.push(action.payload);
      }
    },
    unlike: (state, action) => {
      state.wishlist = state.wishlist.filter(item => item._id !== action.payload._id);
    },
    clearWishlist: (state) => {
      state.wishlist = [];
    },
    // Called with the logged-in user's id: a different account starts with an empty list.
    // (Logging out and back in as the same account keeps it.)
    setWishlistOwner: (state, action) => {
      const id = action.payload ? String(action.payload) : null;
      if (!id) return;
      if (state.owner && state.owner !== id) state.wishlist = [];
      state.owner = id;
    },
  }
});

export const { like, unlike, clearWishlist, setWishlistOwner } = wishlistSlice.actions;
export default wishlistSlice.reducer;
