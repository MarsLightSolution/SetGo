// Order notifications for buyers and sellers (issue #210), without touching the order code.
//
// A MongoDB change stream watches the orders collection. Every way an order changes (wallet or
// card checkout, failed card payment, cancel/refund, tracking added, delivery confirmed, admin
// actions) shows up here, and for each event the buyer and/or seller get:
//   - a saved Notification (so it is there when they come back online, with a correct unread
//     count) in their language,
//   - the socket event "v2:notification" (the existing "notification" events are unchanged),
//   - a push notification to their phone, if one is registered.
// Each (order, event, person) is saved at most once (unique eventKey), so restarts and several
// server processes never send duplicates.
//
// Off unless ORDER_NOTIFICATIONS=true. Needs a replica set (MongoDB Atlas is one); otherwise it
// logs once and stays off. Events that happen while the server is down are not replayed.
const mongoose = require("mongoose");
const Order = require("../../models/Order");
const Product = require("../../models/product.model");
const User = require("../../models/user");
const Notification = require("../../models/Notification");
const { emitToUser } = require("../../utils/ioInstance");
const { sendPushToUser } = require("./pushSender");
const { orderText } = require("../../config/orderNotificationContent");
const logger = require("../../utils/logger");

const LANGS = ["en", "az", "ru"];

/**
 * Which notifications a change means: [{ event, to: "buyer" | "seller" }].
 * `order` is the order after the change; `changed` the fields that changed (all of them on insert).
 */
function eventsFor(op, order, changed) {
  const has = (f) => Object.prototype.hasOwnProperty.call(changed, f);
  const out = [];
  const placed = op === "insert" ? order.status === "paid" : has("status") && order.status === "paid";
  if (placed) out.push({ event: "order_placed", to: "buyer" }, { event: "new_order", to: "seller" });
  if (op !== "insert" && has("paymentStatus") && order.paymentStatus === "failed") {
    out.push({ event: "payment_failed", to: "buyer" });
  }
  if (has("status") && order.status === "cancelled") {
    // A failed card payment also cancels the order; the buyer already gets "payment failed",
    // and the seller never had a paid order.
    if (order.paymentStatus !== "failed") {
      out.push({ event: order.paymentStatus === "refunded" ? "refunded_buyer" : "cancelled_buyer", to: "buyer" });
      out.push({ event: "cancelled_seller", to: "seller" });
    }
  }
  if ((has("status") && order.status === "shipped") || (op !== "insert" && has("trackingId") && order.trackingId)) {
    out.push({ event: "shipped", to: "buyer" });
  }
  if (has("status") && order.status === "delivered") {
    out.push({ event: "delivered_buyer", to: "buyer" }, { event: "delivered_seller", to: "seller" });
  }
  if (has("status") && order.status === "released") out.push({ event: "released", to: "seller" });
  return out;
}

const titleFor = async (order, lang) => {
  const meta = order.paymentMetadata?.productTitle;
  const product = order.productId ? await Product.findById(order.productId).select("title").lean() : null;
  const t = product?.title;
  return (t && (t[lang] || t.en || t.az || t.ru)) || meta || "";
};

/** Save + emit + push one order notification. Returns the saved Notification, or null. */
async function notifyOrderEvent(order, { event, to }) {
  const recipientId = String(to === "buyer" ? order.buyerId : order.sellerId);
  if (!recipientId || recipientId === "undefined") return null;
  const eventKey = `order:${order._id}:${event}:${recipientId}`;

  const user = await User.findById(recipientId).select("language").lean();
  const lang = LANGS.includes(user?.language) ? user.language : "en";
  const text = orderText(event, lang, {
    product: await titleFor(order, lang),
    amount: order.total,
    tracking: order.trackingId,
  });
  if (!text) return null;

  let saved;
  try {
    saved = await Notification.create({
      recipientId,
      type: "order",
      title: text.title,
      message: text.message,
      eventKey,
      metadata: { orderId: String(order._id), event },
    });
  } catch (err) {
    if (err?.code === 11000) return null; // already sent (restart / another process)
    throw err;
  }

  emitToUser(recipientId, "v2:notification", {
    id: String(saved._id),
    type: "order",
    title: saved.title,
    message: saved.message,
    orderId: String(order._id),
    event,
    isRead: false,
    timestamp: saved.createdAt.getTime(),
  });
  await sendPushToUser(recipientId, {
    title: saved.title,
    body: saved.message,
    data: { route: `/order/${order._id}`, orderId: String(order._id), notificationId: String(saved._id), event },
  });
  return saved;
}

async function handleChange(change) {
  const order = change.fullDocument;
  if (!order) return;
  const changed = change.operationType === "insert"
    ? order
    : { ...(change.updateDescription?.updatedFields || {}) };
  for (const e of eventsFor(change.operationType, order, changed)) {
    try {
      await notifyOrderEvent(order, e);
    } catch (err) {
      logger.error("[orderEvents] notification failed", { orderId: String(order._id), event: e.event, message: err.message });
    }
  }
}

let stream = null;
let stopped = false;

/** Starts watching orders. Safe to call more than once. Returns false if not started. */
function start() {
  if (stream) return true;
  stopped = false;
  const open = () => {
    if (stopped) return;
    try {
      stream = Order.watch(
        [{ $match: { operationType: { $in: ["insert", "update", "replace"] } } }],
        { fullDocument: "updateLookup" }
      );
    } catch (err) {
      logger.error("[orderEvents] could not watch orders", { message: err.message });
      stream = null;
      return;
    }
    stream.on("change", (change) => {
      handleChange(change).catch((err) => logger.error("[orderEvents] change failed", { message: err.message }));
    });
    stream.on("error", (err) => {
      // e.g. "The $changeStream stage is only supported on replica sets": stays off.
      const unsupported = /replica set|changeStream|not supported/i.test(err.message || "");
      logger[unsupported ? "warn" : "error"]("[orderEvents] change stream error", { message: err.message });
      try { stream.close(); } catch { /* already closed */ }
      stream = null;
      if (!unsupported && !stopped) setTimeout(open, 30000).unref?.();
    });
    logger.info("[orderEvents] watching orders for buyer/seller notifications");
  };
  if (mongoose.connection.readyState === 1) open();
  else mongoose.connection.once("open", open);
  return true;
}

async function stop() {
  stopped = true;
  if (stream) {
    const s = stream;
    stream = null;
    // Mongoose's change stream close() may or may not return a promise.
    try {
      await s.close();
    } catch {
      /* already closed */
    }
  }
}

module.exports = { start, stop, eventsFor, notifyOrderEvent, handleChange };
