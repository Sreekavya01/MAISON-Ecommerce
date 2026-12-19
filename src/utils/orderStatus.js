export const ORDER_STATUS_STEPS = [
  'Order Placed',
  'Order Confirmed',
  'Packed',
  'Shipped',
  'In Transit',
  'Out for Delivery',
  'Delivered',
];

const LEGACY_STATUS_ALIASES = {
  pending: 'Order Placed',
  confirmed: 'Order Confirmed',
  processing: 'Packed',
};

export const DELIVERY_WORKFLOW_STATUSES = [
  'Assigned',
  'Accepted',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Failed',
];

export const normalizeOrderStatus = status => {
  const value = String(status || '').trim();
  return LEGACY_STATUS_ALIASES[value.toLowerCase()] || value;
};

export const getOrderStatus = order => {
  const orderStatus = normalizeOrderStatus(order?.orderStatus) || 'Order Placed';
  const legacyDeliveryStatus = String(order?.deliveryStatus || '').trim();

  if (!legacyDeliveryStatus) return orderStatus;
  if (legacyDeliveryStatus === 'Failed') return 'Failed';
  if (legacyDeliveryStatus === 'Assigned') return orderStatus;

  const deliveryStatus =
    ['Accepted', 'Picked Up'].includes(legacyDeliveryStatus)
      ? 'In Transit'
      : normalizeOrderStatus(legacyDeliveryStatus);
  const orderIndex = ORDER_STATUS_STEPS.indexOf(orderStatus);
  const deliveryIndex = ORDER_STATUS_STEPS.indexOf(deliveryStatus);

  // Legacy orders may have a newer partner status while orderStatus is stale.
  return deliveryIndex > orderIndex && orderIndex >= ORDER_STATUS_STEPS.indexOf('Shipped')
    ? deliveryStatus
    : orderStatus;
};

export const getDeliveryWorkflowStatus = order => {
  const deliveryStatus = String(order?.deliveryStatus || '').trim();
  if (DELIVERY_WORKFLOW_STATUSES.includes(deliveryStatus)) {
    return deliveryStatus;
  }

  const orderStatus = getOrderStatus(order);
  return DELIVERY_WORKFLOW_STATUSES.includes(orderStatus)
    ? orderStatus
    : 'Assigned';
};
