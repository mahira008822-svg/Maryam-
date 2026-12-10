import type {
  CartItem,
  CustomerProfile,
  DeliveryStage,
  Order,
  OrderItem,
  Product,
  Shop,
} from '../types/commerce';

export const PRODUCT_CATEGORIES = [
  'TV',
  'Mobile',
  'Mobile Charger',
  'Electronics',
  'Home & Living',
  'Grocery',
  'Fashion',
  'Beauty',
  'Accessories',
] as const;

export function normalizeProductCategory(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = PRODUCT_CATEGORIES.find(
    (cat) => cat.toLowerCase() === trimmed.toLowerCase()
  );
  return match ?? trimmed;
}

export function groupProductsByCategory(
  products: Product[]
): Array<{ category: string; products: Product[] }> {
  const buckets = new Map<string, Product[]>();
  for (const product of products) {
    const cat = normalizeProductCategory(product.category || '') || 'Accessories';
    const existing = buckets.get(cat);
    if (existing) {
      existing.push(product);
    } else {
      buckets.set(cat, [product]);
    }
  }

  const orderIndex = new Map<string, number>(
    PRODUCT_CATEGORIES.map((cat, idx) => [cat.toLowerCase(), idx])
  );

  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      const idxA = orderIndex.get(a.toLowerCase());
      const idxB = orderIndex.get(b.toLowerCase());
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return a.localeCompare(b);
    })
    .map(([category, items]) => ({ category, products: items }));
}

export const DELIVERY_STAGES: Array<{
  key: DeliveryStage;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    description: 'Order received by shop',
  },
  {
    key: 'packed',
    label: 'Packed at Shop',
    shortLabel: 'Packed',
    description: 'Items quality-checked & packed',
  },
  {
    key: 'dispatched',
    label: 'Dispatched from Shop',
    shortLabel: 'Dispatched',
    description: 'Handed over to delivery partner',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    shortLabel: 'On the Way',
    description: 'Delivery partner is near your area',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Package delivered to customer',
  },
];

export const FREE_DELIVERY_THRESHOLD = 999;
export const STANDARD_DELIVERY_FEE = 49;

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export function formatBookingDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }
  const datePart = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function validateCustomerLoginInput(input: {
  name: string;
  mobile: string;
}): { valid: boolean; error?: string; normalizedMobile?: string } {
  const name = input.name.trim();
  const normalizedMobile = normalizeMobile(input.mobile);

  if (name.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
    return {
      valid: false,
      error: 'Please enter a valid 10-digit Indian mobile number starting with 6–9.',
    };
  }
  return { valid: true, normalizedMobile };
}

export function validateDeliveryAddress(address: string): {
  valid: boolean;
  error?: string;
  trimmed?: string;
} {
  const trimmed = address.trim();
  if (trimmed.length < 6) {
    return {
      valid: false,
      error: 'Please enter your complete delivery address (house/street/city).',
    };
  }
  return { valid: true, trimmed };
}

export function validateOrderCheckoutInput(input: {
  name: string;
  address: string;
}): { valid: boolean; error?: string; trimmedName?: string; trimmedAddress?: string } {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  const addrCheck = validateDeliveryAddress(input.address);
  if (!addrCheck.valid || !addrCheck.trimmed) {
    return { valid: false, error: addrCheck.error };
  }
  return {
    valid: true,
    trimmedName,
    trimmedAddress: addrCheck.trimmed,
  };
}

export function composeDeliveryAddress(parts: {
  fullAddress: string;
  nearbyLandmark?: string;
  pinCode: string;
}): string {
  const full = parts.fullAddress.replace(/\s+/g, ' ').trim();
  const nearby = (parts.nearbyLandmark ?? '').replace(/\s+/g, ' ').trim();
  const pin = parts.pinCode.replace(/\D/g, '').slice(0, 6);
  const segments: string[] = [];
  if (full) segments.push(full);
  if (nearby) segments.push(`Nearby: ${nearby}`);
  if (pin) segments.push(`Pin Code: ${pin}`);
  return segments.join(' · ');
}

