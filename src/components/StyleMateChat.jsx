import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Bot,
  Headphones,
  LoaderCircle,
  MessageCircle,
  PackageSearch,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

import { auth, db } from '../firebase';
import { applyCuratedProductMedia } from '../data/products';
import { getBudgetLimit, selectProductsForBudget } from '../utils/productSearch';
import {
  ADMIN_NOTIFICATION_TYPES,
  addAdminNotificationWrite,
  adminNotificationIds,
} from '../utils/adminNotifications';

import toast from 'react-hot-toast';

import './StyleMateChat.css';

const CHAT_STORAGE_KEY = 'maison-stylemate-chat-v1';
const MAX_STORED_MESSAGES = 30;

const welcomeMessage = {
  id: 'stylemate-welcome',
  role: 'assistant',
  content:
    "Welcome to MAISON StyleMate. I can help style an outfit, find pieces from MAISON's live collection, or guide you with orders, delivery, returns and payments. What are you shopping for today?",
  productIds: [],
};

const quickPrompts = [
  'Winter Outfits',
  'Office Wear',
  'Party Wear',
  'Casual Wear',
  'Style me for the office under ₹3,000',
  'Find black pieces for a party look',
  'How can I track my order?',
  'How do returns and replacements work?',
];

const createMessageId = (role) =>
  `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const getProductMarkerMatches = (reply) => {
  const markerPattern = /\[\[\s*PRODUCTS\s*:\s*([^\]]*?)\s*\]\]/gi;
  return [...String(reply || '').matchAll(markerPattern)];
};

const extractProductIdsFromReply = (reply) => {
  const lastMarker = getProductMarkerMatches(reply).at(-1)?.[1] || '';

  return lastMarker
    .split(',')
    .map((productId) =>
      productId
        .trim()
        .replace(/^[-*\s]+/, '')
        .replace(/^['"`]|['"`]$/g, '')
        .trim()
    )
    .filter(Boolean);
};

const removeProductMarkers = (reply) =>
  String(reply || '').replace(
    /\[\[\s*PRODUCTS\s*:\s*[^\]]*?\s*\]\]/gi,
    ''
  ).trim();

const readStoredMessages = () => {
  try {
    const storedMessages = JSON.parse(
      window.localStorage.getItem(CHAT_STORAGE_KEY) || '[]'
    );

    if (!Array.isArray(storedMessages) || storedMessages.length === 0) {
      return [welcomeMessage];
    }

    const validMessages = storedMessages
      .filter(
        (message) =>
          message &&
          ['user', 'assistant'].includes(message.role) &&
          typeof message.content === 'string'
      )
      .map((message) => ({
        id: String(message.id || createMessageId(message.role)),
        role: message.role,
        content: message.content.slice(0, 4000),
        productIds: Array.isArray(message.productIds)
          ? message.productIds.map(String).slice(0, 4)
          : [],
      }))
      .slice(-MAX_STORED_MESSAGES);

    return validMessages.length > 0 ? validMessages : [welcomeMessage];
  } catch {
    return [welcomeMessage];
  }
};

