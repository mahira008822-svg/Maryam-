import { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Minus,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Trash2,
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
  calculateCartTotals,
  filterProducts,
  findShopById,
  formatINR,
  validateDeliveryAddress,
} from '../utils/commerce';
import { placeCustomerOrder } from '../services/api';
import { DeliveryTracker } from './DeliveryTracker';
import { FloatingMascotBuddy } from './WelcomeMascot';

interface CustomerStorefrontProps {
  customer: CustomerProfile;
  shops: Shop[];
  products: Product[];
  orders: Order[];
  onCustomerUpdated: (customer: CustomerProfile) => void;
  onOrdersUpdated: (orders: Order[]) => void;
  onRefreshOrders: () => Promise<void>;
  onSwitchAccount: () => void;
}

type CustomerView = 'storefront' | 'orders' | 'shops';

export function CustomerStorefront({
  customer,
  shops,
  products,
  orders,
  onCustomerUpdated,
  onOrdersUpdated,
  onRefreshOrders,
  onSwitchAccount,
}: CustomerStorefrontProps) {
  const [view, setView] = useState<CustomerView>('storefront');
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Checkout state (pre-filled from fast customer login)
  const [checkoutName, setCheckoutName] = useState(customer.name);
  const [checkoutMobile, setCheckoutMobile] = useState(customer.mobile);
  const [checkoutAddress, setCheckoutAddress] = useState(customer.address);
  const [editingCheckoutAddress, setEditingCheckoutAddress] = useState(
    !customer.address.trim()
  );
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'UPI'>('COD');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [orderBanner, setOrderBanner] = useState<string | null>(null);
  const [refreshingOrders, setRefreshingOrders] = useState(false);

  useEffect(() => {
    if (!cartOpen) {
      setCheckoutAddress(customer.address);
      setEditingCheckoutAddress(!customer.address.trim());
    }
  }, [customer.address, cartOpen]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(
    () =>
      filterProducts(products, {
        shopId: selectedShopId,
        category: selectedCategory,
        query: searchQuery,
      }),
    [products, selectedShopId, selectedCategory, searchQuery]
  );

  const totals = useMemo(() => calculateCartTotals(cart), [cart]);

  function addToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function updateQuantity(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) =>
          i.product.id === productId
            ? { ...i, quantity: i.quantity + delta }
            : i
        )
        .filter((i) => i.quantity > 0)
    );
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCheckoutError(null);
    const addrCheck = validateDeliveryAddress(checkoutAddress);
    if (!addrCheck.valid) {
      setEditingCheckoutAddress(true);
      setCheckoutError(addrCheck.error || 'Please enter your delivery address.');
      return;
    }
    setPlacingOrder(true);
    try {
      const res = await placeCustomerOrder({
        customerName: checkoutName,
        customerMobile: checkoutMobile,
        customerAddress: addrCheck.trimmed!,
        paymentMethod,
        items: cart.map((c) => ({
          productId: c.product.id,
          quantity: c.quantity,
        })),
      });
      onCustomerUpdated({
        ...customer,
        name: checkoutName.trim() || customer.name,
        address: addrCheck.trimmed!,
      });
      onOrdersUpdated([...res.orders, ...orders]);
      setCart([]);
      setCartOpen(false);
      setView('orders');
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

  const activeDeliveries = orders.filter((o) => o.currentStage !== 'delivered');

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-zinc-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 border-b border-[#E6DFD3] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => setView('storefront')}
            className="font-display text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C2410C]"
          >
            BazaarHub
          </button>

          <nav
            aria-label="Customer navigation"
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto text-sm font-medium text-zinc-600"
          >
            <button
              type="button"
              onClick={() => setView('storefront')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900 ${
                view === 'storefront'
                  ? 'text-zinc-900 font-semibold underline decoration-[#C2410C] decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Storefront
            </button>
            <button
              type="button"
              onClick={() => setView('orders')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900 ${
                view === 'orders'
                  ? 'text-zinc-900 font-semibold underline decoration-[#C2410C] decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              My Orders ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setView('shops')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900 ${
                view === 'shops'
                  ? 'text-zinc-900 font-semibold underline decoration-[#C2410C] decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Shops ({shops.length})
            </button>
            <button
              type="button"
              onClick={onSwitchAccount}
              className="whitespace-nowrap shrink-0 text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              Switch Account
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex items-center gap-2 rounded-lg bg-[#18181B] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Bag ({totals.itemCount})</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-8 pb-20">
        {/* Storefront View */}
        {view === 'storefront' && (
          <div className="space-y-6">
            {/* Search & Shop/Category Filters */}
            <section className="space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products across all shops..."
                    aria-label="Search products"
                    className="w-full rounded-xl border border-[#DED7CB] bg-white py-2.5 pl-10 pr-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="shop-filter" className="text-xs font-semibold text-zinc-600">
                    Shop:
                  </label>
                  <select
                    id="shop-filter"
                    value={selectedShopId}
                    onChange={(e) => setSelectedShopId(e.target.value)}
                    className="rounded-xl border border-[#DED7CB] bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 focus:border-[#C2410C] focus:outline-none"
                  >
                    <option value="all">All Local Shops ({shops.length})</option>
                    {shops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Interactive Category Segmented Filter */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-[#18181B] text-white'
                        : 'bg-white border border-[#E6DFD3] text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </section>

            {/* Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DFD3] bg-white p-12 text-center">
                <p className="font-display text-lg font-semibold text-zinc-900">
                  No matching products found
                </p>
                <p className="mt-1 text-sm text-zinc-500">
                  Try clearing your search or switching back to All Local Shops.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShopId('all');
                    setSelectedCategory('All');
                    setSearchQuery('');
                  }}
                  className="mt-4 rounded-xl bg-[#18181B] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  Show All Products
                </button>
              </div>
            ) : (
              <section
                aria-label="Product catalog"
                className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
              >
                {filteredProducts.map((product) => {
                  const shop = findShopById(shops, product.shopId);
                  const imgFailed = failedImages[product.id];
                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6DFD3] bg-white transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4F0E8] text-left focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                      >
                        {!imgFailed ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [product.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                            <Store className="h-8 w-8 text-zinc-400" />
                            <span className="mt-2 text-xs font-medium text-zinc-600">
                              {product.name}
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="flex flex-1 flex-col justify-between p-5">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                            <span className="truncate font-medium text-zinc-700">
                              {shop?.name ?? 'Local Shop'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{product.category}</span>
                          </div>
                          <h2 className="mt-1.5 font-display text-base font-semibold text-zinc-900 line-clamp-1">
                            {product.name}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-500 line-clamp-2">
                            {product.description}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[#EAE5DC] pt-3.5">
                          <div>
                            <p className="font-mono text-base font-semibold text-zinc-900 tabular-nums">
                              {formatINR(product.price)}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {product.stock > 0
                                ? `${product.stock} in stock`
                                : 'Out of stock'}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailProduct(product)}
                              className="rounded-lg border border-[#DED7CB] px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-[#FAF8F5] transition-colors whitespace-nowrap"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              className="rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#9A3412] transition-colors whitespace-nowrap"
                            >
                              Add to Bag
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
              <div>
                <h1 className="font-display text-2xl font-bold text-zinc-900">
                  My Orders & Live Delivery Status
                </h1>
                <p className="mt-1 text-sm text-zinc-500">
                  Showing all orders for {customer.name} (
                  <span className="font-mono">{customer.mobile}</span>)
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
                  onClick={() => setView('storefront')}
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
                    onAddressUpdated={(updatedOrder) => {
                      onOrdersUpdated(
                        orders.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
                      );
                      onCustomerUpdated({
                        ...customer,
                        address: updatedOrder.customerAddress,
                      });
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
            <div>
              <h1 className="font-display text-2xl font-bold text-zinc-900">
                Verified Local Shops on BazaarHub
              </h1>
              <p className="mt-1 text-sm text-zinc-500">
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
                        <p>
                          Owner:{' '}
                          <span className="font-semibold text-zinc-900">
                            {shop.ownerName}
                          </span>
                        </p>
                        <p className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span>
                            {shop.address}, {shop.city}
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5 font-mono">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span>{shop.mobile}</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.id);
                        setView('storefront');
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
      </main>

      {/* Product Detail Modal */}
      {detailProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={detailProduct.name}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <button
              type="button"
              onClick={() => setDetailProduct(null)}
              aria-label="Close product details"
              className="absolute right-4 top-4 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#F4F0E8]">
                <img
                  src={detailProduct.imageUrl}
                  alt={detailProduct.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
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

                {(() => {
                  const seller = findShopById(shops, detailProduct.shopId);
                  if (!seller) return null;
                  return (
                    <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-3 text-xs space-y-1">
                      <p className="font-semibold text-zinc-900">
                        Sold by {seller.name} ({seller.ownerName})
                      </p>
                      <p className="text-zinc-600">
                        {seller.address}, {seller.city}
                      </p>
                      <p className="font-mono text-zinc-700">
                        Mobile: {seller.mobile}
                      </p>
                    </div>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => {
                    addToCart(detailProduct);
                    setDetailProduct(null);
                    setCartOpen(true);
                  }}
                  className="w-full rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors"
                >
                  Add to Bag · {formatINR(detailProduct.price)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                          <img
                            src={item.product.imageUrl}
                            alt={item.product.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 rounded-lg object-cover bg-[#FAF8F5]"
                          />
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
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="chk-mobile"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Mobile Number
                      </label>
                      <input
                        id="chk-mobile"
                        type="tel"
                        required
                        value={checkoutMobile}
                        onChange={(e) => setCheckoutMobile(e.target.value)}
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        {customer.address.trim() && !editingCheckoutAddress ? (
                          <span className="block text-xs font-semibold text-zinc-700">
                            Saved Delivery Address
                          </span>
                        ) : (
                          <label
                            htmlFor="chk-address"
                            className="block text-xs font-semibold text-zinc-700"
                          >
                            {customer.address.trim()
                              ? 'Edit Delivery Address'
                              : 'Add Delivery Address'}
                          </label>
                        )}
                        {customer.address.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              if (editingCheckoutAddress) {
                                setCheckoutAddress(customer.address);
                              }
                              setEditingCheckoutAddress((prev) => !prev);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:underline"
                          >
                            <Pencil className="h-3 w-3" />
                            {editingCheckoutAddress ? 'Use Saved' : 'Edit Address'}
                          </button>
                        )}
                      </div>

                      {customer.address.trim() && !editingCheckoutAddress ? (
                        <div className="rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2.5 text-xs text-zinc-800 flex items-start justify-between gap-2">
                          <span className="flex items-start gap-1.5">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
                            <span>{checkoutAddress}</span>
                          </span>
                        </div>
                      ) : (
                        <textarea
                          id="chk-address"
                          rows={2}
                          required
                          value={checkoutAddress}
                          onChange={(e) => setCheckoutAddress(e.target.value)}
                          placeholder="Enter House / Flat No., Street, Landmark, City"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      )}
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

      <FloatingMascotBuddy
        message={`Welcome, ${customer.name}!`}
        subMessage={
          activeDeliveries.length > 0
            ? `${activeDeliveries.length} order(s) in transit — click My Orders to see live hub!`
            : 'Explore products from verified local shops.'
        }
      />
    </div>
  );
}