export function parseDeliveryAddress(raw: string): {
  fullAddress: string;
  nearbyLandmark: string;
  pinCode: string;
} {
  const source = (raw ?? '').trim();
  if (!source) {
    return { fullAddress: '', nearbyLandmark: '', pinCode: '' };
  }

  let working = source;
  let pinCode = '';
  let nearbyLandmark = '';

  const pinMatch = working.match(/(?:\s*·\s*)?Pin\s*Code:\s*(\d{6})\s*$/i);
  if (pinMatch) {
    pinCode = pinMatch[1];
    working = working.slice(0, pinMatch.index).trim();
  } else {
    const trailingPin = working.match(/(?:,|-|\s)+(\d{6})\s*$/);
    if (trailingPin) {
      pinCode = trailingPin[1];
      working = working.slice(0, trailingPin.index).trim();
    }
  }

  const nearbyMatch = working.match(/(?:\s*·\s*)?Nearby:\s*(.+)$/i);
  if (nearbyMatch) {
    nearbyLandmark = nearbyMatch[1].trim();
    working = working.slice(0, nearbyMatch.index).trim();
  }

  return {
    fullAddress: working.replace(/\s*·\s*$/, '').trim(),
    nearbyLandmark,
    pinCode,
  };
}

export function validateCheckoutMobile(
  mobile: string,
  required = true
): { valid: boolean; error?: string; normalizedMobile: string } {
  const normalizedMobile = normalizeMobile(mobile);
  if (!normalizedMobile) {
    if (!required) {
      return { valid: true, normalizedMobile: '' };
    }
    return {
      valid: false,
      error: 'Please enter your 10-digit mobile number.',
      normalizedMobile: '',
    };
  }
  if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
    return {
      valid: false,
      error: 'Please enter a valid 10-digit Indian mobile number starting with 6–9.',
      normalizedMobile,
    };
  }
  return { valid: true, normalizedMobile };
}

export function resolveCheckoutCustomerDefaults(customer: CustomerProfile): {
  name: string;
  mobile: string;
  fullAddress: string;
  nearbyLandmark: string;
  pinCode: string;
} {
  const trimmedName = (customer?.name ?? '').trim();
  const isGuest = !trimmedName || customer?.id === 'cust-guest';
  const parsed = parseDeliveryAddress(customer?.address ?? '');
  return {
    name: isGuest ? '' : trimmedName,
    mobile: isGuest ? '' : normalizeMobile(customer?.mobile ?? ''),
    fullAddress: parsed.fullAddress,
    nearbyLandmark: parsed.nearbyLandmark,
    pinCode: parsed.pinCode,
  };
}

export function validateStructuredDeliveryAddress(input: {
  name: string;
  mobile?: string;
  requireMobile?: boolean;
  fullAddress: string;
  nearbyLandmark: string;
  pinCode: string;
}): {
  valid: boolean;
  error?: string;
  trimmedName?: string;
  normalizedMobile?: string;
  formattedAddress?: string;
} {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  const mobileCheck = validateCheckoutMobile(
    input.mobile ?? '',
    Boolean(input.requireMobile)
  );
  if (!mobileCheck.valid) {
    return { valid: false, error: mobileCheck.error };
  }
  const full = input.fullAddress.replace(/\s+/g, ' ').trim();
  if (full.length < 5) {
    return {
      valid: false,
      error: 'Please enter your complete delivery address (house/flat, street, area).',
    };
  }
  const nearby = input.nearbyLandmark.replace(/\s+/g, ' ').trim();
  if (nearby.length < 2) {
    return {
      valid: false,
      error: 'Please enter a nearby landmark so delivery reaches you easily.',
    };
  }
  const pin = input.pinCode.replace(/\D/g, '');
  if (!/^\d{6}$/.test(pin)) {
    return {
      valid: false,
      error: 'Please enter a valid 6-digit Pin Code.',
    };
  }
  return {
    valid: true,
    trimmedName,
    normalizedMobile: mobileCheck.normalizedMobile,
    formattedAddress: composeDeliveryAddress({
      fullAddress: full,
      nearbyLandmark: nearby,
      pinCode: pin,
    }),
  };
}

export function validateCustomerInput(input: {
  name: string;
  mobile: string;
  address: string;
}): { valid: boolean; error?: string; normalizedMobile?: string } {
  const loginCheck = validateCustomerLoginInput({
    name: input.name,
    mobile: input.mobile,
  });
  if (!loginCheck.valid) {
    return loginCheck;
  }
  const addrCheck = validateDeliveryAddress(input.address);
  if (!addrCheck.valid) {
    return { valid: false, error: addrCheck.error };
  }
  return { valid: true, normalizedMobile: loginCheck.normalizedMobile };
}

