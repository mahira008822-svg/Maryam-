import { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Settings,
  Share2,
  Store,
  Trash2,
  Truck,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DeliveryStage,
  Order,
  Product,
  Shop,
} from '../types/commerce';
import {
  DELIVERY_STAGES,
  PRODUCT_CATEGORIES,
  buildShopAdminShareUrl,
  buildShopAdminWhatsAppUrl,
  canEditOrderAddress,
  computeShopStats,
  formatBookingDateTime,
  formatINR,
  getStageMeta,
  groupProductsByCategory,
  inferProductDetailsFromPhoto,
  normalizeProductCategory,
  parseDeliveryAddress,
  resolveOrderItemPackingInfo,
  resolveOrderPackingDetails,
  validateProductDraft,
  validateStructuredDeliveryAddress,
} from '../utils/commerce';
import {
  analyzeProductImageWithAI,
  createShopProduct,
  deleteShopProduct,
  fetchShopDashboard,
  loginShopAdmin,
  registerNewShop,
  updateAdminOrderDeliveryAddress,
  updateOrderDeliveryTracking,
  updateShopProduct,
  updateShopProfile,
} from '../services/api';
import {
  compressImageToCompactJpeg,
  loadSavedProducts,
  removeSavedProduct,
  saveOrdersSnapshot,
  upsertSavedProduct,
  upsertSavedShop,
} from '../utils/persistence';
import { BottomNavBar } from './BottomNavBar';

interface ShopAdminPanelProps {
  token: string;
  shop: Shop;
  shops?: Shop[];
  savedBranchTokens?: Record<string, string>;
  products: Product[];
  catalogProducts?: Product[];
  orders: Order[];
  initialSection?: AdminSection;
  cartCount?: number;
  onOpenCustomerTab?: (tab: 'storefront' | 'categories' | 'account' | 'cart') => void;
  onSwitchShopSession?: (payload: {
    token: string;
    shop: Shop;
    products: Product[];
    orders: Order[];
  }) => void;
  onRefreshMarketplace?: () => Promise<void>;
  onShopUpdated: (shop: Shop) => void;
  onProductsUpdated: (products: Product[]) => void;
  onOrdersUpdated: (orders: Order[]) => void;
  onBack?: () => void;
  onGoHome?: () => void;
  backLabel?: string;
  onLogout: () => void;
}

type AdminSection = 'overview' | 'products' | 'orders' | 'profile';

const ADMIN_SECTION_KEY = 'bazaarhub_admin_section_v1';

