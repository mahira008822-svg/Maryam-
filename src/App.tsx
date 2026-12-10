import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomerProfile, Order, Product, Shop } from './types/commerce';
import {
  fetchCustomerOrders,
  fetchMarketplace,
  fetchShopDashboard,
  loginShopAdmin,
  restoreMarketplaceItems,
} from './services/api';
import {
  mergePersistentOrders,
  mergePersistentProducts,
  mergePersistentShops,
  parseAdminRouteParams,
  shouldHealProductImage,
} from './utils/commerce';
import {
  loadDeletedProductIds,
  loadSavedOrders,
  loadSavedProducts,
  loadSavedShops,
  saveOrdersSnapshot,
  upsertSavedShop,
} from './utils/persistence';
import { LoginPortal } from './components/LoginPortal';
import {
  CustomerStorefront,
  type CustomerView,
} from './components/CustomerStorefront';
import { ShopAdminPanel } from './components/ShopAdminPanel';

type ActiveSession =
  | { mode: 'login' }
  | { mode: 'customer'; customer: CustomerProfile; orders: Order[] }
  | {
      mode: 'shop';
      token: string;
      shop: Shop;
      products: Product[];
      orders: Order[];
    };

const SESSION_KEY = 'bazaarhub_session_v1';
const SHOP_SESSION_KEY = 'bazaarhub_shop_session_v1';
const BRANCH_TOKENS_KEY = 'bazaarhub_branch_tokens_v1';

const FALLBACK_GUEST_CUSTOMER: CustomerProfile = {
  id: 'cust-guest',
  name: '',
  mobile: '',
  address: '',
  createdAt: new Date(0).toISOString(),
};

