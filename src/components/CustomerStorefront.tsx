import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Heart,
  LayoutGrid,
  LogOut,
  MapPin,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  CartItem,
  CustomerProfile,
  Order,
  Product,
  Shop,
} from '../types/commerce';
import {
  PRODUCT_CATEGORIES,
  addProductToCart,
  calculateCartTotals,
  computeFlyToCartWaypoints,
  filterProducts,
  findShopById,
  formatINR,
  isProductWishlisted,
  normalizeProductCategory,
  popNavHistory,
  pushNavHistory,
  resolveCheckoutCustomerDefaults,
  toggleWishlistId,
  updateCartItemQuantity,
  validateStructuredDeliveryAddress,
  type FlyToCartWaypoint,
} from '../utils/commerce';
import { placeCustomerOrder } from '../services/api';
import { BottomNavBar } from './BottomNavBar';
import { DeliveryTracker } from './DeliveryTracker';

export type CustomerView = 'storefront' | 'orders' | 'shops' | 'categories' | 'account';

interface CustomerStorefrontProps {
  customer: CustomerProfile;
  shops: Shop[];
  products: Product[];
  orders: Order[];
  initialView?: CustomerView;
  initialCartOpen?: boolean;
  onCartCountChange?: (count: number) => void;
  onCustomerUpdated: (customer: CustomerProfile) => void;
  onOrdersUpdated: (orders: Order[]) => void;
  onRefreshOrders: () => Promise<void>;
  onSwitchAccount: () => void;
  onLogout?: () => void;
  onOpenAdmin?: () => void;
  onBackToHome?: () => void;
  onGoHome?: () => void;
}

const WISHLIST_STORAGE_KEY = 'bazaarhub_wishlist_v1';
const SETTINGS_STORAGE_KEY = 'bazaarhub_app_settings_v1';
const CART_STORAGE_KEY = 'bazaarhub_cart_v1';

