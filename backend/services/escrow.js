// Escrow: buyers' money is held in the platform wallet (Admin_Id) from payment until an admin
// releases it to the seller after delivery, as marketplaces do (pay -> ship -> deliver -> payout).
// Orders paid before escrow existed (no escrow.status) were paid straight to the seller; refunds of
// those still come from the seller's wallet.
const Order = require('../models/Order');
const logger = require('../utils/logger');
const { WalletError, withTransaction, transfer } = require('./walletLedger');
const { notifyOrderEvent } = require('./orderNotifications');

function platformWalletId() {
  const id = process.env.Admin_Id;
  if (!id) throw new WalletError('PLATFORM_WALLET_MISSING', 'Payments are temporarily unavailable', 503);
  return String(id);
}

const isHeld = (order) => order?.escrow?.status === 'held';

// Whose wallet holds this order's money right now.
const fundsHolder = (order) => (isHeld(order) ? platformWalletId() : String(order.sellerId));

// Once shipped the item is with the carrier or the buyer, so a refund must not put it back on sale.
const wasShipped = (order) => ['shipped', 'delivered', 'released'].includes(order.status);

const heldEscrow = () => ({ status: 'held', heldAt: new Date() });

// Admin payout after delivery: platform -> seller (PAYOUT_<order>).
async function releaseToSeller(orderId, { adminId } = {}) {
  const order = await Order.findById(orderId);
  if (!order) throw new WalletError('ORDER_NOT_FOUND', 'Order not found', 404);
  if (order.paymentStatus !== 'completed') {
    throw new WalletError('NOT_PAID', `Order is ${order.paymentStatus}, there is nothing to release`, 409);
  }
  if (order.status === 'released') throw new WalletError('ALREADY_RELEASED', 'Funds were already released for this order', 409);
  if (order.status !== 'delivered') {
    throw new WalletError('NOT_DELIVERED', 'Funds are released to the seller only after delivery is approved', 409);
  }

  const held = isHeld(order);
  const amount = order.paidAmount || order.total;
  const now = new Date();
  await withTransaction(async (session) => {
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: 'delivered', paymentStatus: 'completed' },
      { $set: { status: 'released', fundsReleasedAt: now, ...(held && { 'escrow.status': 'released', 'escrow.releasedAt': now }) } },
      { session }
    );
    if (!updated) throw new WalletError('ORDER_CHANGED', 'The order changed, please reload and try again', 409);
    // The platform account selling its own item already holds the money.
    if (held && amount > 0 && String(order.sellerId) !== platformWalletId()) {
      await transfer({
        senderId: platformWalletId(), receiverId: order.sellerId, amount,
        transactionId: `PAYOUT_${order._id}`, description: `Payout for order ${order._id}`,
        referenceId: String(order._id), type: 'transfer', source: 'purchase',
      }, session);
    }
  });

  logger.info(`[Escrow] Order ${order._id}: ₼${amount} released to seller ${order.sellerId} by admin ${adminId} (${held ? 'escrow' : 'paid before escrow'})`);
  notifyOrderEvent(order, 'funds_released');
  return { orderId: String(order._id), amount, mode: held ? 'escrow' : 'legacy', status: 'released' };
}

module.exports = { platformWalletId, isHeld, fundsHolder, wasShipped, heldEscrow, releaseToSeller };