export default function App() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [session, setSession] = useState<ActiveSession>({ mode: 'login' });
  const [sessionHistory, setSessionHistory] = useState<ActiveSession[]>([]);
  const [portalView, setPortalView] = useState<'customer' | 'admin'>(() => {
    if (typeof window !== 'undefined') {
      const { isAdminRoute } = parseAdminRouteParams(
        window.location.search,
        window.location.hash
      );
      if (isAdminRoute) {
        return 'admin';
      }
    }
    return 'customer';
  });
  const [adminLoginShopCode, setAdminLoginShopCode] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return parseAdminRouteParams(window.location.search, window.location.hash)
        .requestedShopCode;
    }
    return null;
  });
  const [customerInitialView, setCustomerInitialView] =
    useState<CustomerView>('storefront');
  const [customerInitialCartOpen, setCustomerInitialCartOpen] = useState(false);
  const [cartCount, setCartCount] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const raw = window.localStorage.getItem('bazaarhub_cart_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return 0;
      return parsed.reduce(
        (sum, item) => sum + (typeof item?.quantity === 'number' ? item.quantity : 0),
        0
      );
    } catch {
      return 0;
    }
  });
  const [adminInitialSection, setAdminInitialSection] = useState<
    'overview' | 'products' | 'orders' | 'profile' | undefined
  >(undefined);
  const [booting, setBooting] = useState(true);
  const lastCustomerRef = useRef<{ customer: CustomerProfile; orders: Order[] } | null>(
    null
  );
  const seedMarkerRef = useRef<string>('');
  const lastShopRef = useRef<{
    token: string;
    shop: Shop;
    products: Product[];
    orders: Order[];
  } | null>(null);

  const [branchTokens, setBranchTokens] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(BRANCH_TOKENS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const rememberBranchToken = useCallback((shopId: string, token: string) => {
    if (!shopId || !token) return;
    setBranchTokens((prev) => {
      if (prev[shopId] === token) return prev;
      const next = { ...prev, [shopId]: token };
      try {
        window.localStorage.setItem(BRANCH_TOKENS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  const loadMarketplace = useCallback(async () => {
    const data = await fetchMarketplace();
    const currentSeedMarker =
      data.shops.find((s) => s.id === 'shop-101')?.createdAt ?? '';
    seedMarkerRef.current = currentSeedMarker;

    // If the server database was freshly wiped/reseeded, invalidate stale wiped tokens
    try {
      const savedShopRaw = localStorage.getItem(SHOP_SESSION_KEY);
      if (savedShopRaw && currentSeedMarker) {
        const parsedShop = JSON.parse(savedShopRaw);
        if (parsedShop?.seedMarker && parsedShop.seedMarker !== currentSeedMarker) {
          localStorage.removeItem(BRANCH_TOKENS_KEY);
          localStorage.setItem(
            SHOP_SESSION_KEY,
            JSON.stringify({
              mode: 'shop',
              shopId: parsedShop.shopId,
              shopCode: parsedShop.shopCode || 'SHOP101',
              seedMarker: currentSeedMarker,
            })
          );
          lastShopRef.current = null;
        }
      }
    } catch {
      // Ignore storage parsing errors
    }

    const savedShops = loadSavedShops();
    const savedProducts = loadSavedProducts();
    const deletedIds = loadDeletedProductIds();

    const mergedShops = mergePersistentShops(data.shops, savedShops);
    const mergedProducts = mergePersistentProducts(
      data.products,
      savedProducts,
      deletedIds
    );

    setShops(mergedShops);
    setProducts(mergedProducts);

    // Rehydrate server if preview container rebuilt with wiped marketplace.json
    const missingShops = savedShops.filter(
      (s) => !data.shops.some((srv) => srv.id === s.id)
    );
    const missingProducts = savedProducts.filter((p) => {
      if (deletedIds.includes(p.id)) return false;
      const srv = data.products.find((item) => item.id === p.id);
      if (!srv) return true;
      return shouldHealProductImage(srv.imageUrl, p.imageUrl);
    });
    if (missingShops.length > 0 || missingProducts.length > 0) {
      await restoreMarketplaceItems({
        shops: missingShops,
        products: missingProducts,
      }).catch(() => {});
    }
  }, []);

  const mergeShopSessionData = useCallback(
    (payload: {
      token: string;
      shop: Shop;
      products: Product[];
      orders: Order[];
    }) => {
      const savedProducts = loadSavedProducts().filter(
        (p) => p.shopId === payload.shop.id
      );
      const deletedIds = loadDeletedProductIds();
      const savedOrders = loadSavedOrders().filter(
        (o) => o.shopId === payload.shop.id
      );
      return {
        token: payload.token,
        shop: payload.shop,
        products: mergePersistentProducts(payload.products, savedProducts, deletedIds),
        orders: mergePersistentOrders(payload.orders, savedOrders),
      };
    },
    []
  );

  const persistSessionMeta = useCallback(
    (next: ActiveSession) => {
      if (next.mode === 'customer') {
        lastCustomerRef.current = { customer: next.customer, orders: next.orders };
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ mode: 'customer', customer: next.customer })
        );
      } else if (next.mode === 'shop') {
        lastShopRef.current = {
          token: next.token,
          shop: next.shop,
          products: next.products,
          orders: next.orders,
        };
        rememberBranchToken(next.shop.id, next.token);
        localStorage.setItem(
          SHOP_SESSION_KEY,
          JSON.stringify({
            mode: 'shop',
            token: next.token,
            shopId: next.shop.id,
            shopCode: next.shop.shopCode,
            seedMarker: seedMarkerRef.current,
          })
        );
      }
    },
    [rememberBranchToken]
  );

  const openDefaultCustomerStorefront = useCallback(async () => {
    if (lastCustomerRef.current) {
      const restored: ActiveSession = {
        mode: 'customer',
        customer: lastCustomerRef.current.customer,
        orders: lastCustomerRef.current.orders,
      };
      persistSessionMeta(restored);
      setSession(restored);
      return;
    }

    const guestSession: ActiveSession = {
      mode: 'customer',
      customer: FALLBACK_GUEST_CUSTOMER,
      orders: loadSavedOrders(),
    };
    setSession(guestSession);
  }, [persistSessionMeta]);

  const navigateSession = useCallback(
    (next: ActiveSession) => {
      setSessionHistory((prev) => [...prev, session]);
      persistSessionMeta(next);
      setSession(next);
      try {
        window.history.pushState({ bazaarMode: next.mode }, '');
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    },
    [persistSessionMeta, session]
  );

  const handleBackSession = useCallback(() => {
    setSessionHistory((prev) => {
      if (prev.length === 0) {
        if (session.mode === 'shop') {
          openDefaultCustomerStorefront().catch(() => {});
        }
        return [];
      }
      const previous = prev[prev.length - 1];
      const nextStack = prev.slice(0, -1);
      if (previous.mode === 'login' && session.mode === 'customer') {
        return nextStack;
      }
      persistSessionMeta(previous);
      setSession(previous);
      loadMarketplace().catch(() => {});
      return nextStack;
    });
  }, [loadMarketplace, openDefaultCustomerStorefront, persistSessionMeta, session.mode]);

  const syncPortalView = useCallback((nextView: 'customer' | 'admin') => {
    setPortalView(nextView);
    if (typeof window !== 'undefined' && nextView === 'customer') {
      setAdminLoginShopCode(null);
      try {
        const params = new URLSearchParams(window.location.search);
        params.delete('portal');
        params.delete('admin');
        params.delete('shop');
        const nextSearch = params.toString();
        const nextUrl =
          window.location.pathname + (nextSearch ? `?${nextSearch}` : '');
        if (window.location.hash || window.location.search) {
          window.history.replaceState(null, '', nextUrl);
        }
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#admin') {
        setPortalView('admin');
        if (session.mode !== 'shop') {
          if (lastShopRef.current) {
            setSession({
              mode: 'shop',
              token: lastShopRef.current.token,
              shop: lastShopRef.current.shop,
              products: lastShopRef.current.products,
              orders: lastShopRef.current.orders,
            });
          } else {
            loginShopAdmin({ shopCode: 'SHOP101', pin: '1234' })
              .then((admin) => {
                const merged = mergeShopSessionData(admin);
                const shopSession: ActiveSession = {
                  mode: 'shop',
                  ...merged,
                };
                persistSessionMeta(shopSession);
                setSession(shopSession);
              })
              .catch(() => setSession({ mode: 'login' }));
          }
        }
      } else {
        setPortalView('customer');
        if (session.mode !== 'customer') {
          openDefaultCustomerStorefront().catch(() => {});
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [mergeShopSessionData, openDefaultCustomerStorefront, persistSessionMeta, session.mode]);

  useEffect(() => {
    const onPopState = () => {
      handleBackSession();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleBackSession]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await loadMarketplace();
        const { isAdminRoute, requestedShopCode, forceDemoAdmin } =
          parseAdminRouteParams(window.location.search, window.location.hash);
        if (!isAdminRoute && window.location.hash) {
          try {
            window.history.replaceState(
              null,
              '',
              window.location.pathname + window.location.search
            );
          } catch {
            // Ignore history restrictions in sandboxed iframes
          }
        }

        const savedCustomerRaw = localStorage.getItem(SESSION_KEY);
        const savedShopRaw = localStorage.getItem(SHOP_SESSION_KEY);

        // Pre-warm saved shop session only when directly opening the admin route
        // and the server database instance still matches the saved token
        let restoredShopSession: ActiveSession | null = null;
        const legacyShopParsed =
          !savedShopRaw && savedCustomerRaw ? JSON.parse(savedCustomerRaw) : null;
        const shopSource = savedShopRaw
          ? JSON.parse(savedShopRaw)
          : legacyShopParsed?.mode === 'shop'
          ? legacyShopParsed
          : null;

        const tokenStillFresh =
          Boolean(shopSource?.token && shopSource?.shopId) &&
          (!shopSource?.seedMarker ||
            !seedMarkerRef.current ||
            shopSource.seedMarker === seedMarkerRef.current);

        if (isAdminRoute && tokenStillFresh) {
          try {
            const dash = await fetchShopDashboard(shopSource.shopId, shopSource.token);
            const mergedDash = mergeShopSessionData({
              token: shopSource.token,
              shop: dash.shop,
              products: dash.products,
              orders: dash.orders,
            });
            lastShopRef.current = mergedDash;
            restoredShopSession = {
              mode: 'shop',
              ...mergedDash,
            };
            if (!savedShopRaw) {
              persistSessionMeta(restoredShopSession);
            }
          } catch {
            // Keep clean fallback when token expires
          }
        }

        if (isAdminRoute) {
          if (requestedShopCode) {
            if (
              active &&
              restoredShopSession?.mode === 'shop' &&
              restoredShopSession.shop.shopCode.toUpperCase() === requestedShopCode
            ) {
              setSession(restoredShopSession);
              return;
            }
            if (active) {
              setAdminLoginShopCode(requestedShopCode);
              setPortalView('admin');
              setSession({ mode: 'login' });
            }
            return;
          }

          if (forceDemoAdmin || !restoredShopSession) {
            const admin = await loginShopAdmin({
              shopCode: 'SHOP101',
              pin: '1234',
            }).catch(() => null);
            if (active && admin) {
              const mergedAdmin = mergeShopSessionData(admin);
              const shopSession: ActiveSession = {
                mode: 'shop',
                ...mergedAdmin,
              };
              persistSessionMeta(shopSession);
              setSession(shopSession);
              return;
            }
          }
          if (active && restoredShopSession) {
            setSession(restoredShopSession);
            return;
          }
          if (active) {
            setPortalView('admin');
            setSession({ mode: 'login' });
          }
          return;
        }

        if (savedCustomerRaw) {
          const parsed = JSON.parse(savedCustomerRaw);
          if (parsed.mode === 'customer' && parsed.customer) {
            const hasMobile = Boolean(String(parsed.customer.mobile ?? '').trim());
            const ordRes = hasMobile
              ? await fetchCustomerOrders(parsed.customer.mobile).catch(() => ({
                  orders: [] as Order[],
                }))
              : { orders: [] as Order[] };
            const mergedCustOrders = mergePersistentOrders(
              ordRes.orders,
              loadSavedOrders()
            );
            if (active) {
              const custSession: ActiveSession = {
                mode: 'customer',
                customer: parsed.customer,
                orders: mergedCustOrders,
              };
              lastCustomerRef.current = {
                customer: parsed.customer,
                orders: mergedCustOrders,
              };
              setSession(custSession);
            }
            return;
          }
        }

        // Open directly into Home/Storefront without forcing login on load
        if (active) {
          await openDefaultCustomerStorefront();
        }
      } catch (err) {
        console.error('Bootstrap error:', err);
        if (active) {
          setSession({
            mode: 'customer',
            customer: FALLBACK_GUEST_CUSTOMER,
            orders: [],
          });
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadMarketplace, openDefaultCustomerStorefront, persistSessionMeta]);

  function handleCustomerLogin(customer: CustomerProfile, orders: Order[]) {
    syncPortalView('customer');
    navigateSession({ mode: 'customer', customer, orders });
  }

  function handleShopAdminLogin(payload: {
    token: string;
    shop: Shop;
    products: Product[];
    orders: Order[];
  }) {
    upsertSavedShop(payload.shop);
    const merged = mergeShopSessionData(payload);
    navigateSession({
      mode: 'shop',
      ...merged,
    });
  }

  const handleSwitchShopSession = useCallback(
    (payload: {
      token: string;
      shop: Shop;
      products: Product[];
      orders: Order[];
    }) => {
      upsertSavedShop(payload.shop);
      const merged = mergeShopSessionData(payload);
      const next: ActiveSession = {
        mode: 'shop',
        ...merged,
      };
      persistSessionMeta(next);
      setSession(next);
      loadMarketplace().catch(() => {});
    },
    [loadMarketplace, mergeShopSessionData, persistSessionMeta]
  );

  function handleSwitchAccount() {
    // Only open account/login view when explicitly requested ("Switch Account")
    // Keep lastCustomerRef intact so user can also step back to Storefront without losing data
    setSessionHistory([]);
    setSession({ mode: 'login' });
    loadMarketplace().catch(() => {});
  }

  const handleGoHome = useCallback(() => {
    // Clicking Home MUST NEVER clear session or redirect to login screen
    setCustomerInitialView('storefront');
    setCustomerInitialCartOpen(false);
    syncPortalView('customer');
    loadMarketplace().catch(() => {});
    if (session.mode === 'customer') {
      return;
    }
    openDefaultCustomerStorefront().catch(() => {});
  }, [loadMarketplace, openDefaultCustomerStorefront, session.mode, syncPortalView]);

  const handleOpenCustomerTab = useCallback(
    (tab: 'storefront' | 'categories' | 'account' | 'cart') => {
      if (tab === 'cart') {
        setCustomerInitialView('storefront');
        setCustomerInitialCartOpen(true);
      } else {
        setCustomerInitialView(tab);
        setCustomerInitialCartOpen(false);
      }
      syncPortalView('customer');
      loadMarketplace().catch(() => {});
      openDefaultCustomerStorefront().catch(() => {});
    },
    [loadMarketplace, openDefaultCustomerStorefront, syncPortalView]
  );

  const handleOpenAdminPanel = useCallback(async () => {
    setAdminInitialSection('products');
    try {
      window.localStorage.setItem('bazaarhub_admin_section_v1', 'products');
    } catch {
      // Ignore storage failures
    }
    syncPortalView('admin');
    try {
      if (lastShopRef.current) {
        try {
          const dash = await fetchShopDashboard(
            lastShopRef.current.shop.id,
            lastShopRef.current.token
          );
          const mergedDash = mergeShopSessionData({
            token: lastShopRef.current.token,
            shop: dash.shop,
            products: dash.products,
            orders: dash.orders,
          });
          navigateSession({
            mode: 'shop',
            ...mergedDash,
          });
          return;
        } catch {
          lastShopRef.current = null;
        }
      }

      let preferredShopCode = 'SHOP101';
      try {
        const savedRaw = localStorage.getItem(SHOP_SESSION_KEY);
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (saved?.shopCode) {
            preferredShopCode = String(saved.shopCode);
          }
          if (
            saved?.token &&
            saved?.shopId &&
            (!saved?.seedMarker ||
              !seedMarkerRef.current ||
              saved.seedMarker === seedMarkerRef.current)
          ) {
            try {
              const dash = await fetchShopDashboard(saved.shopId, saved.token);
              const mergedDash = mergeShopSessionData({
                token: saved.token,
                shop: dash.shop,
                products: dash.products,
                orders: dash.orders,
              });
              navigateSession({
                mode: 'shop',
                ...mergedDash,
              });
              return;
            } catch {
              // Fall through to clean credential login
            }
          }
        }
      } catch {
        // Ignore storage errors
      }

      const admin = await loginShopAdmin({
        shopCode: preferredShopCode,
        pin: '1234',
      }).catch(() =>
        preferredShopCode !== 'SHOP101'
          ? loginShopAdmin({ shopCode: 'SHOP101', pin: '1234' })
          : Promise.reject(new Error('Admin login unavailable'))
      );
      const mergedAdmin = mergeShopSessionData(admin);
      navigateSession({
        mode: 'shop',
        ...mergedAdmin,
      });
    } catch {
      setSession({ mode: 'login' });
    }
  }, [mergeShopSessionData, navigateSession, syncPortalView]);

  const prevSessionMode =
    sessionHistory.length > 0
      ? sessionHistory[sessionHistory.length - 1]?.mode
      : 'customer';

  let content: React.ReactNode;

  if (booting) {
    content = (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center px-6">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-bold text-zinc-900">
            BazaarHub
          </p>
          <p className="text-sm text-zinc-500">Loading shops & products...</p>
        </div>
      </div>
    );
  } else if (session.mode === 'customer') {
    content = (
      <CustomerStorefront
        customer={session.customer}
        shops={shops}
        products={products}
        orders={session.orders}
        initialView={customerInitialView}
        initialCartOpen={customerInitialCartOpen}
        onCartCountChange={setCartCount}
        onCustomerUpdated={(nextCustomer) => {
          lastCustomerRef.current = {
            customer: nextCustomer,
            orders: session.orders,
          };
          localStorage.setItem(
            SESSION_KEY,
            JSON.stringify({ mode: 'customer', customer: nextCustomer })
          );
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, customer: nextCustomer } : prev
          );
        }}
        onOrdersUpdated={(nextOrders) => {
          saveOrdersSnapshot(nextOrders);
          const mergedOrders = mergePersistentOrders(nextOrders, loadSavedOrders());
          lastCustomerRef.current = {
            customer: session.customer,
            orders: mergedOrders,
          };
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, orders: mergedOrders } : prev
          );
        }}
        onRefreshOrders={async () => {
          const hasMobile = Boolean(session.customer.mobile.trim());
          const res = hasMobile
            ? await fetchCustomerOrders(session.customer.mobile)
            : { orders: [] as Order[] };
          saveOrdersSnapshot(res.orders);
          const mergedOrders = mergePersistentOrders(res.orders, loadSavedOrders());
          lastCustomerRef.current = {
            customer: session.customer,
            orders: mergedOrders,
          };
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, orders: mergedOrders } : prev
          );
        }}
        onSwitchAccount={handleSwitchAccount}
        onLogout={() => {
          lastCustomerRef.current = null;
          localStorage.removeItem(SESSION_KEY);
          syncPortalView('customer');
          handleSwitchAccount();
        }}
        onBackToHome={handleGoHome}
        onGoHome={handleGoHome}
      />
    );
  } else if (session.mode === 'shop') {
    content = (
      <ShopAdminPanel
        key={session.shop.id}
        token={session.token}
        shop={session.shop}
        shops={shops}
        savedBranchTokens={branchTokens}
        products={session.products}
        catalogProducts={products}
        orders={session.orders}
        initialSection={adminInitialSection}
        cartCount={cartCount}
        onOpenCustomerTab={handleOpenCustomerTab}
        onSwitchShopSession={handleSwitchShopSession}
        onRefreshMarketplace={loadMarketplace}
        onShopUpdated={(nextShop) => {
          if (lastShopRef.current) {
            lastShopRef.current = { ...lastShopRef.current, shop: nextShop };
          }
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, shop: nextShop } : prev
          );
          loadMarketplace().catch(() => {});
        }}
        onProductsUpdated={(nextProducts) => {
          if (lastShopRef.current) {
            lastShopRef.current = { ...lastShopRef.current, products: nextProducts };
          }
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, products: nextProducts } : prev
          );
          loadMarketplace().catch(() => {});
        }}
        onOrdersUpdated={(nextOrders) => {
          if (lastShopRef.current) {
            lastShopRef.current = { ...lastShopRef.current, orders: nextOrders };
          }
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, orders: nextOrders } : prev
          );
        }}
        onBack={() => {
          syncPortalView('customer');
          handleBackSession();
        }}
        onGoHome={handleGoHome}
        backLabel={
          prevSessionMode === 'customer' ? 'Back to Storefront' : 'Back to Shop Portal'
        }
        onLogout={() => {
          lastShopRef.current = null;
          localStorage.removeItem(SHOP_SESSION_KEY);
          syncPortalView('admin');
          handleSwitchAccount();
        }}
      />
    );
  } else {
    content = (
      <LoginPortal
        shops={shops}
        portalView={portalView}
        initialShopCode={adminLoginShopCode}
        onPortalViewChange={syncPortalView}
        onCustomerLogin={handleCustomerLogin}
        onShopAdminLogin={handleShopAdminLogin}
        onQuickOpenAdmin={() => {
          handleOpenAdminPanel().catch(() => {});
        }}
        onShopsUpdated={loadMarketplace}
        onBackToStorefront={handleGoHome}
      />
    );
  }

  return <>{content}</>;
}
