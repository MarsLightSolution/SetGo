// /api/v2: identity from the token, owner/participant/admin checks, no secrets in responses.
jest.mock('twilio', () => () => ({
  verify: { v2: { services: () => ({ verificationChecks: { create: jest.fn().mockResolvedValue({ status: 'approved' }) }, verifications: { create: jest.fn().mockResolvedValue({ status: 'pending' }) } }) } },
}));
jest.mock('../utils/redisClient', () => ({ del: jest.fn().mockResolvedValue(1), get: jest.fn(), set: jest.fn() }));
jest.mock('../services/emailService', () => ({ sendEmail: jest.fn().mockResolvedValue() }));
jest.mock('../utils/ioInstance', () => ({ setIO: jest.fn(), emitToUser: jest.fn(), getIO: jest.fn() }));
jest.mock('axios', () => ({ get: jest.fn().mockResolvedValue({ data: {} }), post: jest.fn().mockResolvedValue({ data: {} }) }));

const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.ACCESS_TOKEN_SECRET = 'test-access-secret-'.repeat(3);

const User = require('../models/user');
const Order = require('../models/Order');
const Product = require('../models/product.model');
const Conversation = require('../models/Conversation');
const Message = require('../models/message');

let replSet;
let app;
const tokenFor = (user) => `Bearer ${jwt.sign({ id: user._id }, process.env.ACCESS_TOKEN_SECRET)}`;
let n = 0;
const makeUser = (extra = {}) => {
  n += 1;
  return User.create({ email: `v${n}@example.com`, username: `v2_user${n}`, password: 'x'.repeat(12), ...extra });
};
const makeOrder = (buyer, seller, status = 'paid', productId = new mongoose.Types.ObjectId()) => Order.create({
  buyerId: buyer._id, sellerId: seller._id, productId, total: 10, status,
  paymentStatus: 'completed',
  checkoutDetails: { name: 'B', email: 'b@example.com', address: '1 St', city: 'Baku', pincode: '1000' },
});
const makeProduct = (owner) => Product.create({
  title: { en: 'Bike' }, category: { en: 'Sport' }, price: 10, description: { en: 'A bike' },
  condition: 'Used', postalCode: '1000', name: { en: 'Seller' }, termsAccepted: true, quantity: 1, owner: owner._id,
});
const as = (user) => (req) => (user ? req.set('Authorization', tokenFor(user)) : req);
const api = (method, path, user) => as(user)(request(app)[method](`/api/v2${path}`));

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  await Promise.all([User.init(), Order.init(), Product.init(), Conversation.init(), Message.init()]);
  app = express();
  app.use(express.json());
  app.use(require('cookie-parser')());
  app.use('/api/v2', require('../Routes/v2'));
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

describe('orders', () => {
  test('order detail: buyer, seller, admin only', async () => {
    const [buyer, seller, stranger] = await Promise.all([makeUser(), makeUser(), makeUser()]);
    const admin = await makeUser({ role: 'admin' });
    const order = await makeOrder(buyer, seller);
    expect((await api('get', `/orders/${order._id}`)).status).toBe(401);
    expect((await api('get', `/orders/${order._id}`, stranger)).status).toBe(403);
    for (const u of [buyer, seller, admin]) expect((await api('get', `/orders/${order._id}`, u)).status).toBe(200);
  });

  test("lists: only your own (or admin)", async () => {
    const [a, b] = await Promise.all([makeUser(), makeUser()]);
    expect((await api('get', `/orders/user/${a._id}`, b)).status).toBe(403);
    expect((await api('get', `/orders/user/${a._id}`, a)).status).toBe(200);
    expect((await api('get', `/orders/seller/${a._id}`, b)).status).toBe(403);
    expect((await api('get', `/orders/seller/${a._id}`, a)).status).toBe(200);
  });

  test('tracking: only the seller; then the buyer confirms the shipped order', async () => {
    const [buyer, seller] = await Promise.all([makeUser(), makeUser()]);
    const product = await makeProduct(seller);
    const order = await makeOrder(buyer, seller, 'paid', product._id);
    expect((await api('patch', `/orders/${order._id}/tracking`, buyer).send({ trackingId: 'T1' })).status).toBe(403);
    expect((await api('patch', `/orders/${order._id}/tracking`, seller).send({ trackingId: 'T1' })).status).toBe(200);
    expect((await Order.findById(order._id)).status).toBe('shipped');

    expect((await api('post', `/orders/${order._id}/confirm-receipt`, seller)).status).toBe(403);
    expect((await api('post', `/orders/${order._id}/confirm-receipt`, buyer)).status).toBe(200);
    const saved = await Order.findById(order._id);
    expect(saved.status).toBe('delivered');
    expect(saved.deliveryConfirmedByBuyer).toBe(true);
    expect((await api('post', `/orders/${order._id}/confirm-receipt`, buyer)).status).toBe(400);
  });

  test('cancelled orders cannot be confirmed', async () => {
    const [buyer, seller] = await Promise.all([makeUser(), makeUser()]);
    const order = await makeOrder(buyer, seller, 'cancelled');
    expect((await api('post', `/orders/${order._id}/confirm-receipt`, buyer)).status).toBe(400);
  });
});

