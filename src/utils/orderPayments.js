const normalizePaymentValue = (value) =>
  String(value || '').trim().toLowerCase();

const hasValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== '';

export const isCancelledOrder = (order = {}) => {
  const orderStatus = normalizePaymentValue(order.orderStatus);
  const paymentStatus = normalizePaymentValue(order.paymentStatus);

  return ['cancelled', 'canceled', 'refunded'].includes(orderStatus) ||
    paymentStatus === 'refunded';
};

export const isCodOrder = (order = {}) =>
  normalizePaymentValue(order.paymentMethod).includes('cash on delivery') ||
  normalizePaymentValue(order.paymentMethod) === 'cod';

const hasPaymentConfirmationEvidence = (order = {}) => [
  order.paymentConfirmedAt,
  order.paymentReceivedAt,
  order.paymentCollectedAt,
  order.paymentId,
  order.transactionId,
  order.paymentReference,
  order.paymentConfirmationSource,
  order.invoice?.paymentConfirmedAt,
  order.invoice?.paymentId,
  order.invoice?.transactionId,
].some(hasValue);

export const isConfirmedPaidOrder = (order = {}) => {
  if (isCancelledOrder(order)) return false;

  const paymentStatus = normalizePaymentValue(order.paymentStatus);
  const explicitlyPaid = [
    'paid',
    'payment received',
    'payment collected',
    'collected',
    'completed',
    'succeeded',
  ].includes(paymentStatus);

  if (!explicitlyPaid) return false;

  // COD becomes revenue only after the admin records cash collection. Other
  // methods require a gateway/reference/confirmation field; a bare "Paid"
  // value from the gateway-less checkout is not sufficient evidence.
  return hasPaymentConfirmationEvidence(order);
};

export const isPendingPaymentOrder = (order = {}) =>
  !isCancelledOrder(order) && !isConfirmedPaidOrder(order);

export const getOrderAmount = (order = {}) => {
  const amount = Number(order.total ?? order.amount ?? 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
};
