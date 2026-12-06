import { useState } from 'react';
import { ArrowRight, Store, User, PlusCircle } from 'lucide-react';
import type { CustomerProfile, Order, Product, Shop } from '../types/commerce';
import {
  loginCustomerFatafat,
  loginShopAdmin,
  registerNewShop,
} from '../services/api';
import { WelcomeHeroMascot } from './WelcomeMascot';

interface LoginPortalProps {
  shops: Shop[];
  onCustomerLogin: (customer: CustomerProfile, orders: Order[]) => void;
  onShopAdminLogin: (payload: {
    token: string;
    shop: Shop;
    products: Product[];
    orders: Order[];
  }) => void;
  onShopsUpdated: () => Promise<void>;
}

type PortalTab = 'customer' | 'shop_login' | 'shop_register';

export function LoginPortal({
  shops,
  onCustomerLogin,
  onShopAdminLogin,
  onShopsUpdated,
}: LoginPortalProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('customer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Customer Fatafat Login state
  const [custName, setCustName] = useState('');
  const [custMobile, setCustMobile] = useState('');

  // Separate Shop Admin Login state
  const [shopCode, setShopCode] = useState('SHOP101');
  const [shopPin, setShopPin] = useState('1234');

  // New Shop Registration state
  const [newShopName, setNewShopName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newShopMobile, setNewShopMobile] = useState('');
  const [newShopAddress, setNewShopAddress] = useState('');
  const [newShopCity, setNewShopCity] = useState('');
  const [newShopCategory, setNewShopCategory] = useState('Electronics & Home');
  const [newShopTagline, setNewShopTagline] = useState('');
  const [newShopPin, setNewShopPin] = useState('');

  async function handleCustomerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await loginCustomerFatafat({
        name: custName,
        mobile: custMobile,
      });
      onCustomerLogin(res.customer, res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemoCustomer() {
    setError(null);
    setLoading(true);
    try {
      const res = await loginCustomerFatafat({
        name: 'Rahul Sharma',
        mobile: '9123456789',
      });
      onCustomerLogin(res.customer, res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleShopLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await loginShopAdmin({ shopCode, pin: shopPin });
      onShopAdminLogin(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shop login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickShopPick(code: string, pin: string) {
    setShopCode(code);
    setShopPin(pin);
    setError(null);
    setLoading(true);
    try {
      const res = await loginShopAdmin({ shopCode: code, pin });
      onShopAdminLogin(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shop login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterShopSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await registerNewShop({
        name: newShopName,
        ownerName: newOwnerName,
        mobile: newShopMobile,
        address: newShopAddress,
        city: newShopCity,
        category: newShopCategory,
        tagline: newShopTagline,
        pin: newShopPin,
      });
      await onShopsUpdated();
      onShopAdminLogin(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      <header className="border-b border-[#E6DFD3] bg-white/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0">
            BazaarHub
          </span>
          <nav aria-label="Portal sections" className="hidden sm:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={() => {
                setActiveTab('customer');
                setError(null);
              }}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-900 transition-colors ${
                activeTab === 'customer' ? 'text-zinc-900 font-semibold' : ''
              }`}
            >
              Customer Login
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('shop_login');
                setError(null);
              }}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-900 transition-colors ${
                activeTab === 'shop_login' ? 'text-zinc-900 font-semibold' : ''
              }`}
            >
              Shop Admin
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('shop_register');
                setError(null);
              }}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-900 transition-colors ${
                activeTab === 'shop_register' ? 'text-zinc-900 font-semibold' : ''
              }`}
            >
              Register Shop
            </button>
          </nav>
          <button
            type="button"
            onClick={handleQuickDemoCustomer}
            disabled={loading}
            className="rounded-lg bg-[#18181B] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            Instant Customer Demo
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10">
        <div className="grid w-full grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left Hero + Mascot Welcome */}
          <div className="lg:col-span-6 space-y-8">
            <div className="space-y-4">
              <p className="text-xs font-semibold tracking-wide text-[#C2410C]">
                LOCAL SHOPS · DIRECT DELIVERY
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-zinc-900 text-balance leading-[1.1]">
                Every local shop, one fast storefront.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-zinc-600">
                Customers sign in within seconds using their name and mobile number, then add or edit their delivery address when ordering. Each shop owner gets a separate, private admin panel with AI image auto-fill and full delivery control.
              </p>
            </div>

            <WelcomeHeroMascot
              greetingTitle="Welcome! Swagat Hai!"
              greetingSubtitle="Namaste! Choose Customer Login for fast shopping, or Shop Admin to manage your store products and live parcel delivery."
            />

            <div className="grid grid-cols-3 gap-4 border-t border-[#E6DFD3] pt-6">
              <div>
                <p className="font-mono text-2xl font-semibold text-zinc-900 tabular-nums">
                  {shops.length}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">Active Shops</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-zinc-900 tabular-nums">
                  1-Click
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">AI Image Auto-Fill</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-zinc-900 tabular-nums">
                  5-Stage
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">Live Parcel Tracking</p>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#E6DFD3] bg-white p-6 sm:p-8 shadow-sm">
              {/* Role Tabs */}
              <div
                role="tablist"
                aria-label="Login portal options"
                className="grid grid-cols-3 gap-1 rounded-xl bg-[#F3EFE8] p-1 mb-6"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'customer'}
                  onClick={() => {
                    setActiveTab('customer');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === 'customer'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  Customer Login
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'shop_login'}
                  onClick={() => {
                    setActiveTab('shop_login');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === 'shop_login'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Store className="h-3.5 w-3.5 shrink-0" />
                  Shop Admin
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'shop_register'}
                  onClick={() => {
                    setActiveTab('shop_register');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === 'shop_register'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                  New Shop
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              {/* Tab 1: Customer Fatafat Login */}
              {activeTab === 'customer' && (
                <form onSubmit={handleCustomerSubmit} className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-zinc-900">
                      Fast Customer Login
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Enter your name and mobile number to start shopping right away. You can add or edit your delivery address while ordering.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="cust-name"
                      className="block text-xs font-semibold text-zinc-700 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="cust-name"
                      type="text"
                      required
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="e.g., Rahul Sharma"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cust-mobile"
                      className="block text-xs font-semibold text-zinc-700 mb-1.5"
                    >
                      Mobile Number (10 digits)
                    </label>
                    <input
                      id="cust-mobile"
                      type="tel"
                      required
                      value={custMobile}
                      onChange={(e) => setCustMobile(e.target.value)}
                      placeholder="e.g., 9123456789"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Signing in...' : 'Start Shopping Now'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="border-t border-[#EAE5DC] pt-4">
                    <p className="text-xs text-zinc-500 mb-2">
                      Want to preview existing live deliveries immediately?
                    </p>
                    <button
                      type="button"
                      onClick={handleQuickDemoCustomer}
                      disabled={loading}
                      className="w-full rounded-xl border border-[#DED7CB] bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-[#FAF8F5] transition-colors"
                    >
                      Quick Demo Login (Rahul Sharma · 9123456789)
                    </button>
                  </div>
                </form>
              )}

              {/* Tab 2: Separate Shop Admin Login */}
              {activeTab === 'shop_login' && (
                <form onSubmit={handleShopLoginSubmit} className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-zinc-900">
                      Shop Admin Portal Login
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Each shop has its own private login to manage products, AI photo uploads, and customer delivery tracking.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="shop-code"
                      className="block text-xs font-semibold text-zinc-700 mb-1.5"
                    >
                      Shop Login Code
                    </label>
                    <input
                      id="shop-code"
                      type="text"
                      required
                      value={shopCode}
                      onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                      placeholder="e.g., SHOP101"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="shop-pin"
                      className="block text-xs font-semibold text-zinc-700 mb-1.5"
                    >
                      Shop Secret PIN
                    </label>
                    <input
                      id="shop-pin"
                      type="password"
                      required
                      value={shopPin}
                      onChange={(e) => setShopPin(e.target.value)}
                      placeholder="Enter shop PIN"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#18181B] px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Verifying Shop...' : 'Open Shop Admin Panel'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="border-t border-[#EAE5DC] pt-4 space-y-2">
                    <p className="text-xs font-medium text-zinc-500">
                      Quick-switch between separate demo shops:
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickShopPick('SHOP101', '1234')}
                        disabled={loading}
                        className="flex items-center justify-between rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-left text-xs hover:bg-white transition-colors"
                      >
                        <span className="font-semibold text-zinc-900">
                          Aarav Electronics & Living
                        </span>
                        <span className="font-mono text-zinc-500">
                          SHOP101 · PIN 1234
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickShopPick('SHOP202', '2222')}
                        disabled={loading}
                        className="flex items-center justify-between rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-left text-xs hover:bg-white transition-colors"
                      >
                        <span className="font-semibold text-zinc-900">
                          FreshBasket Artisanal Pantry
                        </span>
                        <span className="font-mono text-zinc-500">
                          SHOP202 · PIN 2222
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickShopPick('SHOP303', '3333')}
                        disabled={loading}
                        className="flex items-center justify-between rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-left text-xs hover:bg-white transition-colors"
                      >
                        <span className="font-semibold text-zinc-900">
                          Vastra Handloom Studio
                        </span>
                        <span className="font-mono text-zinc-500">
                          SHOP303 · PIN 3333
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Tab 3: Register New Shop */}
              {activeTab === 'shop_register' && (
                <form onSubmit={handleRegisterShopSubmit} className="space-y-3.5">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-zinc-900">
                      Register a New Shop
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Create an independent shop account with its own Shop Code and private Admin Panel.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-shop-name"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Shop Name
                      </label>
                      <input
                        id="reg-shop-name"
                        type="text"
                        required
                        value={newShopName}
                        onChange={(e) => setNewShopName(e.target.value)}
                        placeholder="e.g., Sharma Footwear"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-owner-name"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Owner Name
                      </label>
                      <input
                        id="reg-owner-name"
                        type="text"
                        required
                        value={newOwnerName}
                        onChange={(e) => setNewOwnerName(e.target.value)}
                        placeholder="e.g., Vikram Sharma"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-mobile"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Shop Mobile Number
                      </label>
                      <input
                        id="reg-mobile"
                        type="tel"
                        required
                        value={newShopMobile}
                        onChange={(e) => setNewShopMobile(e.target.value)}
                        placeholder="9876500001"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-city"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        City
                      </label>
                      <input
                        id="reg-city"
                        type="text"
                        required
                        value={newShopCity}
                        onChange={(e) => setNewShopCity(e.target.value)}
                        placeholder="e.g., Delhi"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-address"
                      className="block text-xs font-semibold text-zinc-700 mb-1"
                    >
                      Shop Address
                    </label>
                    <input
                      id="reg-address"
                      type="text"
                      required
                      value={newShopAddress}
                      onChange={(e) => setNewShopAddress(e.target.value)}
                      placeholder="Shop No., Market / Road Name"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-category"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Shop Category
                      </label>
                      <select
                        id="reg-category"
                        value={newShopCategory}
                        onChange={(e) => setNewShopCategory(e.target.value)}
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      >
                        <option value="Electronics & Home">Electronics & Home</option>
                        <option value="Fashion">Fashion</option>
                        <option value="Grocery & Pantry">Grocery & Pantry</option>
                        <option value="Beauty & Wellness">Beauty & Wellness</option>
                        <option value="General Retail">General Retail</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="reg-pin"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Create Login PIN (min 4 chars)
                      </label>
                      <input
                        id="reg-pin"
                        type="password"
                        required
                        minLength={4}
                        value={newShopPin}
                        onChange={(e) => setNewShopPin(e.target.value)}
                        placeholder="e.g., 4567"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-tagline"
                      className="block text-xs font-semibold text-zinc-700 mb-1"
                    >
                      Shop Tagline (Optional)
                    </label>
                    <input
                      id="reg-tagline"
                      type="text"
                      value={newShopTagline}
                      onChange={(e) => setNewShopTagline(e.target.value)}
                      placeholder="Trusted quality since 2015"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Creating Shop Portal...' : 'Create Shop & Open Admin Panel'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
