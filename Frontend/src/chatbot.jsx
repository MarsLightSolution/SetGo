import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MessageCircle, Send, ShoppingBag, ArrowLeft, Loader2, Package, CreditCard, RotateCcw, Wallet, AlertCircle, Headphones, LogIn } from "lucide-react";
import { authFetch } from "./utils/authFetch";

const SERVER = import.meta.env.VITE_SERVER;

// Menu buttons. `q` is the English text the server understands; `label` is shown translated.
const MENUS = {
  main: [
    { q: "Where is my order?", label: "track", icon: Package, sub: "order" },
    { q: "Payment issues", label: "payment", icon: CreditCard, sub: "payment" },
    { q: "Return or refund policy", label: "policy", icon: RotateCcw },
    { q: "Wallet & Escrow help", label: "wallet", icon: Wallet },
    { q: "Report an ad or seller", label: "report", icon: AlertCircle },
    { q: "Contact customer support", label: "contact", icon: Headphones },
  ],
  order: [
    { q: "Show all my orders", label: "myOrders", icon: Package },
    { q: "Track a specific order", label: "trackOne", icon: Package, input: true },
    { q: "Cancel an order", label: "cancel", icon: Package },
    { q: "Back", label: "back", icon: ArrowLeft, back: true },
  ],
  payment: [
    { q: "Payment failed", label: "paymentFailed", icon: CreditCard },
    { q: "Refund not received", label: "refundNotReceived", icon: CreditCard },
    { q: "Add funds to wallet", label: "addFunds", icon: Wallet },
    { q: "Back", label: "back", icon: ArrowLeft, back: true },
  ],
};