export function ShopAdminPanel({
  token,
  shop,
  shops = [],
  savedBranchTokens = {},
  products,
  catalogProducts = [],
  orders,
  initialSection,
  cartCount = 0,
  onOpenCustomerTab,
  onSwitchShopSession,
  onRefreshMarketplace,
  onShopUpdated,
  onProductsUpdated,
  onOrdersUpdated,
  onGoHome,
  onLogout,
}: ShopAdminPanelProps) {
  const orderItemLookupProducts = useMemo(() => {
    const saved = typeof window !== 'undefined' ? loadSavedProducts() : [];
    return [...products, ...catalogProducts, ...saved];
  }, [products, catalogProducts]);
  const resolvedInitialSection = (() => {
    if (initialSection) return initialSection;
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(ADMIN_SECTION_KEY);
      if (
        saved === 'overview' ||
        saved === 'products' ||
        saved === 'orders' ||
        saved === 'profile'
      ) {
        return saved;
      }
    }
    return 'overview';
  })();
  const [section, setSection] = useState<AdminSection>(resolvedInitialSection);
  const productFormRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSeqRef = useRef(0);
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<string>('All');
  const [failedAdminImages, setFailedAdminImages] = useState<Record<string, boolean>>({});
  const [orderItemFallbackStep, setOrderItemFallbackStep] = useState<
    Record<string, 'fallback' | 'broken'>
  >({});
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Branch / Shop Admin Manager state
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchModalTab, setBranchModalTab] = useState<'switch' | 'create'>('switch');
  const [branchPinTargetId, setBranchPinTargetId] = useState<string | null>(null);
  const [branchPinInput, setBranchPinInput] = useState('');
  const [switchingBranchId, setSwitchingBranchId] = useState<string | null>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [copiedBranchId, setCopiedBranchId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchOwner, setNewBranchOwner] = useState('');
  const [newBranchMobile, setNewBranchMobile] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [newBranchCategory, setNewBranchCategory] = useState('Electronics & Retail');
  const [newBranchPin, setNewBranchPin] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const allBranches = useMemo(() => {
    const merged = [...shops];
    if (!merged.some((s) => s.id === shop.id)) {
      merged.unshift(shop);
    }
    return merged;
  }, [shops, shop]);

  const stats = useMemo(
    () => computeShopStats(products, orders, shop.id),
    [products, orders, shop.id]
  );

  const productCategoryMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.category])),
    [products]
  );

  const groupedInventory = useMemo(() => groupProductsByCategory(products), [products]);
  const visibleInventoryGroups = useMemo(
    () =>
      inventoryCategoryFilter === 'All'
        ? groupedInventory
        : groupedInventory.filter(
            (g) => g.category.toLowerCase() === inventoryCategoryFilter.toLowerCase()
          ),
    [groupedInventory, inventoryCategoryFilter]
  );

  // Add / Edit Product + AI Auto-Fill state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [compressedDataUrl, setCompressedDataUrl] = useState<string>('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiFilledNotice, setAiFilledNotice] = useState<string | null>(null);

  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodStock, setProdStock] = useState('15');
  const [prodDescription, setProdDescription] = useState('');
  const [prodSpecs, setProdSpecs] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [productMsg, setProductMsg] = useState<string | null>(null);
  const [lastPublishedProduct, setLastPublishedProduct] = useState<Product | null>(null);

  function resetProductEditor() {
    uploadSeqRef.current += 1;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setAnalyzingImage(false);
    setEditingProductId(null);
    setProdName('');
    setProdCategory('');
    setProdPrice('');
    setProdBrand('');
    setProdStock('15');
    setProdDescription('');
    setProdSpecs('');
    setPreviewUrl('');
    setCompressedDataUrl('');
    setUploadedImageUrl('');
    setAiFilledNotice(null);
    setAiError(null);
    setProductMsg(null);
    setLastPublishedProduct(null);
  }

  function startEditProduct(product: Product) {
    uploadSeqRef.current += 1;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setAnalyzingImage(false);
    setEditingProductId(product.id);
    setPreviewUrl(product.imageUrl);
    setCompressedDataUrl(product.imageUrl.startsWith('data:') ? product.imageUrl : '');
    setUploadedImageUrl(product.imageUrl);
    setProdName(product.name);
    setProdCategory(normalizeProductCategory(product.category) || product.category);
    setProdPrice(String(product.price));
    setProdBrand(product.brandOrMaterial);
    setProdStock(String(product.stock));
    setProdDescription(product.description);
    setProdSpecs(product.specs.join(', '));
    setAiError(null);
    setAiFilledNotice(null);
    setProductMsg(null);
    setLastPublishedProduct(null);
    navigateSection('products');
    setTimeout(() => {
      productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  function navigateSection(next: AdminSection) {
    setSection(next);
    try {
      window.localStorage.setItem(ADMIN_SECTION_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }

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
  const [orderStageFilter, setOrderStageFilter] = useState<'all' | DeliveryStage>('all');
  const [orderQuery, setOrderQuery] = useState('');
  const [editingAddrOrderId, setEditingAddrOrderId] = useState<string | null>(null);
  const [adminAddrFull, setAdminAddrFull] = useState('');
  const [adminAddrNearby, setAdminAddrNearby] = useState('');
  const [adminAddrPin, setAdminAddrPin] = useState('');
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

  async function runAIExtraction(
    base64: string,
    mimeType: string,
    fileName?: string,
    seq?: number
  ) {
    setAnalyzingImage(true);
    setAiError(null);
    setAiFilledNotice(null);
    setProductMsg(null);
    setLastPublishedProduct(null);
    try {
      const res = await analyzeProductImageWithAI(token, {
        imageBase64: base64,
        mimeType,
        fileName,
      });
      if (seq !== undefined && uploadSeqRef.current !== seq) return;
      const detectedCategory =
        normalizeProductCategory(res.extracted.category) || 'Electronics';
      setUploadedImageUrl(res.imageUrl);
      if (!base64.startsWith('data:')) {
        setPreviewUrl(res.imageUrl);
      }
      setProdName(res.extracted.name);
      setProdCategory(detectedCategory);
      setProdPrice(String(res.extracted.price));
      setProdBrand(res.extracted.brandOrMaterial);
      setProdStock(String(res.extracted.stock));
      setProdDescription(res.extracted.description);
      setProdSpecs(res.extracted.specs.join(', '));
      setAiFilledNotice(
        `Smart Photo Mode detected "${res.extracted.name}" (${detectedCategory}) from your photo. Review details or adjust Price (₹), then tap Publish Product.`
      );
    } catch (err) {
      if (seq !== undefined && uploadSeqRef.current !== seq) return;
      const fallback = inferProductDetailsFromPhoto({ fileName, mimeType });
      const hasFilenameHint = fallback.name !== 'New Store Product';
      if (hasFilenameHint) {
        setProdName(fallback.name);
        setProdCategory(fallback.category);
        setProdPrice(String(fallback.price));
        setProdBrand(fallback.brandOrMaterial);
        setProdStock(String(fallback.stock));
        setProdDescription(fallback.description);
        setProdSpecs(fallback.specs.join(', '));
        setAiFilledNotice(
          `Auto-filled "${fallback.name}" (${fallback.category}) from filename while AI scan was busy. Please verify or tap Retry Photo Scan.`
        );
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Auto image recognition is temporarily busy.';
        setAiError(
          `${msg} Tap "Retry Photo Scan" or enter Product Name, Category, and Price manually.`
        );
      }
    } finally {
      if (seq === undefined || uploadSeqRef.current === seq) {
        setAnalyzingImage(false);
      }
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;

    const seq = ++uploadSeqRef.current;
    setProductMsg(null);
    setLastPublishedProduct(null);
    setAiError(null);
    setAiFilledNotice(null);
    if (!editingProductId) {
      setProdName('');
      setProdCategory('');
      setProdPrice('');
      setProdBrand('');
      setProdStock('15');
      setProdDescription('');
      setProdSpecs('');
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      try {
        inputEl.value = '';
      } catch {
        // Ignore read-only file input reset issues
      }
    };
    reader.onerror = () => {
      if (uploadSeqRef.current !== seq) return;
      setAnalyzingImage(false);
      setAiError('Could not read the selected photo. Please try choosing a JPG, PNG, or WebP image.');
    };
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl.startsWith('data:')) {
        if (uploadSeqRef.current !== seq) return;
        setAiError('Selected file could not be loaded as an image.');
        return;
      }
      const compressed = await compressImageToCompactJpeg(rawDataUrl);
      if (uploadSeqRef.current !== seq) return;
      if (!compressed) {
        setAnalyzingImage(false);
        setAiError('Unsupported photo format. Please upload a JPG, PNG, or WebP product photo.');
        return;
      }
      setCompressedDataUrl(compressed);
      setPreviewUrl(compressed);
      setUploadedImageUrl('');
      if (editingProductId) {
        setAiFilledNotice(
          'New product photo loaded. Tap Save Product Changes to update.'
        );
      } else {
        await runAIExtraction(compressed, 'image/jpeg', file.name, seq);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    setProductMsg(null);
    setAiError(null);
    try {
      const preferredInline = compressedDataUrl.trim();
      const finalUrl = (preferredInline || uploadedImageUrl || previewUrl).trim();
      const isDataUrl = finalUrl.startsWith('data:');
      const normalizedCat = normalizeProductCategory(prodCategory);
      const stockNum = Number.isFinite(Number(prodStock)) && Number(prodStock) >= 0 ? Number(prodStock) : 15;
      const check = validateProductDraft({
        name: prodName,
        category: normalizedCat,
        price: Number(prodPrice),
        stock: stockNum,
        imageUrl: isDataUrl ? undefined : finalUrl,
        imageBase64: isDataUrl ? finalUrl : undefined,
      });
      if (!check.valid) {
        setAiError(check.error || 'Please check product details.');
        setSavingProduct(false);
        return;
      }

      const fallbackMeta = inferProductDetailsFromPhoto({ fileName: prodName });
      const cleanDescription =
        prodDescription.trim() ||
        `${prodName.trim()} available in ${normalizedCat} for fast local delivery from ${shop.name}.`;
      const cleanBrand = prodBrand.trim() || shop.name;
      const cleanSpecs = prodSpecs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        name: prodName.trim(),
        category: normalizedCat,
        price: Number(prodPrice),
        description: cleanDescription,
        brandOrMaterial: cleanBrand,
        specs: cleanSpecs.length > 0 ? cleanSpecs : fallbackMeta.specs,
        stock: stockNum,
        imageUrl: isDataUrl ? undefined : finalUrl,
        imageBase64: isDataUrl ? finalUrl : undefined,
        mimeType: isDataUrl ? 'image/jpeg' : undefined,
      };

      if (editingProductId) {
        const res = await updateShopProduct(
          shop.id,
          token,
          editingProductId,
          payload
        );
        const persistedProduct: Product = {
          ...res.product,
          imageUrl: compressedDataUrl || res.product.imageUrl,
        };
        upsertSavedProduct(persistedProduct);
        onProductsUpdated(
          products.map((p) => (p.id === editingProductId ? persistedProduct : p))
        );
        resetProductEditor();
        setProductMsg(`Updated "${persistedProduct.name}" in ${persistedProduct.category}!`);
        setLastPublishedProduct(persistedProduct);
      } else {
        const res = await createShopProduct(shop.id, token, payload);
        const persistedProduct: Product = {
          ...res.product,
          imageUrl: compressedDataUrl || res.product.imageUrl,
        };
        upsertSavedShop(shop);
        upsertSavedProduct(persistedProduct);
        onProductsUpdated([persistedProduct, ...products]);
        resetProductEditor();
        setProductMsg(`"${persistedProduct.name}" added to ${persistedProduct.category}!`);
        setLastPublishedProduct(persistedProduct);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    try {
      await deleteShopProduct(shop.id, token, productId).catch((err) => {
        if (err instanceof Error && !/not found/i.test(err.message)) {
          throw err;
        }
      });
      removeSavedProduct(productId);
      if (editingProductId === productId) {
        resetProductEditor();
      }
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
      saveOrdersSnapshot([res.order]);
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
    const check = validateStructuredDeliveryAddress({
      name: order.customerName || 'Customer',
      fullAddress: adminAddrFull,
      nearbyLandmark: adminAddrNearby,
      pinCode: adminAddrPin,
    });
    if (!check.valid || !check.formattedAddress) {
      setAdminAddrError(check.error || 'Enter complete delivery address.');
      return;
    }
    setSavingAddrOrderId(order.id);
    try {
      const res = await updateAdminOrderDeliveryAddress(
        shop.id,
        token,
        order.id,
        check.formattedAddress
      );
      saveOrdersSnapshot([res.order]);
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

  function openBranchModal(tab: 'switch' | 'create' = 'switch') {
    setBranchError(null);
    setBranchPinTargetId(null);
    setBranchPinInput('');
    setBranchModalTab(tab);
    setBranchModalOpen(true);
    onRefreshMarketplace?.().catch(() => {});
  }

  async function handleSwitchToBranch(targetShop: Shop) {
    if (targetShop.id === shop.id) {
      setBranchModalOpen(false);
      return;
    }
    setBranchError(null);
    const savedToken = savedBranchTokens[targetShop.id];
    if (savedToken) {
      setSwitchingBranchId(targetShop.id);
      try {
        const dash = await fetchShopDashboard(targetShop.id, savedToken);
        onSwitchShopSession?.({
          token: savedToken,
          shop: dash.shop,
          products: dash.products,
          orders: dash.orders,
        });
        setBranchModalOpen(false);
        return;
      } catch {
        // Saved token expired; fall back cleanly to inline PIN verification
      } finally {
        setSwitchingBranchId(null);
      }
    }
    setBranchPinTargetId(targetShop.id);
    setBranchPinInput('');
  }

  async function handleVerifyBranchPin(targetShop: Shop, e: React.FormEvent) {
    e.preventDefault();
    setBranchError(null);
    const pin = branchPinInput.trim();
    if (!pin) {
      setBranchError(`Enter PIN for ${targetShop.name}.`);
      return;
    }
    setSwitchingBranchId(targetShop.id);
    try {
      const res = await loginShopAdmin({
        shopCode: targetShop.shopCode,
        pin,
      });
      onSwitchShopSession?.(res);
      setBranchModalOpen(false);
    } catch (err) {
      setBranchError(
        err instanceof Error ? err.message : 'Invalid branch PIN.'
      );
    } finally {
      setSwitchingBranchId(null);
    }
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault();
    setBranchError(null);
    setCreatingBranch(true);
    try {
      const res = await registerNewShop({
        name: newBranchName,
        ownerName: newBranchOwner,
        mobile: newBranchMobile,
        address: newBranchAddress,
        city: newBranchCity,
        category: newBranchCategory,
        tagline: `${newBranchName.trim()} — Independent Shop Branch`,
        pin: newBranchPin,
      });
      upsertSavedShop(res.shop);
      await onRefreshMarketplace?.();
      onSwitchShopSession?.(res);
      setBranchModalOpen(false);
    } catch (err) {
      setBranchError(
        err instanceof Error ? err.message : 'Could not create branch admin account.'
      );
    } finally {
      setCreatingBranch(false);
    }
  }

  function getBranchShareUrl(targetShop: Shop): string {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    return buildShopAdminShareUrl(origin, targetShop.shopCode);
  }

  async function handleCopyBranchAdminLink(targetShop: Shop) {
    const shareUrl = getBranchShareUrl(targetShop);
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const el = document.createElement('textarea');
        el.value = shareUrl;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        // Ignore DOM copy restriction
      }
    }

    setCopiedBranchId(targetShop.id);
    if (copyTimerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(copyTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedBranchId((prev) => (prev === targetShop.id ? null : prev));
      }, 2600);
    }

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      navigator
        .share({
          title: `${targetShop.name} Admin Login`,
          text: `Open ${targetShop.name} (${targetShop.shopCode}) Seller Admin Portal`,
          url: shareUrl,
        })
        .catch(() => {
          // Ignore share sheet cancellation; link is already copied
        });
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
      upsertSavedShop(res.shop);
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
      <aside className="w-full border-b border-[#E6DFD3] bg-white lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r lg:pb-28 flex flex-col justify-between">
        <div>
          <div className="border-b border-[#EAE5DC] px-5 py-4 lg:py-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-lg font-bold text-zinc-900">
                BazaarHub
              </span>
              <span className="rounded-md bg-orange-50 border border-[#C2410C]/20 px-2 py-0.5 font-mono text-xs font-semibold text-[#C2410C]">
                {shop.shopCode}
              </span>
            </div>
            <h1 className="mt-2 font-display text-base font-bold text-zinc-900 truncate">
              {shop.name}
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500 truncate">
              Owner: {shop.ownerName} · {shop.city}
            </p>
            <button
              type="button"
              onClick={() => openBranchModal('switch')}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-zinc-900 hover:border-[#C2410C] hover:bg-orange-50/50 transition-colors"
            >
              <Building2 className="h-3.5 w-3.5 text-[#C2410C]" />
              Switch / Add Branch ({allBranches.length})
            </button>
          </div>

          <nav
            aria-label="Shop admin navigation"
            className="flex lg:flex-col gap-2 overflow-x-auto px-4 py-3 lg:p-3"
          >
            <button
              type="button"
              onClick={() => navigateSection('overview')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
              onClick={() => navigateSection('products')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === 'products'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <PackagePlus className="h-4 w-4 shrink-0" />
              Products & Categories ({products.length})
            </button>
            <button
              type="button"
              onClick={() => navigateSection('orders')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
              onClick={() => navigateSection('profile')}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === 'profile'
                  ? 'bg-[#18181B] text-white'
                  : 'text-zinc-600 hover:bg-[#FAF8F5] hover:text-zinc-900'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              Shop Settings
            </button>
          </nav>
        </div>

        <div className="hidden lg:block border-t border-[#EAE5DC] p-4">
          <div className="text-xs text-zinc-500 space-y-1.5">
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
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-[#E6DFD3] bg-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6DFD3] bg-[#FAF8F5] text-[#C2410C]">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#C2410C] truncate">
                Seller Admin · {shop.ownerName}
              </p>
              <p className="truncate text-sm sm:text-base font-bold text-zinc-900">
                {shop.name} ({shop.shopCode})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openBranchModal('switch')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs font-semibold text-zinc-800 whitespace-nowrap hover:border-[#C2410C] transition-colors"
            >
              <Building2 className="h-3.5 w-3.5 text-[#C2410C]" />
              <span>Branches ({allBranches.length})</span>
            </button>
            <button
              type="button"
              onClick={() => navigateSection('profile')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === 'profile'
                  ? 'border-[#18181B] bg-[#18181B] text-white'
                  : 'border-[#DED7CB] bg-[#FAF8F5] text-zinc-800 hover:border-[#C2410C]'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 pt-6 pb-24 sm:pb-28 max-w-5xl w-full space-y-6">
          {/* Section 1: Overview */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-4 rounded-2xl border border-[#E6DFD3] bg-white p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl border border-[#E6DFD3] bg-[#FAF8F5] text-[#C2410C]">
                      <Store className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#C2410C]">
                        Seller Admin Portal · {shop.shopCode}
                      </p>
                      <h2 className="font-display text-lg font-bold text-zinc-900 truncate">
                        {shop.name} Control Center
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-600 leading-relaxed">
                        Manage your shop catalog, upload product photos, and view full customer booking &amp; seller details.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyBranchAdminLink(shop)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                        copiedBranchId === shop.id
                          ? 'bg-emerald-600 text-white'
                          : 'border border-[#DED7CB] bg-[#FAF8F5] text-zinc-900 hover:border-[#C2410C]'
                      }`}
                    >
                      {copiedBranchId === shop.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Link Copied
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3.5 w-3.5 text-[#C2410C]" />
                          Share Admin Login
                        </>
                      )}
                    </button>
                    <a
                      href={buildShopAdminWhatsAppUrl(
                        getBranchShareUrl(shop),
                        shop.name,
                        shop.shopCode
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                    >
                      WhatsApp
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 border-t border-[#EAE5DC] pt-4 text-xs text-zinc-700 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Shop &amp; Owner
                    </p>
                    <p className="mt-0.5 font-semibold text-zinc-900 truncate">
                      {shop.name}
                    </p>
                    <p className="text-zinc-600 truncate">Owner: {shop.ownerName}</p>
                  </div>
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Shop Address
                    </p>
                    <p className="mt-0.5 font-medium text-zinc-900 leading-snug">
                      {shop.address}, {shop.city}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Seller Contact
                    </p>
                    <p className="mt-0.5 font-mono font-semibold text-zinc-900">
                      {shop.mobile}
                    </p>
                    <p className="text-zinc-500 truncate">{shop.category}</p>
                  </div>
                </div>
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
                    onClick={() => navigateSection('products')}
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
                    onClick={() => navigateSection('orders')}
                    className="rounded-xl bg-[#18181B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                  >
                    Manage Orders & Delivery ({orders.length})
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Products & AI Image Upload + Product Edit/Correction */}
          {section === 'products' && (
            <div className="space-y-8">
              <section
                ref={productFormRef}
                className={`rounded-2xl border bg-white p-6 space-y-5 ${
                  editingProductId ? 'border-[#C2410C]' : 'border-[#E6DFD3]'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-xl font-bold text-zinc-900">
                      {editingProductId
                        ? `Edit Product: ${prodName || 'Product'}`
                        : 'Add New Product — Smart Photo Mode'}
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      {editingProductId
                        ? 'Update the photo, product name, category, or price below and save.'
                        : `Upload a product photo from your device to auto-fill Name, Category, and suggested Price for ${shop.name}.`}
                    </p>
                  </div>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={resetProductEditor}
                      className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-[#F3EFE8] transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cancel Edit
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleSaveProduct}
                  className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start"
                >
                  {/* 1. Upload Photo from Device (Photo Mode First) */}
                  <div className="lg:col-span-5 space-y-3">
                    <span className="block text-xs font-semibold text-zinc-700">
                      1. Upload Photo from Device (Smart Photo Mode)
                    </span>
                    <label
                      htmlFor="product-image-upload"
                      className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-[#D6CFC2] bg-[#FAF8F5] p-4 text-center hover:border-[#C2410C] transition-colors"
                    >
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt="Uploaded product preview"
                          referrerPolicy="no-referrer"
                          className="h-full w-full rounded-xl object-contain"
                        />
                      ) : (
                        <>
                          <Camera className="h-8 w-8 text-[#C2410C]" />
                          <span className="mt-2 text-sm font-semibold text-zinc-900">
                            Upload Photo from Device
                          </span>
                          <span className="mt-1 text-xs text-zinc-500">
                            Auto-fills Product Name, Category & Price
                          </span>
                        </>
                      )}
                      <input
                        ref={fileInputRef}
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
                        Smart Photo Mode detecting product details...
                      </div>
                    )}

                    {previewUrl && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="product-image-upload"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 hover:bg-[#FAF8F5] transition-colors"
                        >
                          <Upload className="h-3.5 w-3.5 text-[#C2410C]" />
                          Change Photo
                        </label>
                        {!analyzingImage && !editingProductId && (
                          <button
                            type="button"
                            onClick={() => {
                              const imgData = compressedDataUrl || previewUrl;
                              if (imgData) {
                                const seq = ++uploadSeqRef.current;
                                runAIExtraction(imgData, 'image/jpeg', undefined, seq);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] hover:bg-orange-100 transition-colors"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            Retry Photo Scan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={resetProductEditor}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 hover:text-red-700 hover:border-red-200 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 2–5. Clean Fields: Product Name, Category, Price (₹), Publish Product */}
                  <div className="lg:col-span-7 space-y-4">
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
                        className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
                      >
                        {lastPublishedProduct?.imageUrl && (
                          <img
                            src={lastPublishedProduct.imageUrl}
                            alt={lastPublishedProduct.name}
                            className="h-11 w-11 shrink-0 rounded-lg object-contain p-1 border border-emerald-200 bg-white"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p>{productMsg}</p>
                          {lastPublishedProduct && (
                            <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                              Saved permanently at {formatINR(lastPublishedProduct.price)} in catalog below.
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="prod-name"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Product Name <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="prod-name"
                        type="text"
                        required
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="Auto-filled from photo or enter product name"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="prod-category"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Category <span className="text-[#C2410C]">*</span>
                        </label>
                        <select
                          id="prod-category"
                          required
                          value={prodCategory}
                          onChange={(e) => setProdCategory(e.target.value)}
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        >
                          <option value="">Select Category (Required)</option>
                          {PRODUCT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                          {prodCategory &&
                            !PRODUCT_CATEGORIES.some(
                              (c) => c.toLowerCase() === prodCategory.toLowerCase()
                            ) && <option value={prodCategory}>{prodCategory}</option>}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="prod-price"
                          className="block text-xs font-semibold text-zinc-700 mb-1"
                        >
                          Price (₹) <span className="text-[#C2410C]">*</span>
                        </label>
                        <input
                          id="prod-price"
                          type="number"
                          min={1}
                          required
                          value={prodPrice}
                          onChange={(e) => setProdPrice(e.target.value)}
                          placeholder="1999"
                          className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-sm text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={savingProduct || analyzingImage}
                        className="flex-1 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                      >
                        {savingProduct
                          ? editingProductId
                            ? 'Saving Changes...'
                            : 'Publishing Product...'
                          : editingProductId
                          ? 'Save Product Changes'
                          : 'Publish Product'}
                      </button>
                      {editingProductId && (
                        <button
                          type="button"
                          onClick={resetProductEditor}
                          className="rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-4 py-3 text-sm font-semibold text-zinc-800 hover:bg-[#F3EFE8] transition-colors"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              </section>

              {/* Shop's Own Product Catalog — Organized by Category */}
              <section className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-lg font-bold text-zinc-900">
                      Products Organized by Category ({products.length})
                    </h2>
                    <p className="text-xs text-zinc-500">
                      View, edit, or delete uploaded items grouped cleanly by their assigned category.
                    </p>
                  </div>
                </div>

                {products.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setInventoryCategoryFilter('All')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        inventoryCategoryFilter === 'All'
                          ? 'bg-[#18181B] text-white'
                          : 'border border-[#E6DFD3] bg-[#FAF8F5] text-zinc-700 hover:text-zinc-900'
                      }`}
                    >
                      All Categories ({products.length})
                    </button>
                    {groupedInventory.map((group) => (
                      <button
                        key={group.category}
                        type="button"
                        onClick={() => setInventoryCategoryFilter(group.category)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          inventoryCategoryFilter.toLowerCase() ===
                          group.category.toLowerCase()
                            ? 'bg-[#C2410C] text-white'
                            : 'border border-[#E6DFD3] bg-[#FAF8F5] text-zinc-700 hover:text-zinc-900'
                        }`}
                      >
                        {group.category} ({group.products.length})
                      </button>
                    ))}
                  </div>
                )}

                {products.length === 0 ? (
                  <p className="py-8 text-center text-sm text-zinc-500">
                    No products listed in {shop.name} yet. Upload a product image or paste an image URL above to add your first item.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {visibleInventoryGroups.map((group) => (
                      <div
                        key={group.category}
                        className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5]/60 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-2">
                          <h3 className="font-display text-sm font-bold text-zinc-900">
                            {group.category}
                          </h3>
                          <span className="rounded-md bg-white border border-[#E6DFD3] px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700">
                            {group.products.length}{' '}
                            {group.products.length === 1 ? 'item' : 'items'}
                          </span>
                        </div>

                        <div className="divide-y divide-[#EAE5DC]">
                          {group.products.map((p) => {
                            const imgKey = `${p.id}:${p.imageUrl}`;
                            const imgBroken = !p.imageUrl || failedAdminImages[imgKey];
                            return (
                              <div
                                key={p.id}
                                className="flex flex-col gap-3 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  {!imgBroken ? (
                                    <img
                                      key={imgKey}
                                      src={p.imageUrl}
                                      alt={p.name}
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setFailedAdminImages((prev) => ({
                                          ...prev,
                                          [imgKey]: true,
                                        }))
                                      }
                                      className="h-14 w-14 shrink-0 rounded-xl object-contain p-1 bg-[#FAF8F5] border border-[#EAE5DC]"
                                    />
                                  ) : (
                                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white border border-[#EAE5DC] text-zinc-400">
                                      <Store className="h-5 w-5" />
                                    </div>
                                  )}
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

                                <div className="flex items-center justify-between sm:justify-end gap-2.5">
                                  <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums mr-1">
                                    {formatINR(p.price)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => startEditProduct(p)}
                                    aria-label={`Edit ${p.name}`}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DED7CB] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-[#C2410C] hover:bg-orange-50 hover:text-[#C2410C] transition-colors"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProduct(p.id)}
                                    aria-label={`Delete ${p.name}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#EAE5DC] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Section 3: Orders & Full Customer Booking Details */}
          {section === 'orders' && (() => {
            const q = orderQuery.trim().toLowerCase();
            const visibleOrders = orders.filter((o) => {
              if (orderStageFilter !== 'all' && o.currentStage !== orderStageFilter) {
                return false;
              }
              if (q) {
                const itemsHay = o.items
                  .map(
                    (i) =>
                      `${i.name} ${i.category || productCategoryMap.get(i.productId) || ''}`
                  )
                  .join(' ');
                const hay = `${o.id} ${o.customerName} ${o.customerMobile} ${o.customerAddress} ${itemsHay}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });

            return (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-bold text-zinc-900">
                    Orders & Customer Booking Details
                  </h2>
                  <p className="text-sm text-zinc-500">
                    Review customer details, booked products, delivery address, exact booking date &amp; time, and update parcel stages.
                  </p>
                </div>
                <input
                  type="search"
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  placeholder="Search order ID, customer, mobile, item..."
                  aria-label="Search shop orders"
                  className="w-full sm:w-72 rounded-xl border border-[#DED7CB] bg-white px-3.5 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setOrderStageFilter('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    orderStageFilter === 'all'
                      ? 'bg-[#18181B] text-white'
                      : 'border border-[#E6DFD3] bg-white text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  All ({orders.length})
                </button>
                {DELIVERY_STAGES.map((st) => {
                  const cnt = orders.filter((o) => o.currentStage === st.key).length;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setOrderStageFilter(st.key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        orderStageFilter === st.key
                          ? 'bg-[#C2410C] text-white'
                          : 'border border-[#E6DFD3] bg-white text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {st.shortLabel} ({cnt})
                    </button>
                  );
                })}
                {(() => {
                  const cancelledCnt = orders.filter(
                    (o) => o.currentStage === 'cancelled'
                  ).length;
                  return (
                    <button
                      type="button"
                      onClick={() => setOrderStageFilter('cancelled')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        orderStageFilter === 'cancelled'
                          ? 'bg-rose-700 text-white'
                          : 'border border-[#E6DFD3] bg-white text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      Cancelled ({cancelledCnt})
                    </button>
                  );
                })()}
              </div>

              {orderNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
                >
                  {orderNotice}
                </div>
              )}

              {visibleOrders.length === 0 ? (
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-12 text-center">
                  <Store className="mx-auto h-9 w-9 text-zinc-300" />
                  <p className="mt-3 font-display text-base font-semibold text-zinc-900">
                    {orders.length === 0
                      ? `No customer orders yet for ${shop.name}`
                      : 'No orders match your filter'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {orders.length === 0
                      ? 'When a customer orders from your shop, full booking details will appear here.'
                      : 'Try clearing the search or switching back to All orders.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {visibleOrders.map((order) => {
                    const draft = getOrderDraft(order);
                    const stageMeta = getStageMeta(order.currentStage);
                    const bookedDateTime = formatBookingDateTime(order.createdAt);
                    const isCancelled = order.currentStage === 'cancelled';
                    return (
                      <article
                        key={order.id}
                        className={`rounded-2xl border bg-white p-5 sm:p-6 space-y-5 ${
                          isCancelled ? 'border-rose-200' : 'border-[#E6DFD3]'
                        }`}
                      >
                        {/* Top Booking Meta Bar */}
                        <div className="flex flex-col gap-3 border-b border-[#EAE5DC] pb-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-zinc-900 text-sm">
                                {order.id}
                              </span>
                              <span className="rounded-md bg-[#FAF8F5] border border-[#E6DFD3] px-2 py-0.5 font-semibold text-zinc-700">
                                {order.paymentMethod}
                              </span>
                              <span
                                className={`rounded-md border px-2 py-0.5 font-semibold ${
                                  isCancelled
                                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                                    : order.currentStage === 'delivered'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-orange-50 border-[#C2410C]/25 text-[#C2410C]'
                                }`}
                              >
                                Order Status: {stageMeta.label}
                              </span>
                            </div>
                            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                              <Calendar className="h-3.5 w-3.5 text-[#C2410C]" />
                              <span>
                                Booking Date &amp; Time:{' '}
                                <span className="font-semibold text-zinc-900">
                                  {bookedDateTime}
                                </span>
                              </span>
                            </p>
                          </div>

                          <div className="text-left sm:text-right">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                              Order Total
                            </p>
                            <p className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
                              {formatINR(order.total)}
                            </p>
                          </div>
                        </div>

                        {/* Customer & Packing Address Details */}
                        {(() => {
                          const packingDetails = resolveOrderPackingDetails(order);
                          return (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-3.5 space-y-2">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                                  Customer Details
                                </p>
                                <div className="space-y-1.5">
                                  <div>
                                    <p className="text-[11px] font-medium text-zinc-500">
                                      Customer Name
                                    </p>
                                    <p className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-zinc-900">
                                      <User className="h-4 w-4 shrink-0 text-[#C2410C]" />
                                      <span className="break-words">
                                        {packingDetails.customerName}
                                      </span>
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-medium text-zinc-500">
                                      Mobile Number
                                    </p>
                                    <p className="mt-0.5 flex items-center gap-2 font-mono text-xs font-semibold text-zinc-800">
                                      <Phone className="h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
                                      <span>{packingDetails.customerMobile}</span>
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-3.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Packing &amp; Delivery Address
                                  </p>
                                  {canEditOrderAddress(order.currentStage) ? (
                                    editingAddrOrderId !== order.id && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const parsed = parseDeliveryAddress(
                                            order.customerAddress
                                          );
                                          setEditingAddrOrderId(order.id);
                                          setAdminAddrFull(parsed.fullAddress);
                                          setAdminAddrNearby(parsed.nearbyLandmark);
                                          setAdminAddrPin(parsed.pinCode);
                                          setAdminAddrError(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#DED7CB] bg-white px-2 py-0.5 text-[11px] font-semibold text-zinc-800 hover:bg-[#F3EFE8]"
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

                                <div className="space-y-2">
                                  <div>
                                    <p className="text-[11px] font-medium text-zinc-500">
                                      Full Address
                                    </p>
                                    <p className="mt-0.5 flex items-start gap-2 text-xs font-medium text-zinc-900 leading-relaxed">
                                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
                                      <span className="break-words">
                                        {packingDetails.fullAddress}
                                      </span>
                                    </p>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div className="rounded-lg border border-[#E6DFD3] bg-white px-2.5 py-1.5">
                                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                        Nearby Landmark
                                      </span>
                                      <span className="mt-0.5 block text-xs font-semibold text-zinc-900 break-words">
                                        {packingDetails.nearbyLandmark}
                                      </span>
                                    </div>
                                    <div className="rounded-lg border border-[#E6DFD3] bg-white px-2.5 py-1.5">
                                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                        Pin Code
                                      </span>
                                      <span className="mt-0.5 block font-mono text-xs font-semibold text-zinc-900">
                                        {packingDetails.pinCode}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {editingAddrOrderId === order.id && (
                                  <form
                                    onSubmit={(e) =>
                                      handleAdminSaveOrderAddress(order, e)
                                    }
                                    className="mt-2 space-y-2 rounded-xl border border-[#EAE5DC] bg-white p-3"
                                  >
                                    <label
                                      htmlFor={`admin-addr-${order.id}`}
                                      className="block text-[11px] font-semibold text-zinc-700"
                                    >
                                      Full Delivery Address
                                    </label>
                                    <input
                                      id={`admin-addr-${order.id}`}
                                      type="text"
                                      required
                                      value={adminAddrFull}
                                      onChange={(e) =>
                                        setAdminAddrFull(e.target.value)
                                      }
                                      placeholder="House / Flat No., Street, Area, City"
                                      className="w-full rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
                                    />
                                    <div className="grid grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        required
                                        value={adminAddrNearby}
                                        onChange={(e) =>
                                          setAdminAddrNearby(e.target.value)
                                        }
                                        placeholder="Nearby Landmark"
                                        aria-label="Nearby Landmark"
                                        className="w-full rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
                                      />
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        required
                                        value={adminAddrPin}
                                        onChange={(e) =>
                                          setAdminAddrPin(
                                            e.target.value
                                              .replace(/\D/g, '')
                                              .slice(0, 6)
                                          )
                                        }
                                        placeholder="Pin Code"
                                        aria-label="Pin Code"
                                        className="w-full rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
                                      />
                                    </div>
                                    {adminAddrError && (
                                      <p
                                        role="alert"
                                        className="text-[11px] text-red-700"
                                      >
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
                            </div>
                          );
                        })()}

                        {/* Order Status & Live Location Control directly below Customer Details */}
                        {isCancelled ? (
                          <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
                                <XCircle className="h-4 w-4 shrink-0" />
                                <span>Cancelled by Customer — Do Not Pack or Dispatch</span>
                              </p>
                              <span className="text-[11px] font-medium text-rose-700">
                                {formatBookingDateTime(
                                  order.cancelledAt || order.updatedAt
                                )}
                              </span>
                            </div>
                            <p className="text-xs text-rose-900">
                              <span className="font-semibold">
                                Customer Cancellation Reason:
                              </span>{' '}
                              {order.cancellationReason || 'Cancelled by customer'}
                            </p>
                          </div>
                        ) : (
                          <form
                            onSubmit={(e) => handleUpdateOrderTracking(order, e)}
                            className="rounded-xl border border-[#E6DFD3] bg-[#FAF8F5]/75 p-4 space-y-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Truck className="h-4 w-4 shrink-0 text-[#C2410C]" />
                                <span className="text-xs font-bold text-zinc-900">
                                  Order Tracking Stage &amp; Current Location
                                </span>
                              </div>
                              <span className="text-[11px] font-medium text-zinc-500">
                                Live syncs to Customer My Orders
                              </span>
                            </div>

                            <div>
                              <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                                Set Delivery Stage
                              </span>
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                                {DELIVERY_STAGES.map((st) => (
                                  <button
                                    key={st.key}
                                    type="button"
                                    onClick={() =>
                                      updateOrderDraft(order, { stage: st.key })
                                    }
                                    className={`rounded-xl border px-3 py-2 text-xs font-semibold leading-tight transition-colors ${
                                      draft.stage === st.key
                                        ? 'border-[#C2410C] bg-[#C2410C] text-white'
                                        : 'border-[#DED7CB] bg-white text-zinc-700 hover:border-[#C2410C]/50 hover:text-zinc-900'
                                    }`}
                                  >
                                    {st.key === 'out_for_delivery'
                                      ? 'Out for Delivery'
                                      : st.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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
                                  className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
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
                                  className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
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
                                  className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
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
                                  className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:outline-none"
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
                        )}

                        {/* Ordered Products Breakdown for Packing */}
                        <div className="rounded-xl border border-[#EAE5DC] bg-white overflow-hidden">
                          <div className="flex flex-col gap-1.5 border-b border-[#EAE5DC] bg-[#FAF8F5] px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-900">
                              <Package className="h-4 w-4 shrink-0 text-[#C2410C]" />
                              <span>
                                Ordered Product(s) ({order.items.length} ·{' '}
                                {order.items.reduce(
                                  (sum, i) => sum + Math.max(1, Number(i.quantity) || 1),
                                  0
                                )}{' '}
                                {order.items.reduce(
                                  (sum, i) => sum + Math.max(1, Number(i.quantity) || 1),
                                  0
                                ) === 1
                                  ? 'item'
                                  : 'items'}
                                )
                              </span>
                            </span>
                            <span className="font-mono text-xs text-zinc-600 tabular-nums">
                              Subtotal {formatINR(order.subtotal)} · Delivery{' '}
                              {order.deliveryFee === 0
                                ? 'FREE'
                                : formatINR(order.deliveryFee)}
                            </span>
                          </div>
                          <ul className="divide-y divide-[#EAE5DC]">
                            {order.items.map((item, idx) => {
                              const packingItem = resolveOrderItemPackingInfo(
                                item,
                                orderItemLookupProducts
                              );
                              const imgKey = `${order.id}-${item.productId}-${idx}`;
                              const step = orderItemFallbackStep[imgKey];
                              const activeImgSrc =
                                step === 'broken'
                                  ? ''
                                  : step === 'fallback'
                                  ? packingItem.fallbackImageUrl
                                  : packingItem.imageUrl ||
                                    packingItem.fallbackImageUrl;
                              const triggerImageFallback = () =>
                                setOrderItemFallbackStep((prev) => ({
                                  ...prev,
                                  [imgKey]:
                                    prev[imgKey] === undefined &&
                                    packingItem.fallbackImageUrl &&
                                    packingItem.fallbackImageUrl !== activeImgSrc
                                      ? 'fallback'
                                      : 'broken',
                                }));
                              return (
                                <li
                                  key={imgKey}
                                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                    {activeImgSrc ? (
                                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#DED7CB] bg-white p-1.5">
                                        <img
                                          src={activeImgSrc}
                                          alt={packingItem.name}
                                          referrerPolicy="no-referrer"
                                          onLoad={(e) => {
                                            if (e.currentTarget.naturalWidth === 0) {
                                              triggerImageFallback();
                                            }
                                          }}
                                          onError={triggerImageFallback}
                                          className="h-full w-full bg-white object-contain"
                                        />
                                      </div>
                                    ) : (
                                      <div
                                        aria-label={`${packingItem.name} photo placeholder`}
                                        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#DED7CB] bg-[#FAF8F5] text-zinc-400"
                                      >
                                        <Package className="h-5 w-5" />
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <p className="break-words text-sm font-semibold text-zinc-900 leading-snug">
                                        {packingItem.name}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        <span className="rounded-md border border-[#E6DFD3] bg-[#FAF8F5] px-2 py-0.5 font-medium text-zinc-700">
                                          {packingItem.category}
                                        </span>
                                        <span className="rounded-md border border-[#C2410C]/25 bg-orange-50 px-2 py-0.5 font-mono font-bold text-[#C2410C]">
                                          Qty: {packingItem.quantity}
                                        </span>
                                        <span className="font-mono text-zinc-600 tabular-nums">
                                          {formatINR(packingItem.unitPrice)} each
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center justify-between border-t border-dashed border-[#EAE5DC] pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right shrink-0">
                                    <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 sm:hidden">
                                      Item Price
                                    </span>
                                    <span className="font-mono text-sm sm:text-base font-bold text-zinc-900 tabular-nums">
                                      {formatINR(packingItem.lineTotal)}
                                    </span>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
            );
          })()}

          {/* Section 4: Shop Settings */}
          {section === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-[#E6DFD3] bg-white p-6 space-y-4 max-w-2xl"
            >
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-zinc-900">
                  Shop Settings &amp; Contact Details
                </h2>
                <p className="text-sm text-zinc-500">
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

              <div className="border-t border-[#EAE5DC] pt-5 mt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] p-4">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-zinc-900">
                      Branch &amp; Shop Admin Accounts ({allBranches.length})
                    </p>
                    <p className="text-[11px] text-zinc-600">
                      Currently managing <strong className="text-zinc-900">{shop.name}</strong> ({shop.shopCode}). Create or switch branches to upload products and manage bookings separately.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyBranchAdminLink(shop)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                        copiedBranchId === shop.id
                          ? 'bg-emerald-600 text-white'
                          : 'border border-[#DED7CB] bg-white text-zinc-900 hover:border-[#C2410C]'
                      }`}
                    >
                      {copiedBranchId === shop.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Link Copied
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3.5 w-3.5 text-[#C2410C]" />
                          Share Admin Login
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openBranchModal('switch')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED7CB] bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 hover:border-[#C2410C] transition-colors"
                    >
                      <Building2 className="h-3.5 w-3.5 text-[#C2410C]" />
                      Switch Branch
                    </button>
                    <button
                      type="button"
                      onClick={() => openBranchModal('create')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create New Branch
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#EAE5DC] pt-5 mt-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-zinc-900">
                    Shop Session & Logout
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Your shop login stays active until you choose to log out here.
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
              </div>
            </form>
          )}
        </main>
      </div>

      {branchModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="branch-manager-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#EAE5DC] px-5 py-4">
              <div>
                <h3
                  id="branch-manager-title"
                  className="font-display text-lg font-bold text-zinc-900"
                >
                  Branch &amp; Shop Admin Accounts
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Each branch has its own separate catalog, Smart Photo Mode uploads, and orders.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close branch manager"
                onClick={() => setBranchModalOpen(false)}
                className="rounded-lg border border-[#DED7CB] p-1.5 text-zinc-600 hover:bg-[#FAF8F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 border-b border-[#EAE5DC] bg-[#FAF8F5] px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setBranchError(null);
                  setBranchModalTab('switch');
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                  branchModalTab === 'switch'
                    ? 'bg-[#18181B] text-white'
                    : 'border border-[#DED7CB] bg-white text-zinc-700 hover:border-[#C2410C]'
                }`}
              >
                Switch Branch ({allBranches.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setBranchError(null);
                  setBranchModalTab('create');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                  branchModalTab === 'create'
                    ? 'bg-[#C2410C] text-white'
                    : 'border border-[#DED7CB] bg-white text-zinc-700 hover:border-[#C2410C]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Create New Branch
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {branchError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {branchError}
                </div>
              )}

              {branchModalTab === 'switch' ? (
                <ul className="space-y-3">
                  {allBranches.map((branch) => {
                    const isActive = branch.id === shop.id;
                    const isUnlocked = Boolean(savedBranchTokens[branch.id]);
                    const isPinOpen = branchPinTargetId === branch.id;
                    const isSwitching = switchingBranchId === branch.id;
                    return (
                      <li
                        key={branch.id}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          isActive
                            ? 'border-emerald-300 bg-emerald-50/40'
                            : 'border-[#E6DFD3] bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#C2410C]">
                                {branch.shopCode}
                              </span>
                              <span className="text-xs text-zinc-500">
                                {branch.city}
                              </span>
                              {isActive && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Active Workspace
                                </span>
                              )}
                            </div>
                            <p className="mt-1 font-display text-sm font-bold text-zinc-900 truncate">
                              {branch.name}
                            </p>
                            <p className="text-xs text-zinc-500 truncate">
                              Manager: {branch.ownerName} · {branch.address}
                            </p>
                          </div>

                          {!isActive && (
                            <button
                              type="button"
                              disabled={isSwitching}
                              onClick={() => handleSwitchToBranch(branch)}
                              className="shrink-0 rounded-xl bg-[#18181B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors disabled:opacity-60"
                            >
                              {isSwitching
                                ? 'Opening...'
                                : isUnlocked
                                ? 'Switch Branch'
                                : 'Enter PIN'}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE5DC] pt-3">
                          <span className="truncate font-mono text-[11px] text-zinc-500 max-w-[260px]">
                            ?portal=admin&amp;shop={branch.shopCode}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Share Admin Login for ${branch.name}`}
                              onClick={() => handleCopyBranchAdminLink(branch)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                                copiedBranchId === branch.id
                                  ? 'bg-emerald-600 text-white'
                                  : 'border border-[#DED7CB] bg-[#FAF8F5] text-zinc-900 hover:border-[#C2410C]'
                              }`}
                            >
                              {copiedBranchId === branch.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Link Copied
                                </>
                              ) : (
                                <>
                                  <Share2 className="h-3.5 w-3.5 text-[#C2410C]" />
                                  Share Admin Login
                                </>
                              )}
                            </button>
                            <a
                              href={buildShopAdminWhatsAppUrl(
                                getBranchShareUrl(branch),
                                branch.name,
                                branch.shopCode
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Share ${branch.name} Admin Login via WhatsApp`}
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                            >
                              WhatsApp
                            </a>
                          </div>
                        </div>

                        {!isActive && isPinOpen && (
                          <form
                            onSubmit={(e) => handleVerifyBranchPin(branch, e)}
                            className="flex items-center gap-2 border-t border-[#EAE5DC] pt-3"
                          >
                            <input
                              type="password"
                              required
                              value={branchPinInput}
                              onChange={(e) => setBranchPinInput(e.target.value)}
                              placeholder={`Enter PIN for ${branch.shopCode}`}
                              aria-label={`Enter PIN for ${branch.name}`}
                              className="flex-1 rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isSwitching}
                              className="rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412] disabled:opacity-60"
                            >
                              {isSwitching ? 'Verifying...' : 'Open Branch'}
                            </button>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <form
                  id="create-branch-form"
                  onSubmit={handleCreateBranch}
                  className="space-y-3.5"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="branch-name"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Branch / Shop Name <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="branch-name"
                        type="text"
                        required
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="e.g., BazaarHub Pune Branch"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="branch-owner"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Branch Admin / Owner <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="branch-owner"
                        type="text"
                        required
                        value={newBranchOwner}
                        onChange={(e) => setNewBranchOwner(e.target.value)}
                        placeholder="e.g., Kiran Patel"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="branch-mobile"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Branch Mobile (10 digits) <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="branch-mobile"
                        type="tel"
                        required
                        value={newBranchMobile}
                        onChange={(e) => setNewBranchMobile(e.target.value)}
                        placeholder="9820012345"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="branch-city"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        City <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="branch-city"
                        type="text"
                        required
                        value={newBranchCity}
                        onChange={(e) => setNewBranchCity(e.target.value)}
                        placeholder="e.g., Pune"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="branch-address"
                      className="block text-xs font-semibold text-zinc-700 mb-1"
                    >
                      Branch Full Address <span className="text-[#C2410C]">*</span>
                    </label>
                    <input
                      id="branch-address"
                      type="text"
                      required
                      value={newBranchAddress}
                      onChange={(e) => setNewBranchAddress(e.target.value)}
                      placeholder="Shop 4, FC Road, Shivajinagar"
                      className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="branch-category"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Store Focus
                      </label>
                      <input
                        id="branch-category"
                        type="text"
                        value={newBranchCategory}
                        onChange={(e) => setNewBranchCategory(e.target.value)}
                        placeholder="Electronics & Retail"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="branch-pin"
                        className="block text-xs font-semibold text-zinc-700 mb-1"
                      >
                        Branch Admin PIN (4+ digits) <span className="text-[#C2410C]">*</span>
                      </label>
                      <input
                        id="branch-pin"
                        type="password"
                        required
                        minLength={4}
                        value={newBranchPin}
                        onChange={(e) => setNewBranchPin(e.target.value)}
                        placeholder="e.g., 4321"
                        className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#C2410C] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={creatingBranch}
                    className="w-full rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                  >
                    {creatingBranch
                      ? 'Creating Branch Admin...'
                      : 'Create Branch & Open Admin Workspace'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {showLogoutConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="admin-logout-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3
              id="admin-logout-title"
              className="font-display text-lg font-bold text-zinc-900"
            >
              Log out of Shop Admin?
            </h3>
            <p className="text-sm text-zinc-600">
              You will stay logged in automatically unless you confirm logout. Your saved products and orders remain safe.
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
                  onLogout();
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Logout
              </button>
            </div>
          </div>
        </div>
      )}
      <BottomNavBar
        activeTab="none"
        cartCount={cartCount}
        onHome={() => {
          if (onOpenCustomerTab) {
            onOpenCustomerTab('storefront');
          } else {
            onGoHome?.();
          }
        }}
        onCategories={() => {
          if (onOpenCustomerTab) {
            onOpenCustomerTab('categories');
          } else {
            onGoHome?.();
          }
        }}
        onAccount={() => {
          if (onOpenCustomerTab) {
            onOpenCustomerTab('account');
          } else {
            onGoHome?.();
          }
        }}
        onCart={() => {
          if (onOpenCustomerTab) {
            onOpenCustomerTab('cart');
          } else {
            onGoHome?.();
          }
        }}
      />
    </div>
  );
}