export function CustomerStorefront({
  customer,
  shops,
  products,
  orders,
  initialView,
  initialCartOpen,
  onCartCountChange,
  onCustomerUpdated,
  onOrdersUpdated,
  onRefreshOrders,
  onSwitchAccount,
  onLogout,
  onOpenAdmin,
  onBackToHome,
  onGoHome,
}: CustomerStorefrontProps) {
  function handleGoHome() {
    setSelectedShopId('all');
    setView('storefront');
    setViewHistory(['storefront']);
    onGoHome?.();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  const [view, setView] = useState<CustomerView>(initialView ?? 'storefront');
  const [viewHistory, setViewHistory] = useState<CustomerView[]>([
    initialView ?? 'storefront',
  ]);
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const isMainHomeScreen = view === 'storefront' && selectedShopId === 'all';
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(Boolean(initialCartOpen));
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [bagToastName, setBagToastName] = useState<string | null>(null);
  const [cartPulseKey, setCartPulseKey] = useState(0);
  const [flyingItems, setFlyingItems] = useState<
    Array<{
      id: number;
      name: string;
      imageUrl: string;
      startX: number;
      startY: number;
      waypoints: FlyToCartWaypoint[];
    }>
  >([]);
  const justAddedTimerRef = useRef<number | null>(null);
  const bagToastTimerRef = useRef<number | null>(null);
  const flySeqRef = useRef(0);
  const flyTimersRef = useRef<number[]>([]);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [orderUpdatesEnabled, setOrderUpdatesEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return typeof parsed?.orderUpdatesEnabled === 'boolean'
        ? parsed.orderUpdatesEnabled
        : true;
    } catch {
      return true;
    }
  });

  function navigateView(next: CustomerView) {
    setView(next);
    setViewHistory((prev) => pushNavHistory(prev, next));
  }

  function handleBackNavigation() {
    if (view === 'storefront' && selectedShopId !== 'all') {
      setSelectedShopId('all');
      if (viewHistory.length > 1) {
        const { previous, nextStack } = popNavHistory(viewHistory);
        setViewHistory(nextStack);
        if (previous) setView(previous);
      }
      return;
    }
    if (view !== 'storefront' || viewHistory.length > 1) {
      const { previous, nextStack } = popNavHistory(viewHistory);
      setViewHistory(nextStack);
      setView(previous ?? 'storefront');
      return;
    }
    if (onBackToHome) {
      onBackToHome();
    }
  }

  // Checkout state (auto-filled from active logged-in customer; blank when guest)
  const initialCheckoutDefaults = resolveCheckoutCustomerDefaults(customer);
  const [checkoutName, setCheckoutName] = useState(initialCheckoutDefaults.name);
  const [checkoutMobile, setCheckoutMobile] = useState(
    initialCheckoutDefaults.mobile
  );
  const [checkoutFullAddress, setCheckoutFullAddress] = useState(
    initialCheckoutDefaults.fullAddress
  );
  const [checkoutNearby, setCheckoutNearby] = useState(
    initialCheckoutDefaults.nearbyLandmark
  );
  const [checkoutPinCode, setCheckoutPinCode] = useState(
    initialCheckoutDefaults.pinCode
  );
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'UPI'>(() => {
    if (typeof window === 'undefined') return 'COD';
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.defaultPaymentMethod === 'UPI' ? 'UPI' : 'COD';
    } catch {
      return 'COD';
    }
  });
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [orderBanner, setOrderBanner] = useState<string | null>(null);
  const [refreshingOrders, setRefreshingOrders] = useState(false);

  function handleToggleWishlist(productId: string) {
    setWishlistIds((prev) => {
      const next = toggleWishlistId(prev, productId);
      try {
        window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }

  function updateAppSetting(
    patch: Partial<{ defaultPaymentMethod: 'COD' | 'UPI'; orderUpdatesEnabled: boolean }>
  ) {
    const nextPayment = patch.defaultPaymentMethod ?? paymentMethod;
    const nextUpdates = patch.orderUpdatesEnabled ?? orderUpdatesEnabled;
    if (patch.defaultPaymentMethod) setPaymentMethod(patch.defaultPaymentMethod);
    if (patch.orderUpdatesEnabled !== undefined) {
      setOrderUpdatesEnabled(patch.orderUpdatesEnabled);
    }
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          defaultPaymentMethod: nextPayment,
          orderUpdatesEnabled: nextUpdates,
        })
      );
    } catch {
      // Ignore storage failures
    }
  }

  useEffect(() => {
    if (!cartOpen) {
      const defaults = resolveCheckoutCustomerDefaults(customer);
      setCheckoutName(defaults.name);
      setCheckoutMobile(defaults.mobile);
      setCheckoutFullAddress(defaults.fullAddress);
      setCheckoutNearby(defaults.nearbyLandmark);
      setCheckoutPinCode(defaults.pinCode);
    }
  }, [customer, cartOpen]);

  useEffect(() => {
    if (!detailProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailProduct]);

  const onRefreshOrdersRef = useRef(onRefreshOrders);
  onRefreshOrdersRef.current = onRefreshOrders;

  useEffect(() => {
    if (view !== 'orders') return;
    onRefreshOrdersRef.current().catch(() => {});
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        onRefreshOrdersRef.current().catch(() => {});
      }
    }, 8000);
    return () => window.clearInterval(intervalId);
  }, [view]);

  const shopScopedProducts = useMemo(
    () =>
      filterProducts(products, {
        shopId: selectedShopId,
      }),
    [products, selectedShopId]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of shopScopedProducts) {
      const cat = normalizeProductCategory(p.category || '') || 'Accessories';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return counts;
  }, [shopScopedProducts]);

  const categories = useMemo(() => {
    const list: string[] = ['All'];
    const seen = new Set<string>(['all']);
    for (const cat of PRODUCT_CATEGORIES) {
      list.push(cat);
      seen.add(cat.toLowerCase());
    }
    for (const p of products) {
      const cat = normalizeProductCategory(p.category || '');
      if (cat && !seen.has(cat.toLowerCase())) {
        list.push(cat);
        seen.add(cat.toLowerCase());
      }
    }
    return list;
  }, [products]);

  const filteredProducts = useMemo(
    () =>
      filterProducts(products, {
        shopId: selectedShopId,
        category: selectedCategory,
        query: activeSearchQuery,
      }),
    [products, selectedShopId, selectedCategory, activeSearchQuery]
  );

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setActiveSearchQuery(trimmed);
    if (trimmed) {
      setSelectedCategory('All');
    }
  }

  function handleClearSearch() {
    setSearchInput('');
    setActiveSearchQuery('');
  }

  function handleSelectCategory(cat: string) {
    setSelectedCategory(cat);
    setSearchInput('');
    setActiveSearchQuery('');
    if (view !== 'storefront') {
      navigateView('storefront');
    }
  }

  const totals = useMemo(() => calculateCartTotals(cart), [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage failures
    }
    onCartCountChange?.(totals.itemCount);
  }, [cart, totals.itemCount, onCartCountChange]);

  useEffect(() => {
    return () => {
      if (justAddedTimerRef.current) window.clearTimeout(justAddedTimerRef.current);
      if (bagToastTimerRef.current) window.clearTimeout(bagToastTimerRef.current);
      for (const id of flyTimersRef.current) {
        window.clearTimeout(id);
      }
    };
  }, []);

  function launchFlyToCart(product: Product, sourceEl?: HTMLElement | null) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const prefersReducedMotion = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    );
    const targetEl = document.querySelector<HTMLElement>('[data-cart-target="true"]');
    if (prefersReducedMotion || !sourceEl || !targetEl) {
      setCartPulseKey((prev) => prev + 1);
      return;
    }

    const sourceRect = sourceEl.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    if (!sourceRect.width || !targetRect.width) {
      setCartPulseKey((prev) => prev + 1);
      return;
    }

    const trajectory = computeFlyToCartWaypoints(sourceRect, targetRect, 17);
    const flyId = ++flySeqRef.current;

    setFlyingItems((prev) => [
      ...prev.slice(-3),
      {
        id: flyId,
        name: product.name,
        imageUrl: product.imageUrl,
        startX: trajectory.startX,
        startY: trajectory.startY,
        waypoints: trajectory.waypoints,
      },
    ]);

    const landTimer = window.setTimeout(() => {
      setCartPulseKey((prev) => prev + 1);
    }, 900);
    const cleanupTimer = window.setTimeout(() => {
      setFlyingItems((prev) => prev.filter((item) => item.id !== flyId));
    }, 1160);
    flyTimersRef.current.push(landTimer, cleanupTimer);
  }

  function addToCart(
    product: Product,
    showFeedback = true,
    sourceEl?: HTMLElement | null
  ) {
    setCart((prev) => addProductToCart(prev, product));
    if (sourceEl) {
      launchFlyToCart(product, sourceEl);
    }
    if (showFeedback && typeof window !== 'undefined') {
      if (justAddedTimerRef.current) window.clearTimeout(justAddedTimerRef.current);
      if (bagToastTimerRef.current) window.clearTimeout(bagToastTimerRef.current);
      setJustAddedId(product.id);
      setBagToastName(product.name);
      justAddedTimerRef.current = window.setTimeout(() => {
        setJustAddedId((curr) => (curr === product.id ? null : curr));
      }, 1500);
      bagToastTimerRef.current = window.setTimeout(() => {
        setBagToastName((curr) => (curr === product.name ? null : curr));
      }, 2600);
    }
  }

  function updateQuantity(productId: string, delta: number) {
    setCart((prev) => updateCartItemQuantity(prev, productId, delta));
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCheckoutError(null);
    const check = validateStructuredDeliveryAddress({
      name: checkoutName,
      mobile: checkoutMobile,
      requireMobile: true,
      fullAddress: checkoutFullAddress,
      nearbyLandmark: checkoutNearby,
      pinCode: checkoutPinCode,
    });
    if (
      !check.valid ||
      !check.trimmedName ||
      !check.normalizedMobile ||
      !check.formattedAddress
    ) {
      setCheckoutError(
        check.error ||
          'Please enter your name, 10-digit mobile number, complete address, nearby landmark, and 6-digit pin code.'
      );
      return;
    }
    setPlacingOrder(true);
    try {
      const res = await placeCustomerOrder({
        customerName: check.trimmedName,
        customerMobile: check.normalizedMobile,
        customerAddress: check.formattedAddress,
        paymentMethod,
        items: cart.map((c) => {
          const itemImg =
            c.product.imageUrl || c.product.image || c.product.photo || '';
          return {
            productId: c.product.id,
            name: c.product.name,
            imageUrl: itemImg,
            image: itemImg,
            photo: itemImg,
            quantity: c.quantity,
            productSnapshot: c.product,
            shopSnapshot: findShopById(shops, c.product.shopId),
          };
        }),
      });
      onCustomerUpdated({
        ...customer,
        id:
          customer.id === 'cust-guest'
            ? `cust-${check.normalizedMobile}`
            : customer.id,
        name: check.trimmedName,
        mobile: check.normalizedMobile,
        address: check.formattedAddress,
      });
      onOrdersUpdated([...res.orders, ...orders]);
      setBagToastName(null);
      setJustAddedId(null);
      setCart([]);
      setCartOpen(false);
      navigateView('orders');
      setOrderBanner(
        `Order ${res.orders.map((o) => o.id).join(', ')} confirmed! Track live delivery progress below.`
      );
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Failed to place order.'
      );
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleManualRefresh() {
    setRefreshingOrders(true);
    try {
      await onRefreshOrders();
    } finally {
      setRefreshingOrders(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-zinc-900 flex flex-col">
      {/* Ultra-Clean Top Header: Brand + Search on Home; Brand (+ single Back arrow on non-Account sub-pages) */}
      <header className="sticky top-0 z-20 border-b border-[#E6DFD3] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5 px-4 sm:px-6 py-3 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            {!isMainHomeScreen && view !== 'account' && (
              <button
                type="button"
                onClick={handleBackNavigation}
                aria-label="Go back"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DED7CB] bg-[#FAF8F5] text-zinc-900 hover:bg-[#F3EFE8] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#C2410C]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C2410C] text-white">
                <Store className="h-4 w-4" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-zinc-900 truncate">
                BazaarHub
              </span>
            </div>
          </div>

          {view === 'storefront' && (
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              className="flex w-full md:max-w-lg items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchInput(val);
                    if (!val.trim() && activeSearchQuery) {
                      setActiveSearchQuery('');
                    }
                  }}
                  placeholder="Search TV, Mobile, Mobile Charger, products..."
                  aria-label="Search products"
                  className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] py-2 pl-10 pr-8 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Clear search input"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#C2410C] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0"
              >
                Search
              </button>
            </form>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 pt-4 sm:pt-6 pb-24 sm:pb-28">
        {/* Storefront View */}
        {view === 'storefront' && (
          <div className="space-y-4 sm:space-y-6">
            {selectedShopId !== 'all' && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-white px-4 py-2.5">
                <p className="text-xs font-medium text-zinc-600">
                  Showing products from{' '}
                  <span className="font-semibold text-zinc-900">
                    {findShopById(shops, selectedShopId)?.name ?? 'Selected Shop'}
                  </span>
                </p>
              </div>
            )}

            {/* Category & Search Filters */}
            <section className="space-y-3">

              {/* Active Search Banner */}
              {activeSearchQuery && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6DFD3] bg-white px-4 py-2.5">
                  <p className="text-xs text-zinc-600">
                    Showing <span className="font-mono font-semibold text-zinc-900">{filteredProducts.length}</span>{' '}
                    {filteredProducts.length === 1 ? 'result' : 'results'} for{' '}
                    <span className="font-semibold text-zinc-900">“{activeSearchQuery}”</span>
                  </p>
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-3 py-1 text-xs font-semibold text-zinc-800 hover:bg-[#F3EFE8] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear Search
                  </button>
                </div>
              )}

              {/* Interactive Category Tabs / Cards */}
              <div
                aria-label="Product categories"
                className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pb-1"
              >
                {categories.map((cat) => {
                  const count =
                    cat === 'All'
                      ? shopScopedProducts.length
                      : categoryCounts.get(cat) ?? 0;
                  const isActive =
                    !activeSearchQuery &&
                    selectedCategory.toLowerCase() === cat.toLowerCase();
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleSelectCategory(cat)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#18181B] text-white'
                          : 'bg-white border border-[#E6DFD3] text-zinc-700 hover:border-[#C2410C] hover:text-zinc-900'
                      }`}
                    >
                      <span>{cat}</span>
                      <span
                        className={`font-mono text-[11px] ${
                          isActive ? 'text-zinc-300' : 'text-zinc-400'
                        }`}
                      >
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Product Grid — Strictly 2 Items Per Line */}
            {filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DFD3] bg-white p-10 sm:p-12 text-center space-y-3">
                <p className="font-display text-lg font-semibold text-zinc-900">
                  {activeSearchQuery
                    ? `No products matched “${activeSearchQuery}”`
                    : selectedCategory !== 'All'
                    ? `No products in ${selectedCategory} yet`
                    : 'No matching products found'}
                </p>
                <p className="text-sm text-zinc-500">
                  {activeSearchQuery
                    ? 'Try another keyword like TV, Mobile, Charger, or clear your search.'
                    : selectedCategory !== 'All'
                    ? `No products in ${selectedCategory} right now. Browse all categories to see available items.`
                    : 'Try clearing your search or browsing all categories.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedShopId('all');
                      setSelectedCategory('All');
                      handleClearSearch();
                    }}
                    className="rounded-xl bg-[#18181B] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    {activeSearchQuery ? 'Clear Search & Show All' : 'Show All Products'}
                  </button>
                </div>
              </div>
            ) : (
              <section
                aria-label="Product catalog"
                className="grid grid-cols-2 gap-3 sm:gap-5 lg:gap-6"
              >
                {filteredProducts.map((product) => {
                  const shop = findShopById(shops, product.shopId);
                  const imgKey = `${product.id}:${product.imageUrl}`;
                  const imgFailed = !product.imageUrl || failedImages[imgKey];
                  const cartQty =
                    cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
                  const isJustAdded = justAddedId === product.id;
                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6DFD3] bg-white transition-transform duration-200 sm:hover:-translate-y-0.5 hover:shadow-md min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAF8F5] p-2 sm:p-3 text-left focus-visible:outline-2 focus-visible:outline-[#C2410C] touch-manipulation select-none"
                      >
                        {!imgFailed ? (
                          <img
                            key={imgKey}
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [imgKey]: true,
                              }))
                            }
                            className="h-full w-full object-contain select-none transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                            <Store className="h-7 w-7 text-zinc-400" />
                            <span className="mt-1.5 text-[11px] font-medium text-zinc-600 line-clamp-2">
                              {product.name}
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="flex flex-1 flex-col justify-between p-3 sm:p-5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[10px] sm:text-xs text-zinc-500 min-w-0">
                            <span className="truncate font-medium text-zinc-700">
                              {shop?.name ?? 'Local Shop'}
                            </span>
                            <span aria-hidden="true" className="shrink-0">
                              ·
                            </span>
                            <span className="shrink-0 truncate max-w-[45%]">
                              {product.category}
                            </span>
                          </div>
                          <h2 className="mt-1 font-display text-xs sm:text-base font-semibold text-zinc-900 line-clamp-2 sm:line-clamp-1">
                            {product.name}
                          </h2>
                          <p className="hidden sm:line-clamp-2 sm:mt-1 sm:text-xs sm:leading-relaxed sm:text-zinc-500">
                            {product.description}
                          </p>
                        </div>

                        <div className="mt-2.5 sm:mt-4 flex flex-col gap-2 border-t border-[#EAE5DC] pt-2.5 sm:flex-row sm:items-center sm:justify-between sm:pt-3.5">
                          <div className="flex items-baseline justify-between gap-1 sm:block">
                            <p className="font-mono text-sm sm:text-base font-semibold text-zinc-900 tabular-nums">
                              {formatINR(product.price)}
                            </p>
                            <p className="text-[10px] sm:text-[11px] text-zinc-500">
                              {cartQty > 0
                                ? `${cartQty} in Bag`
                                : product.stock > 0
                                ? `${product.stock} in stock`
                                : 'Out of stock'}
                            </p>
                          </div>

                          <div className="relative z-10 grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-2">
                            <button
                              type="button"
                              aria-label={`Details for ${product.name}`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onTouchStart={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDetailProduct(product);
                              }}
                              className="min-h-[38px] cursor-pointer rounded-lg border border-[#DED7CB] bg-white px-1.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-zinc-700 hover:bg-[#FAF8F5] active:scale-[0.98] transition-colors whitespace-nowrap text-center touch-manipulation select-none"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              aria-label={`Add ${product.name} to bag`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onTouchStart={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                addToCart(product, true, e.currentTarget);
                              }}
                              className={`min-h-[38px] cursor-pointer inline-flex items-center justify-center gap-1 rounded-lg px-1.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white active:scale-[0.98] transition-colors whitespace-nowrap text-center touch-manipulation select-none ${
                                isJustAdded
                                  ? 'bg-emerald-700 hover:bg-emerald-800'
                                  : 'bg-[#C2410C] hover:bg-[#9A3412]'
                              }`}
                            >
                              {isJustAdded ? (
                                <>
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                  <span className="sm:hidden">Added!</span>
                                  <span className="hidden sm:inline">Added to Bag</span>
                                </>
                              ) : (
                                <span>Add to Bag</span>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </div>
        )}

        {/* My Orders & Live Delivery Tracking View */}
        {view === 'orders' && (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-zinc-900">
                  My Orders & Live Delivery Status
                </h1>
                <p className="text-sm text-zinc-500">
                  Showing all orders for {customer.name.trim() || 'Guest Shopper'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={refreshingOrders}
                className="inline-flex items-center gap-2 self-start rounded-xl border border-[#DED7CB] bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-[#FAF8F5] transition-colors"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingOrders ? 'animate-spin' : ''}`}
                />
                Refresh Live Status
              </button>
            </div>

            {orderBanner && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
              >
                {orderBanner}
              </div>
            )}

            {orders.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DFD3] bg-white p-12 text-center">
                <p className="font-display text-lg font-semibold text-zinc-900">
                  No orders yet
                </p>
                <p className="mt-1 text-sm text-zinc-500">
                  Browse products from local shops and place your first order to track live delivery.
                </p>
                <button
                  type="button"
                  onClick={() => navigateView('storefront')}
                  className="mt-4 rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#9A3412]"
                >
                  Explore Storefront
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {orders.map((order) => (
                  <DeliveryTracker
                    key={order.id}
                    order={order}
                    products={products}
                    onAddressUpdated={(updatedOrder) => {
                      onOrdersUpdated(
                        orders.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
                      );
                      onCustomerUpdated({
                        ...customer,
                        address: updatedOrder.customerAddress,
                      });
                    }}
                    onOrderCancelled={(updatedOrder) => {
                      onOrdersUpdated(
                        orders.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
                      );
                      setOrderBanner(
                        `Order ${updatedOrder.id} cancelled (${updatedOrder.cancellationReason || 'Cancelled by customer'}).`
                      );
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Shops Directory View */}
        {view === 'shops' && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold text-zinc-900">
                Verified Local Shops on BazaarHub
              </h1>
              <p className="text-sm text-zinc-500">
                Every shop manages its own catalog, contact details, and parcel delivery directly.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => {
                const count = products.filter((p) => p.shopId === shop.id).length;
                return (
                  <article
                    key={shop.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#E6DFD3] bg-white p-6"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-zinc-500">
                        <span>{shop.category}</span>
                        <span className="font-mono">{shop.shopCode}</span>
                      </div>
                      <div>
                        <h2 className="font-display text-lg font-bold text-zinc-900">
                          {shop.name}
                        </h2>
                        <p className="mt-1 text-xs text-zinc-600">{shop.tagline}</p>
                      </div>
                      <div className="space-y-1.5 border-t border-[#EAE5DC] pt-3 text-xs text-zinc-600">
                        <p className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span>{shop.city}</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.id);
                        navigateView('storefront');
                      }}
                      className="mt-5 w-full rounded-xl bg-[#18181B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                    >
                      Visit Shop ({count} products)
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* Categories Directory View */}
        {view === 'categories' && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold text-zinc-900">
                Shop by Category
              </h1>
              <p className="text-sm text-zinc-500">
                Select any category to view products belonging strictly to that category.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {categories.map((cat) => {
                const count =
                  cat === 'All'
                    ? shopScopedProducts.length
                    : categoryCounts.get(cat) ?? 0;
                const isSelected =
                  selectedCategory.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`flex flex-col items-start justify-between rounded-2xl border p-4 sm:p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${
                      isSelected
                        ? 'border-[#C2410C] bg-orange-50/40'
                        : 'border-[#E6DFD3] bg-white hover:border-[#C2410C]'
                    }`}
                  >
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] text-[#C2410C]">
                      <LayoutGrid className="h-4 w-4" />
                    </span>
                    <div className="mt-3 w-full">
                      <p className="font-display text-sm sm:text-base font-bold text-zinc-900 truncate">
                        {cat}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-zinc-500">
                        {count} {count === 1 ? 'product' : 'products'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Account & App Settings View */}
        {view === 'account' && (() => {
          const wishlistedProducts = products.filter((p) =>
            isProductWishlisted(wishlistIds, p.id)
          );
          return (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-zinc-900">
                  Account & App Settings
                </h1>
                <p className="text-sm text-zinc-500">
                  Manage your customer account, orders, saved wishlist, and app preferences.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Profile & Quick Actions Card */}
                <section className="rounded-2xl border border-[#E6DFD3] bg-white p-5 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#EAE5DC] bg-[#FAF8F5] text-[#C2410C]">
                      <User className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-base font-bold text-zinc-900 truncate">
                        {customer.name.trim() || 'Guest Shopper'}
                      </p>
                      <p className="text-xs text-zinc-500 truncate">
                        {customer.mobile
                          ? `${customer.mobile} · Customer Account`
                          : 'Guest Browsing · Sign in or checkout anytime'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => navigateView('orders')}
                      className="rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2.5 text-xs font-semibold text-zinc-900 hover:border-[#C2410C] transition-colors"
                    >
                      My Orders ({orders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateView('shops')}
                      className="rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2.5 text-xs font-semibold text-zinc-900 hover:border-[#C2410C] transition-colors"
                    >
                      Verified Shops ({shops.length})
                    </button>
                    <button
                      type="button"
                      onClick={onSwitchAccount}
                      className="col-span-2 rounded-xl border border-[#DED7CB] bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-[#FAF8F5] transition-colors"
                    >
                      Switch Account
                    </button>
                  </div>
                </section>

                {/* App Settings Card */}
                <section className="rounded-2xl border border-[#E6DFD3] bg-white p-5 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <Settings className="h-4 w-4 text-[#C2410C]" />
                    <h2 className="font-display text-base font-bold text-zinc-900">
                      App Preferences
                    </h2>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        Default Payment Method
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateAppSetting({ defaultPaymentMethod: 'COD' })
                          }
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            paymentMethod === 'COD'
                              ? 'border-[#C2410C] bg-orange-50 text-[#C2410C]'
                              : 'border-[#DED7CB] text-zinc-700'
                          }`}
                        >
                          Cash on Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAppSetting({ defaultPaymentMethod: 'UPI' })
                          }
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            paymentMethod === 'UPI'
                              ? 'border-[#C2410C] bg-orange-50 text-[#C2410C]'
                              : 'border-[#DED7CB] text-zinc-700'
                          }`}
                        >
                          Instant UPI
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] px-3.5 py-2.5">
                      <div>
                        <p className="text-xs font-semibold text-zinc-900">
                          Live Delivery Alerts
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Show parcel stage updates in My Orders
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={orderUpdatesEnabled}
                        onClick={() =>
                          updateAppSetting({
                            orderUpdatesEnabled: !orderUpdatesEnabled,
                          })
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          orderUpdatesEnabled
                            ? 'bg-[#C2410C] text-white'
                            : 'border border-[#DED7CB] bg-white text-zinc-600'
                        }`}
                      >
                        {orderUpdatesEnabled ? 'On' : 'Off'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>

              {/* Saved Wishlist Section */}
              <section className="rounded-2xl border border-[#E6DFD3] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Heart className="h-4 w-4 text-red-600 fill-red-600" />
                    <h2 className="font-display text-base font-bold text-zinc-900">
                      Saved Wishlist ({wishlistedProducts.length})
                    </h2>
                  </div>
                </div>

                {wishlistedProducts.length === 0 ? (
                  <p className="py-6 text-center text-xs sm:text-sm text-zinc-500">
                    No saved wishlist items yet. Open any product&apos;s Details and tap the Heart icon to save it here.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {wishlistedProducts.map((product) => (
                      <article
                        key={product.id}
                        className="flex flex-col justify-between rounded-xl border border-[#EAE5DC] bg-[#FAF8F5]/50 p-3 sm:p-4 gap-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {product.imageUrl && !failedImages[`${product.id}:${product.imageUrl}`] ? (
                            <img
                              key={`${product.id}:${product.imageUrl}`}
                              src={product.imageUrl}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [`${product.id}:${product.imageUrl}`]: true,
                                }))
                              }
                              className="h-12 w-12 shrink-0 rounded-lg object-contain p-1 bg-white border border-[#EAE5DC]"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#F4F0E8] border border-[#EAE5DC]">
                              <Store className="h-5 w-5 text-zinc-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs sm:text-sm font-semibold text-zinc-900">
                              {product.name}
                            </p>
                            <p className="font-mono text-xs font-semibold text-zinc-700">
                              {formatINR(product.price)}
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailProduct(product)}
                            className="rounded-lg border border-[#DED7CB] bg-white px-2 py-1.5 text-[11px] font-semibold text-zinc-800 hover:bg-[#FAF8F5]"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleWishlist(product.id)}
                            className="rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                          >
                            Remove
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Session & Logout strictly inside Settings */}
              <section className="rounded-2xl border border-[#E6DFD3] bg-white p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-zinc-900">
                    Account Session
                  </h2>
                  <p className="text-xs text-zinc-500">
                    You stay signed in automatically across visits until you choose to log out here.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </section>
            </div>
          );
        })()}
      </main>

      {/* Product Detail Modal */}
      {detailProduct && (() => {
        const isWishlisted = isProductWishlisted(wishlistIds, detailProduct.id);
        const detailImgKey = `${detailProduct.id}:${detailProduct.imageUrl}`;
        const detailImgFailed = !detailProduct.imageUrl || failedImages[detailImgKey];
        return (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={detailProduct.name}
          className={`fixed inset-x-0 ${
            view === 'storefront' ? 'top-[7.5rem] sm:top-[4.75rem]' : 'top-[4.5rem]'
          } bottom-[4.5rem] z-20 flex items-center justify-center bg-transparent px-3 py-2 sm:px-6 pointer-events-none`}
        >
          <div className="pointer-events-auto relative max-h-full w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-[#DED7CB] bg-white p-4 sm:p-6 shadow-[0_18px_45px_rgba(24,24,27,0.14)] touch-manipulation">
            <div className="mb-4 flex items-center justify-start border-b border-[#EAE5DC] pb-3">
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                aria-label="Close product details"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-[#F3EFE8] active:scale-[0.98] transition-colors touch-manipulation"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-3 select-none">
                {!detailImgFailed ? (
                  <img
                    key={detailImgKey}
                    src={detailProduct.imageUrl}
                    alt={detailProduct.name}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() =>
                      setFailedImages((prev) => ({
                        ...prev,
                        [detailImgKey]: true,
                      }))
                    }
                    className="h-full w-full object-contain select-none"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                    <Store className="h-8 w-8 text-zinc-400" />
                    <span className="mt-2 text-xs font-medium text-zinc-600">
                      {detailProduct.name}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleWishlist(detailProduct.id);
                  }}
                  aria-label={
                    isWishlisted
                      ? `Remove ${detailProduct.name} from wishlist`
                      : `Save ${detailProduct.name} to wishlist`
                  }
                  aria-pressed={isWishlisted}
                  className={`absolute top-3 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-full border shadow-sm active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-[#C2410C] touch-manipulation ${
                    isWishlisted
                      ? 'border-red-200 bg-red-50 text-red-600'
                      : 'border-[#E6DFD3] bg-white text-zinc-700 hover:border-red-200 hover:text-red-600'
                  }`}
                >
                  <Heart
                    className={`h-5 w-5 transition-transform ${
                      isWishlisted ? 'fill-red-600 text-red-600 scale-105' : ''
                    }`}
                  />
                </button>
              </div>

              <div className="space-y-3">
                <p className="text-xs text-zinc-500">
                  {detailProduct.category} · {detailProduct.brandOrMaterial}
                </p>
                <h2 className="font-display text-xl font-bold text-zinc-900">
                  {detailProduct.name}
                </h2>
                <p className="font-mono text-2xl font-bold text-zinc-900 tabular-nums">
                  {formatINR(detailProduct.price)}
                </p>
                <p className="text-sm leading-relaxed text-zinc-600">
                  {detailProduct.description}
                </p>

                {detailProduct.specs.length > 0 && (
                  <ul className="space-y-1 text-xs text-zinc-700 pt-1">
                    {detailProduct.specs.map((spec, idx) => (
                      <li key={idx}>• {spec}</li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    addToCart(detailProduct, true, e.currentTarget);
                    setDetailProduct(null);
                  }}
                  className="w-full rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] active:scale-[0.99] transition-colors touch-manipulation"
                >
                  Add to Bag · {formatINR(detailProduct.price)}
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Bag and Checkout"
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
        >
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EAE5DC] px-6 py-4">
              <h2 className="font-display text-lg font-bold text-zinc-900">
                Your Bag ({totals.itemCount})
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close bag"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {cart.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-10 w-10 text-zinc-300" />
                  <p className="mt-3 font-display text-base font-semibold text-zinc-900">
                    Your bag is empty
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Add products from any local shop to checkout.
                  </p>
                </div>
              ) : (
                <>
                  <ul className="space-y-3">
                    {cart.map((item) => {
                      const shop = findShopById(shops, item.product.shopId);
                      return (
                        <li
                          key={item.product.id}
                          className="flex items-center gap-3 rounded-xl border border-[#EAE5DC] p-3"
                        >
                          {item.product.imageUrl &&
                          !failedImages[`${item.product.id}:${item.product.imageUrl}`] ? (
                            <img
                              key={`${item.product.id}:${item.product.imageUrl}`}
                              src={item.product.imageUrl}
                              alt={item.product.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [`${item.product.id}:${item.product.imageUrl}`]: true,
                                }))
                              }
                              className="h-14 w-14 shrink-0 rounded-lg object-contain p-1 bg-[#FAF8F5] border border-[#EAE5DC]"
                            />
                          ) : (
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#F4F0E8]">
                              <Store className="h-5 w-5 text-zinc-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-zinc-900">
                              {item.product.name}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {shop?.name ?? 'Local Shop'}
                            </p>
                            <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-800 tabular-nums">
                              {formatINR(item.product.price)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.product.name}`}
                              onClick={() => updateQuantity(item.product.id, -1)}
                              className="rounded-lg border border-[#DED7CB] p-1 text-zinc-700 hover:bg-zinc-100"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.product.name}`}
                              onClick={() => updateQuantity(item.product.id, 1)}
                              className="rounded-lg border border-[#DED7CB] p-1 text-zinc-700 hover:bg-zinc-100"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${item.product.name}`}
                              onClick={() =>
                                updateQuantity(item.product.id, -item.quantity)
                              }
                              className="ml-1 rounded-lg p-1 text-zinc-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Delivery Details Confirmation Form */}
                  <form
                    id="checkout-form"
                    onSubmit={handleCheckoutSubmit}
                    className="space-y-3 border-t border-[#EAE5DC] pt-5"
                  >
                    <h3 className="font-display text-sm font-bold text-zinc-900">
                      Confirm Delivery Details
                    </h3>

                    {checkoutError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                      >
                        {checkoutError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="chk-name"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Customer Name
                        </label>
                        <input
                          id="chk-name"
                          type="text"
                          required
                          value={checkoutName}
                          onChange={(e) => setCheckoutName(e.target.value)}
                          placeholder="Enter your full name"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="chk-mobile"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Mobile Number
                        </label>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                          <input
                            id="chk-mobile"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            required
                            value={checkoutMobile}
                            onChange={(e) =>
                              setCheckoutMobile(
                                e.target.value.replace(/\D/g, '').slice(0, 10)
                              )
                            }
                            placeholder="10-digit mobile"
                            className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] pl-8 pr-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#DED7CB] bg-[#FAF8F5] p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                          <MapPin className="h-3.5 w-3.5 text-[#C2410C]" />
                          Complete Delivery Address
                        </span>
                        <span className="text-[11px] font-medium text-zinc-500">
                          Address · Nearby · Pin Code
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="chk-address"
                          className="block text-[11px] font-semibold text-zinc-700 mb-1"
                        >
                          Full Address
                        </label>
                        <textarea
                          id="chk-address"
                          rows={2}
                          required
                          value={checkoutFullAddress}
                          onChange={(e) => setCheckoutFullAddress(e.target.value)}
                          placeholder="House / Flat No., Building, Street, Area, City"
                          className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="chk-nearby"
                            className="block text-[11px] font-semibold text-zinc-700 mb-1"
                          >
                            Nearby Landmark
                          </label>
                          <input
                            id="chk-nearby"
                            type="text"
                            required
                            value={checkoutNearby}
                            onChange={(e) => setCheckoutNearby(e.target.value)}
                            placeholder="e.g., Near City Mall"
                            className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="chk-pincode"
                            className="block text-[11px] font-semibold text-zinc-700 mb-1"
                          >
                            Pin Code
                          </label>
                          <input
                            id="chk-pincode"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={checkoutPinCode}
                            onChange={(e) =>
                              setCheckoutPinCode(
                                e.target.value.replace(/\D/g, '').slice(0, 6)
                              )
                            }
                            placeholder="e.g., 411001"
                            className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        Payment Option
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('COD')}
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            paymentMethod === 'COD'
                              ? 'border-[#C2410C] bg-orange-50 text-[#C2410C]'
                              : 'border-[#DED7CB] text-zinc-700'
                          }`}
                        >
                          Cash on Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('UPI')}
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            paymentMethod === 'UPI'
                              ? 'border-[#C2410C] bg-orange-50 text-[#C2410C]'
                              : 'border-[#DED7CB] text-zinc-700'
                          }`}
                        >
                          Instant UPI
                        </button>
                      </div>
                    </div>
                  </form>
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-[#EAE5DC] bg-[#FAF8F5] px-6 py-4 space-y-3">
                <div className="space-y-1 text-xs text-zinc-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono font-medium text-zinc-900 tabular-nums">
                      {formatINR(totals.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery Fee</span>
                    <span className="font-mono font-medium text-zinc-900 tabular-nums">
                      {totals.deliveryFee === 0
                        ? 'FREE'
                        : formatINR(totals.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#DED7CB] pt-2 text-sm font-bold text-zinc-900">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(totals.total)}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  form="checkout-form"
                  disabled={placingOrder}
                  className="w-full rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                >
                  {placingOrder
                    ? 'Confirming Order...'
                    : `Place Order · ${formatINR(totals.total)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Instant Added-to-Bag Confirmation Bar */}
      {bagToastName && !cartOpen && !detailProduct && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[4.6rem] z-30 flex justify-center px-4 sm:inset-x-auto sm:right-6 sm:bottom-[4.85rem] sm:px-0"
        >
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-emerald-200 bg-zinc-900 px-3.5 py-2 text-xs text-white shadow-lg">
            <Check className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate max-w-[200px] sm:max-w-xs font-medium">
              Added to Bag · {bagToastName}
            </span>
            <button
              type="button"
              onClick={() => {
                setBagToastName(null);
                setCartOpen(true);
              }}
              className="rounded-lg bg-[#C2410C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#9A3412] shrink-0"
            >
              View Cart ({totals.itemCount})
            </button>
          </div>
        </div>
      )}

      {/* Curved Fly-to-Cart Floating Items Overlay */}
      {flyingItems.map((fly) => (
        <div
          key={fly.id}
          data-testid="fly-to-cart-item"
          aria-hidden="true"
          ref={(el) => {
            if (!el || el.dataset.animated === '1') return;
            el.dataset.animated = '1';
            if (typeof el.animate !== 'function') {
              setFlyingItems((prev) => prev.filter((item) => item.id !== fly.id));
              return;
            }
            const lastIdx = Math.max(1, fly.waypoints.length - 1);
            const keyframes = fly.waypoints.map((wp, idx) => ({
              transform: `translate3d(${wp.offsetX}px, ${wp.offsetY}px, 0) scale(${wp.scale})`,
              opacity: wp.opacity,
              offset: idx / lastIdx,
            }));
            const anim = el.animate(keyframes, {
              duration: 1020,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            });
            anim.onfinish = () => {
              setFlyingItems((prev) => prev.filter((item) => item.id !== fly.id));
            };
          }}
          style={{
            left: `${fly.startX - 24}px`,
            top: `${fly.startY - 24}px`,
          }}
          className="pointer-events-none fixed z-[60] flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#C2410C] bg-white p-1 shadow-[0_14px_30px_rgba(194,65,12,0.28)] will-change-transform"
        >
          {fly.imageUrl ? (
            <img
              src={fly.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          ) : (
            <ShoppingBag className="h-5 w-5 text-[#C2410C]" />
          )}
        </div>
      ))}

      {/* Fixed 4-Icon Bottom Navigation Bar */}
      <BottomNavBar
        activeTab={
          cartOpen
            ? 'cart'
            : view === 'categories'
            ? 'categories'
            : view === 'account'
            ? 'account'
            : view === 'storefront'
            ? 'home'
            : 'none'
        }
        cartCount={totals.itemCount}
        cartPulseKey={cartPulseKey}
        onHome={() => {
          setDetailProduct(null);
          setCartOpen(false);
          handleGoHome();
        }}
        onCategories={() => {
          setDetailProduct(null);
          setCartOpen(false);
          navigateView('categories');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onAccount={() => {
          setDetailProduct(null);
          setCartOpen(false);
          navigateView('account');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onCart={() => {
          setDetailProduct(null);
          setCartOpen(true);
        }}
      />
      {showLogoutConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="customer-logout-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3
              id="customer-logout-title"
              className="font-display text-lg font-bold text-zinc-900"
            >
              Log out of your account?
            </h3>
            <p className="text-sm text-zinc-600">
              Your login stays saved unless you confirm logout here. Are you sure you want to log out?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-[#F3EFE8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false);
                  (onLogout ?? onSwitchAccount)();
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
