import { useMemo, useState } from 'react';
import {
  Camera,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  PackagePlus,
  Pencil,
  Phone,
  Settings,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import type {
  DeliveryStage,
  Order,
  Product,
  Shop,
} from '../types/commerce';
import {
  DELIVERY_STAGES,
  canEditOrderAddress,
  computeShopStats,
  formatINR,
  getStageMeta,
  validateDeliveryAddress,
} from '../utils/commerce';
import {
  analyzeProductImageWithAI,
  createShopProduct,
  deleteShopProduct,
  updateAdminOrderDeliveryAddress,
  updateOrderDeliveryTracking,
  updateShopProfile,
} from '../services/api';
import { FloatingMascotBuddy } from './WelcomeMascot';
import { CallRunnerButton, MascotHomePedestal } from './MascotRunnerProvider';

interface ShopAdminPanelProps {
  token: string;
  shop: Shop;
  products: Product[];
  orders: Order[];
  onShopUpdated: (shop: Shop) => void;
  onProductsUpdated: (products: Product[]) => void;
  onOrdersUpdated: (orders: Order[]) => void;
  onLogout: () => void;
}

type AdminSection = 'overview' | 'products' | 'orders' | 'profile';

const SAMPLE_AI_IMAGES = [
  {
    label: 'Wireless Headphones Photo',
    url: '/src/assets/images/product_wireless_headphones_1796584208856.jpg',
  },
  {
    label: 'Brass Desk Lamp Photo',
    url: '/src/assets/images/product_brass_desk_lamp_1796584210824.jpg',
  },
];

export function ShopAdminPanel({
  token,
  shop,
  products,
  orders,
  onShopUpdated,
  onProductsUpdated,
  onOrdersUpdated,
  onLogout,
}: ShopAdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const stats = useMemo(
    () => computeShopStats(products, orders, shop.id),
    [products, orders, shop.id]
  );

  // Add Product + AI Auto-Fill state
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiFilledNotice, setAiFilledNotice] = useState<string | null>(null);

  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('Electronics');
  const [prodPrice, setProdPrice] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodStock, setProdStock] = useState('15');
  const [prodDescription, setProdDescription] = useState('');
  const [prodSpecs, setProdSpecs] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [productMsg, setProductMsg] = useState<string | null>(null);

  // Delivery tracking editor state per order
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<
      string,
      {
        stage: DeliveryStage;
        location: string;
        courierName: string;
        courierMobile: string;
        note: string;
      }
    >
  >({});
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [editingAddrOrderId, setEditingAddrOrderId] = useState<string | null>(null);
  const [adminAddrDraft, setAdminAddrDraft] = useState('');
  const [savingAddrOrderId, setSavingAddrOrderId] = useState<string | null>(null);
  const [adminAddrError, setAdminAddrError] = useState<string | null>(null);

  // Shop Profile editor state
  const [profName, setProfName] = useState(shop.name);
  const [profOwner, setProfOwner] = useState(shop.ownerName);
  const [profMobile, setProfMobile] = useState(shop.mobile);
  const [profAddress, setProfAddress] = useState(shop.address);
  const [profCity, setProfCity] = useState(shop.city);
  const [profCategory, setProfCategory] = useState(shop.category);
  const [profTagline, setProfTagline] = useState(shop.tagline);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  function getOrderDraft(order: Order) {
    return (
      trackingDrafts[order.id] ?? {
        stage: order.currentStage,
        location: order.currentLocation,
        courierName: order.courierName,
        courierMobile: order.courierMobile === '-' ? '' : order.courierMobile,
        note: '',
      }
    );
  }

  function updateOrderDraft(
    order: Order,
    patch: Partial<{
      stage: DeliveryStage;
      location: string;
      courierName: string;
      courierMobile: string;
      note: string;
    }>
  ) {
    const base = getOrderDraft(order);
    setTrackingDrafts((prev) => ({
      ...prev,
      [order.id]: { ...base, ...patch },
    }));
  }

  async function runAIExtraction(base64: string, mimeType: string) {
    setAnalyzingImage(true);
    setAiError(null);
    setAiFilledNotice(null);
    try {
      const res = await analyzeProductImageWithAI(token, {
        imageBase64: base64,
        mimeType,
      });
      setUploadedImageUrl(res.imageUrl);
      setPreviewUrl(res.imageUrl);
      setProdName(res.extracted.name);
      setProdCategory(res.extracted.category);
      setProdPrice(String(res.extracted.price));
      setProdBrand(res.extracted.brandOrMaterial);
      setProdStock(String(res.extracted.stock));
      setProdDescription(res.extracted.description);
      setProdSpecs(res.extracted.specs.join(', '));
      setAiFilledNotice(
        'AI automatically extracted all product details from your uploaded image. Review and save!'
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'AI extraction failed. You can still enter product details manually.'
      );
    } finally {
      setAnalyzingImage(false);
    }
  }

  async function compressToJpegBase64(dataUrl: string): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      const compressed = await compressToJpegBase64(rawDataUrl);
      setPreviewUrl(compressed);
      setUploadedImageUrl('');
      await runAIExtraction(compressed, 'image/jpeg');
    };
    reader.readAsDataURL(file);
  }

  async function handleSampleImageForAI(sampleUrl: string) {
    setPreviewUrl(sampleUrl);
    setAiError(null);
    setAnalyzingImage(true);
    try {
      const response = await fetch(sampleUrl);
      const blob = await response.blob();
      const rawBase64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(blob);
      });
      const compressed = await compressToJpegBase64(rawBase64);
      await runAIExtraction(compressed, 'image/jpeg');
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to load sample image.'
      );
      setAnalyzingImage(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    setProductMsg(null);
    setAiError(null);
    try {
      const finalUrl = uploadedImageUrl || previewUrl;
      const isDataUrl = finalUrl.startsWith('data:');
      const res = await createShopProduct(shop.id, token, {
        name: prodName,
        category: prodCategory,
        price: Number(prodPrice),
        description: prodDescription,
        brandOrMaterial: prodBrand,
        specs: prodSpecs
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        stock: Number(prodStock) || 10,
        imageUrl: isDataUrl ? undefined : finalUrl,
        imageBase64: isDataUrl ? finalUrl : undefined,
        mimeType: isDataUrl ? 'image/jpeg' : undefined,
      });
      onProductsUpdated([res.product, ...products]);
      setProdName('');
      setProdPrice('');
      setProdBrand('');
      setProdDescription('');
      setProdSpecs('');
      setPreviewUrl('');
      setUploadedImageUrl('');
      setAiFilledNotice(null);
      setProductMsg(`"${res.product.name}" added to ${shop.name}!`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    try {
      await deleteShopProduct(shop.id, token, productId);
      onProductsUpdated(products.filter((p) => p.id !== productId));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to delete product.');
    }
  }

  async function handleUpdateOrderTracking(order: Order, e: React.FormEvent) {
    e.preventDefault();
    const draft = getOrderDraft(order);
    setSavingOrderId(order.id);
    setOrderNotice(null);
    try {
      const res = await updateOrderDeliveryTracking(shop.id, token, order.id, {
        stage: draft.stage,
        location: draft.location,
        courierName: draft.courierName,
        courierMobile: draft.courierMobile || '-',
        note:
          draft.note.trim() ||
          `Updated to ${getStageMeta(draft.stage).label} at ${draft.location}`,
      });
      onOrdersUpdated(orders.map((o) => (o.id === order.id ? res.order : o)));
      setOrderNotice(
        `${order.id} updated to "${getStageMeta(res.order.currentStage).label}" (${res.order.currentLocation}). Customer can see this immediately.`
      );
    } catch (err) {
      setOrderNotice(
        err instanceof Error ? err.message : 'Failed to update tracking.'
      );
    } finally {
      setSavingOrderId(null);
    }
  }

  async function handleAdminSaveOrderAddress(order: Order, e: React.FormEvent) {
    e.preventDefault();
    setAdminAddrError(null);
    const check = validateDeliveryAddress(adminAddrDraft);
    if (!check.valid) {
      setAdminAddrError(check.error || 'Enter complete delivery address.');
      return;
    }
    setSavingAddrOrderId(order.id);
    try {
      const res = await updateAdminOrderDeliveryAddress(
        shop.id,
        token,
        order.id,
        check.trimmed!
      );
      onOrdersUpdated(orders.map((o) => (o.id === order.id ? res.order : o)));
      setEditingAddrOrderId(null);
      setOrderNotice(
        `Delivery address for ${order.id} updated to "${res.order.customerAddress}".`
      );
    } catch (err) {
      setAdminAddrError(
        err instanceof Error ? err.message : 'Unable to update order address.'
      );
    } finally {
      setSavingAddrOrderId(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      const res = await updateShopProfile(shop.id, token, {
        name: profName,
        ownerName: profOwner,
        mobile: profMobile,
        address: profAddress,
        city: profCity,
        category: profCategory,
        tagline: profTagline,
      });
      onShopUpdated(res.shop);
      setProfileNotice('Shop contact and address details updated.');
    } catch (err) {
      setProfileNotice(
        err instanceof Error ? err.message : 'Failed to update profile.'
      );
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-zinc-900 flex flex-col lg:flex-row">
      {/* Shop Sidebar */}
      <aside className="w-full border-b border-[#E6DFD3] bg-white lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r flex flex-col justify-between">
        <div>
          <div className="border-b border-[#EAE5DC] px-5 py-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-lg font-bold text-zinc-900">
                BazaarHub
              </span>
              <span className="font-mono text-xs font-semibold text-[#C2410C]">
                {shop.shopCode}
              </span>
            </div>
            <h1 className="mt-2 font-display text-base font-bold text-zinc-900">
              {shop.name}
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Owner: {shop.ownerName} · {shop.city}
            </p>
          </div>

          <nav
            aria-label="Shop admin navigation"
            className="flex lg:flex-col gap-1 overflow-x-auto p-3"
          >
            <button
              type="button"
              onClick={() => setSection('overview')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === 'overview'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              Overview
            </button>
            <button
              type="button"
              onClick={() => setSection('products')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === 'products'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <PackagePlus className="h-4 w-4 shrink-0" />
              Products & AI Upload ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('orders')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === 'orders'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <Truck className="h-4 w-4 shrink-0" />
              Orders & Delivery ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('profile')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === 'profile'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              Shop Profile
            </button>
          </nav>
        </div>

        <div className="hidden lg:block border-t border-[#EAE5DC] p-4 space-y-3">
          <div className="text-xs text-zinc-500 space-y-1">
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
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#DED7CB] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-[#FAF8F5] transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch Shop / Logout
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-[#E6DFD3] bg-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6DFD3] bg-[#FAF8F5] text-[#C2410C]">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#C2410C]">
                Welcome, {shop.ownerName}! · Private Shop Workspace
              </p>
              <p className="truncate text-sm font-semibold text-zinc-900">
                {shop.name} ({shop.shopCode})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <CallRunnerButton
              label="Call 3D Runner Here"
              className="hidden sm:inline-flex"
            />
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden rounded-lg border border-[#DED7CB] px-3 py-1.5 text-xs font-semibold text-zinc-800 whitespace-nowrap"
            >
              Switch / Logout
            </button>
          </div>
        </header>

        <main className="flex-1 px-6 pt-6 pb-20 max-w-5xl w-full space-y-6">
          {/* Section 1: Overview */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#E6DFD3] bg-white p-5">
                <div className="flex items-center gap-4">
                  <MascotHomePedestal className="h-24 w-28 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-[#C2410C]">
                      3D Shop Assistant Active
                    </p>
                    <h2 className="font-display text-lg font-bold text-zinc-900">
                      {shop.name} Control Center
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      Click any product upload, tracking stage, or tab and your 3D shopper sprints there automatically.
                    </p>
                  </div>
                </div>
                <CallRunnerButton label="Call 3D Runner Here" className="self-start sm:self-center" />
              </div>

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-5">
                  <p className="text-xs text-zinc-500">Products Listed</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-zinc-900 tabular-nums">
                    {stats.productCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-5">
                  <p className="text-xs text-zinc-500">Shop Orders</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-zinc-900 tabular-nums">
                    {stats.orderCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-5">
                  <p className="text-xs text-zinc-500">Active Deliveries</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[#C2410C] tabular-nums">
                    {stats.activeDeliveries}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-5">
                  <p className="text-xs text-zinc-500">Shop Revenue</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-zinc-900 tabular-nums">
                    {formatINR(stats.revenue)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-3">
                  <h2 className="font-display text-lg font-bold text-zinc-900">
                    Upload Image & Auto-Fill Details
                  </h2>
                  <p className="text-sm text-zinc-600">
                    Upload any product photo and AI automatically fills the product name, category, price, description, and key specifications.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('products')}
                    className="rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#9A3412] transition-colors"
                  >
                    Add Product with AI Photo Scan
                  </button>
                </div>

                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-3">
                  <h2 className="font-display text-lg font-bold text-zinc-900">
                    Control Customer Deliveries
                  </h2>
                  <p className="text-sm text-zinc-600">
                    Update delivery stages, current hub location, and delivery partner phone number so customers see exactly where their order has reached.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('orders')}
                    className="rounded-xl bg-[#18181B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                  >
                    Manage Orders & Delivery ({orders.length})
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Products & AI Image Upload */}
          {section === 'products' && (
            <div className="space-y-8">
              <section className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-zinc-900">
                    Upload Product Photo — Automatic AI Details
                  </h2>
                  <p className="mt-1 text-sm text-zinc-500">
                    Upload an image and all product fields auto-fill immediately using Gemini Vision. You can edit any field before publishing to {shop.name}.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Image Upload Column */}
                  <div className="lg:col-span-5 space-y-3">
                    <label
                      htmlFor="product-image-upload"
                      className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-[#D6CFC2] bg-[#FAF8F5] p-4 text-center hover:border-[#C2410C] transition-colors"
                    >
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt="Uploaded product preview"
                          referrerPolicy="no-referrer"
                          className="h-full w-full rounded-xl object-cover"
                        />
                      ) : (
                        <>
                          <Camera className="h-8 w-8 text-[#C2410C]" />
                          <span className="mt-2 text-sm font-semibold text-zinc-900">
                            Click to Upload Product Image
                          </span>
                          <span className="mt-1 text-xs text-zinc-500">
                            Auto-fills Name, Category, Price & Description
                          </span>
                        </>
                      )}
                      <input
                        id="product-image-upload"
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>

                    {analyzingImage && (
                      <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Analyzing uploaded photo & auto-filling all product details...
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-zinc-500">
                        Quick test with sample product photo:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {SAMPLE_AI_IMAGES.map((sample) => (
                          <button
                            key={sample.label}
                            type="button"
                            disabled={analyzingImage}
                            onClick={() => handleSampleImageForAI(sample.url)}
                            className="rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-white transition-colors disabled:opacity-50"
                          >
                            {sample.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Auto-Filled Form Column */}
                  <form
                    onSubmit={handleSaveProduct}
                    className="lg:col-span-7 space-y-3.5"
                  >
                    {aiFilledNotice && (
                      <div
                        role="status"
                        className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
                      >
                        {aiFilledNotice}
                      </div>
                    )}

                    {aiError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                      >
                        {aiError}
                      </div>
                    )}

                    {productMsg && (
                      <div
                        role="status"
                        className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
                      >
                        {productMsg}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="prod-name"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Product Name
                        </label>
                        <input
                          id="prod-name"
                          type="text"
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="Auto-filled from image"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prod-category"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Category
                        </label>
                        <select
                          id="prod-category"
                          value={prodCategory}
                          onChange={(e) => setProdCategory(e.target.value)}
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        >
                          <option value="Electronics">Electronics</option>
                          <option value="Fashion">Fashion</option>
                          <option value="Grocery">Grocery</option>
                          <option value="Home & Living">Home & Living</option>
                          <option value="Beauty">Beauty</option>
                          <option value="Accessories">Accessories</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="prod-price"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Price (₹)
                        </label>
                        <input
                          id="prod-price"
                          type="number"
                          min={1}
                          required
                          value={prodPrice}
                          onChange={(e) => setProdPrice(e.target.value)}
                          placeholder="1999"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prod-stock"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Stock Qty
                        </label>
                        <input
                          id="prod-stock"
                          type="number"
                          min={0}
                          required
                          value={prodStock}
                          onChange={(e) => setProdStock(e.target.value)}
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prod-brand"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Brand / Material
                        </label>
                        <input
                          id="prod-brand"
                          type="text"
                          value={prodBrand}
                          onChange={(e) => setProdBrand(e.target.value)}
                          placeholder="Auto-detected"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="prod-desc"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Product Description
                      </label>
                      <textarea
                        id="prod-desc"
                        rows={2}
                        required
                        value={prodDescription}
                        onChange={(e) => setProdDescription(e.target.value)}
                        placeholder="Auto-generated customer description"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="prod-specs"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Key Highlights (comma-separated)
                      </label>
                      <input
                        id="prod-specs"
                        type="text"
                        value={prodSpecs}
                        onChange={(e) => setProdSpecs(e.target.value)}
                        placeholder="e.g., Wireless, 40h battery, USB-C"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingProduct || analyzingImage}
                      className="w-full rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                    >
                      {savingProduct
                        ? 'Publishing Product...'
                        : `Publish Product to ${shop.name}`}
                    </button>
                  </form>
                </div>
              </section>

              {/* Shop's Own Product Catalog */}
              <section className="rounded-2xl border border-[#E6DFD3] bg-white p-6">
                <h2 className="font-display text-lg font-bold text-zinc-900 mb-4">
                  Your Shop Inventory ({products.length})
                </h2>

                {products.length === 0 ? (
                  <p className="py-8 text-center text-sm text-zinc-500">
                    No products listed in {shop.name} yet. Upload a product image above to add your first item.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EAE5DC]">
                    {products.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 shrink-0 rounded-xl object-cover bg-[#FAF8F5]"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-zinc-900">
                              {p.name}
                            </p>
                            <p className="text-xs text-zinc-500">
                              {p.category} · Stock{' '}
                              <span className="font-mono">{p.stock}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4">
                          <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums">
                            {formatINR(p.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            aria-label={`Delete ${p.name}`}
                            className="rounded-lg border border-[#EAE5DC] p-2 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Section 3: Orders & Full Delivery Control */}
          {section === 'orders' && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-900">
                  Orders & Live Delivery Control
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  View customer name, mobile number, and address, and update exactly where delivery has reached.
                </p>
              </div>

              {orderNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
                >
                  {orderNotice}
                </div>
              )}

              {orders.length === 0 ? (
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-12 text-center">
                  <Store className="mx-auto h-9 w-9 text-zinc-300" />
                  <p className="mt-3 font-display text-base font-semibold text-zinc-900">
                    No customer orders yet for {shop.name}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    When a customer orders from your shop, it will appear here with full delivery controls.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {orders.map((order) => {
                    const draft = getOrderDraft(order);
                    const stageMeta = getStageMeta(order.currentStage);
                    return (
                      <article
                        key={order.id}
                        className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-5"
                      >
                        <div className="flex flex-col gap-3 border-b border-[#EAE5DC] pb-4 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-zinc-500">
                              <span className="font-mono font-bold text-zinc-900">
                                {order.id}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{order.paymentMethod}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#C2410C]">
                                {stageMeta.label}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-semibold text-zinc-900">
                              Customer: {order.customerName} ·{' '}
                              <span className="font-mono">
                                {order.customerMobile}
                              </span>
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                              <span>
                                Delivery Address:{' '}
                                <span className="font-medium text-zinc-900">
                                  {order.customerAddress}
                                </span>
                              </span>
                              {canEditOrderAddress(order.currentStage) ? (
                                editingAddrOrderId !== order.id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAddrOrderId(order.id);
                                      setAdminAddrDraft(order.customerAddress);
                                      setAdminAddrError(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-semibold text-zinc-800 hover:bg-[#F3EFE8]"
                                  >
                                    <Pencil className="h-3 w-3 text-[#C2410C]" />
                                    Edit Address
                                  </button>
                                )
                              ) : (
                                <span className="text-[11px] text-zinc-400">
                                  (Address locked)
                                </span>
                              )}
                            </div>

                            {editingAddrOrderId === order.id && (
                              <form
                                onSubmit={(e) => handleAdminSaveOrderAddress(order, e)}
                                className="mt-2 max-w-lg space-y-2 rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-3"
                              >
                                <label
                                  htmlFor={`admin-addr-${order.id}`}
                                  className="block text-[11px] font-semibold text-zinc-700"
                                >
                                  Update Customer Delivery Address
                                </label>
                                <input
                                  id={`admin-addr-${order.id}`}
                                  type="text"
                                  required
                                  value={adminAddrDraft}
                                  onChange={(e) => setAdminAddrDraft(e.target.value)}
                                  className="w-full rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
                                />
                                {adminAddrError && (
                                  <p role="alert" className="text-[11px] text-red-700">
                                    {adminAddrError}
                                  </p>
                                )}
                                <div className="flex items-center gap-2">
                                  <button
                                    type="submit"
                                    disabled={savingAddrOrderId === order.id}
                                    className="rounded-lg bg-[#C2410C] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#9A3412] disabled:opacity-60"
                                  >
                                    {savingAddrOrderId === order.id
                                      ? 'Saving...'
                                      : 'Save Address'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAddrOrderId(null);
                                      setAdminAddrError(null);
                                    }}
                                    className="rounded-lg border border-[#DED7CB] bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>

                          <div className="text-left sm:text-right">
                            <p className="font-mono text-lg font-bold text-zinc-900 tabular-nums">
                              {formatINR(order.total)}
                            </p>
                            <p className="text-xs text-zinc-500">
                              {order.items
                                .map((i) => `${i.name} ×${i.quantity}`)
                                .join(', ')}
                            </p>
                          </div>
                        </div>

                        {/* Interactive Delivery Control Form */}
                        <form
                          onSubmit={(e) => handleUpdateOrderTracking(order, e)}
                          className="space-y-4"
                        >
                          <div>
                            <span className="block text-xs font-semibold text-zinc-700 mb-2">
                              Set Delivery Stage
                            </span>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                              {DELIVERY_STAGES.map((st) => (
                                <button
                                  key={st.key}
                                  type="button"
                                  onClick={() =>
                                    updateOrderDraft(order, { stage: st.key })
                                  }
                                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                                    draft.stage === st.key
                                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                                      : 'border-[#DED7CB] bg-[#FAF8F5] text-zinc-700 hover:bg-white'
                                  }`}
                                >
                                  {st.shortLabel}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                              <label
                                htmlFor={`loc-${order.id}`}
                                className="block text-xs font-semibold text-zinc-700 mb-1"
                              >
                                Current Location / Hub Reached
                              </label>
                              <input
                                id={`loc-${order.id}`}
                                type="text"
                                required
                                value={draft.location}
                                onChange={(e) =>
                                  updateOrderDraft(order, {
                                    location: e.target.value,
                                  })
                                }
                                placeholder="e.g., Dadar West Dispatch Hub"
                                className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`courier-${order.id}`}
                                className="block text-xs font-semibold text-zinc-700 mb-1"
                              >
                                Delivery Partner Name
                              </label>
                              <input
                                id={`courier-${order.id}`}
                                type="text"
                                value={draft.courierName}
                                onChange={(e) =>
                                  updateOrderDraft(order, {
                                    courierName: e.target.value,
                                  })
                                }
                                placeholder="e.g., Ramesh Yadav"
                                className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`courier-mob-${order.id}`}
                                className="block text-xs font-semibold text-zinc-700 mb-1"
                              >
                                Partner Mobile Number
                              </label>
                              <input
                                id={`courier-mob-${order.id}`}
                                type="tel"
                                value={draft.courierMobile}
                                onChange={(e) =>
                                  updateOrderDraft(order, {
                                    courierMobile: e.target.value,
                                  })
                                }
                                placeholder="9876501234"
                                className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <div className="flex-1">
                              <label
                                htmlFor={`note-${order.id}`}
                                className="block text-xs font-semibold text-zinc-700 mb-1"
                              >
                                Live Delivery Note for Customer
                              </label>
                              <input
                                id={`note-${order.id}`}
                                type="text"
                                value={draft.note}
                                onChange={(e) =>
                                  updateOrderDraft(order, {
                                    note: e.target.value,
                                  })
                                }
                                placeholder="e.g., Parcel left hub, arriving in 20 mins"
                                className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={savingOrderId === order.id}
                              className="rounded-xl bg-[#18181B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap disabled:opacity-60"
                            >
                              {savingOrderId === order.id
                                ? 'Updating...'
                                : 'Save & Notify Customer'}
                            </button>
                          </div>
                        </form>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 4: Shop Profile */}
          {section === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-4 max-w-2xl"
            >
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-900">
                  Shop Contact & Address Details
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  Customers see these verified shop details on your products and order receipts.
                </p>
              </div>

              {profileNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
                >
                  {profileNotice}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prof-name"
                    className="block text-xs font-semibold text-zinc-700 mb-1"
                  >
                    Shop Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prof-owner"
                    className="block text-xs font-semibold text-zinc-700 mb-1"
                  >
                    Owner Name
                  </label>
                  <input
                    id="prof-owner"
                    type="text"
                    required
                    value={profOwner}
                    onChange={(e) => setProfOwner(e.target.value)}
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prof-mobile"
                    className="block text-xs font-semibold text-zinc-700 mb-1"
                  >
                    Mobile Number
                  </label>
                  <input
                    id="prof-mobile"
                    type="tel"
                    required
                    value={profMobile}
                    onChange={(e) => setProfMobile(e.target.value)}
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prof-city"
                    className="block text-xs font-semibold text-zinc-700 mb-1"
                  >
                    City
                  </label>
                  <input
                    id="prof-city"
                    type="text"
                    required
                    value={profCity}
                    onChange={(e) => setProfCity(e.target.value)}
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="prof-address"
                  className="block text-xs font-semibold text-zinc-700 mb-1"
                >
                  Full Shop Address
                </label>
                <input
                  id="prof-address"
                  type="text"
                  required
                  value={profAddress}
                  onChange={(e) => setProfAddress(e.target.value)}
                  className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prof-tagline"
                  className="block text-xs font-semibold text-zinc-700 mb-1"
                >
                  Shop Tagline
                </label>
                <input
                  id="prof-tagline"
                  type="text"
                  value={profTagline}
                  onChange={(e) => setProfTagline(e.target.value)}
                  className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
              >
                {savingProfile ? 'Saving...' : 'Save Shop Profile'}
              </button>
            </form>
          )}
        </main>
      </div>

      <FloatingMascotBuddy
        message={`Welcome, ${shop.ownerName}!`}
        subMessage={`Managing ${shop.name} (${shop.shopCode})`}
      />
    </div>
  );
}
