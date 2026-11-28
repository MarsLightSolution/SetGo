const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    profileName: {
      type: String,
      trim: true,
    },
    shop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shop",
      default: null,
    },
    hasShop: {
      type: Boolean,
      default: false,
    },
    deliveryAddress: {
      type: String,
      default: "NA",
    },
    billingAddress: {
      type: String,
      default: "NA",
    },
    // Saved checkout/shipping address (set through /api/v2/profile/shipping-address or the v2
    // checkout's "save this address"). Separate from the free-text deliveryAddress above.
    // select: false — a home address is only returned where a query asks for it explicitly
    // (the v2 shipping-address endpoint), never by the routes that send whole user documents.
    shippingAddress: {
      type: new mongoose.Schema(
        {
          name: { type: String, trim: true, maxlength: 100 },
          phone: { type: String, trim: true, maxlength: 20 },
          address: { type: String, trim: true, maxlength: 300 },
          city: { type: String, trim: true, maxlength: 100 },
          postalCode: { type: String, trim: true, maxlength: 10 },
          updatedAt: { type: Date },
        },
        { _id: false }
      ),
      select: false,
    },
    phoneNumber: {
      type: String,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ["user", "admin", "seller"],
      default: "user",
    },
    walletBalance: {
      type: Number,
      default: 0,
    },
    // Wallet transaction history is NOT stored here - the Transaction collection
    // (models/transaction.model.js) is the single ledger; query it by senderId/receiverId.
    activity: [
      {
        action: String,
        date: { type: Date, default: Date.now },
      },
    ],
    paymentAccounts: [
      {
        provider: String,
        accountId: String,
        addedAt: { type: Date, default: Date.now },
      },
    ],
    newsletter: {
      type: Boolean,
      default: false,
    },
    messageforuser: {
      type: Boolean,
      default: false,
    },
    // One entry per active device/session — supports multi-device logout
    refreshTokens: {
      type: [String],
      default: [],
    },
    resetToken: {
      type: String,
    },
    resetTokenExpiration: {
      type: Date,
    },
    messagesFromUsers: [
      {
        fromUserId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        message: String,
        sentAt: { type: Date, default: Date.now },
      },
    ],
    buy: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        purchasedAt: { type: Date, default: Date.now },
        quantity: Number,
        price: Number,
      },
    ],
    sell: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        listedAt: { type: Date, default: Date.now },
        quantity: Number,
        price: Number,
        isSold: { type: Boolean, default: false },
      },
    ],
    isOnline: {
      type: Boolean,
      default: false,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
    wishlist: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
      },
    ],
    chatDisplayName: {
      type: String,
      default: function () {
        return this.profileName || this.username;
      },
    },
    followers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    following: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    pushToken: { type: String, default: null },
    pushPlatform: { type: String, default: null },
    // App language (en/az/ru) for notifications; set by the v2 push-token / language endpoints.
    language: { type: String, enum: ["en", "az", "ru"] },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
