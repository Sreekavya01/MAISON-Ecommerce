import { getActiveOrderProducts } from './orderItems.js';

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

const hasCodCollectionEvidence = (order = {}) => [
  order.paymentCollectedAt,
  order.paymentCollectedBy,
  order.paymentConfirmationSource === 'admin_cod_collection'
    ? order.paymentConfirmationSource
    : '',
].some(hasValue);

const hasOnlinePaymentConfirmationEvidence = (order = {}) => [
  order.paymentConfirmedAt,
  order.paymentReceivedAt,
  order.paymentCollectedAt,
  order.paymentId,
  order.transactionId,
  order.paymentReference,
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

  // COD requires the admin collection evidence. Online methods require a
  // gateway/reference/confirmation field; a bare "Paid" value from the
  // gateway-less checkout is not sufficient evidence.
  return isCodOrder(order)
    ? hasCodCollectionEvidence(order)
    : hasOnlinePaymentConfirmationEvidence(order);
};

export const isPendingPaymentOrder = (order = {}) =>
  !isCancelledOrder(order) && !isConfirmedPaidOrder(order);

export const getOrderAmount = (order = {}) => {
  const amount = Number(order.total ?? order.amount ?? 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
};

export const getConfirmedOrderRevenue = (order = {}) =>
  isConfirmedPaidOrder(order) ? getOrderAmount(order) : 0;

const getProductQuantity = (product = {}) => {
  const quantity = Number(product.quantity ?? product.qty ?? 1);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
};

const getProductLineValue = (product = {}) => {
  const price = Number(
    product.price ?? product.salePrice ?? product.unitPrice ?? 0
  );
  const safePrice = Number.isFinite(price) && price > 0 ? price : 0;

  return safePrice * getProductQuantity(product);
};

const roundCurrency = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/**
 * Allocates the confirmed order total across its stored product snapshots.
 * This keeps category/product revenue tied to the actual collected total,
 * including shipping, discounts and other checkout adjustments.
 */
export const getConfirmedOrderRevenueItems = (order = {}) => {
  const revenue = getConfirmedOrderRevenue(order);
  const products = getActiveOrderProducts(order);

  if (revenue <= 0 || products.length === 0) return [];

  const lineValues = products.map(getProductLineValue);
  const merchandiseValue = lineValues.reduce((sum, value) => sum + value, 0);
  let allocatedRevenue = 0;

  return products.map((product, index) => {
    const itemRevenue = index === products.length - 1
      ? roundCurrency(revenue - allocatedRevenue)
      : merchandiseValue > 0
        ? roundCurrency(revenue * (lineValues[index] / merchandiseValue))
        : roundCurrency(revenue / products.length);

    allocatedRevenue += itemRevenue;

    return {
      product,
      quantity: getProductQuantity(product),
      revenue: itemRevenue,
    };
  });
};
