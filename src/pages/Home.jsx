import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

import {
  ArrowRight,
  ArrowUpRight,
  BadgePercent,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Headphones,
  Heart,
  MessageSquareQuote,
  RefreshCcw,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  TrendingUp,
  Truck,
} from 'lucide-react';

import { FaGoogle } from 'react-icons/fa';

import toast from 'react-hot-toast';

import { auth, db } from '../firebase';
import siteConfig from '../config/siteConfig';
import {
  applyCuratedProductMedia,
  products as localProducts,
} from '../data/products';
import {
  getLocalRecentlyViewed,
  loadRecentlyViewed,
} from '../utils/recentlyViewed';
import SEO from '../components/SEO';
import ProductRating from '../components/ProductRating';
import usePublishedReviews from '../hooks/usePublishedReviews';
import { getActivityDateKey } from '../utils/productActivity';
import { splitOrderItems } from '../utils/orderItems';

import './Home.css';
import './GoogleReviews.css';

const heroSlides = [
  {
    eyebrow: 'THE MAISON EDIT',
    title: 'Everyday luxury,',
    accent: 'beautifully curated.',
    image:
      'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1800&q=86',
    category: "Women's Fashion",
  },
  {
    eyebrow: 'REFINED ESSENTIALS',
    title: 'Style that moves',
    accent: 'at your pace.',
    image:
      'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1800&q=86',
    category: "Men's Fashion",
  },
  {
    eyebrow: 'MAISON LIVING',
    title: 'Small upgrades,',
    accent: 'lasting impact.',
    image:
      'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1800&q=86',
    category: 'Home Appliances',
  },
  {
    eyebrow: 'SIGNATURE ACCESSORIES',
    title: 'Details that define',
    accent: 'your every look.',
    image:
      'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=1800&q=86',
    category: 'Bags & Accessories',
  },
  {
    eyebrow: 'STEP INTO THE SEASON',
    title: 'Designed for every',
    accent: 'step ahead.',
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1800&q=86',
    category: 'Footwear',
  },
];

const categoryCards = [
  {
    name: "Women's Fashion",
    image:
      'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: "Men's Fashion",
    image:
      'https://images.unsplash.com/photo-1516257984-b1b4d707412e?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: 'Footwear',
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: 'Bags & Accessories',
    image:
      'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: 'Electronics',
    image:
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: 'Home Appliances',
    image:
      'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=500&q=80',
  },
  {
    name: 'Toys & Kids',
    image:
      'https://images.unsplash.com/photo-1558060370-d644479cb6f7?auto=format&fit=crop&w=500&q=80',
  },
];

const featurePromotions = [
  {
    eyebrow: 'THE WEEKEND EDIT',
    title: 'Accessories worth keeping.',
    offer: 'Up to 40% off',
    category: 'Bags & Accessories',
    image:
      'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=84',
  },
  {
    eyebrow: 'EVERYDAY VALUE',
    title: 'Beautiful finds under ₹3,000.',
    offer: 'Shop the edit',
    category: "Women's Fashion",
    image:
      'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=84',
  },
  {
    eyebrow: 'FRESHLY CURATED',
    title: 'New arrivals, just in.',
    offer: 'Discover new',
    category: "Men's Fashion",
    image:
      'https://images.unsplash.com/photo-1516257984-b1b4d707412e?auto=format&fit=crop&w=900&q=84',
  },
  {
    eyebrow: 'MAISON LIVING',
    title: 'A considered home refresh.',
    offer: 'Up to 30% off',
    category: 'Home Appliances',
    image:
      'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=900&q=84',
  },
];

const googleReviews = siteConfig.googleReviews.reviews;
const googleRating = siteConfig.googleReviews.rating || (
  googleReviews.length > 0
    ? googleReviews.reduce(
        (total, review) => total + Number(review.rating || 0),
        0
      ) / googleReviews.length
    : null
);

