import type { Order, Product, Shop } from '../types/commerce';

const SAVED_PRODUCTS_KEY = 'bazaarhub_saved_products_v1';
const DELETED_PRODUCT_IDS_KEY = 'bazaarhub_deleted_product_ids_v1';
const SAVED_SHOPS_KEY = 'bazaarhub_saved_shops_v1';
const SAVED_ORDERS_KEY = 'bazaarhub_saved_orders_v1';

function readJsonArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonSafe(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedProducts(): Product[] {
  return readJsonArray<Product>(SAVED_PRODUCTS_KEY);
}

export function loadDeletedProductIds(): string[] {
  return readJsonArray<string>(DELETED_PRODUCT_IDS_KEY).filter(
    (id): id is string => typeof id === 'string'
  );
}

export function upsertSavedProduct(product: Product): Product[] {
  const current = loadSavedProducts().filter((p) => p.id !== product.id);
  const next = [product, ...current];

  // Un-mark deleted if re-saved
  const deleted = loadDeletedProductIds().filter((id) => id !== product.id);
  writeJsonSafe(DELETED_PRODUCT_IDS_KEY, deleted);

  if (!writeJsonSafe(SAVED_PRODUCTS_KEY, next)) {
    // Trim oldest items gracefully if browser quota is near full
    let trimmed = [...next];
    while (trimmed.length > 1) {
      trimmed.pop();
      if (writeJsonSafe(SAVED_PRODUCTS_KEY, trimmed)) {
        return trimmed;
      }
    }
  }
  return next;
}

export function removeSavedProduct(productId: string): void {
  const next = loadSavedProducts().filter((p) => p.id !== productId);
  writeJsonSafe(SAVED_PRODUCTS_KEY, next);

  const deleted = Array.from(new Set([...loadDeletedProductIds(), productId]));
  writeJsonSafe(DELETED_PRODUCT_IDS_KEY, deleted);
}

export function loadSavedShops(): Shop[] {
  return readJsonArray<Shop>(SAVED_SHOPS_KEY);
}

export function upsertSavedShop(shop: Shop): Shop[] {
  const current = loadSavedShops().filter((s) => s.id !== shop.id);
  const next = [shop, ...current];
  writeJsonSafe(SAVED_SHOPS_KEY, next);
  return next;
}

export function loadSavedOrders(): Order[] {
  return readJsonArray<Order>(SAVED_ORDERS_KEY);
}

export function saveOrdersSnapshot(ordersToSave: Order[]): Order[] {
  if (!ordersToSave.length) return loadSavedOrders();
  const byId = new Map<string, Order>();
  for (const o of loadSavedOrders()) {
    if (o?.id) byId.set(o.id, o);
  }
  for (const o of ordersToSave) {
    if (!o?.id) continue;
    byId.set(o.id, {
      ...o,
      items: (o.items ?? []).map((item) => {
        const primaryImg =
          item.imageUrl || item.image || item.photo || '';
        const keepImg =
          primaryImg.startsWith('data:') && primaryImg.length > 90_000
            ? ''
            : primaryImg;
        return {
          ...item,
          imageUrl: keepImg,
        };
      }),
    });
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 80);
  if (!writeJsonSafe(SAVED_ORDERS_KEY, merged)) {
    const compact = merged.map((o) => ({
      ...o,
      items: (o.items ?? []).map((item) => ({
        ...item,
        imageUrl:
          item.imageUrl && item.imageUrl.startsWith('data:') && item.imageUrl.length > 1024
            ? ''
            : item.imageUrl,
      })),
    }));
    writeJsonSafe(SAVED_ORDERS_KEY, compact);
  }
  return merged;
}

export async function compressImageToCompactJpeg(dataUrl: string): Promise<string> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:')) {
    return dataUrl;
  }

  const encodePass = (maxDim: number, quality: number) =>
    new Promise<{ url: string; ok: boolean }>((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) {
          resolve({ url: '', ok: false });
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ url: dataUrl, ok: true });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ url: canvas.toDataURL('image/jpeg', quality), ok: true });
      };
      img.onerror = () => resolve({ url: '', ok: false });
      img.src = dataUrl;
    });

  const first = await encodePass(560, 0.72);
  if (!first.ok) {
    return '';
  }
  if (first.url.length <= 65_000) {
    return first.url;
  }
  const second = await encodePass(440, 0.58);
  if (second.ok && second.url.length <= 85_000) {
    return second.url;
  }
  const third = await encodePass(360, 0.48);
  if (third.ok && third.url.length < (second.url || first.url).length) {
    return third.url;
  }
  return second.ok && second.url.length < first.url.length ? second.url : first.url;
}

