import { useCallback, useEffect, useState } from 'react';
import type { CustomerProfile, Order, Product, Shop } from './types/commerce';
import {
  fetchCustomerOrders,
  fetchMarketplace,
  fetchShopDashboard,
  loginCustomerFatafat,
} from './services/api';
import { LoginPortal } from './components/LoginPortal';
import { CustomerStorefront } from './components/CustomerStorefront';
import { ShopAdminPanel } from './components/ShopAdminPanel';
import { MascotRunnerProvider } from './components/MascotRunnerProvider';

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

export default function App() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [session, setSession] = useState<ActiveSession>({ mode: 'login' });
  const [booting, setBooting] = useState(true);

  const loadMarketplace = useCallback(async () => {
    const data = await fetchMarketplace();
    setShops(data.shops);
    setProducts(data.products);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await loadMarketplace();
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          const demo = await loginCustomerFatafat({
            name: 'Rahul Sharma',
            mobile: '9123456789',
          });
          if (active) {
            setSession({
              mode: 'customer',
              customer: demo.customer,
              orders: demo.orders,
            });
          }
          return;
        }

        const saved = localStorage.getItem(SESSION_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.mode === 'customer' && parsed.customer) {
            const ordRes = await fetchCustomerOrders(parsed.customer.mobile);
            if (active) {
              setSession({
                mode: 'customer',
                customer: parsed.customer,
                orders: ordRes.orders,
              });
            }
          } else if (parsed.mode === 'shop' && parsed.token && parsed.shopId) {
            try {
              const dash = await fetchShopDashboard(parsed.shopId, parsed.token);
              if (active) {
                setSession({
                  mode: 'shop',
                  token: parsed.token,
                  shop: dash.shop,
                  products: dash.products,
                  orders: dash.orders,
                });
              }
            } catch {
              localStorage.removeItem(SESSION_KEY);
            }
          }
        }
      } catch (err) {
        console.error('Bootstrap error:', err);
      } finally {
        if (active) setBooting(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadMarketplace]);

  function handleCustomerLogin(customer: CustomerProfile, orders: Order[]) {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ mode: 'customer', customer })
    );
    setSession({ mode: 'customer', customer, orders });
  }

  function handleShopAdminLogin(payload: {
    token: string;
    shop: Shop;
    products: Product[];
    orders: Order[];
  }) {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        mode: 'shop',
        token: payload.token,
        shopId: payload.shop.id,
      })
    );
    setSession({
      mode: 'shop',
      token: payload.token,
      shop: payload.shop,
      products: payload.products,
      orders: payload.orders,
    });
  }

  function handleSwitchAccount() {
    localStorage.removeItem(SESSION_KEY);
    setSession({ mode: 'login' });
    loadMarketplace().catch(() => {});
  }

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
        onCustomerUpdated={(nextCustomer) => {
          localStorage.setItem(
            SESSION_KEY,
            JSON.stringify({ mode: 'customer', customer: nextCustomer })
          );
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, customer: nextCustomer } : prev
          );
        }}
        onOrdersUpdated={(nextOrders) =>
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, orders: nextOrders } : prev
          )
        }
        onRefreshOrders={async () => {
          const res = await fetchCustomerOrders(session.customer.mobile);
          setSession((prev) =>
            prev.mode === 'customer' ? { ...prev, orders: res.orders } : prev
          );
        }}
        onSwitchAccount={handleSwitchAccount}
      />
    );
  } else if (session.mode === 'shop') {
    content = (
      <ShopAdminPanel
        token={session.token}
        shop={session.shop}
        products={session.products}
        orders={session.orders}
        onShopUpdated={(nextShop) => {
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, shop: nextShop } : prev
          );
          loadMarketplace().catch(() => {});
        }}
        onProductsUpdated={(nextProducts) => {
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, products: nextProducts } : prev
          );
          loadMarketplace().catch(() => {});
        }}
        onOrdersUpdated={(nextOrders) =>
          setSession((prev) =>
            prev.mode === 'shop' ? { ...prev, orders: nextOrders } : prev
          )
        }
        onLogout={handleSwitchAccount}
      />
    );
  } else {
    content = (
      <LoginPortal
        shops={shops}
        onCustomerLogin={handleCustomerLogin}
        onShopAdminLogin={handleShopAdminLogin}
        onShopsUpdated={loadMarketplace}
      />
    );
  }

  return <MascotRunnerProvider>{content}</MascotRunnerProvider>;
}
