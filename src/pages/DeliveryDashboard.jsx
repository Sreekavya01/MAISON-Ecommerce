import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  History,
  LogOut,
  Mail,
  MapPin,
  Menu,
  PackageCheck,
  Phone,
  ShieldCheck,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import toast from 'react-hot-toast';

import SEO from '../components/SEO';
import { auth, db } from '../firebase';
import { splitOrderItems } from '../utils/orderItems';
import { getOrderAmount, isCodOrder } from '../utils/orderPayments';
import { getDeliveryWorkflowStatus } from '../utils/orderStatus';
import { getUserProfile } from '../utils/userRoles';

import './DeliveryDashboard.css';

const DELIVERY_STATUS_TRANSITIONS = {
  Assigned: ['Out for Delivery', 'Failed'],
  Pending: ['Out for Delivery', 'Failed'],
  Accepted: ['Out for Delivery', 'Failed'],
  'Picked Up': ['Out for Delivery', 'Failed'],
  'In Transit': ['Out for Delivery', 'Failed'],
  'Out for Delivery': ['Delivered', 'Failed'],
  Delivered: [],
  Failed: [],
};

const getDeliveryStatus = getDeliveryWorkflowStatus;

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const formatCurrency = amount => currencyFormatter.format(Number(amount) || 0);

const getCustomerName = order =>
  order.customer?.fullName ||
  order.customer?.name ||
  'MAISON Customer';

const getCustomerPhone = order => {
  const phone = order.customer?.phone;
  return typeof phone === 'string' || typeof phone === 'number'
    ? String(phone).trim()
    : '';
};

const cleanAddressPart = value => String(value || '')
  .replace(/\s+/g, ' ')
  .replace(
    /^(?:house\s*(?:no|number)?\.?|flat\s*(?:no|number)?\.?|street|area|locality|landmark|address(?:\s*line)?|city|district|state|pin(?:\s*code)?|postal\s*code)\s*[:-]\s*/i,
    ''
  )
  .trim()
  .replace(/^[,\s]+|[,\s]+$/g, '');

const splitAddressParts = value => {
  if (typeof value !== 'string') return [];

  return value
    .split(/[\n,]+/)
    .map(cleanAddressPart)
    .filter(Boolean);
};

const uniqueAddressParts = parts => parts.filter((part, index, values) => {
  const normalizedPart = part.toLowerCase().replace(/[^a-z0-9]/g, '');
  return normalizedPart && values.findIndex(value =>
    value.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedPart
  ) === index;
});

const getAddressCoordinate = order => {
  const customer = order?.customer || {};
  const candidates = [
    customer.coordinates,
    customer.location,
    order?.coordinates,
    order?.location,
    order?.deliveryLocation,
    { latitude: customer.latitude, longitude: customer.longitude },
    { lat: customer.lat, lng: customer.lng },
    { latitude: order?.latitude, longitude: order?.longitude },
    { lat: order?.lat, lng: order?.lng },
  ];

  for (const candidate of candidates) {
    const latitude = Array.isArray(candidate)
      ? candidate[0]
      : candidate?.latitude ?? candidate?.lat;
    const longitude = Array.isArray(candidate)
      ? candidate[1]
      : candidate?.longitude ?? candidate?.lng;
    const parsedLatitude = Number(latitude);
    const parsedLongitude = Number(longitude);

    if (
      Number.isFinite(parsedLatitude) &&
      Number.isFinite(parsedLongitude) &&
      parsedLatitude >= -90 &&
      parsedLatitude <= 90 &&
      parsedLongitude >= -180 &&
      parsedLongitude <= 180
    ) {
      return `${parsedLatitude},${parsedLongitude}`;
    }
  }

  return '';
};

