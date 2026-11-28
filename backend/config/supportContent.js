// Support contact details and the chatbot's answers (en/az/ru), kept in one place.
// The policy summaries follow the published Refund & Cancellation Policy (/refund-policy) and
// the payment pages; update them together. Contact details can be overridden per environment.

const SUPPORT = {
  email: process.env.SUPPORT_EMAIL || "info@satgo.az",
  phone: process.env.SUPPORT_PHONE || "+994 50 545 86 52",
};

const site = () =>
  String(process.env.SERVER_FRONTEND || process.env.FRONTEND_URL || "https://satgo.az").replace(/\/+$/, "");

const LANGS = ["en", "az", "ru"];

const STATUS = {
  en: { pending: "Awaiting payment", paid: "Paid — waiting for the seller to ship", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled", released: "Completed" },
  az: { pending: "Ödəniş gözlənilir", paid: "Ödənilib — satıcının göndərməsi gözlənilir", shipped: "Göndərilib", delivered: "Çatdırılıb", cancelled: "Ləğv edilib", released: "Tamamlanıb" },
  ru: { pending: "Ожидает оплаты", paid: "Оплачен — ожидает отправки продавцом", shipped: "Отправлен", delivered: "Доставлен", cancelled: "Отменён", released: "Завершён" },
};

const PAYMENT = {
  en: { pending: "not paid yet", processing: "being confirmed by the bank", completed: "paid", failed: "failed", refunded: "refunded" },
  az: { pending: "hələ ödənilməyib", processing: "bank tərəfindən təsdiqlənir", completed: "ödənilib", failed: "uğursuz", refunded: "geri qaytarılıb" },
  ru: { pending: "ещё не оплачен", processing: "подтверждается банком", completed: "оплачен", failed: "не прошёл", refunded: "возвращён" },
};

const contactLines = (l) => {
  const label = { en: ["Email", "Phone", "Support form"], az: ["E-poçt", "Telefon", "Dəstək forması"], ru: ["Эл. почта", "Телефон", "Форма поддержки"] }[l];
  return `📧 ${label[0]}: ${SUPPORT.email}\n📞 ${label[1]}: ${SUPPORT.phone}\n📝 ${label[2]}: ${site()}/raise-query`;
};

// Text answers by intent. Functions get the language.
const ANSWERS = {
  greeting: {
    en: "👋 Hi! I can help with your orders, payments, refunds and reports. Pick an option or type your question.",
    az: "👋 Salam! Sifarişlər, ödənişlər, geri qaytarmalar və şikayətlər üzrə kömək edə bilərəm. Seçim edin və ya sualınızı yazın.",
    ru: "👋 Здравствуйте! Я помогу с заказами, оплатой, возвратами и жалобами. Выберите вариант или напишите вопрос.",
  },
  unknown: {
    en: "🤔 I didn't quite understand that. Try words like \"order\", \"refund\", \"payment\" or \"support\", or pick an option below.",
    az: "🤔 Bunu tam başa düşmədim. \"sifariş\", \"geri qaytarma\", \"ödəniş\" və ya \"dəstək\" kimi sözlərdən istifadə edin, yaxud aşağıdakı seçimlərdən birini seçin.",
    ru: "🤔 Я не совсем понял. Попробуйте слова «заказ», «возврат», «оплата» или «поддержка» либо выберите вариант ниже.",
  },
  login_required: {
    en: "🔒 Please log in to see your orders. I can only show orders from your own account.",
    az: "🔒 Sifarişlərinizi görmək üçün daxil olun. Yalnız öz hesabınızdakı sifarişləri göstərə bilərəm.",
    ru: "🔒 Войдите, чтобы увидеть свои заказы. Я показываю только заказы вашего аккаунта.",
  },
  ask_order_id: {
    en: "Please send your Order ID so I can check its status.",
    az: "Statusunu yoxlamaq üçün Sifariş ID-nizi göndərin.",
    ru: "Пришлите номер (ID) заказа, чтобы я проверил его статус.",
  },
  order_not_found: {
    en: "❌ I couldn't find that order on your account. Please check the Order ID.",
    az: "❌ Bu sifarişi hesabınızda tapa bilmədim. Sifariş ID-ni yoxlayın.",
    ru: "❌ Этот заказ не найден в вашем аккаунте. Проверьте номер заказа.",
  },
  no_orders: {
    en: "📦 You don't have any orders yet.",
    az: "📦 Hələ sifarişiniz yoxdur.",
    ru: "📦 У вас пока нет заказов.",
  },
  lookup_failed: {
    en: "❌ Sorry, I couldn't load your orders right now. Please try again later.",
    az: "❌ Bağışlayın, hazırda sifarişlərinizi yükləyə bilmədim. Bir az sonra yenidən cəhd edin.",
    ru: "❌ Не удалось загрузить заказы. Попробуйте позже.",
  },
  cancel_order: {
    en: "↩️ **Cancel an order**\n\nYou can ask to cancel an order **before it is delivered**. Send a request through the support form with your order number and the reason. SATGO reviews it, contacts the seller if needed and tells you the outcome.\n\nRefunds through SATGO apply to payments made with SATGO's card payment.",
    az: "↩️ **Sifarişin ləğvi**\n\nSifarişin **çatdırılmasından əvvəl** ləğv tələb edə bilərsiniz. Dəstək forması vasitəsilə sifariş nömrəsi və səbəbi ilə sorğu göndərin. SATGO sorğunu nəzərdən keçirir, lazım olduqda satıcı ilə əlaqə saxlayır və nəticəni sizə bildirir.\n\nSATGO vasitəsilə geri ödəniş SATGO-nun kartla ödəniş sistemi ilə edilmiş ödənişlərə aiddir.",
    ru: "↩️ **Отмена заказа**\n\nОтменить заказ можно **до его доставки**. Отправьте запрос через форму поддержки, указав номер заказа и причину. SATGO рассмотрит запрос, при необходимости свяжется с продавцом и сообщит вам результат.\n\nВозврат через SATGO возможен для платежей, сделанных картой через SATGO.",
  },
  payment_failed: {
    en: "💳 **Payment not completed?**\n\nIf the bank didn't approve the payment, no money is taken from your card, and any wallet amount used goes back to your wallet. You can try again, or use a different card.\n\nIf money was taken but no order appears in **My Orders**, contact support with the date and amount.",
    az: "💳 **Ödəniş tamamlanmadı?**\n\nBank ödənişi təsdiq etmədikdə kartınızdan pul tutulmur, istifadə olunan pul kisəsi məbləği isə pul kisənizə qaytarılır. Yenidən cəhd edə və ya başqa kartdan istifadə edə bilərsiniz.\n\nPul tutulubsa, amma **Sifarişlərim** bölməsində sifariş görünmürsə, tarix və məbləği göstərərək dəstəklə əlaqə saxlayın.",
    ru: "💳 **Оплата не прошла?**\n\nЕсли банк не подтвердил платёж, деньги с карты не списываются, а использованная сумма из кошелька возвращается в кошелёк. Попробуйте ещё раз или используйте другую карту.\n\nЕсли деньги списаны, но заказа нет в разделе **Мои заказы**, обратитесь в поддержку, указав дату и сумму.",
  },
  refund_status: {
    en: "💰 **Refund not received?**\n\nApproved refunds are paid back through the original payment method under SATGO's refund procedure, which depends on the bank. If your refund was approved and hasn't arrived, send a request through the support form with your order number.",
    az: "💰 **Geri ödəniş daxil olmayıb?**\n\nTəsdiqlənmiş geri ödənişlər SATGO-nun geri ödəniş proseduruna əsasən ilkin ödəniş üsulu ilə qaytarılır və müddət bankdan asılıdır. Geri ödəniş təsdiqlənib, amma daxil olmayıbsa, sifariş nömrəsi ilə dəstək forması vasitəsilə sorğu göndərin.",
    ru: "💰 **Возврат не пришёл?**\n\nОдобренные возвраты зачисляются тем же способом оплаты по процедуре возврата SATGO; срок зависит от банка. Если возврат одобрен, но не поступил, отправьте запрос через форму поддержки с номером заказа.",
  },
  refund_policy: {
    en: "🔄 **Refund & Cancellation Policy (summary)**\n\n• You can request a cancellation or refund **before the order is delivered**.\n• After delivery, orders are generally non-refundable, unless the item is **materially different** from what was ordered or advertised, or the law requires a remedy.\n• Refunds through SATGO apply to payments made with **SATGO's card payment**. Payments made outside SATGO (e.g. directly to the seller) can't be refunded by SATGO.\n• Delivery charges and fees are generally not refunded.\n• Send requests with your order number and any evidence through the support form or to " + SUPPORT.email + ".",
    az: "🔄 **Geri Qaytarma və Ləğvetmə Siyasəti (qısa)**\n\n• Ləğv və ya geri ödəniş **sifariş çatdırılmadan əvvəl** tələb oluna bilər.\n• Çatdırılmadan sonra sifarişlər bir qayda olaraq geri qaytarılmır, məhsul sifariş edilən və ya elan edilən məhsuldan **əhəmiyyətli dərəcədə fərqləndikdə** və ya qanun tələb etdikdə istisna olmaqla.\n• SATGO vasitəsilə geri ödəniş **SATGO-nun kartla ödəniş sistemi** ilə edilmiş ödənişlərə aiddir. SATGO-dan kənar ödənişləri (məs. birbaşa satıcıya) SATGO qaytara bilmir.\n• Çatdırılma haqqı və digər ödənişlər bir qayda olaraq qaytarılmır.\n• Sorğuları sifariş nömrəsi və sübutlarla dəstək forması vasitəsilə və ya " + SUPPORT.email + " ünvanına göndərin.",
    ru: "🔄 **Политика возврата и отмены (кратко)**\n\n• Отмену или возврат можно запросить **до доставки заказа**.\n• После доставки заказы, как правило, не возвращаются, кроме случаев, когда товар **существенно отличается** от заказанного или описанного, либо этого требует закон.\n• Возврат через SATGO возможен для платежей, сделанных **картой через SATGO**. Платежи вне SATGO (например, напрямую продавцу) SATGO вернуть не может.\n• Стоимость доставки и сборы, как правило, не возвращаются.\n• Отправляйте запросы с номером заказа и доказательствами через форму поддержки или на " + SUPPORT.email + ".",
  },
  wallet: {
    en: "💼 **Wallet**\n\nAt checkout you can pay with your wallet balance, fully or in part; the rest is paid by card. The payment goes to the seller when the order is paid.\n\nIf there is a problem with an order, SATGO reviews disputes under the Refund Policy — send a request through the support form.",
    az: "💼 **Pul kisəsi**\n\nSifariş zamanı pul kisəsinin balansı ilə tam və ya qismən ödəyə bilərsiniz; qalan hissə kartla ödənilir. Ödəniş sifariş ödənildikdə satıcıya keçir.\n\nSifarişlə bağlı problem olduqda SATGO mübahisələri Geri Qaytarma Siyasətinə əsasən nəzərdən keçirir — dəstək forması vasitəsilə sorğu göndərin.",
    ru: "💼 **Кошелёк**\n\nПри оформлении заказа можно оплатить балансом кошелька полностью или частично; остаток оплачивается картой. Деньги поступают продавцу, когда заказ оплачен.\n\nЕсли с заказом возникла проблема, SATGO рассматривает споры по Политике возврата — отправьте запрос через форму поддержки.",
  },
  add_funds: {
    en: "💵 **Wallet balance**\n\nTopping up the wallet isn't available in the app. At checkout, whatever your wallet balance doesn't cover is paid by card. For questions about your balance, contact support.",
    az: "💵 **Pul kisəsinin balansı**\n\nPul kisəsini artırmaq tətbiqdə mümkün deyil. Sifariş zamanı balansın örtmədiyi məbləğ kartla ödənilir. Balansla bağlı suallar üçün dəstəklə əlaqə saxlayın.",
    ru: "💵 **Баланс кошелька**\n\nПополнить кошелёк в приложении нельзя. При оформлении заказа сумма, которую не покрывает баланс, оплачивается картой. По вопросам баланса обратитесь в поддержку.",
  },
  delivery: {
    en: "📦 **Delivery delayed?**\n\nThe seller ships the item and adds a tracking number to the order — check the order page. If the delivery is late, you can message the seller in chat, or send a request with your order number through the support form and SATGO will contact the seller.",
    az: "📦 **Çatdırılma gecikir?**\n\nMəhsulu satıcı göndərir və sifarişə izləmə nömrəsi əlavə edir — sifariş səhifəsini yoxlayın. Çatdırılma gecikirsə, satıcıya çatda yaza və ya sifariş nömrəsi ilə dəstək forması vasitəsilə sorğu göndərə bilərsiniz; SATGO satıcı ilə əlaqə saxlayacaq.",
    ru: "📦 **Доставка задерживается?**\n\nТовар отправляет продавец и добавляет к заказу трек-номер — проверьте страницу заказа. Если доставка задерживается, напишите продавцу в чате или отправьте запрос с номером заказа через форму поддержки — SATGO свяжется с продавцом.",
  },
  change_address: {
    en: "📍 **Change the delivery address**\n\nThe address can't be edited on an order. Before the item is shipped, message the seller in chat, or send a request with your order number and the new address through the support form.",
    az: "📍 **Çatdırılma ünvanını dəyişmək**\n\nSifarişdə ünvanı redaktə etmək mümkün deyil. Məhsul göndərilməzdən əvvəl satıcıya çatda yazın və ya sifariş nömrəsi və yeni ünvanla dəstək forması vasitəsilə sorğu göndərin.",
    ru: "📍 **Изменить адрес доставки**\n\nАдрес в заказе изменить нельзя. До отправки товара напишите продавцу в чате или отправьте запрос с номером заказа и новым адресом через форму поддержки.",
  },
  damaged: {
    en: "⚠️ **Item damaged, missing or not as described?**\n\nSend a request through the support form with your order number and photos or videos showing the problem. SATGO reviews the evidence, contacts the seller and, if you're eligible under the Refund Policy, helps process a refund.",
    az: "⚠️ **Məhsul zədəlidir, çatışmır və ya təsvirə uyğun deyil?**\n\nSifariş nömrəsi və problemi göstərən foto və ya videolarla dəstək forması vasitəsilə sorğu göndərin. SATGO sübutları nəzərdən keçirir, satıcı ilə əlaqə saxlayır və Geri Qaytarma Siyasətinə əsasən haqqınız varsa, geri ödənişə kömək edir.",
    ru: "⚠️ **Товар повреждён, не пришёл или не соответствует описанию?**\n\nОтправьте запрос через форму поддержки с номером заказа и фото или видео проблемы. SATGO рассмотрит доказательства, свяжется с продавцом и, если по Политике возврата вам положен возврат, поможет его оформить.",
  },
  report: {
    en: "🚨 **Report an ad or seller**\n\nAnyone can report a listing or seller — no purchase needed. Send the link or ID of the ad, the reason and any evidence through the support form (choose \"Report Ad/Seller\") or to " + SUPPORT.email + ". SATGO reviews every report and takes action under its rules.",
    az: "🚨 **Elan və ya satıcı barədə şikayət**\n\nİstənilən şəxs elan və ya satıcı barədə şikayət edə bilər — satınalma tələb olunmur. Elanın linkini və ya ID-sini, səbəbi və sübutları dəstək forması vasitəsilə (\"Report Ad/Seller\" seçin) və ya " + SUPPORT.email + " ünvanına göndərin. SATGO hər şikayəti nəzərdən keçirir və qaydalarına uyğun tədbir görür.",
    ru: "🚨 **Пожаловаться на объявление или продавца**\n\nПожаловаться может любой — покупка не нужна. Отправьте ссылку или ID объявления, причину и доказательства через форму поддержки (выберите «Report Ad/Seller») или на " + SUPPORT.email + ". SATGO рассматривает каждую жалобу и принимает меры по своим правилам.",
  },
  contact: {
    en: (l) => `👩‍💼 **Customer support**\n\n${contactLines(l)}\n\nFor an order, include the order number.`,
    az: (l) => `👩‍💼 **Müştəri dəstəyi**\n\n${contactLines(l)}\n\nSifarişlə bağlı müraciətdə sifariş nömrəsini qeyd edin.`,
    ru: (l) => `👩‍💼 **Служба поддержки**\n\n${contactLines(l)}\n\nПо вопросам заказа укажите номер заказа.`,
  },
};

const ORDER_TEXT = {
  en: { title: "Order", status: "Status", payment: "Payment", tracking: "Tracking", city: "Delivery city", none: "not available yet", open: "Open the order", recent: "Your recent orders", another: "Send an Order ID to see one order in detail." },
  az: { title: "Sifariş", status: "Status", payment: "Ödəniş", tracking: "İzləmə", city: "Çatdırılma şəhəri", none: "hələ yoxdur", open: "Sifarişi açın", recent: "Son sifarişləriniz", another: "Bir sifarişin təfərrüatı üçün Sifariş ID-ni göndərin." },
  ru: { title: "Заказ", status: "Статус", payment: "Оплата", tracking: "Трек-номер", city: "Город доставки", none: "пока нет", open: "Открыть заказ", recent: "Ваши последние заказы", another: "Пришлите номер заказа, чтобы увидеть подробности." },
};

module.exports = { SUPPORT, LANGS, STATUS, PAYMENT, ANSWERS, ORDER_TEXT, site };
