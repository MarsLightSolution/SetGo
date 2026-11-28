// Order notifications (#210): every order change is saved as a Notification for the right person,
// in their language, pushed to their phone, and never duplicated.
jest.mock('../utils/ioInstance', () => ({ emitToUser: jest.fn(), setIO: jest.fn(), getIO: jest.fn() }));
jest.mock('axios', () => ({ post: jest.fn(), get: jest.fn() }));

const mongoose = require('mongoose');
const axios = require('axios');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { emitToUser } = require('../utils/ioInstance');

const User = require('../models/user');
const Order = require('../models/Order');
const Product = require('../models/product.model');
const Notification = require('../models/Notification');
const orderEvents = require('../services/v2/orderEvents');

let replSet;
let n = 0;
const makeUser = (extra = {}) => {
  n += 1;
  return User.create({ email: `oe${n}@example.com`, username: `oe_user${n}`, password: 'x'.repeat(12), ...extra });
};
const details = { name: 'B', email: 'b@example.com', address: '1 St', city: 'Baku', pincode: 'AZ1000' };

// The change stream is asynchronous: wait until `check` passes.
const eventually = async (check, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return await check();
    } catch (err) {
      if (Date.now() > end) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
};
const notes = (user) => Notification.find({ recipientId: String(user._id) }).sort({ createdAt: 1 }).lean();

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  await Promise.all([User.init(), Order.init(), Product.init(), Notification.init()]);
  orderEvents.start();
  await new Promise((r) => setTimeout(r, 500)); // let the stream open
}, 120000);

afterAll(async () => {
  await orderEvents.stop();
  await mongoose.disconnect();
  await replSet.stop();
});

beforeEach(() => {
  axios.post.mockReset();
  axios.post.mockResolvedValue({ data: { data: [{ status: 'ok' }] } });
  emitToUser.mockClear();
});

describe('eventsFor', () => {
  const { eventsFor } = orderEvents;
  test.each([
    ['insert', { status: 'paid' }, null, ['order_placed:buyer', 'new_order:seller']],
    ['insert', { status: 'pending' }, null, []],
    ['update', { status: 'paid', paymentStatus: 'completed' }, { status: 'paid', paymentStatus: 'completed' }, ['order_placed:buyer', 'new_order:seller']],
    ['update', { status: 'cancelled', paymentStatus: 'failed' }, { status: 'cancelled', paymentStatus: 'failed' }, ['payment_failed:buyer']],
    ['update', { status: 'cancelled', paymentStatus: 'refunded' }, { status: 'cancelled', paymentStatus: 'refunded' }, ['refunded_buyer:buyer', 'cancelled_seller:seller']],
    ['update', { status: 'cancelled', paymentStatus: 'completed' }, { status: 'cancelled' }, ['cancelled_buyer:buyer', 'cancelled_seller:seller']],
    ['update', { status: 'shipped', trackingId: 'TR1' }, { status: 'shipped', trackingId: 'TR1' }, ['shipped:buyer']],
    ['update', { status: 'delivered' }, { status: 'delivered' }, ['delivered_buyer:buyer', 'delivered_seller:seller']],
    ['update', { status: 'released' }, { status: 'released' }, ['released:seller']],
    ['update', { status: 'paid' }, { reviewSubmitted: true }, []],
  ])('%s %j', (op, order, changed, expected) => {
    expect(eventsFor(op, order, changed || order).map((e) => `${e.event}:${e.to}`)).toEqual(expected);
  });
});