const formatDeliveryAddress = order => {
  const customer = order?.customer || {};
  const rawAddress = customer.address || order?.deliveryAddress || '';
  const addressObject = rawAddress && typeof rawAddress === 'object'
    ? rawAddress
    : {};
  let addressParts = typeof rawAddress === 'string'
    ? splitAddressParts(rawAddress)
    : [];

  const houseNumber = cleanAddressPart(
    customer.houseNumber || customer.houseNo || addressObject.houseNumber || addressObject.houseNo
  );
  const structuredAddressParts = [
    houseNumber,
    customer.street || addressObject.street,
    customer.area || customer.locality || addressObject.area || addressObject.locality,
    addressObject.addressLine1,
    addressObject.addressLine2,
  ].map(cleanAddressPart).filter(Boolean);

  addressParts = uniqueAddressParts([
    ...structuredAddressParts,
    ...addressParts,
  ]);

  let city = cleanAddressPart(customer.city || addressObject.city);
  let district = cleanAddressPart(
    customer.district || customer.county || addressObject.district || addressObject.county
  );
  let state = cleanAddressPart(customer.state || addressObject.state);
  let pincode = cleanAddressPart(
    customer.pincode || customer.postalCode || addressObject.pincode || addressObject.postalCode
  );

  const removeKnownPart = value => {
    if (!value) return;
    addressParts = addressParts.filter(part =>
      part.toLowerCase() !== value.toLowerCase()
    );
  };

  removeKnownPart(city);
  removeKnownPart(district);
  removeKnownPart(state);
  removeKnownPart(pincode);

  if (!pincode) {
    const pinIndex = addressParts.findIndex(part => /^\d{6}$/.test(part));
    if (pinIndex >= 0) pincode = addressParts.splice(pinIndex, 1)[0];
  }

  if (!state && addressParts.length >= 3) state = addressParts.pop();
  if (!district && city && addressParts.length >= 3) district = addressParts.pop();
  if (!city && addressParts.length >= 2) {
    if (!district) district = addressParts.pop();
    city = addressParts.pop();
  }

  const lines = [
    uniqueAddressParts(addressParts).join(', '),
    uniqueAddressParts([city, district]).join(', '),
    [state, pincode].filter(Boolean).join(' - '),
  ].filter(Boolean);

  return {
    lines,
    text: lines.join('\n'),
    coordinate: getAddressCoordinate(order),
  };
};