export function validateShopRegistration(input: {
  name: string;
  ownerName: string;
  mobile: string;
  address: string;
  city: string;
  pin: string;
}): { valid: boolean; error?: string; normalizedMobile?: string } {
  const normalizedMobile = normalizeMobile(input.mobile);
  if (input.name.trim().length < 2) {
    return { valid: false, error: 'Shop name must be at least 2 characters.' };
  }
  if (input.ownerName.trim().length < 2) {
    return { valid: false, error: 'Owner name must be at least 2 characters.' };
  }
  if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
    return { valid: false, error: 'Enter a valid 10-digit shop mobile number.' };
  }
  if (input.address.trim().length < 5 || input.city.trim().length < 2) {
    return { valid: false, error: 'Enter complete shop address and city.' };
  }
  if (input.pin.trim().length < 4) {
    return { valid: false, error: 'Shop login PIN must be at least 4 characters.' };
  }
  return { valid: true, normalizedMobile };
}

export function calculateCartTotals(items: CartItem[]): {
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  freeDeliveryRemaining: number;
} {
  const itemCount = items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, item.product.price) * Math.max(0, item.quantity),
    0
  );
  if (itemCount === 0) {
    return {
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      total: 0,
      freeDeliveryRemaining: FREE_DELIVERY_THRESHOLD,
    };
  }
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
  const total = subtotal + deliveryFee;
  const freeDeliveryRemaining = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal);
  return { itemCount, subtotal, deliveryFee, total, freeDeliveryRemaining };
}

