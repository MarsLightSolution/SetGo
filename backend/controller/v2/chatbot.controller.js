// POST /api/v2/chatbot/ask — the support assistant (issue #211).
//  - Order questions need login and only ever read the caller's own orders (from the database,
//    not over HTTP). Everything else works without login.
//  - Answers in en/az/ru (body.lang, else Accept-Language, else guessed from the text).
//  - Understands the menu buttons (their English text, or `intent`), typed questions (keywords
//    in en/az/ru) and pasted Order IDs.
//  - Contact details and policy summaries come from config/supportContent.js.
// The original /chatbot/ask handler (ChatBotController.js) is unchanged.
const mongoose = require("mongoose");
const Order = require("../../models/Order");
const logger = require("../../utils/logger");
const { LANGS, STATUS, PAYMENT, ANSWERS, ORDER_TEXT, site } = require("../../config/supportContent");

// Menu buttons the web and mobile apps send (their English labels) → intent.
const MENU = {
  "where is my order?": "track_order",
  "track a specific order": "track_order",
  "show all my orders": "my_orders",
  "cancel an order": "cancel_order",
  "payment issues": "payment_failed",
  "payment failed": "payment_failed",
  "refund not received": "refund_status",
  "add funds to wallet": "add_funds",
  "delayed delivery": "delivery",
  "change delivery address": "change_address",
  "item damaged or missing": "damaged",
  "report an ad or seller": "report",
  "talk to a live agent": "contact",
  "request a call back": "contact",
  "contact customer support": "contact",
  "return or refund policy": "refund_policy",
  "wallet & escrow help": "wallet",
};

// Typed questions: first intent with a matching keyword wins, so specific ones come first.
const KEYWORDS = [
  ["my_orders", ["my orders", "all orders", "order history", "sifarişlərim", "bütün sifariş", "мои заказы", "все заказы", "история заказов"]],
  ["track_order", ["where is my order", "track", "order status", "sifarişin statusu", "izlə", "где мой заказ", "где заказ", "отслед", "статус заказа", "трек",
    // "sifarişim harada" / "harada sifarişim" (either word order, with or without Azerbaijani letters)
    /sifari[şs]\S*\s.*\bhara|\bhara\S*\s.*sifari[şs]/]],
  ["cancel_order", ["cancel", "ləğv", "отмен"]],
  ["refund_status", ["refund not", "where is my refund", "refund status", "not refunded", "pul qaytarılmayıb", "pulum qaytarılmayıb", "geri ödəniş gəlmə", "возврат не", "где мой возврат", "деньги не вернули", "не вернули"]],
  ["payment_failed", ["payment failed", "payment declined", "card declined", "payment not", "can't pay", "cannot pay", "ödəniş alınmadı", "ödəniş keçmədi", "ödəniş uğursuz", "ödəyə bilmirəm", "kart rədd", "оплата не прошла", "платеж не прошел", "платёж не прошёл", "не могу оплатить", "отклон"]],
  ["damaged", ["damaged", "broken", "missing", "wrong item", "not as described", "zədə", "sınıq", "çatışmır", "səhv məhsul", "fərqli məhsul", "поврежд", "сломан", "не тот товар", "не соответствует"]],
  ["change_address", ["address", "ünvan", "адрес"]],
  ["delivery", ["delivery", "shipping", "shipped", "delayed", "not arrived", "hasn't arrived", "çatdırılma", "gecik", "gəlməyib", "доставк", "задерж", "не пришёл", "не пришел"]],
  ["refund_policy", ["refund", "return", "policy", "qaytar", "geri ödəniş", "siyasət", "возврат", "вернуть", "политик"]],
  ["add_funds", ["add funds", "top up", "top-up", "deposit", "balansı artır", "pul kisəsini artır", "пополн"]],
  ["wallet", ["wallet", "balance", "escrow", "pul kisə", "balans", "кошел", "баланс"]],
  ["report", ["report", "scam", "fraud", "fake", "şikayət", "fırıldaq", "saxta", "пожалов", "жалоб", "мошен", "подделк"]],
  ["contact", ["contact", "support", "agent", "human", "call me", "phone", "email", "əlaqə", "dəstək", "operator", "zəng", "связ", "поддержк", "оператор", "позвон"]],
];
const GREETING_RE = /^\s*(hi|hello|hey|salam|salam aleykum|привет|здравствуй\S*|добрый день)\b/i;
const ORDER_ID_RE = /\b[0-9a-f]{24}\b/i;

// Intents that open the support form afterwards → the form's issue type.
const SUPPORT_FORM = {
  cancel_order: "cancellation_issue",
  payment_failed: "payment_issue",
  refund_status: "payment_issue",
  add_funds: "wallet_issue",
  delivery: "tracking_issue",
  change_address: "order_issue",
  damaged: "order_issue",
  report: "ad_report",
  contact: "others",
};

const pickLang = (req, text, fromMenu) => {
  const body = String(req.body?.lang || "").slice(0, 2).toLowerCase();
  if (LANGS.includes(body)) return body;
  // Older apps send the English button text and no language.
  if (fromMenu) return "en";
  if (/[а-яё]/i.test(text)) return "ru";
  // Azerbaijani letters, or common words typed without them ("Salam", "sifaris harada")
  if (/[əğıöüşç]/i.test(text) || /\b(salam|sifaris\w*|harada|nece|niye|odenis|qaytar\w*|pulum|menim)\b/i.test(text)) return "az";
  const header = String(req.headers["accept-language"] || "").slice(0, 2).toLowerCase();
  return LANGS.includes(header) ? header : "en";
};

