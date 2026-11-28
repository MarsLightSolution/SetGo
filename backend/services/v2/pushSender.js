// Sends a push notification to a user's phone through the Expo push service (the mobile app
// registers an Expo push token at login: POST /api/v2/notifications/push-token).
// Never throws: a push is best-effort; the notification is already saved.
const axios = require("axios");
const User = require("../../models/user");
const logger = require("../../utils/logger");

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[^\]]+\]$/;

/**
 * @param {string} userId
 * @param {{ title: string, body: string, data?: object }} message
 * @returns {Promise<boolean>} true if Expo accepted it
 */
async function sendPushToUser(userId, { title, body, data = {} }) {
  try {
    const user = await User.findById(userId).select("pushToken").lean();
    const token = user?.pushToken;
    if (!token || !EXPO_TOKEN_RE.test(token)) return false;

    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

    const res = await axios.post(
      EXPO_PUSH_URL,
      [{ to: token, title, body, data, sound: "default", channelId: "default", priority: "high" }],
      { headers, timeout: 10000 }
    );
    const ticket = Array.isArray(res.data?.data) ? res.data.data[0] : res.data?.data;
    if (ticket?.status === "ok") return true;

    // The app was uninstalled or the token is stale: stop sending to it.
    if (ticket?.details?.error === "DeviceNotRegistered") {
      await User.updateOne({ _id: userId, pushToken: token }, { $set: { pushToken: null } });
      logger.info("[push] token no longer registered; removed", { userId: String(userId) });
    } else {
      logger.warn("[push] Expo rejected the message", { userId: String(userId), error: ticket?.details?.error || ticket?.message });
    }
    return false;
  } catch (err) {
    logger.warn("[push] send failed", { userId: String(userId), message: err.message });
    return false;
  }
}

module.exports = { sendPushToUser, EXPO_TOKEN_RE };
