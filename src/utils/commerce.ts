import type {
  CartItem,
  CustomerProfile,
  DeliveryStage,
  Order,
  Product,
  Shop,
} from '../types/commerce';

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

export function getStageIndex(stage: DeliveryStage): number {
  const idx = DELIVERY_STAGES.findIndex((s) => s.key === stage);
  return idx === -1 ? 0 : idx;
}

export function getStageMeta(stage: DeliveryStage) {
  return DELIVERY_STAGES[getStageIndex(stage)] ?? DELIVERY_STAGES[0];
}

export function canEditOrderAddress(stage: DeliveryStage): boolean {
  return stage !== 'out_for_delivery' && stage !== 'delivered';
}

export function computeShopStats(products: Product[], orders: Order[], shopId: string) {
  const shopProducts = products.filter((p) => p.shopId === shopId);
  const shopOrders = filterOrdersForShop(orders, shopId);
  const revenue = shopOrders.reduce((sum, o) => sum + o.total, 0);
  const activeDeliveries = shopOrders.filter((o) => o.currentStage !== 'delivered').length;
  const deliveredCount = shopOrders.filter((o) => o.currentStage === 'delivered').length;

  return {
    productCount: shopProducts.length,
    orderCount: shopOrders.length,
    revenue,
    activeDeliveries,
    deliveredCount,
  };
}

export function findShopById(shops: Shop[], shopId: string): Shop | undefined {
  return shops.find((s) => s.id === shopId);
}