const normalizeProduct = (product) => {
  const curatedProduct = applyCuratedProductMedia(product);
  const images = Array.isArray(curatedProduct.images) ? curatedProduct.images : [];

  return {
    ...curatedProduct,
    id: curatedProduct.id,
    name: curatedProduct.name || 'MAISON product',
    category: curatedProduct.category || 'MAISON Collection',
    price: Number(curatedProduct.price) || 0,
    originalPrice: Number(
      curatedProduct.originalPrice || curatedProduct.compareAtPrice
    ) || 0,
    discount: Number(
      curatedProduct.discount || curatedProduct.discountPercentage
    ) || 0,
    rating: Number(curatedProduct.rating) || 0,
    reviews: Number(curatedProduct.reviews) || 0,
    stock: Number(curatedProduct.stock) || 0,
    image:
      curatedProduct.image ||
      curatedProduct.priorityImage ||
      curatedProduct.imageUrl ||
      images[0] ||
      '',
  };
};

const getDiscount = (product) => {
  if (product.discount > 0) return Math.round(product.discount);

  if (product.originalPrice > product.price) {
    return Math.round(
      ((product.originalPrice - product.price) / product.originalPrice) * 100
    );
  }

  return 0;
};

const recommendationValue = (value) =>
  String(value || '').trim().toLowerCase();

const getProductReference = (item) => {
  const product = item?.product || item || {};

  return {
    id: product.id ?? product.productId ?? item?.productId,
    category: product.category,
    brand: product.brand,
    price: Number(product.price) || 0,
  };
};

const addPreference = (preferences, value, weight) => {
  const key = recommendationValue(value);

  if (!key) return;

  preferences.set(key, (preferences.get(key) || 0) + weight);
};

const scorePreference = (preferences, value) => {
  const key = recommendationValue(value);

  return key ? preferences.get(key) || 0 : 0;
};