export default function Chatbot({ onClose }) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const messagesEndRef = useRef(null);

  const [messages, setMessages] = useState(() => [
    { sender: "bot", text: t(localStorage.getItem("accessToken") ? "chatbot.greeting" : "chatbot.greetingGuest") },
  ]);
  const [loading, setLoading] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [showOrderInput, setShowOrderInput] = useState(false);
  const [text, setText] = useState("");
  const [menuStack, setMenuStack] = useState([]);
  const [currentMenu, setCurrentMenu] = useState("main");

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const say = (msg) => setMessages((prev) => [...prev, msg]);
  const menuLabel = (item) => t(`chatbot.menu.${item.label}`, { defaultValue: item.q });

  const handleMenu = async (item) => {
    say({ sender: "user", text: menuLabel(item) });

    if (item.sub) {
      setMenuStack((prev) => [...prev, currentMenu]);
      setCurrentMenu(item.sub);
      say({ sender: "bot", text: t(item.sub === "order" ? "chatbot.ordersPrompt" : "chatbot.paymentPrompt") });
      return;
    }
    if (item.back) {
      const stack = [...menuStack];
      const prevMenu = stack.pop();
      setMenuStack(stack);
      setCurrentMenu(prevMenu || "main");
      say({ sender: "bot", text: t("chatbot.elseHelp") });
      return;
    }
    if (item.input) {
      setShowOrderInput(true);
      say({ sender: "bot", text: t("chatbot.enterOrderId") });
      return;
    }
    await fetchResponse(item.q);
  };

  const handleOrderSubmit = async (e) => {
    if (e) e.preventDefault();
    const id = orderId.trim();
    if (!id) return;
    say({ sender: "user", text: `${t("chatbot.orderIdLabel")}: ${id}` });
    setShowOrderInput(false);
    setOrderId("");
    await fetchResponse("Track a specific order", id);
  };

  const handleTextSubmit = async (e) => {
    if (e) e.preventDefault();
    const question = text.trim();
    if (!question || loading) return;
    say({ sender: "user", text: question });
    setText("");
    await fetchResponse(question);
  };

  // With a login, the server can look up the user's own orders; without one, it still answers
  // general questions (and asks to log in for order questions).
  const ask = (body) => {
    const init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return localStorage.getItem("accessToken")
      ? authFetch("/api/v2/chatbot/ask", init)
      : fetch(`${SERVER}/api/v2/chatbot/ask`, { ...init, credentials: "omit" });
  };

  const fetchResponse = async (question, orderIdParam = null) => {
    setLoading(true);
    try {
      const res = await ask({ question, orderId: orderIdParam, lang: (i18n.language || "az").slice(0, 2) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        say({ sender: "bot", text: t("chatbot.tooMany") });
        return;
      }
      if (!data.answer) throw new Error(`HTTP ${res.status}`);

      say({ sender: "bot", text: data.answer });
      if (data.requireInput === "orderId") setShowOrderInput(true);
      if (data.redirectTo === "raiseQuery") {
        setTimeout(() => say({ sender: "bot", text: t("chatbot.raiseQueryPrompt"), action: "raiseQuery", prefill: data.prefill }), 600);
      } else if (data.redirectTo === "login") {
        say({ sender: "bot", text: t("chatbot.loginPrompt"), action: "login" });
      }
    } catch (err) {
      console.error("Chatbot error:", err);
      say({ sender: "bot", text: t("chatbot.error") });
    } finally {
      setLoading(false);
    }
  };

  const handleRaiseQuery = (prefill) => {
    const params = new URLSearchParams();
    if (prefill?.issueType) params.set("issueType", prefill.issueType);
    if (prefill?.orderId) params.set("orderId", prefill.orderId);
    const qs = params.toString();
    navigate(`/raise-query${qs ? `?${qs}` : ""}`);
  };

  return (
    <div className="relative w-full sm:w-[95%] md:w-[90%] lg:w-[85%] xl:w-[80%] mx-auto h-[calc(100vh-120px)] min-h-[500px] max-h-[800px] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300">
      {/* Header with green gradient */}
      <div className="relative bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600 p-4 sm:p-6 text-white overflow-hidden">
        {/* Decorative background circles */}
        <div className="absolute top-0 right-0 w-40 h-40 bg-white opacity-5 rounded-full -mr-20 -mt-20"></div>
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-white opacity-5 rounded-full -ml-16 -mb-16"></div>
        <div className="absolute top-1/2 right-1/4 w-24 h-24 bg-white opacity-5 rounded-full"></div>

        {onClose && (
          <button
            onClick={onClose}
            className="absolute top-3 right-3 bg-white text-gray-700 hover:bg-gray-100 rounded-full p-2 shadow-md transition-all duration-200 hover:scale-105 z-20 cursor-pointer"
            aria-label={t("chatbot.close")}
          >
            ✕
          </button>
        )}

        {/* Header Content */}
        <div className="relative flex items-center gap-3 justify-start">
          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-white bg-opacity-20 rounded-2xl flex items-center justify-center backdrop-blur-sm shadow-lg">
            <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white">{t("chatbot.title")}</h1>
            <div className="text-emerald-50 text-xs sm:text-sm flex items-center gap-1.5">
              <span className="w-2 h-2 bg-green-300 rounded-full animate-pulse shadow-lg shadow-green-300/50"></span>
              {t("chatbot.online")}
            </div>
          </div>
        </div>
      </div>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto bg-gradient-to-b from-emerald-50/30 to-white p-3 sm:p-4 space-y-3 sm:space-y-4">
        {messages.map((msg, idx) => (
          <div key={idx}>
            <div className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"} animate-fadeIn`}>
              <div className={`max-w-[85%] sm:max-w-[80%] rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 shadow-md ${
                msg.sender === "user"
                  ? "bg-gradient-to-br from-emerald-600 to-green-600 text-white rounded-tr-sm"
                  : "bg-white text-gray-800 rounded-tl-sm border border-emerald-100"
              }`}>
                <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
              </div>
            </div>

            {msg.action === "raiseQuery" && (
              <div className="flex justify-start mt-3 animate-fadeIn">
                <button
                  onClick={() => handleRaiseQuery(msg.prefill)}
                  className="bg-gradient-to-r from-emerald-600 to-green-600 text-white px-4 sm:px-6 py-2.5 sm:py-3 rounded-full font-semibold text-xs sm:text-sm shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200 flex items-center gap-2"
                >
                  <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  {t("chatbot.raiseQuery")}
                </button>
              </div>
            )}

            {msg.action === "login" && (
              <div className="flex justify-start mt-3 animate-fadeIn">
                <button
                  onClick={() => navigate("/login")}
                  className="bg-gradient-to-r from-emerald-600 to-green-600 text-white px-4 sm:px-6 py-2.5 sm:py-3 rounded-full font-semibold text-xs sm:text-sm shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200 flex items-center gap-2"
                >
                  <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  {t("chatbot.login")}
                </button>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-start animate-fadeIn">
            <div className="bg-white text-gray-600 rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 shadow-md border border-emerald-100 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin text-emerald-600" />
              <span className="text-xs sm:text-sm">{t("chatbot.typing")}</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Footer - Order ID input, or menu + free-text question */}
      <div className="border-t border-emerald-100 bg-gradient-to-b from-white to-emerald-50/20 p-3 sm:p-4">
        {showOrderInput ? (
          <form className="flex gap-2" onSubmit={handleOrderSubmit}>
            <button
              type="button"
              onClick={() => setShowOrderInput(false)}
              aria-label={t("chatbot.menu.back")}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-emerald-100 hover:bg-emerald-200 transition-colors flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-700" />
            </button>
            <input
              type="text"
              placeholder={t("chatbot.orderIdPlaceholder")}
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="flex-1 min-w-0 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none text-xs sm:text-sm transition-all"
              autoFocus
            />
            <button
              type="submit"
              aria-label={t("chatbot.send")}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 transition-all shadow-md hover:shadow-lg flex-shrink-0"
            >
              <Send className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </button>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(MENUS[currentMenu] || []).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.q}
                    onClick={() => handleMenu(item)}
                    disabled={loading}
                    className={`p-2.5 sm:p-3 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 flex items-center gap-1.5 sm:gap-2 justify-center disabled:opacity-60 ${
                      item.back
                        ? "col-span-2 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 shadow-sm"
                        : "bg-gradient-to-br from-emerald-50 to-green-50 hover:from-emerald-100 hover:to-green-100 text-emerald-700 border border-emerald-200 hover:border-emerald-300 hover:shadow-md"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="leading-tight">{menuLabel(item)}</span>
                  </button>
                );
              })}
            </div>
            <form className="flex gap-2 mt-3" onSubmit={handleTextSubmit}>
              <input
                type="text"
                placeholder={t("chatbot.typePlaceholder")}
                value={text}
                maxLength={500}
                onChange={(e) => setText(e.target.value)}
                className="flex-1 min-w-0 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none text-xs sm:text-sm transition-all"
              />
              <button
                type="submit"
                disabled={!text.trim() || loading}
                aria-label={t("chatbot.send")}
                className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 transition-all shadow-md hover:shadow-lg flex-shrink-0 disabled:opacity-50"
              >
                <Send className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </button>
            </form>
          </>
        )}
      </div>

      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }

        ::-webkit-scrollbar {
          width: 6px;
        }

        ::-webkit-scrollbar-track {
          background: transparent;
        }

        ::-webkit-scrollbar-thumb {
          background: #a7f3d0;
          border-radius: 3px;
        }

        ::-webkit-scrollbar-thumb:hover {
          background: #6ee7b7;
        }
      `}</style>
    </div>
  );
}