const normalizeProduct = (productDocument) => {
  const data = productDocument.data();
  const images = Array.isArray(data.images) ? data.images.filter(Boolean) : [];
  const curatedProduct = applyCuratedProductMedia({
    id: productDocument.id,
    ...data,
  });

  return {
    id: String(productDocument.id),
    name: String(curatedProduct.name || data.name || 'Unnamed product'),
    category: String(curatedProduct.category || data.category || 'Other'),
    description: String(curatedProduct.description || data.description || ''),
    brand: String(curatedProduct.brand || data.brand || ''),
    subcategory: String(curatedProduct.subcategory || data.subcategory || ''),
    type: String(curatedProduct.type || data.type || ''),
    gender: String(curatedProduct.gender || data.gender || ''),
    price: Number(curatedProduct.price ?? data.price) || 0,
    stock: Math.max(0, Number(curatedProduct.stock ?? data.stock) || 0),
    image:
      curatedProduct.image ||
      data.image ||
      data.priorityImage ||
      data.imageUrl ||
      images[0] ||
      '',
    colors: Array.isArray(curatedProduct.colors)
      ? curatedProduct.colors.filter(Boolean).map(String)
      : Array.isArray(data.colors)
        ? data.colors.filter(Boolean).map(String)
        : [data.color, data.colour].filter(Boolean).map(String),
    sizes: Array.isArray(curatedProduct.sizes)
      ? curatedProduct.sizes.filter(Boolean).map(String)
      : [],
    keywords: Array.isArray(curatedProduct.keywords)
      ? curatedProduct.keywords.filter(Boolean).map(String)
      : Array.isArray(data.keywords)
        ? data.keywords.filter(Boolean).map(String)
        : [],
    tags: Array.isArray(curatedProduct.tags)
      ? curatedProduct.tags.filter(Boolean).map(String)
      : Array.isArray(data.tags)
        ? data.tags.filter(Boolean).map(String)
        : [],
    variants: Array.isArray(curatedProduct.variants)
      ? curatedProduct.variants.filter(Boolean)
      : Array.isArray(data.variants)
        ? data.variants.filter(Boolean)
        : [],
    availableVariants: Array.isArray(data.availableVariants)
      ? data.availableVariants.filter(Boolean).map(String)
      : [],
    color: data.color || '',
    colour: data.colour || '',
    colorImages: data.colorImages && typeof data.colorImages === 'object'
      ? data.colorImages
      : {},
  };
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const getNamedProductMatches = (reply, products) => {
  const replyText = String(reply || '').toLocaleLowerCase();

  return products
    .filter((product) => product?.stock > 0 && product?.name)
    .filter((product) => replyText.includes(String(product.name).toLocaleLowerCase()))
    .slice(0, 4);
};

const fitProductsToBudget = (products, request) => {
  const budget = getBudgetLimit(request);

  if (!budget) return products.slice(0, 4);

  let remaining = budget;
  return products
    .filter((product) => {
      const price = Number(product.price);

      if (!Number.isFinite(price) || price < 0 || price > remaining) return false;

      remaining -= price;
      return true;
    })
    .slice(0, 4);
};

const getIntentFallbackProducts = (products, request) => {
  const requestText = String(request || '').toLocaleLowerCase();
  const intentTerms = requestText.includes('winter')
    ? ['winter', 'coat', 'jacket', 'boot', 'knit', 'sweater', 'scarf', 'layer']
    : requestText.includes('office') || requestText.includes('formal')
      ? ['office', 'formal', 'blazer', 'suit', 'loafer', 'shirt', 'trouser']
      : requestText.includes('party')
        ? ['party', 'dress', 'heel', 'clutch', 'skirt', 'gown']
        : requestText.includes('casual')
          ? ['casual', 'everyday', 'sneaker', 'shirt', 'jean', 'tee']
          : [];

  if (intentTerms.length === 0) return [];

  const searchableProducts = products.filter((product) => product?.stock > 0);
  const preferredProducts = searchableProducts.filter((product) => {
    const productText = [
      product.name,
      product.category,
      product.description,
      product.subcategory,
      product.type,
      ...(product.keywords || []),
      ...(product.tags || []),
    ].join(' ').toLocaleLowerCase();

    return intentTerms.some((term) => productText.includes(term));
  });
  const fashionProducts = searchableProducts.filter((product) =>
    /fashion|footwear|accessor|bag/i.test(product.category)
  );

  return fitProductsToBudget(
    [...preferredProducts, ...fashionProducts, ...searchableProducts]
      .filter((product, index, allProducts) =>
        allProducts.findIndex((candidate) => String(candidate.id) === String(product.id)) === index
      ),
    request
  );
};

const getOrderTime = (order) => {
  const value = order.createdAt || order.updatedAt;

  if (value?.toDate) return value.toDate().getTime();

  const time = new Date(value || order.orderDate || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
};

const getLatestTrackingUpdate = (order) => {
  const trackingHistory = Array.isArray(order.trackingHistory)
    ? order.trackingHistory
    : [];
  const latestUpdate = trackingHistory[trackingHistory.length - 1];

  return latestUpdate
    ? String(latestUpdate.status || latestUpdate.description || '').slice(0, 180)
    : '';
};

const canCancelOrder = (status) =>
  ['order placed', 'order confirmed', 'confirmed', 'processing'].includes(
    String(status || '').trim().toLowerCase()
  );

const SUPPORT_ESCALATION_TERMS = [
  'human',
  'agent',
  'support team',
  'speak to someone',
  'talk to someone',
  'customer support',
  'complaint',
  'problem',
  'issue',
  'not working',
  'wrong item',
  'damaged',
  'missing item',
];

const isSupportEscalationRequest = (message) => {
  const text = String(message || '').toLowerCase();
  return SUPPORT_ESCALATION_TERMS.some((term) => text.includes(term));
};

const getTicketDate = (value) => {
  if (value?.toDate) return value.toDate().getTime();
  const time = new Date(value || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
};

function ProductRecommendation({ product }) {
  return (
    <article className="stylemate-product-card">
      <div className="stylemate-product-image">
        <Link
          to={`/product/${encodeURIComponent(product.id)}`}
          aria-label={`View ${product.name}`}
        >
          {product.image ? (
            <img src={product.image} alt={product.name} loading="lazy" />
          ) : (
            <ShoppingBag size={24} aria-hidden="true" />
          )}
        </Link>
      </div>

      <div className="stylemate-product-copy">
        <span>{product.category}</span>
        <Link
          to={`/product/${encodeURIComponent(product.id)}`}
          className="stylemate-product-name"
        >
          {product.name}
        </Link>
        <div>
          <b>{formatCurrency(product.price)}</b>
        </div>
        <div className="stylemate-product-actions">
          <Link
            to={`/product/${encodeURIComponent(product.id)}`}
            className="stylemate-view-product"
          >
            View product
          </Link>
        </div>
      </div>
    </article>
  );
}

function StyleMateChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(readStoredMessages);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [catalogue, setCatalogue] = useState([]);
  const [catalogueStatus, setCatalogueStatus] = useState('idle');
  const [currentUser, setCurrentUser] = useState(auth.currentUser);
  const [authReady, setAuthReady] = useState(Boolean(auth.currentUser));
  const [orders, setOrders] = useState([]);
  const [ordersStatus, setOrdersStatus] = useState(
    auth.currentUser ? 'loading' : 'signed-out'
  );
  const [supportTickets, setSupportTickets] = useState([]);
  const [supportTicketsStatus, setSupportTicketsStatus] = useState('idle');
  const [supportFormOpen, setSupportFormOpen] = useState(false);
  const [supportTicketsVisible, setSupportTicketsVisible] = useState(false);
  const [supportForm, setSupportForm] = useState({
    name: auth.currentUser?.displayName || '',
    email: auth.currentUser?.email || '',
    phone: '',
    description: '',
  });
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const requestControllerRef = useRef(null);

  const productsById = useMemo(
    () => new Map(catalogue.map((product) => [String(product.id), product])),
    [catalogue]
  );

  const latestAssistantMessage = [...messages]
    .reverse()
    .find((message) => message.role === 'assistant');
  const latestUserMessage = [...messages]
    .reverse()
    .find((message) => message.role === 'user');
  const idMatches = (latestAssistantMessage?.productIds || [])
    .map((productId) => productsById.get(String(productId)))
    .filter((product) => product?.stock > 0);

  const namedMatches = latestAssistantMessage
    ? getNamedProductMatches(latestAssistantMessage.content, catalogue)
    : [];

  const recommendedCandidates = [...idMatches, ...namedMatches]
    .filter(
      (product, index, products) =>
        products.findIndex((candidate) => String(candidate.id) === String(product.id)) === index
    );

  const recommendedProducts = latestAssistantMessage
    ? fitProductsToBudget(recommendedCandidates, latestUserMessage?.content)
    : [];

  const fallbackProducts = recommendedProducts.length === 0 && latestAssistantMessage
    ? selectProductsForBudget(
        catalogue.filter((product) => product.stock > 0),
        latestUserMessage?.content
      )
    : [];
  const intentFallbackProducts = fallbackProducts.length === 0 && latestUserMessage
    ? getIntentFallbackProducts(catalogue, latestUserMessage.content)
    : [];
  const panelProducts = recommendedProducts.length > 0
    ? recommendedProducts
    : fallbackProducts.length > 0
      ? fallbackProducts
      : intentFallbackProducts;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      setOrdersStatus(user ? 'loading' : 'signed-out');

      if (user && !user.isAnonymous) {
        setSupportForm((current) => ({
          ...current,
          name: current.name || user.displayName || '',
          email: current.email || user.email || '',
        }));
      }

      if (!user) setOrders([]);
      if (!user || user.isAnonymous) {
        setSupportTickets([]);
        setSupportTicketsStatus(user?.isAnonymous ? 'signed-out' : 'idle');
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isOpen || !authReady || !currentUser || currentUser.isAnonymous) {
      return undefined;
    }

    setSupportTicketsStatus('loading');
    const ticketsQuery = query(
      collection(db, 'supportTickets'),
      where('userId', '==', currentUser.uid)
    );

    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const tickets = snapshot.docs
          .map((ticketDocument) => ({
            id: ticketDocument.id,
            ...ticketDocument.data(),
          }))
          .sort((first, second) => getTicketDate(second.createdAt) - getTicketDate(first.createdAt));

        setSupportTickets(tickets);
        setSupportTicketsStatus('ready');
      },
      (error) => {
        console.error('StyleMate support tickets loading error:', error);
        setSupportTickets([]);
        setSupportTicketsStatus('error');
      }
    );

    return unsubscribe;
  }, [authReady, currentUser, isOpen]);

  useEffect(() => {
    window.localStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify(messages.slice(-MAX_STORED_MESSAGES))
    );
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        const liveProducts = snapshot.docs
          .map(normalizeProduct)
          .filter((product) => product.name && Number.isFinite(product.price));

        setCatalogue(liveProducts);
        setCatalogueStatus(liveProducts.length > 0 ? 'ready' : 'empty');
      },
      (error) => {
        console.error('StyleMate catalogue loading error:', error);
        setCatalogue([]);
        setCatalogueStatus('error');
      }
    );

    return unsubscribe;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !authReady) return undefined;

    if (!currentUser) return undefined;

    const ownOrdersQuery = query(
      collection(db, 'orders'),
      where('userId', '==', currentUser.uid)
    );

    const unsubscribe = onSnapshot(
      ownOrdersQuery,
      (snapshot) => {
        const ownOrders = snapshot.docs
          .map((orderDocument) => ({
            firestoreId: orderDocument.id,
            ...orderDocument.data(),
          }))
          .filter((order) => order.userId === currentUser.uid)
          .sort((first, second) => getOrderTime(second) - getOrderTime(first));

        setOrders(ownOrders);
        setOrdersStatus('ready');
      },
      (error) => {
        console.error('StyleMate order loading error:', error);
        setOrders([]);
        setOrdersStatus('error');
      }
    );

    return unsubscribe;
  }, [authReady, currentUser, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    window.requestAnimationFrame(() => inputRef.current?.focus());

    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, isTyping, messages]);

  useEffect(
    () => () => requestControllerRef.current?.abort(),
    []
  );

  const clearChat = () => {
    requestControllerRef.current?.abort();
    setIsTyping(false);
    setInput('');
    setMessages([welcomeMessage]);
    window.localStorage.removeItem(CHAT_STORAGE_KEY);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  const openSupportForm = () => {
    setSupportFormOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById('stylemate-support-name')?.focus();
    });
  };

  const handleSupportFormChange = (event) => {
    setSupportForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  };

  const submitSupportTicket = async (event) => {
    event.preventDefault();

    if (!currentUser || currentUser.isAnonymous) {
      toast.error('Please sign in before contacting the support team.');
      return;
    }

    const name = supportForm.name.trim();
    const email = supportForm.email.trim();
    const phone = supportForm.phone.trim();
    const description = supportForm.description.trim();

    if (!name || !email || !phone || !description) {
      toast.error('Please complete every support field.');
      return;
    }

    try {
      setSupportSubmitting(true);
      const ticketRef = doc(collection(db, 'supportTickets'));
      const ticketId = `SUP-${ticketRef.id.slice(0, 10).toUpperCase()}`;
      const ticketData = {
        ticketId,
        userId: currentUser.uid,
        customerName: name,
        email,
        phone,
        description: description.slice(0, 3000),
        status: 'Pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const batch = writeBatch(db);

      batch.set(ticketRef, ticketData);
      addAdminNotificationWrite(batch, {
        id: adminNotificationIds.supportTicket(ticketRef.id),
        type: ADMIN_NOTIFICATION_TYPES.SUPPORT_TICKET,
        message: `${name} submitted support ticket ${ticketId}.`,
        relatedDocumentId: ticketRef.id,
        sourceCollection: 'supportTickets',
        targetPage: '/admin-support-tickets',
      });

      await batch.commit();

      setSupportFormOpen(false);
      setSupportForm((current) => ({ ...current, phone: '', description: '' }));
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: createMessageId('assistant'),
          role: 'assistant',
          content: 'Your request has been submitted successfully. Our support team will contact you soon.',
          productIds: [],
        },
      ]);
    } catch (error) {
      console.error('Support ticket submission error:', error);
      toast.error('Unable to submit your support request. Please try again.');
    } finally {
      setSupportSubmitting(false);
    }
  };

  const getSafeCatalogueContext = () =>
    catalogue.slice(0, 80).map((product) => ({
      id: product.id,
      name: product.name,
      category: product.category,
      description: product.description.slice(0, 300),
      price: product.price,
      stock: product.stock,
      colors: product.colors.slice(0, 12),
      brand: product.brand,
      subcategory: product.subcategory,
      type: product.type,
      gender: product.gender,
      keywords: product.keywords.slice(0, 20),
      tags: product.tags.slice(0, 20),
      variants: product.variants.slice(0, 20),
      availableVariants: product.availableVariants.slice(0, 20),
      color: product.color,
      colour: product.colour,
      colorImages: product.colorImages,
      sizes: product.sizes.slice(0, 12),
    }));

  const getSafeCustomerContext = () => ({
    signedIn: Boolean(currentUser),
    ordersAvailable: ordersStatus === 'ready',
    orders: currentUser
      ? orders.slice(0, 10).map((order) => ({
          reference: String(order.orderId || order.firestoreId || ''),
          status: String(order.orderStatus || 'Status unavailable'),
          paymentStatus: String(order.paymentStatus || 'Not specified'),
          total: Number(order.total) || 0,
          latestTrackingUpdate: getLatestTrackingUpdate(order),
          canCancel: canCancelOrder(order.orderStatus),
          itemCount: Array.isArray(order.products) ? order.products.length : 0,
        }))
      : [],
  });

  const sendMessage = async (messageText = input) => {
    const content = String(messageText || '').trim();

    if (!content || isTyping) return;

    const userMessage = {
      id: createMessageId('user'),
      role: 'user',
      content: content.slice(0, 1500),
      productIds: [],
    };
    const conversation = [...messages, userMessage];

    setMessages(conversation);
    setInput('');

    if (isSupportEscalationRequest(content)) {
      setMessages([
        ...conversation,
        {
          id: createMessageId('assistant'),
          role: 'assistant',
          content: currentUser && !currentUser.isAnonymous
            ? 'I’m sorry you’re dealing with this. Would you like me to contact the MAISON support team?'
            : 'I’m sorry you’re dealing with this. Please sign in, then I can help you contact the MAISON support team.',
          productIds: [],
          supportOffer: true,
        },
      ]);
      setIsTyping(false);
      return;
    }

    setIsTyping(true);

    const controller = new AbortController();
    requestControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 35000);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: conversation
            .filter((message) => ['user', 'assistant'].includes(message.role))
            .slice(-12)
            .map(({ role, content: messageContent }) => ({
              role,
              content: messageContent,
            })),
          catalog: getSafeCatalogueContext(),
          customerContext: getSafeCustomerContext(),
        }),
        signal: controller.signal,
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'StyleMate is temporarily unavailable.');
      }

      const rawReply = String(data.reply || 'How else can I help with your MAISON visit?');
      const responseProductIds = Array.isArray(data.productIds)
        ? data.productIds.map(String)
        : [];
      const markerProductIds = extractProductIdsFromReply(rawReply);
      // Keep the IDs with the message even if the Firestore snapshot is still
      // loading. The panel resolves them against productsById on every render,
      // so a catalogue update can populate the cards without another chat call.
      const recommendedProductIds = [...new Set([
        ...responseProductIds,
        ...markerProductIds,
      ])]
        .slice(0, 4);

      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: createMessageId('assistant'),
          role: 'assistant',
          content: removeProductMarkers(rawReply) || 'How else can I help with your MAISON visit?',
          productIds: recommendedProductIds,
        },
      ]);
    } catch (error) {
      if (error.name === 'AbortError') {
        if (timedOut) {
          setMessages((currentMessages) => [
            ...currentMessages,
            {
              id: createMessageId('assistant'),
              role: 'assistant',
              content:
                'StyleMate took too long to respond. Please try again, or use the Help Centre for immediate shopping and order guidance.',
              productIds: [],
              isError: true,
            },
          ]);
        }

        return;
      }

      console.error('StyleMate request error:', error);
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: createMessageId('assistant'),
          role: 'assistant',
          content: error.message ||
            'I could not connect to StyleMate just now. Please try again, or use the Help Centre for immediate order and shopping guidance.',
          productIds: [],
          isError: true,
        },
      ]);
    } finally {
      window.clearTimeout(timeoutId);
      if (requestControllerRef.current === controller) {
        requestControllerRef.current = null;
        setIsTyping(false);
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage();
  };

  const toggleChat = () => {
    if (!isOpen) {
      setCatalogueStatus('loading');
      setOrdersStatus(currentUser ? 'loading' : 'signed-out');
      setSupportFormOpen(false);
      setSupportTicketsVisible(false);
    }

    setIsOpen((open) => !open);
  };

  return (
    <div className={`stylemate-root ${isOpen ? 'is-open' : ''}`}>
      {isOpen && (
        <section
          className="stylemate-panel"
          id="maison-stylemate-panel"
          role="dialog"
          aria-label="MAISON StyleMate – Your AI Fashion & Shopping Assistant"
        >
          <header className="stylemate-header">
            <div className="stylemate-avatar" aria-hidden="true">
              <Sparkles size={20} />
            </div>

            <div className="stylemate-heading">
              <span>MAISON StyleMate</span>
              <small>Your AI Fashion &amp; Shopping Assistant</small>
            </div>

            <div className="stylemate-header-actions">
              <button type="button" onClick={clearChat} aria-label="Clear chat" title="Clear chat">
                <Trash2 size={18} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close StyleMate"
                title="Close"
              >
                <X size={20} />
              </button>
            </div>
          </header>

          <div className="stylemate-trust-strip">
            <span><ShieldCheck size={14} /> Secure customer context</span>
            <span className={`stylemate-catalogue-state is-${catalogueStatus}`}>
              {catalogueStatus === 'loading' && <LoaderCircle size={13} className="is-spinning" />}
              {catalogueStatus === 'ready' && <span className="stylemate-status-dot" />}
              {catalogueStatus === 'loading' && 'Loading live catalogue'}
              {catalogueStatus === 'ready' && 'Live catalogue ready'}
              {catalogueStatus === 'empty' && 'Catalogue is empty'}
              {catalogueStatus === 'error' && 'Catalogue unavailable'}
              {catalogueStatus === 'idle' && 'Preparing catalogue'}
            </span>
          </div>

          <div className="stylemate-body">
            <div className="stylemate-messages" aria-live="polite" aria-busy={isTyping}>
              {messages.map((message) => (
                <div
                  className={`stylemate-message-row is-${message.role}`}
                  key={message.id}
                >
                  {message.role === 'assistant' && (
                    <div className="stylemate-message-avatar" aria-hidden="true">
                      <Bot size={16} />
                    </div>
                  )}

                  <div className="stylemate-message-content">
                    <div className={`stylemate-bubble ${message.isError ? 'is-error' : ''}`}>
                      {message.content}
                    </div>
                    {message.supportOffer && (
                      <button
                        type="button"
                        className="stylemate-support-offer"
                        onClick={openSupportForm}
                      >
                        Contact Support
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {messages.length === 1 && (
                <div className="stylemate-quick-prompts" aria-label="Suggested questions">
                  {quickPrompts.map((prompt) => (
                    <button type="button" onClick={() => sendMessage(prompt)} key={prompt}>
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              {isTyping && (
                <div className="stylemate-message-row is-assistant">
                  <div className="stylemate-message-avatar" aria-hidden="true">
                    <Bot size={16} />
                  </div>
                  <div className="stylemate-typing" aria-label="StyleMate is typing">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />

              <div className="stylemate-support-tools">
                <div className="stylemate-support-tools-heading">
                  <Headphones size={15} />
                  <strong>Need Human Support?</strong>
                </div>
                <div className="stylemate-support-tool-actions">
                  <button type="button" onClick={openSupportForm}>
                    Contact Support
                  </button>
                  {currentUser && !currentUser.isAnonymous && supportTickets.length > 0 && (
                    <button
                      type="button"
                      className="stylemate-support-history-button"
                      onClick={() => setSupportTicketsVisible((visible) => !visible)}
                    >
                      {supportTicketsVisible ? 'Hide Requests' : 'View Requests'}
                    </button>
                  )}
                </div>
              </div>

              {supportFormOpen && (
                <section className="stylemate-support-form-panel" aria-label="Contact support team">
                  <div className="stylemate-support-form-heading">
                    <div>
                      <strong>Contact the support team</strong>
                      <span>We’ll use these details to follow up with you.</span>
                    </div>
                    <button type="button" onClick={() => setSupportFormOpen(false)} aria-label="Close support form">
                      <X size={16} />
                    </button>
                  </div>

                  {(!currentUser || currentUser.isAnonymous) ? (
                    <p className="stylemate-support-signin-note">
                      Please <Link to="/login" onClick={() => setIsOpen(false)}>sign in</Link> to submit and view private support requests.
                    </p>
                  ) : (
                    <form className="stylemate-support-form" onSubmit={submitSupportTicket}>
                      <label htmlFor="stylemate-support-name">Name</label>
                      <input id="stylemate-support-name" name="name" value={supportForm.name} onChange={handleSupportFormChange} maxLength={100} required />
                      <label htmlFor="stylemate-support-email">Email</label>
                      <input id="stylemate-support-email" name="email" type="email" value={supportForm.email} onChange={handleSupportFormChange} maxLength={150} required />
                      <label htmlFor="stylemate-support-phone">Phone</label>
                      <input id="stylemate-support-phone" name="phone" type="tel" value={supportForm.phone} onChange={handleSupportFormChange} maxLength={30} required />
                      <label htmlFor="stylemate-support-description">What do you need help with?</label>
                      <textarea id="stylemate-support-description" name="description" value={supportForm.description} onChange={handleSupportFormChange} maxLength={3000} rows={4} required />
                      <button type="submit" disabled={supportSubmitting}>
                        {supportSubmitting ? 'Submitting...' : 'Submit support request'}
                      </button>
                    </form>
                  )}
                </section>
              )}

              {supportTicketsVisible && currentUser && !currentUser.isAnonymous && supportTickets.length > 0 && (
                <section className="stylemate-ticket-list" aria-label="Your support requests">
                  <div className="stylemate-support-form-heading">
                    <strong>Your support requests</strong>
                    <span>{supportTicketsStatus === 'loading' ? 'Loading...' : 'Private to your account'}</span>
                  </div>
                  {supportTickets.map((ticket) => (
                    <div className="stylemate-ticket-row" key={ticket.id}>
                      <div>
                        <strong>{ticket.ticketId}</strong>
                        <span>{ticket.description}</span>
                      </div>
                      <em className={`stylemate-ticket-status status-${String(ticket.status || 'Pending').toLowerCase().replace(/\s+/g, '-')}`}>
                        {ticket.status}
                      </em>
                    </div>
                  ))}
                </section>
              )}
            </div>

            <aside className="stylemate-recommendations" aria-label="StyleMate product recommendations">
              <div className="stylemate-recommendations-heading">
                <Sparkles size={15} />
                <div>
                  <strong>MAISON picks</strong>
                  <span>{panelProducts.length ? 'Matched to your request' : 'Live catalogue'}</span>
                </div>
              </div>

              {panelProducts.length > 0 ? (
                <div className="stylemate-product-list">
                  {panelProducts.map((product) => (
                    <ProductRecommendation
                      product={product}
                      key={product.id}
                    />
                  ))}
                </div>
              ) : (
                <p className="stylemate-recommendations-empty">
                  Ask StyleMate to find a product or build an outfit for you.
                </p>
              )}
            </aside>
          </div>

          <nav className="stylemate-shortcuts" aria-label="MAISON customer help">
            <Link to="/shop" onClick={() => setIsOpen(false)}>
              <ShoppingBag size={14} /> Shop
            </Link>
            <Link to="/track-order" onClick={() => setIsOpen(false)}>
              <PackageSearch size={14} /> Track order
            </Link>
            <Link to="/help" onClick={() => setIsOpen(false)}>
              <RotateCcw size={14} /> Help centre
            </Link>
          </nav>

          <form className="stylemate-composer" onSubmit={handleSubmit}>
            <label htmlFor="stylemate-input">Ask StyleMate</label>
            <div>
              <textarea
                ref={inputRef}
                id="stylemate-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Ask about an outfit, product or order..."
                maxLength={1500}
                rows={1}
                disabled={isTyping}
              />
              <button
                type="submit"
                disabled={isTyping || !input.trim()}
                aria-label="Send message"
              >
                {isTyping ? (
                  <LoaderCircle size={19} className="is-spinning" />
                ) : (
                  <Send size={18} />
                )}
              </button>
            </div>
            <small>
              {ordersStatus === 'signed-out'
                ? 'Sign in to ask about your orders. Product details come from the live catalogue.'
                : 'Only your own order summaries are used. No address or payment details are shared.'}
            </small>
          </form>
        </section>
      )}

      <button
        type="button"
        className="stylemate-launcher"
        onClick={toggleChat}
        aria-label={isOpen ? 'Close MAISON StyleMate' : 'Open MAISON StyleMate'}
        aria-expanded={isOpen}
        aria-controls="maison-stylemate-panel"
      >
        {isOpen ? <X size={25} /> : <MessageCircle size={27} />}
        {!isOpen && <span className="stylemate-launcher-spark"><Sparkles size={11} /></span>}
      </button>
    </div>
  );
}

export default StyleMateChat;
