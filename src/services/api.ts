import type {
  CustomerProfile,
  DeliveryStage,
  ExtractedProductDetails,
  Order,
  Product,
  Shop,
} from '../types/commerce';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchMarketplace(): Promise<{
  shops: Shop[];
  products: Product[];
}> {
  return requestJson('/api/marketplace');
}

export async function loginCustomerFatafat(payload: {
  name: string;
  mobile: string;
  address?: string;
}): Promise<{ customer: CustomerProfile; orders: Order[] }> {
  return requestJson('/api/auth/customer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateCustomerAddress(
  mobile: string,
  address: string
): Promise<{ customer: CustomerProfile }> {
  return requestJson(`/api/customers/${encodeURIComponent(mobile)}/address`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address }),
  });
}

export async function updateOrderDeliveryAddress(
  orderId: string,
  customerMobile: string,
  address: string
): Promise<{ order: Order }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/address`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerMobile, address }),
  });
}

export async function cancelCustomerOrder(
  orderId: string,
  customerMobile: string,
  reason: string
): Promise<{ order: Order }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerMobile, reason }),
  });
}

export async function fetchCustomerOrders(mobile: string): Promise<{ orders: Order[] }> {
  return requestJson(`/api/orders/customer/${encodeURIComponent(mobile)}`);
}

export async function loginShopAdmin(payload: {
  shopCode: string;
  pin: string;
}): Promise<{
  token: string;
  shop: Shop;
  products: Product[];
  orders: Order[];
}> {
  return requestJson('/api/auth/shop-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function registerNewShop(payload: {
  name: string;
  ownerName: string;
  mobile: string;
  address: string;
  city: string;
  category: string;
  tagline: string;
  pin: string;
}): Promise<{
  token: string;
  shop: Shop;
  products: Product[];
  orders: Order[];
}> {
  return requestJson('/api/auth/shop-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchShopDashboard(
  shopId: string,
  token: string
): Promise<{ shop: Shop; products: Product[]; orders: Order[] }> {
  return requestJson(`/api/admin/shops/${encodeURIComponent(shopId)}/dashboard`, {
    headers: { 'x-shop-token': token },
  });
}

export async function updateShopProfile(
  shopId: string,
  token: string,
  payload: Partial<Shop>
): Promise<{ shop: Shop }> {
  return requestJson(`/api/admin/shops/${encodeURIComponent(shopId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'x-shop-token': token,
    },
    body: JSON.stringify(payload),
  });
}

export async function analyzeProductImageWithAI(
  token: string,
  payload: { imageBase64: string; mimeType: string; fileName?: string }
): Promise<{ imageUrl: string; extracted: ExtractedProductDetails }> {
  return requestJson('/api/ai/analyze-product-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-shop-token': token,
    },
    body: JSON.stringify(payload),
  });
}

export async function createShopProduct(
  shopId: string,
  token: string,
  payload: {
    name: string;
    category: string;
    price: number;
    description: string;
    brandOrMaterial: string;
    specs: string[];
    stock: number;
    imageUrl?: string;
    imageBase64?: string;
    mimeType?: string;
  }
): Promise<{ product: Product }> {
  return requestJson(`/api/admin/shops/${encodeURIComponent(shopId)}/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-shop-token': token,
    },
    body: JSON.stringify(payload),
  });
}

export async function updateShopProduct(
  shopId: string,
  token: string,
  productId: string,
  payload: {
    name: string;
    category: string;
    price: number;
    description: string;
    brandOrMaterial: string;
    specs: string[];
    stock: number;
    imageUrl?: string;
    imageBase64?: string;
    mimeType?: string;
  }
): Promise<{ product: Product }> {
  return requestJson(
    `/api/admin/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-shop-token': token,
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteShopProduct(
  shopId: string,
  token: string,
  productId: string
): Promise<{ deleted: boolean }> {
  return requestJson(
    `/api/admin/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
    {
      method: 'DELETE',
      headers: { 'x-shop-token': token },
    }
  );
}

export async function placeCustomerOrder(payload: {
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  paymentMethod: 'COD' | 'UPI';
  items: Array<{
    productId: string;
    name?: string;
    imageUrl?: string;
    image?: string;
    photo?: string;
    quantity: number;
    productSnapshot?: Product;
    shopSnapshot?: Shop;
  }>;
}): Promise<{ orders: Order[] }> {
  return requestJson('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function restoreMarketplaceItems(payload: {
  shops: Shop[];
  products: Product[];
}): Promise<{ restoredShops: number; restoredProducts: number }> {
  return requestJson('/api/marketplace/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateOrderDeliveryTracking(
  shopId: string,
  token: string,
  orderId: string,
  payload: {
    stage: DeliveryStage;
    location: string;
    courierName: string;
    courierMobile: string;
    note: string;
  }
): Promise<{ order: Order }> {
  return requestJson(
    `/api/admin/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(orderId)}/tracking`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-shop-token': token,
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function updateAdminOrderDeliveryAddress(
  shopId: string,
  token: string,
  orderId: string,
  address: string
): Promise<{ order: Order }> {
  return requestJson(
    `/api/admin/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(orderId)}/address`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-shop-token': token,
      },
      body: JSON.stringify({ address }),
    }
  );
}