const getGoogleMapsUrl = destination => {
  if (!destination) return '';

  const params = new URLSearchParams({
    api: '1',
    destination,
  });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

function DeliveryOrderCard({
  order,
  onUpdateStatus,
  onRequestCodCollection,
  onStartDelivery,
  updating,
  trackingActive,
  trackingMessage,
}) {
  const deliveryStatus = getDeliveryStatus(order);
  const codOrder = isCodOrder(order);
  const paymentCollected = String(order.paymentStatus || '').toLowerCase() === 'paid';
  const customerName = getCustomerName(order);
  const phone = getCustomerPhone(order);
  const address = formatDeliveryAddress(order);
  const mapsDestination = address.coordinate || address.text;
  const mapsUrl = getGoogleMapsUrl(mapsDestination);
  const { activeItems } = splitOrderItems(order);
  const nextStatuses = DELIVERY_STATUS_TRANSITIONS[deliveryStatus] || [];

  return (
    <article className="delivery-order-card">
      <header className="delivery-order-header">
        <div>
          <span className="delivery-order-eyebrow">MAISON ORDER</span>
          <h3>{order.orderId || order.firestoreId}</h3>
        </div>
        <span className={`delivery-status-badge ${deliveryStatus.toLowerCase().replaceAll(' ', '-')}`}>
          {deliveryStatus === 'Delivered' ? <CheckCircle2 size={15} /> : <Truck size={15} />}
          {deliveryStatus}
        </span>
      </header>

      <div className="delivery-order-details">
        <section className="delivery-customer">
          <h4>Customer</h4>
          <strong>{customerName}</strong>
          {phone ? (
            <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
              <Phone size={15} />
              {phone}
            </a>
          ) : (
            <span className="delivery-muted">Phone not provided</span>
          )}
        </section>

        <section className="delivery-address">
          <h4>Delivery address</h4>
          <p>
            {address.text || (address.coordinate
              ? 'Address text unavailable; using the saved map location.'
              : 'Address not provided')}
          </p>
          {mapsUrl ? (
            <a
              className="delivery-map-link"
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin size={15} />
              Navigate with Google Maps
              <ArrowUpRight size={14} />
            </a>
          ) : (
            <button
              type="button"
              className="delivery-map-link delivery-map-link-disabled"
              onClick={() => toast.error('A delivery address is unavailable.')}
            >
              <MapPin size={15} />
              Address unavailable for navigation
            </button>
          )}
        </section>
      </div>

      <section className="delivery-items">
        <h4>Items to deliver</h4>
        {activeItems.length ? (
          <ul>
            {activeItems.map(({ product, itemIndex }) => (
              <li key={`${product.id || product.productId || 'item'}-${itemIndex}`}>
                <span>{product.name || product.product?.name || 'MAISON item'}</span>
                <strong>× {Number(product.quantity) || 1}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="delivery-muted">No active items on this order.</p>
        )}
      </section>

      {codOrder && (
        <section className="delivery-payment-panel">
          <div className="delivery-payment-heading">
            <h4>Cash on Delivery</h4>
            <span className={paymentCollected ? 'collected' : 'due'}>
              {paymentCollected ? 'Paid' : 'Due on Delivery'}
            </span>
          </div>
          <div className="delivery-payment-details">
            <div>
              <small>Payment method</small>
              <strong>Cash on Delivery</strong>
            </div>
            <div>
              <small>Total amount to collect</small>
              <strong>{formatCurrency(getOrderAmount(order))}</strong>
            </div>
          </div>
          {paymentCollected ? (
            <button type="button" className="delivery-payment-collected" disabled>
              Payment Collected ✓
            </button>
          ) : (
            <button
              type="button"
              className="delivery-payment-collect"
              disabled={updating || deliveryStatus !== 'Out for Delivery'}
              onClick={() => onRequestCodCollection(order)}
            >
              {deliveryStatus === 'Out for Delivery'
                ? 'Mark COD Payment Collected'
                : 'Collect Payment When Out for Delivery'}
            </button>
          )}
        </section>
      )}

      {nextStatuses.length > 0 && (
        <footer className="delivery-order-actions">
          {deliveryStatus === 'Out for Delivery' && (
            <button
              type="button"
              className="delivery-action-button delivery-start-button"
              disabled={updating || trackingActive}
              onClick={() => onStartDelivery(order)}
            >
              {trackingActive ? 'Sharing Location' : 'Start Delivery'}
            </button>
          )}
          {nextStatuses.map(status => (
            <button
              type="button"
              key={status}
              className={
                status === 'Failed'
                  ? 'delivery-action-button failed'
                  : 'delivery-action-button'
              }
              disabled={updating}
              onClick={() => onUpdateStatus(order, status)}
            >
              {updating
                ? 'Saving...'
                : status === 'Failed'
                  ? 'Mark Failed'
                  : `Mark ${status}`}
            </button>
          ))}
          {trackingMessage && (
            <p className="delivery-location-message" role="status">
              {trackingMessage}
            </p>
          )}
        </footer>
      )}
    </article>
  );
}

function DeliveryDashboard() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState('');
  const [activeTab, setActiveTab] = useState('active');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [failedOrder, setFailedOrder] = useState(null);
  const [failureReason, setFailureReason] = useState('');
  const [codOrder, setCodOrder] = useState(null);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState('');
  const [trackingMessage, setTrackingMessage] = useState('');
  const trackingRef = useRef({
    orderId: '',
    orderReference: '',
    watchId: null,
    intervalId: null,
    latestPosition: null,
    lastWriteAt: 0,
    sessionId: 0,
  });

  const stopLocationTracking = () => {
    const tracking = trackingRef.current;
    if (tracking.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(tracking.watchId);
    }
    if (tracking.intervalId !== null) window.clearInterval(tracking.intervalId);
    trackingRef.current = {
      orderId: '',
      orderReference: '',
      watchId: null,
      intervalId: null,
      latestPosition: null,
      lastWriteAt: 0,
      sessionId: tracking.sessionId + 1,
    };
    setActiveTrackingOrderId('');
  };

  useEffect(() => () => stopLocationTracking(), []);

  useEffect(() => {
    const user = auth.currentUser;

    if (!user) return undefined;

    const assignedOrdersQuery = query(
      collection(db, 'orders'),
      where('assignedDeliveryPartnerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      assignedOrdersQuery,
      snapshot => {
        const assignedOrders = snapshot.docs
          .map(orderDocument => ({
            ...orderDocument.data(),
            firestoreId: orderDocument.id,
          }))
          .sort((first, second) => {
            const firstDate = first.createdAt?.toMillis?.() || 0;
            const secondDate = second.createdAt?.toMillis?.() || 0;
            return secondDate - firstDate;
          });

        setOrders(assignedOrders);
        const trackedOrder = assignedOrders.find(
          order => order.firestoreId === trackingRef.current.orderId
        );
        if (
          trackingRef.current.orderId
          && (!trackedOrder
            || trackedOrder.orderStatus === 'Cancelled'
            || getDeliveryStatus(trackedOrder) !== 'Out for Delivery')
        ) {
          stopLocationTracking();
        }
        setLoadError('');
        setLoading(false);
      },
      error => {
        console.error('Assigned deliveries loading error:', error);
        setLoadError('Unable to load your assigned deliveries.');
        setLoading(false);
        toast.error('Unable to load your assigned deliveries.');
      }
    );

    return () => unsubscribe();
  }, []);

  const writePartnerLocation = async (position, sessionId) => {
    const tracking = trackingRef.current;
    const user = auth.currentUser;
    if (
      !user
      || !tracking.orderId
      || !position
      || tracking.sessionId !== sessionId
    ) return;

    const latitude = Number(position.coords.latitude);
    const longitude = Number(position.coords.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    try {
      if (trackingRef.current.sessionId !== sessionId) return;
      await setDoc(doc(db, 'deliveryLocations', tracking.orderId), {
        orderId: tracking.orderReference || tracking.orderId,
        partnerUid: user.uid,
        latitude,
        longitude,
        lastUpdated: serverTimestamp(),
      }, { merge: true });
      if (trackingRef.current.sessionId !== sessionId) return;
      tracking.lastWriteAt = Date.now();
      setTrackingMessage('Location sharing is active.');
    } catch (error) {
      if (trackingRef.current.sessionId !== sessionId) return;
      console.error('Delivery location update error:', error);
      setTrackingMessage(
        error.code === 'permission-denied'
          ? 'Location sharing is not authorized for this delivery.'
          : 'Location was found, but could not be saved. Check your connection.'
      );
    }
  };

  const handleStartDelivery = order => {
    const user = auth.currentUser;
    if (!user || order.assignedDeliveryPartnerId !== user.uid) {
      toast.error('Only the assigned delivery partner can start this delivery.');
      return;
    }

    if (order.orderStatus !== 'Out for Delivery' || order.orderStatus === 'Cancelled') {
      toast.error('This order is not ready for delivery.');
      return;
    }

    if (!navigator.geolocation) {
      setTrackingMessage('GPS is not available in this browser.');
      toast.error('Your browser does not support GPS location sharing.');
      return;
    }

    stopLocationTracking();
    const sessionId = trackingRef.current.sessionId;
    trackingRef.current.orderId = order.firestoreId;
    trackingRef.current.orderReference = order.orderId || order.firestoreId;
    setActiveTrackingOrderId(order.firestoreId);
    setTrackingMessage('Requesting GPS permission...');

    const handlePosition = position => {
      if (trackingRef.current.sessionId !== sessionId) return;
      trackingRef.current.latestPosition = position;
      if (Date.now() - trackingRef.current.lastWriteAt >= 30000) {
        writePartnerLocation(position, sessionId);
      }
    };
    const handlePositionError = error => {
      if (trackingRef.current.sessionId !== sessionId) return;
      if (error.code === 1) {
        setTrackingMessage('Location permission was denied. Enable GPS permission and try again.');
        toast.error('Location permission was denied.');
        stopLocationTracking();
      } else if (error.code === 2) {
        setTrackingMessage('GPS is temporarily unavailable. We will keep trying.');
      } else {
        setTrackingMessage('GPS timed out. We will keep trying.');
      }
    };

    trackingRef.current.watchId = navigator.geolocation.watchPosition(
      handlePosition,
      handlePositionError,
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
    trackingRef.current.intervalId = window.setInterval(() => {
      const latestPosition = trackingRef.current.latestPosition;
      if (latestPosition && Date.now() - trackingRef.current.lastWriteAt >= 30000) {
        writePartnerLocation(latestPosition, sessionId);
      }
    }, 30000);
  };

  const assignedOrders = orders.filter(
    order => order.orderStatus !== 'Cancelled'
  );
  const activeOrders = assignedOrders.filter(
    order => !['Delivered', 'Failed'].includes(getDeliveryStatus(order))
  );
  const historyOrders = assignedOrders.filter(
    order => ['Delivered', 'Failed'].includes(getDeliveryStatus(order))
  );
  const pendingCount = assignedOrders.filter(
    order => !['Delivered', 'Failed'].includes(getDeliveryStatus(order))
  ).length;
  const completedCount = assignedOrders.filter(
    order => getDeliveryStatus(order) === 'Delivered'
  ).length;
  const failedCount = assignedOrders.filter(
    order => getDeliveryStatus(order) === 'Failed'
  ).length;

  const handleUpdateStatus = async (order, nextStatus) => {
    const currentStatus = getDeliveryStatus(order);
    if (!DELIVERY_STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
      toast.error('That delivery status update is not available.');
      return;
    }

    if (nextStatus === 'Failed') {
      setFailedOrder(order);
      setFailureReason('');
      return;
    }

    if (
      nextStatus === 'Delivered' &&
      isCodOrder(order) &&
      String(order.paymentStatus || '').toLowerCase() !== 'paid'
    ) {
      toast.error('Collect the COD payment before marking this delivery delivered.');
      return;
    }

    setUpdatingOrderId(order.firestoreId);
    const updates = {
      orderStatus: nextStatus,
      deliveryStatus: nextStatus,
      deliveryUpdatedAt: serverTimestamp(),
    };

    if (nextStatus === 'Accepted') {
      updates.deliveryAcceptedAt = serverTimestamp();
    }

    try {
      await updateDoc(doc(db, 'orders', order.firestoreId), updates);
      if (nextStatus === 'Delivered') stopLocationTracking();
      toast.success(
        nextStatus === 'Accepted'
          ? 'Delivery accepted.'
          : `Delivery marked ${nextStatus.toLowerCase()}.`
      );
    } catch (error) {
      console.error('Delivery status update error:', error);
      toast.error('Unable to update delivery status.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const handleConfirmCodCollection = async () => {
    if (!codOrder || updatingOrderId) return;

    const user = auth.currentUser;
    if (!user) {
      toast.error('Your delivery partner session has expired. Please sign in again.');
      return;
    }

    setUpdatingOrderId(codOrder.firestoreId);

    try {
      const profile = await getUserProfile(user);
      const partnerName =
        profile?.name ||
        user.displayName ||
        codOrder.assignedDeliveryPartnerName ||
        'Delivery Partner';
      const orderRef = doc(db, 'orders', codOrder.firestoreId);

      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(orderRef);

        if (!snapshot.exists()) {
          throw new Error('This order no longer exists.');
        }

        const currentOrder = snapshot.data();
        const currentPaymentStatus = String(currentOrder.paymentStatus || '').toLowerCase();
        const amount = getOrderAmount(currentOrder);

        if (currentOrder.assignedDeliveryPartnerId !== user.uid) {
          throw new Error('Only the assigned delivery partner can collect this payment.');
        }

        if (!isCodOrder(currentOrder)) {
          throw new Error('This order is not a Cash on Delivery order.');
        }

        if (currentOrder.orderStatus !== 'Out for Delivery') {
          throw new Error('COD payment can only be collected while out for delivery.');
        }

        if (currentPaymentStatus === 'paid') {
          throw new Error('COD payment has already been collected.');
        }

        if (amount <= 0) {
          throw new Error('The order total is unavailable for collection.');
        }

        transaction.update(orderRef, {
          paymentStatus: 'Paid',
          paymentCollectedAmount: amount,
          paymentCollectedAt: serverTimestamp(),
          paymentCollectedBy: user.uid,
          paymentCollectedByName: partnerName,
          paymentConfirmationSource: 'delivery_partner_cod_collection',
          updatedAt: serverTimestamp(),
        });
      });

      toast.success('COD payment collected successfully.');
      setCodOrder(null);
    } catch (error) {
      console.error('COD payment collection error:', error);
      toast.error(error.message || 'Unable to collect COD payment.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const handleFailedDeliverySubmit = async event => {
    event.preventDefault();
    const reason = failureReason.trim();

    if (!failedOrder || !reason) {
      toast.error('Please provide a reason for the failed delivery.');
      return;
    }

    const currentStatus = getDeliveryStatus(failedOrder);
    if (!DELIVERY_STATUS_TRANSITIONS[currentStatus]?.includes('Failed')) {
      toast.error('That delivery status update is not available.');
      setFailedOrder(null);
      return;
    }

    setUpdatingOrderId(failedOrder.firestoreId);
    try {
      await updateDoc(doc(db, 'orders', failedOrder.firestoreId), {
        orderStatus: 'Failed',
        deliveryStatus: 'Failed',
        deliveryFailureReason: reason,
        deliveryUpdatedAt: serverTimestamp(),
      });
      stopLocationTracking();
      toast.success('Delivery marked failed.');
      setFailedOrder(null);
      setFailureReason('');
    } catch (error) {
      console.error('Failed delivery update error:', error);
      toast.error('Unable to update delivery status.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    try {
      await signOut(auth);
      navigate('/login', { replace: true });
    } catch (error) {
      console.error('Delivery partner logout error:', error);
      toast.error('Unable to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  const selectTab = tab => {
    setActiveTab(tab);
    setSidebarOpen(false);
  };

  const visibleOrders = activeTab === 'active' ? activeOrders : historyOrders;
  const partnerName = auth.currentUser?.displayName || 'Delivery Partner';
  const partnerEmail = auth.currentUser?.email || 'MAISON Partner';
  const partnerInitial = partnerName.charAt(0).toUpperCase();

  return (
    <div className={`delivery-app${sidebarOpen ? ' sidebar-open' : ''}`}>
      <SEO
        title="Delivery Dashboard | MAISON"
        description="MAISON delivery partner dashboard."
        robots="noindex, nofollow"
      />

      <aside className="delivery-sidebar">
        <Link to="/" className="delivery-brand">
          <span>MAISON</span>
          <small>DELIVERY PARTNER</small>
        </Link>

        <div className="delivery-sidebar-label">WORKSPACE</div>
        <nav className="delivery-sidebar-nav" aria-label="Delivery dashboard">
          <button
            type="button"
            className={activeTab === 'active' ? 'active' : ''}
            onClick={() => selectTab('active')}
          >
            <ClipboardList size={18} />
            <span>My Assigned Orders</span>
            <b>{activeOrders.length}</b>
          </button>
          <button
            type="button"
            className={activeTab === 'history' ? 'active' : ''}
            onClick={() => selectTab('history')}
          >
            <History size={18} />
            <span>Delivery History</span>
          </button>
        </nav>

        <div className="delivery-sidebar-bottom">
          <div className="delivery-user-badge">
            <span className="delivery-user-avatar">
              {partnerInitial}
            </span>
            <span className="delivery-user-copy">
              <strong>{partnerName}</strong>
              <small>{partnerEmail}</small>
            </span>
          </div>
          <button
            type="button"
            className="delivery-logout-button"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            <LogOut size={17} />
            {loggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="delivery-main">
        <header className="delivery-topbar">
          <button
            type="button"
            className="delivery-menu-button"
            aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setSidebarOpen(open => !open)}
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div>
            <span>MAISON / DELIVERY PARTNER</span>
            <strong>{activeTab === 'active' ? 'Delivery Overview' : 'Delivery History'}</strong>
          </div>
          <span className="delivery-topbar-status">
            <span></span>
            Partner Portal
          </span>
        </header>

        <main className="delivery-content">
          <section className="delivery-page-heading">
            <div>
              <span className="delivery-section-eyebrow">YOUR ROUTE, BEAUTIFULLY MANAGED</span>
              <h1>Good day{auth.currentUser?.displayName ? `, ${auth.currentUser.displayName.split(' ')[0]}` : ''}.</h1>
              <p>Stay on top of your MAISON deliveries and keep every customer informed.</p>
            </div>
            <div className="delivery-heading-icon"><Truck size={26} /></div>
          </section>

          <section className="delivery-stats" aria-label="Delivery statistics">
            <StatCard icon={<ClipboardList size={19} />} label="Total Assigned Orders" value={assignedOrders.length} tone="navy" />
            <StatCard icon={<Clock3 size={19} />} label="Pending Deliveries" value={pendingCount} tone="gold" />
            <StatCard icon={<PackageCheck size={19} />} label="Completed Deliveries" value={completedCount} tone="green" />
            <StatCard icon={<X size={19} />} label="Failed Deliveries" value={failedCount} tone="red" />
          </section>

          <section className="delivery-work-panel">
            <div className="delivery-work-heading">
              <div>
                <span className="delivery-section-eyebrow">DELIVERY OPERATIONS</span>
                <h2>{activeTab === 'active' ? 'My Assigned Orders' : 'Delivery History'}</h2>
                <p>
                  {activeTab === 'active'
                    ? 'Orders assigned to your MAISON delivery partner account.'
                    : 'Completed and failed deliveries from your route history.'}
                </p>
              </div>
              <div className="delivery-tab-switch" role="tablist" aria-label="Delivery list">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'active'}
                  className={activeTab === 'active' ? 'selected' : ''}
                  onClick={() => setActiveTab('active')}
                >
                  Active <span>{activeOrders.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'history'}
                  className={activeTab === 'history' ? 'selected' : ''}
                  onClick={() => setActiveTab('history')}
                >
                  History <span>{historyOrders.length}</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="delivery-empty-state">
                <span className="delivery-loading-indicator"></span>
                <strong>Loading your deliveries</strong>
                <p>Connecting to your assigned MAISON orders.</p>
              </div>
            ) : loadError ? (
              <div className="delivery-empty-state error">
                <strong>Deliveries unavailable</strong>
                <p>{loadError}</p>
              </div>
            ) : visibleOrders.length ? (
              <div className="delivery-order-list">
                {visibleOrders.map(order => (
                  <DeliveryOrderCard
                    key={order.firestoreId}
                    order={order}
                    onUpdateStatus={handleUpdateStatus}
                    onRequestCodCollection={setCodOrder}
                    onStartDelivery={handleStartDelivery}
                    updating={updatingOrderId === order.firestoreId}
                    trackingActive={activeTrackingOrderId === order.firestoreId}
                    trackingMessage={activeTrackingOrderId === order.firestoreId ? trackingMessage : ''}
                  />
                ))}
              </div>
            ) : (
              <div className="delivery-empty-state">
                <span className="delivery-empty-icon">
                  {activeTab === 'active' ? <Truck size={22} /> : <History size={22} />}
                </span>
                <strong>
                  {activeTab === 'active'
                    ? 'No active deliveries'
                    : 'Your delivery history is empty'}
                </strong>
                <p>
                  {activeTab === 'active'
                    ? 'New orders will appear here when an administrator assigns them to you.'
                    : 'Completed and failed deliveries will appear here.'}
                </p>
              </div>
            )}
          </section>

          <section className="delivery-profile-panel" aria-labelledby="partner-profile-title">
            <div className="delivery-profile-heading">
              <div>
                <span className="delivery-section-eyebrow">ACCOUNT DETAILS</span>
                <h2 id="partner-profile-title">Partner Profile</h2>
                <p>Your authorized MAISON delivery partner account.</p>
              </div>
              <span className="delivery-profile-shield" aria-hidden="true">
                <ShieldCheck size={22} />
              </span>
            </div>

            <div className="delivery-profile-content">
              <div className="delivery-profile-identity">
                <span className="delivery-profile-avatar">{partnerInitial}</span>
                <div>
                  <strong>{partnerName}</strong>
                  <span>Authorized delivery partner</span>
                </div>
              </div>
              <div className="delivery-profile-details">
                <div>
                  <Mail size={16} />
                  <span>
                    <small>Email address</small>
                    <strong>{partnerEmail}</strong>
                  </span>
                </div>
                <div>
                  <UserRound size={16} />
                  <span>
                    <small>Account role</small>
                    <strong>Delivery Partner</strong>
                  </span>
                </div>
              </div>
              <span className="delivery-profile-status">
                <span></span>
                Active account
              </span>
            </div>
          </section>

          <footer className="delivery-footer">
            <span>MAISON Delivery Partner Portal</span>
            <span>Securely connected to your assigned orders</span>
          </footer>
        </main>
      </div>

      {sidebarOpen && (
        <button
          type="button"
          className="delivery-sidebar-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {failedOrder && (
        <div className="delivery-modal-backdrop" role="presentation">
          <section
            className="delivery-failure-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delivery-failure-title"
          >
            <div className="delivery-modal-header">
              <div>
                <span className="delivery-section-eyebrow">DELIVERY EXCEPTION</span>
                <h2 id="delivery-failure-title">Mark delivery as failed</h2>
              </div>
              <button
                type="button"
                className="delivery-modal-close"
                aria-label="Close failed delivery dialog"
                onClick={() => setFailedOrder(null)}
                disabled={Boolean(updatingOrderId)}
              >
                <X size={19} />
              </button>
            </div>
            <p>
              Add a short reason so the MAISON team and customer understand what happened.
            </p>
            <form onSubmit={handleFailedDeliverySubmit}>
              <label htmlFor="delivery-failure-reason">Reason for failed delivery</label>
              <textarea
                id="delivery-failure-reason"
                value={failureReason}
                onChange={event => setFailureReason(event.target.value)}
                placeholder="Example: Customer was unavailable at the delivery address."
                rows={4}
                maxLength={500}
                required
                autoFocus
              />
              <div className="delivery-modal-actions">
                <button
                  type="button"
                  className="delivery-modal-cancel"
                  onClick={() => setFailedOrder(null)}
                  disabled={Boolean(updatingOrderId)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="delivery-modal-submit"
                  disabled={Boolean(updatingOrderId)}
                >
                  {updatingOrderId ? 'Saving...' : 'Confirm Failed Delivery'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {codOrder && (
        <div className="delivery-modal-backdrop" role="presentation">
          <section
            className="delivery-failure-modal delivery-cod-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delivery-cod-title"
          >
            <div className="delivery-modal-header">
              <div>
                <span className="delivery-section-eyebrow">PAYMENT COLLECTION</span>
                <h2 id="delivery-cod-title">Collect Cash on Delivery</h2>
              </div>
              <button
                type="button"
                className="delivery-modal-close"
                aria-label="Close COD collection dialog"
                onClick={() => setCodOrder(null)}
                disabled={Boolean(updatingOrderId)}
              >
                <X size={19} />
              </button>
            </div>
            <p>
              Collect exactly <strong>{formatCurrency(getOrderAmount(codOrder))}</strong> from the customer.
            </p>
            <p className="delivery-cod-confirmation-question">
              Have you received this amount from the customer?
            </p>
            <div className="delivery-modal-actions">
              <button
                type="button"
                className="delivery-modal-cancel"
                onClick={() => setCodOrder(null)}
                disabled={Boolean(updatingOrderId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="delivery-modal-submit"
                onClick={handleConfirmCodCollection}
                disabled={Boolean(updatingOrderId)}
              >
                {updatingOrderId ? 'Saving...' : 'Confirm Collection'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, tone }) {
  return (
    <article className="delivery-stat-card">
      <span className={`delivery-stat-icon ${tone}`}>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

export default DeliveryDashboard;
