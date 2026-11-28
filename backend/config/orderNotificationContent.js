// Order notification texts (en/az/ru) for buyers and sellers (issue #210).
// {product}, {amount} and {tracking} are filled in by services/v2/orderEvents.js.

const T = {
  order_placed: {
    en: ["🛒 Order placed", "Your order for \"{product}\" is confirmed ({amount} AZN). We'll tell you when it ships."],
    az: ["🛒 Sifariş verildi", "\"{product}\" sifarişiniz təsdiqləndi ({amount} AZN). Göndəriləndə sizə xəbər verəcəyik."],
    ru: ["🛒 Заказ оформлен", "Ваш заказ «{product}» подтверждён ({amount} AZN). Мы сообщим, когда он будет отправлен."],
  },
  new_order: {
    en: ["🎉 New order", "\"{product}\" was ordered and paid ({amount} AZN). Please ship it and add the tracking number."],
    az: ["🎉 Yeni sifariş", "\"{product}\" sifariş edildi və ödənildi ({amount} AZN). Zəhmət olmasa göndərin və izləmə nömrəsini əlavə edin."],
    ru: ["🎉 Новый заказ", "«{product}» заказан и оплачен ({amount} AZN). Отправьте товар и добавьте трек-номер."],
  },
  payment_failed: {
    en: ["💳 Payment not completed", "The payment for \"{product}\" was not approved. No money was taken from your card; any wallet amount was returned."],
    az: ["💳 Ödəniş tamamlanmadı", "\"{product}\" üçün ödəniş təsdiqlənmədi. Kartınızdan pul tutulmayıb; pul kisəsi məbləği geri qaytarılıb."],
    ru: ["💳 Оплата не прошла", "Оплата «{product}» не подтверждена. Деньги с карты не списаны; сумма из кошелька возвращена."],
  },
  cancelled_buyer: {
    en: ["↩️ Order cancelled", "Your order for \"{product}\" was cancelled."],
    az: ["↩️ Sifariş ləğv edildi", "\"{product}\" sifarişiniz ləğv edildi."],
    ru: ["↩️ Заказ отменён", "Ваш заказ «{product}» отменён."],
  },
  refunded_buyer: {
    en: ["↩️ Order cancelled and refunded", "Your order for \"{product}\" was cancelled and the payment refunded."],
    az: ["↩️ Sifariş ləğv edildi və pul qaytarıldı", "\"{product}\" sifarişiniz ləğv edildi və ödəniş geri qaytarıldı."],
    ru: ["↩️ Заказ отменён, деньги возвращены", "Ваш заказ «{product}» отменён, оплата возвращена."],
  },
  cancelled_seller: {
    en: ["↩️ Order cancelled", "The order for \"{product}\" was cancelled. Don't ship it."],
    az: ["↩️ Sifariş ləğv edildi", "\"{product}\" sifarişi ləğv edildi. Göndərməyin."],
    ru: ["↩️ Заказ отменён", "Заказ «{product}» отменён. Не отправляйте его."],
  },
  shipped: {
    en: ["📦 Order shipped", "\"{product}\" is on its way. Tracking number: {tracking}"],
    az: ["📦 Sifariş göndərildi", "\"{product}\" yoldadır. İzləmə nömrəsi: {tracking}"],
    ru: ["📦 Заказ отправлен", "«{product}» в пути. Трек-номер: {tracking}"],
  },
  delivered_buyer: {
    en: ["✅ Order delivered", "\"{product}\" was marked as delivered. You can now leave a review."],
    az: ["✅ Sifariş çatdırıldı", "\"{product}\" çatdırılmış kimi qeyd edildi. İndi rəy yaza bilərsiniz."],
    ru: ["✅ Заказ доставлен", "«{product}» отмечен как доставленный. Теперь можно оставить отзыв."],
  },
  delivered_seller: {
    en: ["✅ Delivery confirmed", "The order for \"{product}\" was marked as delivered."],
    az: ["✅ Çatdırılma təsdiqləndi", "\"{product}\" sifarişi çatdırılmış kimi qeyd edildi."],
    ru: ["✅ Доставка подтверждена", "Заказ «{product}» отмечен как доставленный."],
  },
  released: {
    en: ["💰 Order completed", "The order for \"{product}\" is completed ({amount} AZN)."],
    az: ["💰 Sifariş tamamlandı", "\"{product}\" sifarişi tamamlandı ({amount} AZN)."],
    ru: ["💰 Заказ завершён", "Заказ «{product}» завершён ({amount} AZN)."],
  },
};

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null || vars[k] === "" ? "-" : String(vars[k])));

/** → { title, message } in `lang` (falls back to English). */
const orderText = (event, lang, vars) => {
  const entry = T[event];
  if (!entry) return null;
  const [title, message] = entry[lang] || entry.en;
  return { title: fill(title, vars), message: fill(message, vars) };
};

module.exports = { orderText, ORDER_EVENTS: Object.keys(T) };
