import { signInAnonymously } from 'firebase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import { auth, db } from '../firebase';

export const PRODUCT_ACTIVITY_TYPES = {
  VIEW: 'view',
  CART_ADD: 'cart_add',
  WISHLIST_ADD: 'wishlist_add',
};

const PRODUCT_ACTIVITY_FIELDS = [
  'viewCount',
  'cartAddCount',
  'wishlistAddCount',
];

const getDateKey = (date = new Date()) =>
  date.toISOString().slice(0, 10);

const getActivityEventId = (userId, productId, type, dateKey) =>
  `${String(userId)}_${String(type)}_${String(productId)}_${dateKey}`;

const getDailyStatsId = (productId, dateKey) =>
  `${String(productId)}_${dateKey}`;

const getStatsValue = (data, field) => Number(data?.[field]) || 0;

const getActivityField = (type) => {
  if (type === PRODUCT_ACTIVITY_TYPES.VIEW) return 'viewCount';
  if (type === PRODUCT_ACTIVITY_TYPES.CART_ADD) return 'cartAddCount';
  return 'wishlistAddCount';
};

const ensureActivityUser = async () => {
  if (auth.currentUser) return auth.currentUser;

  const credential = await signInAnonymously(auth);
  return credential.user;
};

const getNextActivityStats = (data, field) => {
  const nextStats = {
    viewCount: getStatsValue(data, 'viewCount'),
    cartAddCount: getStatsValue(data, 'cartAddCount'),
    wishlistAddCount: getStatsValue(data, 'wishlistAddCount'),
  };

  nextStats[field] += 1;
  return nextStats;
};

export const recordProductActivity = async (productId, type) => {
  if (!productId || !Object.values(PRODUCT_ACTIVITY_TYPES).includes(type)) {
    return false;
  }

  try {
    const user = await ensureActivityUser();
    const dateKey = getDateKey();
    const productKey = String(productId);
    const eventId = getActivityEventId(
      user.uid,
      productKey,
      type,
      dateKey
    );
    const eventRef = doc(db, 'activityEvents', eventId);
    const statsRef = doc(db, 'productStats', productKey);
    const dailyStatsRef = doc(
      db,
      'productStatsDaily',
      getDailyStatsId(productKey, dateKey)
    );
    const field = getActivityField(type);

    return await runTransaction(db, async (transaction) => {
      const [eventSnapshot, statsSnapshot, dailyStatsSnapshot] =
        await Promise.all([
          transaction.get(eventRef),
          transaction.get(statsRef),
          transaction.get(dailyStatsRef),
        ]);

      if (eventSnapshot.exists()) return false;

      const stats = getNextActivityStats(
        statsSnapshot.exists() ? statsSnapshot.data() : {},
        field
      );
      const dailyStats = getNextActivityStats(
        dailyStatsSnapshot.exists() ? dailyStatsSnapshot.data() : {},
        field
      );

      transaction.create(eventRef, {
        userId: user.uid,
        productId: productKey,
        type,
        period: dateKey,
        createdAt: serverTimestamp(),
      });

      const sharedStats = {
        productId: productKey,
        ...stats,
        purchasedQuantity: statsSnapshot.exists()
          ? getStatsValue(statsSnapshot.data(), 'purchasedQuantity')
          : 0,
        lastActivityType: type,
        lastEventId: eventId,
        lastActivityAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      transaction.set(statsRef, sharedStats, { merge: true });
      transaction.set(
        dailyStatsRef,
        {
          productId: productKey,
          activityDate: dateKey,
          ...dailyStats,
          purchasedQuantity: dailyStatsSnapshot.exists()
            ? getStatsValue(dailyStatsSnapshot.data(), 'purchasedQuantity')
            : 0,
          lastActivityType: type,
          lastEventId: eventId,
          lastActivityAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      return true;
    });
  } catch (error) {
    // Activity tracking must never block shopping or expose customer details.
    console.error('Product activity tracking error:', error);
    return false;
  }
};

const getPurchaseEventId = (orderId, itemIndex) =>
  `purchase_${String(orderId)}_${itemIndex}`;

const getProductId = (product) => {
  const value = product?.id ?? product?.productId;
  return value === undefined || value === null ? '' : String(value);
};

export const recordDeliveredPurchaseStats = async (orderId, items) => {
  if (!orderId || !Array.isArray(items) || items.length === 0) {
    return { recorded: 0, skipped: true };
  }

  try {
    const orderSnapshot = await getDoc(doc(db, 'orders', orderId));
    const order = orderSnapshot.exists() ? orderSnapshot.data() : null;

    if (
      !order ||
      order.orderStatus !== 'Delivered' ||
      order.cancelledAt ||
      !['Paid', 'Due on delivery'].includes(order.paymentStatus)
    ) {
      return { recorded: 0, skipped: true };
    }

    let recorded = 0;

    for (const item of items) {
      const productId = getProductId(item.product || item);
      const quantity = Math.floor(Number(item.product?.quantity ?? item.quantity));

      if (!productId || !Number.isFinite(quantity) || quantity <= 0) continue;

      const itemIndex = Number.isInteger(item.itemIndex)
        ? item.itemIndex
        : items.indexOf(item);
      const eventId = getPurchaseEventId(orderId, itemIndex);
      const eventRef = doc(db, 'productStatsPurchaseEvents', eventId);
      const statsRef = doc(db, 'productStats', productId);
      const dateKey = getDateKey();
      const dailyStatsRef = doc(
        db,
        'productStatsDaily',
        getDailyStatsId(productId, dateKey)
      );

      const wasRecorded = await runTransaction(db, async (transaction) => {
        const [eventSnapshot, statsSnapshot, dailyStatsSnapshot] =
          await Promise.all([
            transaction.get(eventRef),
            transaction.get(statsRef),
            transaction.get(dailyStatsRef),
          ]);

        if (eventSnapshot.exists()) return false;

        const stats = statsSnapshot.exists() ? statsSnapshot.data() : {};
        const dailyStats = dailyStatsSnapshot.exists()
          ? dailyStatsSnapshot.data()
          : {};

        transaction.create(eventRef, {
          orderId: String(orderId),
          itemIndex,
          productId,
          quantity,
          createdAt: serverTimestamp(),
        });

        transaction.set(
          statsRef,
          {
            productId,
            viewCount: getStatsValue(stats, 'viewCount'),
            cartAddCount: getStatsValue(stats, 'cartAddCount'),
            wishlistAddCount: getStatsValue(stats, 'wishlistAddCount'),
            purchasedQuantity:
              getStatsValue(stats, 'purchasedQuantity') + quantity,
            lastActivityType: 'purchase',
            lastEventId: eventId,
            lastActivityAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        transaction.set(
          dailyStatsRef,
          {
            productId,
            activityDate: dateKey,
            viewCount: getStatsValue(dailyStats, 'viewCount'),
            cartAddCount: getStatsValue(dailyStats, 'cartAddCount'),
            wishlistAddCount: getStatsValue(dailyStats, 'wishlistAddCount'),
            purchasedQuantity:
              getStatsValue(dailyStats, 'purchasedQuantity') + quantity,
            lastActivityType: 'purchase',
            lastEventId: eventId,
            lastActivityAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        return true;
      });

      if (wasRecorded) recorded += quantity;
    }

    return { recorded, skipped: false };
  } catch (error) {
    console.error('Delivered purchase statistics error:', error);
    return { recorded: 0, skipped: false, error };
  }
};

export const getActivityDateKey = getDateKey;
export const ACTIVITY_STAT_FIELDS = PRODUCT_ACTIVITY_FIELDS;