function HomeProductCard({
  product,
  wishlist,
  onAddToCart,
  onToggleWishlist,
}) {
  const isWishlisted = wishlist.some(
    (item) => String(item.id) === String(product.id)
  );
  const discount = getDiscount(product);

  const handleAddToCart = () => {
    if (product.stock <= 0) {
      toast.error('This product is currently out of stock.');
      return;
    }

    if (typeof onAddToCart !== 'function') {
      toast.error('Cart is not connected. Please try again.');
      return;
    }

    onAddToCart(product);
    toast.success(`${product.name} added to cart!`);
  };

  const handleWishlist = () => {
    if (typeof onToggleWishlist !== 'function') {
      toast.error('Wishlist is not connected. Please try again.');
      return;
    }

    onToggleWishlist(product);
    toast.success(
      isWishlisted
        ? 'Removed from your wishlist.'
        : 'Added to your wishlist!'
    );
  };

  return (
    <article className="home-product-card">
      <div className="home-product-image-wrap">
        <Link to={`/product/${product.id}`}>
          <img src={product.image} alt={product.name} loading="lazy" />
        </Link>

        {discount > 0 && (
          <span className="home-product-discount">-{discount}%</span>
        )}

        <button
          type="button"
          className={`home-product-wishlist ${isWishlisted ? 'active' : ''}`}
          onClick={handleWishlist}
          aria-label={
            isWishlisted
              ? `Remove ${product.name} from wishlist`
              : `Add ${product.name} to wishlist`
          }
        >
          <Heart size={18} fill={isWishlisted ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="home-product-details">
        <span className="home-product-category">{product.category}</span>

        <h3>
          <Link to={`/product/${product.id}`}>{product.name}</Link>
        </h3>

        <ProductRating productId={product.id} size="compact" />

        <div className="home-product-price-row">
          <strong>₹{product.price.toLocaleString('en-IN')}</strong>

          {product.originalPrice > product.price && (
            <del>₹{product.originalPrice.toLocaleString('en-IN')}</del>
          )}
        </div>

        <button
          type="button"
          className="home-product-cart"
          onClick={handleAddToCart}
          disabled={product.stock <= 0}
        >
          <ShoppingCart size={16} />
          {product.stock > 0 ? 'Add to cart' : 'Out of stock'}
        </button>
      </div>
    </article>
  );
}

function ProductShelf({
  id,
  eyebrow,
  title,
  description,
  icon: Icon,
  products,
  wishlist,
  onAddToCart,
  onToggleWishlist,
  tone = 'light',
  emptyMessage = '',
}) {
  const shelfRef = useRef(null);

  const scrollShelf = (direction) => {
    shelfRef.current?.scrollBy({
      left: direction * Math.min(shelfRef.current.clientWidth * 0.82, 920),
      behavior: 'smooth',
    });
  };

  if (!products.length && !emptyMessage) return null;

  return (
    <section id={id} className={`product-shelf product-shelf-${tone}`}>
      <div className="product-shelf-heading">
        <div>
          <span className="product-shelf-eyebrow">
            {Icon && <Icon size={16} />}
            {eyebrow}
          </span>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>

        <div className="product-shelf-actions">
          <Link to="/shop">
            Shop all <ArrowRight size={16} />
          </Link>
          <button
            type="button"
            onClick={() => scrollShelf(-1)}
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            onClick={() => scrollShelf(1)}
            aria-label={`Scroll ${title} right`}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      {products.length ? (
        <div className="product-shelf-track" ref={shelfRef}>
          {products.map((product) => (
            <HomeProductCard
              key={`${title}-${product.id}`}
              product={product}
              wishlist={wishlist}
              onAddToCart={onAddToCart}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      ) : (
        <p className="product-shelf-empty">{emptyMessage}</p>
      )}
    </section>
  );
}

function Home({
  cart = [],
  onAddToCart,
  wishlist = [],
  onToggleWishlist,
}) {
  const { getProductReviewSummary } = usePublishedReviews();
  const location = useLocation();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [productList, setProductList] = useState(
    localProducts.map(normalizeProduct)
  );
  const [recentlyViewed, setRecentlyViewed] = useState(
    getLocalRecentlyViewed().map(normalizeProduct)
  );
  const [productActivity, setProductActivity] = useState([]);
  const [customerSignals, setCustomerSignals] = useState({
    userId: null,
    activityEvents: [],
    orders: [],
  });

  useEffect(() => {
    if (location.hash !== '#special-offers') return undefined;

    const animationFrame = window.requestAnimationFrame(() => {
      document.getElementById('special-offers')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, [location.hash]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentSlide(
        (previousSlide) => (previousSlide + 1) % heroSlides.length
      );
    }, 5500);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - 30);
    const activityQuery = query(
      collection(db, 'productStatsDaily'),
      where('activityDate', '>=', getActivityDateKey(cutoff))
    );

    return onSnapshot(
      activityQuery,
      (snapshot) => {
        setProductActivity(
          snapshot.docs.map((activityDocument) => activityDocument.data())
        );
      },
      (error) => {
        setProductActivity([]);

        // Product activity is an optional aggregate signal for homepage
        // ranking. A rules mismatch or unavailable aggregate must never block
        // the catalogue, and this collection contains no private customer
        // activity data. The private activityEvents listener below remains
        // scoped to the authenticated user's UID by Firestore rules.
        if (error?.code !== 'permission-denied') {
          console.warn('Product activity is unavailable; using catalogue fallback.', error);
        }
      }
    );
  }, []);

  useEffect(() => {
    let active = true;

    const loadProducts = () => {
      try {
        return onSnapshot(
          collection(db, 'products'),
          (snapshot) => {
            if (!active) return;

            setProductList(
              snapshot.empty
                ? localProducts.map(normalizeProduct)
                : snapshot.docs.map((productDocument) =>
                    normalizeProduct({
                      ...productDocument.data(),
                      id: productDocument.id,
                    })
                  )
            );
          },
          (error) => {
            console.error('Homepage product loading error:', error);
          }
        );
      } catch (error) {
        console.error('Homepage product loading error:', error);
        return null;
      }
    };

    const unsubscribe = loadProducts();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let stopActivityListener = () => {};
    let stopOrderListener = () => {};

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      stopActivityListener();
      stopOrderListener();
      stopActivityListener = () => {};
      stopOrderListener = () => {};

      if (!user) {
        if (active) {
          setCustomerSignals({ userId: null, activityEvents: [], orders: [] });
        }
        return;
      }

      if (active) {
        setCustomerSignals({ userId: user.uid, activityEvents: [], orders: [] });
      }

      stopActivityListener = onSnapshot(
        query(
          collection(db, 'activityEvents'),
          where('userId', '==', user.uid)
        ),
        (snapshot) => {
          if (!active) return;

          setCustomerSignals((previous) => ({
            ...previous,
            userId: user.uid,
            activityEvents: snapshot.docs.map((activityDocument) =>
              activityDocument.data()
            ),
          }));
        },
        (error) => {
          console.error('Customer activity recommendation error:', error);
        }
      );

      if (!user.isAnonymous) {
        stopOrderListener = onSnapshot(
          query(
            collection(db, 'orders'),
            where('userId', '==', user.uid)
          ),
          (snapshot) => {
            if (!active) return;

            setCustomerSignals((previous) => ({
              ...previous,
              userId: user.uid,
              orders: snapshot.docs.map((orderDocument) =>
                orderDocument.data()
              ),
            }));
          },
          (error) => {
            console.error('Customer order recommendation error:', error);
          }
        );
      }

    });

    return () => {
      active = false;
      stopActivityListener();
      stopOrderListener();
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const recentItems = await loadRecentlyViewed(user);

      if (active) {
        setRecentlyViewed(recentItems.map(normalizeProduct));
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const shelves = useMemo(() => {
    const byRating = [...productList].sort(
      (first, second) => {
        const firstSummary = getProductReviewSummary(first.id);
        const secondSummary = getProductReviewSummary(second.id);

        return (
          Number(secondSummary.averageRating || 0) -
            Number(firstSummary.averageRating || 0) ||
          secondSummary.reviewCount - firstSummary.reviewCount
        );
      }
    );
    const saleProducts = productList.filter(
      (product) => getDiscount(product) > 0
    );

    const today = new Date();
    const activityByProduct = new Map();

    productActivity.forEach((activity) => {
      if (!activity.productId || !activity.activityDate) return;

      const activityDate = new Date(`${activity.activityDate}T00:00:00Z`);
      const ageDays = Math.max(
        0,
        (Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth(),
          today.getUTCDate()
        ) - activityDate.getTime()) /
          86400000
      );
      const recencyWeight = Math.exp(-ageDays / 14);
      const activityScore =
        (Number(activity.viewCount) || 0) * 1 +
        (Number(activity.cartAddCount) || 0) * 4 +
        (Number(activity.wishlistAddCount) || 0) * 3 +
        (Number(activity.purchasedQuantity) || 0) * 8;
      const currentScore = activityByProduct.get(String(activity.productId)) || 0;

      activityByProduct.set(
        String(activity.productId),
        currentScore + activityScore * recencyWeight
      );
    });

    const byPopularity = [...productList].sort((first, second) => {
      const firstSummary = getProductReviewSummary(first.id);
      const secondSummary = getProductReviewSummary(second.id);
      const firstActivityScore =
        activityByProduct.get(String(first.id)) || 0;
      const secondActivityScore =
        activityByProduct.get(String(second.id)) || 0;
      const firstScore =
        firstActivityScore +
        firstSummary.reviewCount * 2 +
        Number(firstSummary.averageRating || 0) * 4;
      const secondScore =
        secondActivityScore +
        secondSummary.reviewCount * 2 +
        Number(secondSummary.averageRating || 0) * 4;

      return (
        secondScore - firstScore ||
        secondActivityScore - firstActivityScore ||
        secondSummary.reviewCount - firstSummary.reviewCount ||
        Number(secondSummary.averageRating || 0) -
          Number(firstSummary.averageRating || 0)
      );
    });

    const productById = new Map(
      productList.map((product) => [String(product.id), product])
    );
    const customerProductScores = new Map();
    const categoryPreferences = new Map();
    const brandPreferences = new Map();
    const exploredPrices = [];
    const purchasedProductIds = new Set();
    const hasCustomerHistory =
      customerSignals.activityEvents.length > 0 ||
      wishlist.length > 0 ||
      cart.length > 0 ||
      customerSignals.orders.length > 0 ||
      recentlyViewed.length > 0;

    const recordCustomerInterest = (item, weight) => {
      const reference = getProductReference(item);
      const product = productById.get(String(reference.id)) || item?.product || item;

      if (!reference.id) return;

      const productKey = String(reference.id);
      customerProductScores.set(
        productKey,
        (customerProductScores.get(productKey) || 0) + weight
      );
      addPreference(
        categoryPreferences,
        product?.category || reference.category,
        weight
      );
      addPreference(
        brandPreferences,
        product?.brand || reference.brand,
        weight
      );

      const price = Number(product?.price || reference.price) || 0;

      if (price > 0) exploredPrices.push(price);
    };

    customerSignals.activityEvents.forEach((event) => {
      const eventWeight = {
        view: 2,
        wishlist_add: 5,
        cart_add: 6,
      }[event.type];

      if (eventWeight) recordCustomerInterest(event, eventWeight);
    });

    recentlyViewed.forEach((product) => recordCustomerInterest(product, 2));
    wishlist.forEach((product) => recordCustomerInterest(product, 5));
    cart.forEach((product) => recordCustomerInterest(product, 6));

    customerSignals.orders.forEach((order) => {
      const deliveredAndPaid =
        order.orderStatus === 'Delivered' &&
        ['Paid', 'Due on delivery'].includes(order.paymentStatus) &&
        !order.cancelledAt;

      if (!deliveredAndPaid) return;

      splitOrderItems(order).activeItems.forEach(({ product, itemIndex }) => {
        if (
          Array.isArray(order.cancelledItemIndexes) &&
          order.cancelledItemIndexes.includes(itemIndex)
        ) {
          return;
        }

        const reference = getProductReference(product);

        if (reference.id) purchasedProductIds.add(String(reference.id));
        recordCustomerInterest(product, 4);
      });
    });

    const averageCustomerPrice = exploredPrices.length
      ? exploredPrices.reduce((total, price) => total + price, 0) /
        exploredPrices.length
      : 0;

    const personalizedRecommendations = [...productList]
      .filter(
        (product) =>
          Number(product.stock) > 0 &&
          !purchasedProductIds.has(String(product.id))
      )
      .map((product) => {
        const productKey = String(product.id);
        const directInterest = customerProductScores.get(productKey) || 0;
        const categoryScore =
          scorePreference(categoryPreferences, product.category) * 3;
        const brandScore = scorePreference(brandPreferences, product.brand) * 2;
        const priceScore = averageCustomerPrice
          ? Math.max(
              0,
              4 -
                (Math.abs(product.price - averageCustomerPrice) /
                  averageCustomerPrice) *
                  4
            )
          : 0;
        const globalScore = activityByProduct.get(productKey) || 0;
        const reviewSummary = getProductReviewSummary(product.id);
        const qualityScore =
          reviewSummary.reviewCount * 2 +
          Number(reviewSummary.averageRating || 0) * 4;
        const fallbackScore = globalScore + qualityScore;
        const score = hasCustomerHistory
          ? directInterest + categoryScore + brandScore + priceScore + fallbackScore * 0.35
          : fallbackScore;

        return { product, score };
      })
      .sort(
        (first, second) =>
          second.score - first.score ||
          String(first.product.id).localeCompare(String(second.product.id))
      )
      .map(({ product }) => product)
      .filter(
        (product, index, recommendations) =>
          recommendations.findIndex(
            (candidate) => String(candidate.id) === String(product.id)
          ) === index
      )
      .slice(0, 10);

    return {
      featured: productList.filter((product) => product.isFeatured === true),
      trending: byPopularity.slice(0, 10),
      recommended: personalizedRecommendations,
      recommendationMessage: personalizedRecommendations.length
        ? ''
        : hasCustomerHistory
          ? 'We could not find an available product match yet. Explore the full MAISON collection for more options.'
          : 'Explore the MAISON collection to start building recommendations for you.',
      newArrivals: [...productList].reverse().slice(0, 10),
      offers: (saleProducts.length ? saleProducts : byRating).slice(0, 10),
    };
  }, [
    cart,
    customerSignals,
    getProductReviewSummary,
    productActivity,
    productList,
    recentlyViewed,
    wishlist,
  ]);

  const activeSlide = heroSlides[currentSlide];

  return (
    <main className="home-page">
      <SEO
        title="MAISON | Premium Fashion, Lifestyle & Everyday Essentials"
        description="Shop curated fashion, accessories, electronics, home essentials and more at MAISON. Discover premium products with an effortless shopping experience."
      />

      <section className="home-feature-stage" aria-label="Featured shopping edits">
        <section className="maison-hero" aria-label="Featured collections">
          <img
            key={activeSlide.image}
            className="maison-hero-image"
            src={activeSlide.image}
            alt=""
          />
          <div className="maison-hero-overlay" />

          <div className="maison-hero-content" key={activeSlide.title}>
            <span>{activeSlide.eyebrow}</span>
            <h1>
              {activeSlide.title}
              <em>{activeSlide.accent}</em>
            </h1>
            <div className="maison-hero-buttons">
              <Link
                to={`/shop?category=${encodeURIComponent(activeSlide.category)}`}
                className="maison-hero-primary"
              >
                Shop the collection <ArrowRight size={18} />
              </Link>
              <Link to="/shop" className="maison-hero-secondary">
                Explore all products
              </Link>
            </div>
          </div>

          <button
            type="button"
            className="maison-hero-arrow maison-hero-arrow-left"
            onClick={() =>
              setCurrentSlide(
                (currentSlide - 1 + heroSlides.length) % heroSlides.length
              )
            }
            aria-label="Previous promotion"
          >
            <ChevronLeft size={24} />
          </button>

          <button
            type="button"
            className="maison-hero-arrow maison-hero-arrow-right"
            onClick={() =>
              setCurrentSlide((currentSlide + 1) % heroSlides.length)
            }
            aria-label="Next promotion"
          >
            <ChevronRight size={24} />
          </button>

          <div className="maison-hero-dots">
            {heroSlides.map((slide, index) => (
              <button
                type="button"
                key={slide.eyebrow}
                className={currentSlide === index ? 'active' : ''}
                onClick={() => setCurrentSlide(index)}
                aria-label={`Show promotion ${index + 1}`}
              />
            ))}
          </div>
        </section>

        <div className="home-feature-grid">
          {featurePromotions.map((promotion) => (
            <Link
              to={`/shop?category=${encodeURIComponent(promotion.category)}`}
              className="home-feature-card"
              key={promotion.title}
            >
              <img src={promotion.image} alt="" />
              <span className="home-feature-card-overlay" />
              <span className="home-feature-card-copy">
                <small>{promotion.eyebrow}</small>
                <strong>{promotion.title}</strong>
                <em>{promotion.offer}</em>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="benefits-section" aria-label="Shopping benefits">
        <div className="benefit-item">
          <Truck />
          <div><h4>Free shipping</h4><p>On qualifying orders</p></div>
        </div>
        <div className="benefit-item">
          <ShieldCheck />
          <div><h4>Secure shopping</h4><p>Protected checkout</p></div>
        </div>
        <div className="benefit-item">
          <RefreshCcw />
          <div><h4>Easy returns</h4><p>Simple and convenient</p></div>
        </div>
        <div className="benefit-item">
          <Headphones />
          <div><h4>Here to help</h4><p>Dedicated support</p></div>
        </div>
      </section>

      <section className="categories-section">
        <div className="home-section-heading">
          <div>
            <span>EXPLORE MAISON</span>
            <h2>Shop by category</h2>
          </div>
          <Link to="/shop">View all <ArrowRight size={16} /></Link>
        </div>

        <div className="category-grid">
          {categoryCards.map((category) => (
            <Link
              to={`/shop?category=${encodeURIComponent(category.name)}`}
              className="category-card"
              key={category.name}
            >
              <span className="category-image-wrap">
                <img src={category.image} alt="" loading="lazy" />
              </span>
              <strong>{category.name}</strong>
              <small>Shop now</small>
            </Link>
          ))}
        </div>
      </section>

      <ProductShelf
        id="special-offers"
        eyebrow="MORE VALUE, SAME MAISON QUALITY"
        title="Special Offers"
        description="Explore exceptional products and limited-time opportunities."
        icon={BadgePercent}
        products={shelves.offers}
        wishlist={wishlist}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
      />

      <ProductShelf
        eyebrow="THE MAISON EDIT"
        title="Featured Products"
        description="A considered selection for style, home and everyday life."
        icon={Sparkles}
        products={shelves.featured}
        wishlist={wishlist}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
        tone="cream"
        emptyMessage={shelves.recommendationMessage}
      />

      <section className="home-promo-strip">
        <div>
          <span>MAISON MEMBER BENEFITS</span>
          <h2>Thoughtful finds. A smoother way to shop.</h2>
          <p>
            Save favourites, revisit products and keep every purchase within easy reach.
          </p>
        </div>
        <Link to="/account">Explore your account <ArrowRight size={18} /></Link>
      </section>

      <ProductShelf
        eyebrow="POPULAR RIGHT NOW"
        title="Trending Now"
        description="Highly rated pieces currently getting the most attention."
        icon={TrendingUp}
        products={shelves.trending}
        wishlist={wishlist}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
      />

      <ProductShelf
        eyebrow="DISCOVER SOMETHING NEW"
        title="Recommended For You"
        description="A varied edit from across the MAISON collection."
        icon={Heart}
        products={shelves.recommended}
        wishlist={wishlist}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
        tone="cream"
      />

      {recentlyViewed.length > 0 && (
        <ProductShelf
          eyebrow="PICK UP WHERE YOU LEFT OFF"
          title="Recently Viewed"
          description="Your latest discoveries, with the most recent first."
          icon={Clock3}
          products={recentlyViewed}
          wishlist={wishlist}
          onAddToCart={onAddToCart}
          onToggleWishlist={onToggleWishlist}
        />
      )}

      <ProductShelf
        eyebrow="JUST IN"
        title="New Arrivals"
        description="Fresh additions across fashion, lifestyle and home."
        icon={Sparkles}
        products={shelves.newArrivals}
        wishlist={wishlist}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
        tone="cream"
      />

      <section className="google-reviews-section">
        <div className="google-reviews-heading">
          <span className="google-reviews-eyebrow">CUSTOMER EXPERIENCES</span>
          <h2>MAISON on <i>Google.</i></h2>
          <p>Verified Google feedback will be displayed here once the business profile is connected.</p>
          <div className="google-reviews-brand">
            <FaGoogle aria-hidden="true" />
            <span>Google Reviews</span>
          </div>
        </div>

        {googleReviews.length > 0 && googleRating ? (
          <div className="google-reviews-content">
            <div className="google-rating-card">
              <span className="rating-label">GOOGLE RATING</span>
              <h3>{googleRating.toFixed(1)}<span>/5</span></h3>
              <div className="google-stars">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={20}
                    fill={star <= Math.round(googleRating) ? '#C6A15B' : 'none'}
                    color="#C6A15B"
                  />
                ))}
              </div>
              <p>
                Based on {siteConfig.googleReviews.reviewCount || googleReviews.length} Google reviews.
              </p>
              <div className="rating-divider" />
              <div className="rating-trust">
                <ShieldCheck size={19} />
                <span>Connected to the MAISON Google profile</span>
              </div>
            </div>

            <div className="google-review-cards">
              {googleReviews.slice(0, 3).map((review, index) => (
                <article className="google-review-card" key={`${review.name}-${index}`}>
                  <div className="review-card-top">
                    <div className="review-customer">
                      <div className="review-avatar">
                        {review.initials || review.name?.slice(0, 2).toUpperCase() || 'G'}
                      </div>
                      <div><h4>{review.name || 'Google customer'}</h4><span>Google review</span></div>
                    </div>
                    <MessageSquareQuote size={23} className="review-quote-icon" />
                  </div>
                  <div className="review-stars">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        size={15}
                        fill={star <= Number(review.rating || 0) ? '#C6A15B' : 'none'}
                        color="#C6A15B"
                      />
                    ))}
                  </div>
                  <p>{review.review}</p>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="google-reviews-empty">
            <div className="google-reviews-empty-icon">
              <FaGoogle aria-hidden="true" />
            </div>
            <span>INTEGRATION READY</span>
            <h3>Google reviews are coming soon.</h3>
            <p>
              The section is ready. Add the Google Business profile and review details
              to the site configuration when they become available.
            </p>
          </div>
        )}

        <div className="google-reviews-bottom">
          <div><Star size={17} fill="#C6A15B" color="#C6A15B" /> <span>Your experience helps us grow.</span></div>
          {siteConfig.googleReviews.profileUrl ? (
            <a
              href={siteConfig.googleReviews.profileUrl}
              className="google-review-contact"
              target="_blank"
              rel="noreferrer"
            >
              View all on Google <ArrowUpRight size={17} />
            </a>
          ) : (
            <span className="google-review-contact is-disabled">
              Google profile coming soon
            </span>
          )}
        </div>
      </section>

    </main>
  );
}

export default Home;