describe('reviews', () => {
  test('confirm-delivery uses the logged-in buyer, not the body', async () => {
    const [buyer, seller, stranger] = await Promise.all([makeUser(), makeUser(), makeUser()]);
    const order = await makeOrder(buyer, seller);
    expect((await api('post', `/reviews/orders/${order._id}/confirm-delivery`).send({ buyerId: String(buyer._id) })).status).toBe(401);
    const spoof = await api('post', `/reviews/orders/${order._id}/confirm-delivery`, stranger).send({ buyerId: String(buyer._id) });
    expect(spoof.status).toBe(403);
    expect((await api('post', `/reviews/orders/${order._id}/confirm-delivery`, buyer).send({})).status).toBe(200);
  });

  test('admin statistics are admin only', async () => {
    const user = await makeUser();
    expect((await api('get', '/reviews/admin/statistics', user)).status).toBe(403);
  });
});

describe('users and profile', () => {
  test('no secrets; others get public fields only', async () => {
    const me = await makeUser({ phoneNumber: '+994500000001', resetToken: 'reset-secret', refreshTokens: ['rt-secret'] });
    const other = await makeUser();
    for (const path of [`/profile/userdata/${me._id}`, `/users/get-users/${me._id}`]) {
      expect((await api('get', path)).status).toBe(401);
      const asOther = await api('get', path, other);
      expect(asOther.status).toBe(200);
      expect(asOther.body.data.username).toBe(me.username);
      expect(asOther.body.data.email).toBeUndefined();
      expect(asOther.body.data.phoneNumber).toBeUndefined();
      const asMe = await api('get', path, me);
      expect(asMe.body.data.email).toBe(me.email);
      expect(JSON.stringify(asMe.body)).not.toMatch(/reset-secret|rt-secret|"password"/);
    }
  });

  test('user list is admin only and has no secrets', async () => {
    const user = await makeUser();
    const admin = await makeUser({ role: 'admin' });
    expect((await api('get', '/users/get-users', user)).status).toBe(403);
    const res = await api('get', '/users/get-users', admin);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/"password"|refreshTokens/);
  });

  test("wallet and transactions: own only", async () => {
    const [a, b] = await Promise.all([makeUser(), makeUser()]);
    expect((await api('get', `/users/${a._id}/wallet`, b)).status).toBe(403);
    expect((await api('get', `/users/${a._id}/transactions`, b)).status).toBe(403);
    expect((await api('get', `/users/${a._id}/wallet`, a)).status).toBe(200);
  });

  test("cannot change someone else's account", async () => {
    const [victim, attacker] = await Promise.all([makeUser(), makeUser()]);
    expect((await api('patch', `/profile/updatepassword/${victim._id}`, attacker).send({ password: 'y'.repeat(12) })).status).toBe(403);
    expect((await api('delete', `/profile/deleteuser/${victim._id}`, attacker)).status).toBe(403);
    expect((await api('patch', `/profile/nameupdate/${victim._id}/profileName`, attacker).send({ profileName: 'x' })).status).toBe(403);
    expect(await User.exists({ _id: victim._id })).toBeTruthy();
  });

  test('check-status returns only the flag', async () => {
    const u = await makeUser({ emailVerified: true });
    const res = await api('get', `/auth/check-status?email=${encodeURIComponent(u.email.toUpperCase())}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, emailVerified: true });
  });
});

describe('change password', () => {
  const bcrypt = require('bcrypt');
  test('own password only, current password required, signup rules', async () => {
    const me = await makeUser({ password: await bcrypt.hash('OldPass123', 10) });
    const send = (body, user = me) => api('patch', '/profile/change-password', user).send(body);

    expect((await api('patch', '/profile/change-password').send({ currentPassword: 'OldPass123', newPassword: 'NewPass123' })).status).toBe(401);
    expect((await send({ newPassword: 'NewPass123' })).status).toBe(400);
    const wrong = await send({ currentPassword: 'nope', newPassword: 'NewPass123' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('WRONG_PASSWORD');
    expect((await send({ currentPassword: 'OldPass123', newPassword: 'short' })).body.code).toBe('WEAK_PASSWORD');
    expect((await send({ currentPassword: 'OldPass123', newPassword: 'alllowercase1' })).body.code).toBe('WEAK_PASSWORD');
    expect((await send({ currentPassword: 'OldPass123', newPassword: 'OldPass123' })).body.code).toBe('SAME_PASSWORD');

    const ok = await send({ currentPassword: 'OldPass123', newPassword: 'NewPass123' });
    expect(ok.status).toBe(200);
    expect(JSON.stringify(ok.body)).not.toMatch(/password"/i);
    const saved = await User.findById(me._id).select('+password');
    expect(await bcrypt.compare('NewPass123', saved.password)).toBe(true);
  });
});

describe('catalog (public)', () => {
  test('category: plain-text match on any language, in stock only', async () => {
    const owner = await makeUser();
    const p = await Product.create({
      title: { en: 'Lamp' }, category: { en: 'Home (Decor)', az: 'Ev' }, price: 5, description: { en: 'A lamp' },
      condition: 'Used', postalCode: '1000', name: { en: 'S' }, termsAccepted: true, quantity: 1, owner: owner._id,
    });
    const ids = (res) => res.body.data.map((x) => String(x._id));
    // regex characters are matched literally (and the old regex form would have been invalid / slow)
    expect(ids(await api('get', `/catalog/category/${encodeURIComponent('home (decor)')}`))).toContain(String(p._id));
    expect(ids(await api('get', '/catalog/category/Ev'))).toContain(String(p._id));
    expect((await api('get', `/catalog/category/${encodeURIComponent('.*')}`)).body.data).toEqual([]);
    expect((await api('get', `/catalog/category/${encodeURIComponent('(a+)+$')}`)).status).toBe(200);
    await Product.updateOne({ _id: p._id }, { quantity: 0 });
    expect(ids(await api('get', '/catalog/category/Ev'))).not.toContain(String(p._id));
  });

  test("shop: owner shown by name only, no personal email/phone", async () => {
    const Shop = require('../models/Shop');
    const owner = await makeUser({ phoneNumber: '+994500000099' });
    const shop = await Shop.create({ shopName: { en: 'My Shop' }, slug: `shop-${owner._id}`, owner: owner._id, contactEmail: 'shop@example.com' });
    for (const key of [String(shop._id), shop.slug]) {
      const res = await api('get', `/catalog/shops/${key}`);
      expect(res.status).toBe(200);
      expect(res.body.data.owner.username).toBe(owner.username);
      expect(res.body.data.owner.email).toBeUndefined();
      expect(res.body.data.owner.phoneNumber).toBeUndefined();
      expect(res.body.data.contactEmail).toBe('shop@example.com');
      expect(JSON.stringify(res.body)).not.toContain(owner.email);
    }
    expect((await api('get', `/catalog/shops/${new mongoose.Types.ObjectId()}`)).status).toBe(404);
  });
});

describe('account hardening', () => {
  test('profile updates never return the password hash or session tokens', async () => {
    const me = await makeUser({ refreshTokens: ['rt-secret'], resetToken: 'reset-secret' });
    const res = await api('patch', `/profile/nameupdate/${me._id}/profileName`, me).send({ profileName: 'Anna' });
    expect(res.status).toBe(200);
    expect(res.body.data.username).toBe('Anna');
    expect(res.body.data.password).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/rt-secret|reset-secret|"password"|refreshTokens/);
    const toggled = await api('get', `/profile/newsletter/${me._id}`, me);
    expect(toggled.status).toBe(200);
    expect(JSON.stringify(toggled.body)).not.toMatch(/rt-secret|"password"/);
  });

  test('a push token belongs to one account; logout removes it', async () => {
    const [a, b] = await Promise.all([makeUser(), makeUser()]);
    const token = 'ExponentPushToken[device-1]';
    expect((await api('post', '/notifications/push-token').send({ token })).status).toBe(401);
    expect((await api('post', '/notifications/push-token', a).send({ token, platform: 'ios' })).status).toBe(200);
    expect((await User.findById(a._id)).pushToken).toBe(token);
    // b logs in on the same phone: a no longer gets this device's notifications
    expect((await api('post', '/notifications/push-token', b).send({ token })).status).toBe(200);
    expect((await User.findById(a._id)).pushToken).toBeNull();
    expect((await User.findById(b._id)).pushToken).toBe(token);
    expect((await api('delete', '/notifications/push-token', b).send({ token })).status).toBe(200);
    expect((await User.findById(b._id)).pushToken).toBeNull();
  });
});

describe('follow', () => {
  test('follower is the logged-in user; lists have no emails', async () => {
    const [a, b, c] = await Promise.all([makeUser(), makeUser(), makeUser()]);
    expect((await api('post', `/follow/${b._id}/follow`).send({ followerId: String(a._id) })).status).toBe(401);
    // c claims to be a: the follow is recorded for c.
    expect((await api('post', `/follow/${b._id}/follow`, c).send({ followerId: String(a._id) })).status).toBe(200);
    const followers = await api('get', `/follow/${b._id}/followers`);
    expect(followers.body.followers.map((f) => String(f._id))).toEqual([String(c._id)]);
    expect(JSON.stringify(followers.body)).not.toMatch(/@example\.com/);
  });
});

describe('products', () => {
  test('only the owner or an admin can change an ad', async () => {
    const [owner, other] = await Promise.all([makeUser(), makeUser()]);
    const admin = await makeUser({ role: 'admin' });
    const product = await makeProduct(owner);
    expect((await api('patch', `/products/mark-sold/${product._id}`, other)).status).toBe(403);
    expect((await api('put', `/products/priority/${product._id}`, other)).status).toBe(403);
    expect((await api('delete', `/products/product/${product._id}`, other)).status).toBe(403);
    expect(await Product.exists({ _id: product._id })).toBeTruthy();
    expect((await api('put', `/products/priority/${product._id}`, admin)).status).toBe(200);
    expect((await api('patch', `/products/mark-sold/${product._id}`, owner)).status).toBe(200);
  });

  test('edit: edited texts are translated into every language; the ad is not marked sold', async () => {
    const axios = require('axios');
    // Fake translation: "<text> (<target>)".
    axios.post.mockImplementation(async (url, body) => ({ data: { data: { translations: [{ translatedText: `${body.q} (${body.target})` }] } } }));
    try {
      const [owner, other] = await Promise.all([makeUser(), makeUser()]);
      const product = await Product.create({
        title: { en: 'Bike', az: 'Velosiped', ru: 'Велосипед' }, category: { en: 'Sport', az: 'İdman', ru: 'Спорт' },
        price: 10, description: { en: 'A bike', az: 'Velosiped', ru: 'Велосипед' }, condition: 'Used',
        postalCode: '1000', name: { en: 'Seller', az: 'Satıcı', ru: 'Продавец' }, termsAccepted: true, quantity: 1, owner: owner._id,
      });
      const edit = (user) => api('put', `/products/product/${product._id}/edit`, user);
      expect((await edit(null).field('title', 'x')).status).toBe(401);
      expect((await edit(other).field('title', 'x')).status).toBe(403);

      const res = await edit(owner)
        .field('title', 'Qırmızı velosiped')
        .field('inputLanguage', 'az')
        .field('category', 'Electronics')
        .field('price', '25')
        .field('isSell', 'true')
        .field('isBuy', 'true');
      expect(res.status).toBe(200);
      const saved = await Product.findById(product._id).lean();
      expect(saved.title).toEqual({ en: 'Qırmızı velosiped (en)', az: 'Qırmızı velosiped', ru: 'Qırmızı velosiped (ru)' });
      expect(saved.category).toEqual({ en: 'Electronics', az: 'Electronics (az)', ru: 'Electronics (ru)' });
      // not sent: unchanged, translations kept
      expect(saved.description).toEqual({ en: 'A bike', az: 'Velosiped', ru: 'Велосипед' });
      expect(saved.price).toBe(25);
      expect(saved.isSell).toBe(false);
      expect(saved.isBuy).not.toBe(true);

      // condition: other spellings saved as the standard value; unknown values rejected
      expect((await edit(owner).field('condition', 'Defective/Need Repair')).status).toBe(200);
      expect((await Product.findById(product._id).lean()).condition).toBe('Defective / Needs Repair');
      expect((await edit(owner).field('condition', 'like new')).status).toBe(200);
      expect((await Product.findById(product._id).lean()).condition).toBe('Like New');
      expect((await edit(owner).field('condition', 'Refurbished')).status).toBe(400);
      expect((await Product.findById(product._id).lean()).condition).toBe('Like New');

      // translation down: the text as typed is saved for every language, the save still works
      axios.post.mockRejectedValue(new Error('quota'));
      expect((await edit(owner).field('description', 'Fast bike')).status).toBe(200);
      expect((await Product.findById(product._id).lean()).description).toEqual({ en: 'Fast bike', az: 'Fast bike', ru: 'Fast bike' });
    } finally {
      axios.post.mockReset();
      axios.post.mockResolvedValue({ data: {} });
    }
  });
});

describe('feed (public)', () => {
  const make = (owner, extra) => Product.create({
    price: 10, condition: 'Used', postalCode: '1000', name: { en: 'S' }, termsAccepted: true, quantity: 1, owner: owner._id, ...extra,
  });
  const ids = (res) => res.body.data.products.map((x) => String(x._id));

  test('category and search match any language; own ads, sold and out of stock left out', async () => {
    const [me, seller] = await Promise.all([makeUser(), makeUser()]);
    const tag = `feed${Date.now()}`;
    const lamp = await make(seller, {
      title: { en: `Lamp ${tag}`, az: `Lampa ${tag}`, ru: `Лампа ${tag}` },
      description: { en: 'Desk lamp', az: 'Masa lampası', ru: 'Настольная лампа' },
      category: { en: 'Household & Furniture', az: 'Ev və Mebel', ru: 'Дом и мебель' },
    });
    const mine = await make(me, { title: { en: `Mine ${tag}` }, description: { en: 'x' }, category: { en: 'Household & Furniture' } });
    const sold = await make(seller, { title: { en: `Sold ${tag}` }, description: { en: 'x' }, category: { en: 'Household & Furniture' }, isSell: true });

    const feed = (params) => api('get', `/catalog/products?${new URLSearchParams({ limit: '50', ...params })}`);

    // English category name with the app in Azerbaijani (the old route compared category.az only)
    let res = await feed({ category: 'Household & Furniture', lang: 'az', search: tag });
    expect(res.status).toBe(200);
    expect(ids(res)).toContain(String(lamp._id));
    expect(res.body.data.products.find((p) => String(p._id) === String(lamp._id)).title).toBe(`Lampa ${tag}`);
    // Russian search text from an English app
    expect(ids(await feed({ search: 'Настольная', lang: 'en' }))).toContain(String(lamp._id));
    // own ads hidden when userId is sent; sold never shown
    res = await feed({ search: tag, userId: String(me._id) });
    expect(ids(res)).not.toContain(String(mine._id));
    expect(ids(res)).not.toContain(String(sold._id));
    expect(ids(await feed({ search: tag }))).toContain(String(mine._id));
    // regex characters are plain text; bad numbers don't break it
    expect((await feed({ search: '(a+)+$', limit: 'abc', page: '-3' })).status).toBe(200);
    expect(ids(await feed({ category: '.*', search: tag }))).toEqual([]);

    // condition filter
    const broken = await make(seller, { title: { en: `Broken ${tag}` }, description: { en: 'x' }, category: { en: 'Other' }, condition: 'Defective / Needs Repair' });
    res = await feed({ search: tag, condition: 'Defective / Needs Repair' });
    expect(ids(res)).toEqual([String(broken._id)]);
    expect(ids(await feed({ search: tag, condition: 'Used' }))).toContain(String(lamp._id));
  });
});

describe('chat', () => {
  test('participants only; sender from the token; no emails', async () => {
    const [a, b, stranger] = await Promise.all([makeUser(), makeUser(), makeUser()]);
    expect((await api('get', '/chat/users')).status).toBe(401);
    const users = await api('get', '/chat/users', a);
    expect(JSON.stringify(users.body)).not.toMatch(/@example\.com/);

    const conv = (await api('post', '/chat/conversations', a).send({ participants: [String(a._id), String(b._id)] })).body.conversation;
    expect((await api('get', `/chat/messages/${conv._id}`, stranger)).status).toBe(403);
    expect((await api('post', '/chat/messages', stranger).send({ conversationId: conv._id, senderId: String(a._id), text: 'x' })).status).toBe(403);
    const sent = await api('post', '/chat/messages', b).send({ conversationId: conv._id, senderId: String(a._id), text: 'hi' });
    expect(sent.status).toBe(200);
    expect(String(sent.body.message.senderId)).toBe(String(b._id));
  });
});

describe('admin only', () => {
  test.each([
    ['get', '/ads/admin/all'],
    ['get', '/logs/error'],
    ['get', '/logs/error/db'],
    ['get', '/redis/clear-cache'],
    ['post', '/notifications'],
  ])('%s %s', async (method, path) => {
    const user = await makeUser();
    const admin = await makeUser({ role: 'admin' });
    expect((await api(method, path)).status).toBe(401);
    expect((await api(method, path, user)).status).toBe(403);
    expect((await api(method, path, admin)).status).not.toBe(403);
  });
});

describe('chatbot', () => {
  test("order lookup only finds the caller's own orders", async () => {
    const [buyer, seller, stranger] = await Promise.all([makeUser(), makeUser(), makeUser()]);
    const order = await makeOrder(buyer, seller);
    // Not logged in: asked to log in, nothing about the order.
    const anon = await api('post', '/chatbot/ask').send({ question: 'Track a specific order', orderId: String(order._id) });
    expect(anon.status).toBe(200);
    expect(anon.body).toMatchObject({ intent: 'track_order', redirectTo: 'login' });
    expect(anon.body.answer).not.toMatch(/Paid|Baku/);
    expect((await api('post', '/chatbot/ask').set('Authorization', 'Bearer nope').send({ question: 'hi' })).status).toBe(401);

    const mine = await api('post', '/chatbot/ask', buyer).send({ question: 'Track a specific order', orderId: String(order._id) });
    expect(mine.body.answer).toMatch(/Paid/);
    expect(mine.body.answer).toMatch(/Payment: paid/);
    expect(mine.body.link).toMatch(new RegExp(`/order/${order._id}$`));
    const theirs = await api('post', '/chatbot/ask', stranger).send({ question: 'Track a specific order', orderId: String(order._id) });
    expect(theirs.body.answer).not.toMatch(/Paid|Baku/);
    // An Order ID pasted into a typed question works too (own orders only).
    const typed = await api('post', '/chatbot/ask', buyer).send({ question: `where is ${order._id}?` });
    expect(typed.body.answer).toMatch(/Paid/);
    const ask = await api('post', '/chatbot/ask', buyer).send({ question: 'Track a specific order' });
    expect(ask.body.requireInput).toBe('orderId');
    const other = await api('post', '/chatbot/ask', stranger).send({ question: 'Wallet & Escrow help' });
    expect(other.body.success).toBe(true);
  });

  test('right contact details and policy; en/az/ru; typed questions; no login needed', async () => {
    const ask = (body) => api('post', '/chatbot/ask').send(body);
    const contact = await ask({ question: 'Contact customer support' });
    expect(contact.body.answer).toMatch(/info@satgo\.az/);
    expect(contact.body.answer).toMatch(/\+994 50 545 86 52/);
    expect(contact.body.answer).not.toMatch(/yourshop|\+91/);
    expect(contact.body.redirectTo).toBe('raiseQuery');

    const policy = await ask({ question: 'Return or refund policy' });
    expect(policy.body.answer).toMatch(/before the order is delivered/);
    expect(policy.body.answer).not.toMatch(/15-day|5–7 business days/);
    const wallet = await ask({ question: 'Wallet & Escrow help' });
    expect(wallet.body.answer).not.toMatch(/holds payment|until delivery confirmation/);

    expect((await ask({ question: 'Contact customer support', lang: 'az' })).body.answer).toMatch(/Müştəri dəstəyi/);
    expect((await ask({ question: 'Contact customer support', lang: 'ru' })).body.answer).toMatch(/Служба поддержки/);

    const cases = [
      ['где мой возврат?', 'refund_status', /Возврат не пришёл/],
      ['sifarişimi ləğv etmək istəyirəm', 'cancel_order', /Sifarişin ləğvi/],
      ['the item arrived broken', 'damaged', /damaged/],
      ['How do I return something?', 'refund_policy', /Refund & Cancellation/],
      ['I want to report a scam', 'report', /Report an ad/],
      ['Salam', 'greeting', /Salam/],
      ['blah blah', 'unknown', /didn't quite understand/],
      ['harada sifarişim', 'track_order', /daxil olun/],
    ];
    for (const [question, intent, text] of cases) {
      const r = await ask({ question });
      expect(r.body.intent).toBe(intent);
      expect(r.body.answer).toMatch(text);
    }
    const prefill = await ask({ question: 'Cancel an order', orderId: String(new mongoose.Types.ObjectId()) });
    expect(prefill.body.prefill.orderId).toMatch(/^[0-9a-f]{24}$/);
    expect((await ask({ question: '' })).status).toBe(400);
  });
});

describe('checkout address (#206)', () => {
  const details = (extra = {}) => ({ name: 'Ali Aliyev', email: 'ali@example.com', address: '5 Nizami St', city: 'Baku', pincode: '1000', ...extra });

  test('postal code: 1000 / AZ 1000 / az-1000 → AZ1000; other formats rejected', () => {
    const { normalizePostalCode } = require('../controller/v2/shipping.controller');
    expect(['1000', 'AZ1000', 'AZ 1000', 'az-1000', ' AZ1000 '].map(normalizePostalCode)).toEqual(Array(5).fill('AZ1000'));
    for (const bad of ['', '100', '10000', '123456', 'AB1000', 'AZ10a0']) expect(normalizePostalCode(bad)).toBeNull();
  });

  test('GET pre-fills from the profile; PUT saves; the address is hidden from other profile reads', async () => {
    const [user, other] = await Promise.all([
      makeUser({ profileName: 'Ali', phoneNumber: '+994501234567', deliveryAddress: '5 Nizami St' }),
      makeUser(),
    ]);
    expect((await api('get', '/profile/shipping-address')).status).toBe(401);
    const pre = await api('get', '/profile/shipping-address', user);
    expect(pre.body.data).toMatchObject({ saved: false, name: 'Ali', email: user.email, phone: '+994501234567', address: '5 Nizami St', city: '', postalCode: '' });

    expect((await api('put', '/profile/shipping-address', user).send({ name: 'Ali', address: 'x', city: 'Baku', postalCode: '123456' })).body.code).toBe('INVALID_POSTAL_CODE');
    const put = await api('put', '/profile/shipping-address', user).send({ name: 'Ali', address: '7 Fuzuli St', city: 'Baku', postalCode: 'az 1001' });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ saved: true, address: '7 Fuzuli St', city: 'Baku', postalCode: 'AZ1001' });

    const own = await api('get', `/profile/userdata/${user._id}`, user);
    const seen = await api('get', `/profile/userdata/${user._id}`, other);
    expect(own.body.data.shippingAddress).toBeUndefined();
    expect(seen.body.data.shippingAddress).toBeUndefined();
    expect((await User.findById(user._id)).shippingAddress).toBeUndefined(); // hidden unless asked for
  });

  test('v2 initiate: checks details, normalises the postal code, saves the address if asked', async () => {
    const [buyer, seller] = await Promise.all([makeUser({ walletBalance: 50 }), makeUser()]);
    const product = await makeProduct(seller);
    const body = (extra) => ({ productId: String(product._id), walletDeduction: 10, checkoutDetails: details(), ...extra });

    expect((await api('post', '/payments/initiate').send(body())).status).toBe(401);
    const bad = await api('post', '/payments/initiate', buyer).send(body({ checkoutDetails: details({ pincode: '12345' }) }));
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'INVALID_POSTAL_CODE', field: 'pincode' });
    expect((await api('post', '/payments/initiate', buyer).send(body({ checkoutDetails: details({ email: 'nope' }) }))).body.code).toBe('INVALID_EMAIL');

    const ok = await api('post', '/payments/initiate', buyer).send(body({ saveAddress: true, checkoutDetails: details({ pincode: 'AZ 1000', phone: '+994501112233' }) }));
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ success: true, completed: true });
    const order = await Order.findById(ok.body.data.orderId ?? ok.body.data._id);
    expect(order.checkoutDetails.pincode).toBe('AZ1000');
    const saved = await User.findById(buyer._id).select('+shippingAddress');
    expect(saved.shippingAddress).toMatchObject({ name: 'Ali Aliyev', address: '5 Nizami St', city: 'Baku', postalCode: 'AZ1000', phone: '+994501112233' });
  });
});