const detectIntent = (text) => {
  const t = text.toLowerCase();
  if (MENU[t.trim()]) return { intent: MENU[t.trim()], fromMenu: true };
  if (ORDER_ID_RE.test(t)) return { intent: "track_order", fromMenu: false };
  for (const [intent, words] of KEYWORDS) {
    if (words.some((w) => (w instanceof RegExp ? w.test(t) : t.includes(w)))) return { intent, fromMenu: false };
  }
  if (GREETING_RE.test(t)) return { intent: "greeting", fromMenu: false };
  return { intent: "unknown", fromMenu: false };
};

const textFor = (key, lang) => {
  const v = ANSWERS[key][lang] || ANSWERS[key].en;
  return typeof v === "function" ? v(lang) : v;
};

const titleOf = (order, lang) => {
  const t = order.productId?.title;
  return (t && (t[lang] || t.en || t.az || t.ru)) || ORDER_TEXT[lang].title;
};

const orderDetail = (order, lang) => {
  const o = ORDER_TEXT[lang];
  const status = STATUS[lang][order.status] || order.status || "-";
  const payment = PAYMENT[lang][order.paymentStatus] || order.paymentStatus || "-";
  return `📦 **${titleOf(order, lang)}**\n\n• ${o.status}: **${status}**\n• ${o.payment}: ${payment}\n• ${o.tracking}: ${order.trackingId || o.none}\n• ${o.city}: ${order.checkoutDetails?.city || "-"}\n\n🔗 ${o.open}: ${site()}/order/${order._id}`;
};

const orderList = (orders, lang) => {
  const o = ORDER_TEXT[lang];
  return `📦 **${o.recent}:**\n\n`
    + orders.map((x, i) => `${i + 1}. **${titleOf(x, lang)}** — ${STATUS[lang][x.status] || x.status}\n   ID: ${x._id}`).join("\n\n")
    + `\n\n${o.another}`;
};

const reply = (res, body) => res.json({ success: true, showMenu: true, redirectTo: null, ...body });

exports.ask = async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.slice(0, 500) : "";
  const explicit = typeof req.body?.intent === "string" && (ANSWERS[req.body.intent] || ["track_order", "my_orders"].includes(req.body.intent))
    ? req.body.intent
    : null;
  if (!question.trim() && !explicit) {
    return res.status(400).json({ success: false, answer: "⚠️ Please provide a message or question.", showMenu: true });
  }

  const detected = explicit ? { intent: explicit, fromMenu: true } : detectIntent(question);
  const { intent } = detected;
  const lang = pickLang(req, question, detected.fromMenu);
  const me = req.user?._id;
  const typedId = (String(req.body?.orderId || "").trim() || (question.match(ORDER_ID_RE) || [])[0] || "").slice(0, 64);

  try {
    if (intent === "track_order" || intent === "my_orders") {
      if (!me) return reply(res, { intent, answer: textFor("login_required", lang), redirectTo: "login" });

      if (intent === "track_order" && typedId) {
        const order = mongoose.Types.ObjectId.isValid(typedId)
          ? await Order.findOne({ _id: typedId, $or: [{ buyerId: me }, { sellerId: me }] }).populate("productId", "title").lean()
          : null;
        if (!order) return reply(res, { intent, answer: textFor("order_not_found", lang) });
        return reply(res, { intent, answer: orderDetail(order, lang), orderId: String(order._id), link: `${site()}/order/${order._id}` });
      }

      // The "Track a specific order" button: ask for the ID (the apps then show an input).
      if (intent === "track_order" && detected.fromMenu && question.trim().toLowerCase() === "track a specific order") {
        return res.json({ success: false, intent, answer: textFor("ask_order_id", lang), showMenu: false, requireInput: "orderId" });
      }

      // "Where is my order?" / "my orders": the latest ones.
      const orders = await Order.find({ buyerId: me }).sort({ createdAt: -1 }).limit(5).populate("productId", "title").lean();
      if (!orders.length) return reply(res, { intent, answer: textFor("no_orders", lang) });
      if (orders.length === 1) {
        return reply(res, { intent, answer: orderDetail(orders[0], lang), orderId: String(orders[0]._id), link: `${site()}/order/${orders[0]._id}` });
      }
      return reply(res, { intent, answer: orderList(orders, lang) });
    }

    const answer = textFor(intent, lang);
    if (SUPPORT_FORM[intent]) {
      return reply(res, {
        intent,
        answer,
        redirectTo: "raiseQuery",
        showMenu: false,
        // The support form can start with the topic (and the order) filled in.
        prefill: {
          issueType: SUPPORT_FORM[intent],
          ...(typedId && mongoose.Types.ObjectId.isValid(typedId) ? { orderId: typedId } : {}),
        },
      });
    }
    return reply(res, { intent, answer });
  } catch (err) {
    logger.error("[v2 chatbot] failed", { intent, error: err.message });
    return reply(res, { intent, answer: textFor("lookup_failed", lang) });
  }
};

// Exposed for tests.
exports.detectIntent = detectIntent;