describe('change stream', () => {
  test('wallet order → buyer + seller notified, saved, pushed, in their language; shipping → buyer', async () => {
    const buyer = await makeUser({ language: 'az', pushToken: 'ExponentPushToken[buyer-1]' });
    const seller = await makeUser({ language: 'ru' });
    const product = await Product.create({
      title: { en: 'Bike', az: 'Velosiped', ru: 'Велосипед' }, category: { en: 'Sport' }, price: 10, description: { en: 'A bike' },
      condition: 'Used', postalCode: '1000', name: { en: 'Seller' }, termsAccepted: true, quantity: 1, owner: seller._id,
    });
    const order = await Order.create({
      buyerId: buyer._id, sellerId: seller._id, productId: product._id, total: 10,
      status: 'paid', paymentStatus: 'completed', checkoutDetails: details,
    });

    const [b] = await eventually(async () => { const x = await notes(buyer); expect(x).toHaveLength(1); return x; });
    const [s] = await eventually(async () => { const x = await notes(seller); expect(x).toHaveLength(1); return x; });
    expect(b).toMatchObject({ type: 'order', isRead: false, metadata: { orderId: String(order._id), event: 'order_placed' } });
    expect(b.message).toMatch(/Velosiped/); // buyer's language: az
    expect(s.title).toMatch(/Новый заказ/); // seller's language: ru
    expect(s.message).toMatch(/Велосипед/);

    // Push only to the buyer (the seller has no token), routed to the order page.
    await eventually(() => expect(axios.post).toHaveBeenCalledTimes(1));
    const [url, [msg]] = axios.post.mock.calls[0];
    expect(url).toMatch(/exp\.host/);
    expect(msg).toMatchObject({ to: 'ExponentPushToken[buyer-1]', data: { route: `/order/${order._id}` } });
    expect(emitToUser).toHaveBeenCalledWith(String(buyer._id), 'v2:notification', expect.objectContaining({ orderId: String(order._id) }));

    // Offline buyer: the notification is waiting and counted as unread.
    expect(await Notification.getUnreadCount(String(buyer._id))).toBe(1);

    await Order.updateOne({ _id: order._id }, { $set: { status: 'shipped', trackingId: 'AZ123' } });
    const after = await eventually(async () => { const x = await notes(buyer); expect(x).toHaveLength(2); return x; });
    expect(after[1].message).toMatch(/AZ123/);
    expect(await notes(seller)).toHaveLength(1);
  });

  test('card order: pending → nothing; paid → notified; failed card → buyer only', async () => {
    const [buyer, seller] = await Promise.all([makeUser(), makeUser()]);
    const paid = await Order.create({ buyerId: buyer._id, sellerId: seller._id, productId: new mongoose.Types.ObjectId(), total: 20, status: 'pending', paymentStatus: 'processing', checkoutDetails: details, paymentMetadata: { productTitle: 'Lamp' } });
    const failed = await Order.create({ buyerId: buyer._id, sellerId: seller._id, productId: new mongoose.Types.ObjectId(), total: 5, status: 'pending', paymentStatus: 'processing', checkoutDetails: details, paymentMetadata: { productTitle: 'Cup' } });
    await new Promise((r) => setTimeout(r, 500));
    expect(await notes(buyer)).toHaveLength(0);

    await Order.updateOne({ _id: paid._id }, { $set: { status: 'paid', paymentStatus: 'completed' } });
    await Order.updateOne({ _id: failed._id }, { $set: { status: 'cancelled', paymentStatus: 'failed' } });
    const b = await eventually(async () => { const x = await notes(buyer); expect(x).toHaveLength(2); return x; });
    expect(b.map((x) => x.metadata.event).sort()).toEqual(['order_placed', 'payment_failed']);
    expect(b.find((x) => x.metadata.event === 'order_placed').message).toMatch(/Lamp/); // default language: en
    const s = await eventually(async () => { const x = await notes(seller); expect(x).toHaveLength(1); return x; });
    expect(s[0].metadata.event).toBe('new_order');
  });

  test('the same event is saved and pushed once; a stale push token is removed', async () => {
    const buyer = await makeUser({ pushToken: 'ExponentPushToken[gone]' });
    const seller = await makeUser();
    const order = { _id: new mongoose.Types.ObjectId(), buyerId: buyer._id, sellerId: seller._id, total: 3, status: 'shipped', trackingId: 'T9' };
    axios.post.mockResolvedValue({ data: { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] } });

    expect(await orderEvents.notifyOrderEvent(order, { event: 'shipped', to: 'buyer' })).not.toBeNull();
    expect(await orderEvents.notifyOrderEvent(order, { event: 'shipped', to: 'buyer' })).toBeNull();
    expect(await notes(buyer)).toHaveLength(1);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect((await User.findById(buyer._id)).pushToken).toBeNull();
  });
});