export function groupCartByShop(items: CartItem[]): Record<string, CartItem[]> {
  return items.reduce<Record<string, CartItem[]>>((acc, item) => {
    const key = item.product.shopId;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

export function addProductToCart(items: CartItem[], product: Product): CartItem[] {
  const existing = items.find((i) => i.product.id === product.id);
  if (existing) {
    return items.map((i) =>
      i.product.id === product.id
        ? { ...i, product, quantity: i.quantity + 1 }
        : i
    );
  }
  return [...items, { product, quantity: 1 }];
}

export function updateCartItemQuantity(
  items: CartItem[],
  productId: string,
  delta: number
): CartItem[] {
  return items
    .map((i) =>
      i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i
    )
    .filter((i) => i.quantity > 0);
}

export function filterProducts(
  products: Product[],
  options: { shopId?: string; category?: string; query?: string }
): Product[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const cat = options.category && options.category !== 'All' ? options.category : null;
  const shopId = options.shopId && options.shopId !== 'all' ? options.shopId : null;

  return products.filter((p) => {
    if (shopId && p.shopId !== shopId) return false;
    if (cat && p.category.toLowerCase() !== cat.toLowerCase()) return false;
    if (q) {
      const hay = `${p.name} ${p.category} ${p.description} ${p.brandOrMaterial}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterOrdersForShop(orders: Order[], shopId: string): Order[] {
  return orders.filter((o) => o.shopId === shopId);
}

export function filterOrdersForCustomer(orders: Order[], customer: CustomerProfile): Order[] {
  const targetMobile = normalizeMobile(customer.mobile);
  return orders.filter((o) => normalizeMobile(o.customerMobile) === targetMobile);
}

export const CANCEL_ORDER_REASONS = [
  'Ordered by mistake',
  'Delivery taking too long',
  'Found a better price',
  'Want to change address or items',
  'No longer needed',
] as const;

export function getStageIndex(stage: DeliveryStage): number {
  const idx = DELIVERY_STAGES.findIndex((s) => s.key === stage);
  return idx === -1 ? 0 : idx;
}

export function getStageMeta(stage: DeliveryStage) {
  if (stage === 'cancelled') {
    return {
      key: 'cancelled' as DeliveryStage,
      label: 'Order Cancelled',
      shortLabel: 'Cancelled',
      description: 'Order cancelled by customer',
    };
  }
  return DELIVERY_STAGES[getStageIndex(stage)] ?? DELIVERY_STAGES[0];
}

export function canEditOrderAddress(stage: DeliveryStage): boolean {
  return (
    stage !== 'out_for_delivery' &&
    stage !== 'delivered' &&
    stage !== 'cancelled'
  );
}

export function canCancelOrder(stage: DeliveryStage): boolean {
  return stage === 'placed' || stage === 'packed' || stage === 'dispatched';
}

export function validateCancelOrderInput(input: { reason: string }): {
  valid: boolean;
  error?: string;
  trimmedReason?: string;
} {
  const trimmed = (input.reason ?? '').replace(/\s+/g, ' ').trim();
  if (trimmed.length < 3) {
    return {
      valid: false,
      error:
        'Please pick a quick reason, type your reason, or speak it using the mic (at least 3 characters).',
    };
  }
  return {
    valid: true,
    trimmedReason: trimmed.slice(0, 250),
  };
}

export function mergeSpokenCancellationReason(
  existing: string,
  spoken: string
): string {
  const cleanSpoken = (spoken ?? '').replace(/\s+/g, ' ').trim();
  if (!cleanSpoken) return existing;
  const cleanExisting = (existing ?? '').replace(/\s+/g, ' ').trim();
  if (!cleanExisting) {
    return cleanSpoken.slice(0, 250);
  }
  if (cleanExisting.toLowerCase().includes(cleanSpoken.toLowerCase())) {
    return cleanExisting.slice(0, 250);
  }
  return `${cleanExisting}, ${cleanSpoken}`.slice(0, 250);
}

export function computeShopStats(products: Product[], orders: Order[], shopId: string) {
  const shopProducts = products.filter((p) => p.shopId === shopId);
  const shopOrders = filterOrdersForShop(orders, shopId);
  const revenue = shopOrders
    .filter((o) => o.currentStage !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);
  const activeDeliveries = shopOrders.filter(
    (o) => o.currentStage !== 'delivered' && o.currentStage !== 'cancelled'
  ).length;
  const deliveredCount = shopOrders.filter((o) => o.currentStage === 'delivered').length;
  const cancelledCount = shopOrders.filter((o) => o.currentStage === 'cancelled').length;

  return {
    productCount: shopProducts.length,
    orderCount: shopOrders.length,
    revenue,
    activeDeliveries,
    deliveredCount,
    cancelledCount,
  };
}

export function findShopById(shops: Shop[], shopId: string): Shop | undefined {
  return shops.find((s) => s.id === shopId);
}

export function pushNavHistory<T>(stack: T[], next: T): T[] {
  if (stack.length > 0 && stack[stack.length - 1] === next) {
    return stack;
  }
  return [...stack, next];
}

export function popNavHistory<T>(stack: T[]): { previous: T | null; nextStack: T[] } {
  if (stack.length <= 1) {
    return { previous: null, nextStack: stack };
  }
  const nextStack = stack.slice(0, -1);
  return {
    previous: nextStack[nextStack.length - 1] ?? null,
    nextStack,
  };
}

export function validateProductDraft(input: {
  name: string;
  category?: string;
  price: number;
  stock: number;
  imageUrl?: string;
  imageBase64?: string;
}): { valid: boolean; error?: string } {
  if (input.name.trim().length < 2) {
    return { valid: false, error: 'Product name must be at least 2 characters.' };
  }
  if (input.category !== undefined && !input.category.trim()) {
    return { valid: false, error: 'Please select a product category.' };
  }
  if (!Number.isFinite(input.price) || input.price <= 0) {
    return { valid: false, error: 'Please enter a valid positive product price.' };
  }
  if (!Number.isFinite(input.stock) || input.stock < 0) {
    return { valid: false, error: 'Stock quantity cannot be negative.' };
  }
  const hasImg =
    Boolean(input.imageUrl && input.imageUrl.trim()) ||
    Boolean(input.imageBase64 && input.imageBase64.trim());
  if (!hasImg) {
    return { valid: false, error: 'Please upload or provide a product image.' };
  }
  return { valid: true };
}

export function isProductWishlisted(ids: string[], productId: string): boolean {
  return ids.includes(productId);
}

export function toggleWishlistId(ids: string[], productId: string): string[] {
  if (!productId) return ids;
  if (ids.includes(productId)) {
    return ids.filter((id) => id !== productId);
  }
  return [productId, ...ids];
}

export function sanitizeExtractedProductName(
  rawName: string,
  fallback: string
): string {
  const cleaned = rawName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    !cleaned ||
    /^(img|image|photo|pic|dsc|pxl|screenshot|whatsapp|cam|vid|file|product)[\s\d_-]*$/i.test(
      cleaned
    ) ||
    /^\d+$/.test(cleaned)
  ) {
    return fallback;
  }
  const meaningfulTokens = cleaned
    .split(' ')
    .filter(Boolean)
    .filter(
      (token, index) =>
        !(index === 0 && /^product$/i.test(token) && cleaned.split(' ').length > 2) &&
        !/^\d{4,}$/.test(token) &&
        !/^(img|dsc|pxl|screenshot|whatsapp|vid)\d*$/i.test(token)
    );
  const alphaWords = meaningfulTokens.filter((t) => /[a-zA-Z]{2,}/.test(t));
  if (alphaWords.length === 0) {
    return fallback;
  }
  return meaningfulTokens
    .map((w) =>
      /^(tv|hd|4k|5g|uhd|led|usb|pd|anc|gan|rgb)$/i.test(w)
        ? w.toUpperCase()
        : w[0].toUpperCase() + w.slice(1)
    )
    .join(' ')
    .slice(0, 64);
}

export function inferProductDetailsFromPhoto(input: {
  fileName?: string;
  mimeType?: string;
}): {
  name: string;
  category: string;
  price: number;
  description: string;
  brandOrMaterial: string;
  specs: string[];
  stock: number;
} {
  const rawBase = (input.fileName ?? '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = rawBase.toLowerCase();

  const prettyTitle = (fallback: string) =>
    sanitizeExtractedProductName(rawBase, fallback);

  if (/\b(chargers?|adapters?|gan|type.?c|usb.?c|cables?|power.?banks?|charging)\b/.test(lower)) {
    const name = prettyTitle('65W Fast USB-C Mobile Charger');
    return {
      name,
      category: 'Mobile Charger',
      price: 1299,
      description: `${name} with smart surge protection and high-speed charging for smartphones and tablets.`,
      brandOrMaterial: 'GaN Fast Charge',
      specs: ['Fast Charging Output', 'Over-voltage Protection', 'Universal Compatibility'],
      stock: 25,
    };
  }

  if (/\b(tvs?|televisions?|smart.?tvs?|qled|oled|uhd|bravia|led.?tvs?)\b/.test(lower)) {
    const name = prettyTitle('4K Ultra HD Smart LED TV');
    return {
      name,
      category: 'TV',
      price: 32999,
      description: `${name} featuring vivid 4K HDR visuals, rich stereo audio, and built-in smart streaming apps.`,
      brandOrMaterial: '4K Smart Display',
      specs: ['4K Ultra HD Display', 'Dolby Stereo Audio', 'Built-in Wi-Fi & HDMI'],
      stock: 10,
    };
  }

  if (/\b(mobiles?|phones?|smartphones?|iphones?|pixels?|galaxy|moto|motorola|oneplus|redmi|xiaomi|realme|vivo|oppo|5g)\b/.test(lower)) {
    const name = prettyTitle('5G AMOLED Smartphone');
    return {
      name,
      category: 'Mobile',
      price: 18999,
      description: `${name} engineered with a crisp high-refresh display, multi-lens camera system, and all-day battery.`,
      brandOrMaterial: '5G Mobile Device',
      specs: ['AMOLED Display', 'High-Res Camera', 'All-Day Battery'],
      stock: 18,
    };
  }

  if (/\b(headphones?|headsets?|earbuds?|earphones?|watches?|smartwatches?|speakers?|laptops?|tablets?|bluetooth|audio)\b/.test(lower)) {
    const name = prettyTitle('Wireless Smart Electronics');
    return {
      name,
      category: 'Electronics',
      price: 2999,
      description: `${name} designed for crisp everyday performance and comfortable modern utility.`,
      brandOrMaterial: 'Precision Electronics',
      specs: ['Wireless Connectivity', 'Long Battery Life', 'Warranty Covered'],
      stock: 15,
    };
  }

  if (/\b(lamps?|sofas?|chairs?|tables?|decor|curtains?|bedsheets?|kitchen|bottles?|mugs?)\b/.test(lower)) {
    const name = prettyTitle('Modern Home Accent');
    return {
      name,
      category: 'Home & Living',
      price: 1799,
      description: `${name} crafted to elevate everyday home comfort and warm interior style.`,
      brandOrMaterial: 'Home Craft',
      specs: ['Durable Finish', 'Easy Care', 'Ready for Local Delivery'],
      stock: 12,
    };
  }

  if (/\b(honey|tea|coffee|rice|oil|spices?|snacks?|organic|grocery)\b/.test(lower)) {
    const name = prettyTitle('Artisanal Pantry Essential');
    return {
      name,
      category: 'Grocery',
      price: 499,
      description: `${name} sourced fresh in sealed food-grade packaging for everyday kitchen use.`,
      brandOrMaterial: 'Fresh Pantry',
      specs: ['Freshly Packed', 'Quality Tested', 'Sealed Container'],
      stock: 30,
    };
  }

  if (/\b(shirts?|kurtas?|dresses?|jackets?|jeans|shoes?|sneakers?|tshirts?|hoodies?|cotton|linen)\b/.test(lower)) {
    const name = prettyTitle('Everyday Cotton Apparel');
    return {
      name,
      category: 'Fashion',
      price: 1499,
      description: `${name} tailored in breathable fabric for comfortable all-season wear.`,
      brandOrMaterial: 'Handloom Cotton',
      specs: ['Breathable Fabric', 'Comfort Fit', 'Pre-Washed Finish'],
      stock: 20,
    };
  }

  if (/\b(creams?|serums?|perfumes?|lipsticks?|soaps?|lotions?|skincare|beauty)\b/.test(lower)) {
    const name = prettyTitle('Botanical Care Essential');
    return {
      name,
      category: 'Beauty',
      price: 799,
      description: `${name} formulated for gentle daily skincare and lasting freshness.`,
      brandOrMaterial: 'Clean Botanical',
      specs: ['Gentle Formula', 'Dermatologically Tested', 'Travel-Friendly'],
      stock: 20,
    };
  }

  const name = prettyTitle('New Store Product');
  return {
    name,
    category: 'Accessories',
    price: 999,
    description: `${name} available with verified shop quality and fast local doorstep delivery.`,
    brandOrMaterial: 'Local Quality',
    specs: ['Verified Quality', 'Fast Local Delivery'],
    stock: 15,
  };
}

export function mergePersistentShops(
  serverShops: Shop[],
  savedShops: Shop[]
): Shop[] {
  const byId = new Map<string, Shop>();
  for (const shop of savedShops) {
    if (shop?.id) byId.set(shop.id, shop);
  }
  for (const shop of serverShops) {
    if (shop?.id) byId.set(shop.id, shop);
  }
  return Array.from(byId.values());
}

export function mergePersistentProducts(
  serverProducts: Product[],
  savedProducts: Product[],
  deletedIds: string[] = []
): Product[] {
  const deletedSet = new Set(deletedIds);
  const savedById = new Map<string, Product>();
  for (const prod of savedProducts) {
    if (prod?.id && !deletedSet.has(prod.id)) {
      savedById.set(prod.id, prod);
    }
  }

  const merged: Product[] = [];
  const seen = new Set<string>();

  for (const prod of savedProducts) {
    if (!prod?.id || deletedSet.has(prod.id) || seen.has(prod.id)) continue;
    const serverMatch = serverProducts.find((s) => s.id === prod.id);
    if (serverMatch) {
      merged.push({
        ...serverMatch,
        imageUrl: prod.imageUrl?.startsWith('data:')
          ? prod.imageUrl
          : serverMatch.imageUrl || prod.imageUrl,
      });
    } else {
      merged.push(prod);
    }
    seen.add(prod.id);
  }

  for (const prod of serverProducts) {
    if (!prod?.id || deletedSet.has(prod.id) || seen.has(prod.id)) continue;
    const savedMatch = savedById.get(prod.id);
    merged.push(
      savedMatch?.imageUrl?.startsWith('data:')
        ? { ...prod, imageUrl: savedMatch.imageUrl }
        : prod
    );
    seen.add(prod.id);
  }

  return merged;
}

export function mergePersistentOrders(
  serverOrders: Order[],
  savedOrders: Order[]
): Order[] {
  const byId = new Map<string, Order>();
  for (const order of serverOrders) {
    if (order?.id) byId.set(order.id, order);
  }
  for (const order of savedOrders) {
    if (order?.id && !byId.has(order.id)) {
      byId.set(order.id, order);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function buildShopAdminShareUrl(origin: string, shopCode: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const normalizedCode = shopCode.trim().toUpperCase();
  const query = `?portal=admin&shop=${encodeURIComponent(normalizedCode)}`;
  return cleanOrigin ? `${cleanOrigin}/${query}` : `/${query}`;
}

export function buildShopAdminWhatsAppUrl(
  shareUrl: string,
  shopName: string,
  shopCode: string
): string {
  const normalizedCode = shopCode.trim().toUpperCase();
  const message = `Open your ${shopName.trim()} Seller Admin Portal (${normalizedCode}): ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function parseAdminRouteParams(
  search: string,
  hash: string
): {
  isAdminRoute: boolean;
  requestedShopCode: string | null;
  forceDemoAdmin: boolean;
} {
  const params = new URLSearchParams(search);
  const rawShop = params.get('shop')?.trim().toUpperCase() || '';
  const requestedShopCode = rawShop || null;
  const forceDemoAdmin = params.get('admin') === '1';
  const isAdminHash = hash.trim().toLowerCase() === '#admin';
  const isAdminRoute =
    params.get('portal') === 'admin' ||
    forceDemoAdmin ||
    Boolean(requestedShopCode) ||
    isAdminHash;

  return {
    isAdminRoute,
    requestedShopCode,
    forceDemoAdmin,
  };
}

export const MAX_INLINE_IMAGE_DATA_LENGTH = 220_000;

export function shouldInlineProductImageData(imageData: string | undefined): boolean {
  if (!imageData) return false;
  const trimmed = imageData.trim();
  return (
    trimmed.startsWith('data:image/') &&
    trimmed.length > 32 &&
    trimmed.length <= MAX_INLINE_IMAGE_DATA_LENGTH
  );
}

export function shouldHealProductImage(
  serverImageUrl: string | undefined,
  savedImageUrl: string | undefined
): boolean {
  const srv = (serverImageUrl ?? '').trim();
  const saved = (savedImageUrl ?? '').trim();
  if (!saved.startsWith('data:image/')) return false;
  if (!srv) return true;
  return srv.startsWith('/uploads/') || srv.startsWith('/api/uploads/');
}

export function resolveOrderPackingDetails(
  order: Pick<Order, 'customerName' | 'customerMobile' | 'customerAddress'>
): {
  customerName: string;
  customerMobile: string;
  fullAddress: string;
  nearbyLandmark: string;
  pinCode: string;
} {
  const parsed = parseDeliveryAddress(order.customerAddress ?? '');
  const normalizedMob = normalizeMobile(order.customerMobile ?? '');
  return {
    customerName: (order.customerName ?? '').trim() || 'Guest Customer',
    customerMobile:
      normalizedMob || (order.customerMobile ?? '').trim() || 'Not provided',
    fullAddress:
      parsed.fullAddress ||
      (order.customerAddress ?? '').trim() ||
      'Not provided',
    nearbyLandmark: parsed.nearbyLandmark || 'Not specified',
    pinCode: parsed.pinCode || 'Not specified',
  };
}

export function isValidImageSource(value: string | undefined | null): boolean {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return false;
  if (/^(null|undefined|none|n\/a|\[object object\])$/i.test(trimmed)) return false;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('blob:')
  );
}

export function pickValidImageUrl(
  ...candidates: Array<string | undefined | null>
): string {
  for (const candidate of candidates) {
    if (isValidImageSource(candidate)) {
      return (candidate ?? '').trim();
    }
  }
  return '';
}

function isEphemeralUploadUrl(url: string): boolean {
  return url.startsWith('/uploads/') || url.startsWith('/api/uploads/');
}

function normalizeProductNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveOrderItemPackingInfo(
  item: OrderItem,
  products: Product[]
): {
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  imageUrl: string;
  fallbackImageUrl: string;
} {
  const itemName = (item.name ?? '').trim();
  const normalizedTargetName = normalizeProductNameKey(itemName);

  const byId = products.filter((p) => p.id === item.productId);
  const byExactName =
    itemName.length > 0
      ? products.filter(
          (p) => p.name.trim().toLowerCase() === itemName.toLowerCase()
        )
      : [];
  const byNormalizedName =
    normalizedTargetName.length > 0
      ? products.filter(
          (p) => normalizeProductNameKey(p.name) === normalizedTargetName
        )
      : [];

  const allMatches = [...byId, ...byExactName, ...byNormalizedName];
  const catalogMatch =
    allMatches.find((p) => {
      const img = pickValidImageUrl(p.imageUrl, p.image, p.photo);
      return Boolean(img) && !isEphemeralUploadUrl(img);
    }) ??
    allMatches.find((p) =>
      Boolean(pickValidImageUrl(p.imageUrl, p.image, p.photo))
    ) ??
    allMatches[0];

  const itemImg = pickValidImageUrl(item.imageUrl, item.image, item.photo);
  const catalogImg = pickValidImageUrl(
    catalogMatch?.imageUrl,
    catalogMatch?.image,
    catalogMatch?.photo
  );

  let imageUrl = itemImg;
  let fallbackImageUrl = '';

  if (!imageUrl) {
    imageUrl = catalogImg;
  } else if (
    isEphemeralUploadUrl(imageUrl) &&
    catalogImg &&
    !isEphemeralUploadUrl(catalogImg)
  ) {
    fallbackImageUrl = imageUrl;
    imageUrl = catalogImg;
  } else if (catalogImg && catalogImg !== imageUrl) {
    fallbackImageUrl = catalogImg;
  }

  const quantity = Math.max(1, Number(item.quantity) || 1);
  const unitPrice = Math.max(0, Number(item.price) || 0);

  return {
    name: itemName || catalogMatch?.name?.trim() || 'Ordered Product',
    category:
      normalizeProductCategory((item.category ?? '').trim()) ||
      normalizeProductCategory((catalogMatch?.category ?? '').trim()) ||
      'General',
    quantity,
    unitPrice,
    lineTotal: unitPrice * quantity,
    imageUrl,
    fallbackImageUrl,
  };
}

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlyToCartWaypoint {
  offsetX: number;
  offsetY: number;
  scale: number;
  opacity: number;
}

export function computeFlyToCartWaypoints(
  source: RectBox,
  target: RectBox,
  stepsCount = 5
): {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  waypoints: FlyToCartWaypoint[];
} {
  const startX = source.left + source.width / 2;
  const startY = source.top + source.height / 2;
  const endX = target.left + target.width / 2;
  const endY = target.top + target.height / 2;

  const dx = endX - startX;
  const dy = endY - startY;

  const ctrlX = startX + dx * 0.42;
  const arcLift = Math.max(54, Math.min(130, Math.abs(dy) * 0.22 + 46));
  const ctrlY = Math.max(16, Math.min(startY, endY) - arcLift);

  const count = Math.max(5, stepsCount);
  const steps: Array<{ t: number; scale: number; opacity: number }> =
    stepsCount === 5
      ? [
          { t: 0, scale: 0.9, opacity: 0.96 },
          { t: 0.25, scale: 1.08, opacity: 1 },
          { t: 0.5, scale: 0.92, opacity: 1 },
          { t: 0.78, scale: 0.6, opacity: 0.95 },
          { t: 1, scale: 0.32, opacity: 0.25 },
        ]
      : Array.from({ length: count }, (_, idx) => {
          const t = idx / (count - 1);
          const scale =
            t <= 0.22
              ? 0.92 + (t / 0.22) * 0.16
              : 1.08 - ((t - 0.22) / 0.78) * 0.76;
          const opacity =
            t <= 0.1
              ? 0.94 + (t / 0.1) * 0.06
              : t <= 0.82
              ? 1
              : 1 - ((t - 0.82) / 0.18) * 0.82;
          return {
            t,
            scale: Math.round(scale * 1000) / 1000,
            opacity: Math.round(opacity * 1000) / 1000,
          };
        });

  const waypoints: FlyToCartWaypoint[] = steps.map(({ t, scale, opacity }) => {
    const oneMinusT = 1 - t;
    const bx =
      oneMinusT * oneMinusT * startX +
      2 * oneMinusT * t * ctrlX +
      t * t * endX;
    const by =
      oneMinusT * oneMinusT * startY +
      2 * oneMinusT * t * ctrlY +
      t * t * endY;
    return {
      offsetX: Math.round((bx - startX) * 100) / 100,
      offsetY: Math.round((by - startY) * 100) / 100,
      scale,
      opacity,
    };
  });

  return {
    startX,
    startY,
    endX,
    endY,
    waypoints,
  };
}


