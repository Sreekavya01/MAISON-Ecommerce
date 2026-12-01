const getCancellationIndex = (cancellation) => {
  const itemIndex = Number(cancellation?.itemIndex);

  return Number.isInteger(itemIndex) && itemIndex >= 0 ? itemIndex : -1;
};

export const getItemCancellations = (order = {}) =>
  (Array.isArray(order.itemCancellations)
    ? order.itemCancellations
    : order.itemCancellations && typeof order.itemCancellations === 'object'
      ? Object.values(order.itemCancellations)
      : []
  ).filter((cancellation) => getCancellationIndex(cancellation) >= 0);

export const getOrderItemCancellation = (order, itemIndex) =>
  getItemCancellations(order).find(
    (cancellation) => getCancellationIndex(cancellation) === itemIndex
  ) || null;

export const splitOrderItems = (order = {}) => {
  const products = Array.isArray(order.products) ? order.products : [];
  const orderCancelled =
    String(order.orderStatus || '').trim().toLowerCase() === 'cancelled';
  const activeItems = [];
  const cancelledItems = [];

  products.forEach((product, itemIndex) => {
    const itemCancellation = getOrderItemCancellation(order, itemIndex);
    const cancellation =
      itemCancellation ||
      (orderCancelled
        ? {
            itemIndex,
            status: 'Cancelled',
            reason: order.cancellationReason || 'Entire order cancelled',
            cancelledAt: order.cancelledAt || null,
          }
        : null);
    const orderItem = { product, itemIndex, cancellation };

    if (cancellation) {
      cancelledItems.push(orderItem);
    } else {
      activeItems.push(orderItem);
    }
  });

  return { activeItems, cancelledItems };
};

export const getActiveOrderProducts = (order = {}) =>
  splitOrderItems(order).activeItems.map(({ product }) => product);

const asNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const roundMoney = (value) =>
  Math.round((asNumber(value) + Number.EPSILON) * 100) / 100;

export const getActiveOrderPricing = (order = {}) => {
  const products = Array.isArray(order.products) ? order.products : [];
  const cancellations = getItemCancellations(order);
  const basePricing = order.originalPricing || order;
  const subtotal = asNumber(basePricing.subtotal);
  const shipping = asNumber(basePricing.shipping);
  const discount = asNumber(basePricing.discount);
  const total = asNumber(basePricing.total ?? order.total);

  if (cancellations.length === 0 || products.length === 0) {
    return { subtotal, shipping, discount, total };
  }

  const cancelledIndexes = new Set(
    cancellations.map((cancellation) => getCancellationIndex(cancellation))
  );
  const allItemsValue = products.reduce(
    (sum, product) =>
      sum +
      asNumber(product.price) * Math.max(1, asNumber(product.quantity) || 1),
    0
  );
  const activeItemsValue = products.reduce(
    (sum, product, itemIndex) =>
      cancelledIndexes.has(itemIndex)
        ? sum
        : sum +
          asNumber(product.price) *
            Math.max(1, asNumber(product.quantity) || 1),
    0
  );
  const activeRatio = allItemsValue > 0 ? activeItemsValue / allItemsValue : 0;
  const allItemsCancelled = activeItemsValue <= 0;
  const activeShipping = allItemsCancelled ? 0 : shipping;
  const merchandiseTotal = Math.max(0, total - shipping);

  return {
    subtotal: roundMoney(subtotal * activeRatio),
    shipping: activeShipping,
    discount: roundMoney(discount * activeRatio),
    total: allItemsCancelled
      ? 0
      : roundMoney(merchandiseTotal * activeRatio + activeShipping),
  };
};

