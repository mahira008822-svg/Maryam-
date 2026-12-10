import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  CustomerProfile,
  DeliveryStage,
  Order,
  Product,
  Shop,
} from './src/types/commerce';
import {
  DELIVERY_STAGES,
  FREE_DELIVERY_THRESHOLD,
  STANDARD_DELIVERY_FEE,
  canCancelOrder,
  canEditOrderAddress,
  inferProductDetailsFromPhoto,
  normalizeMobile,
  normalizeProductCategory,
  pickValidImageUrl,
  sanitizeExtractedProductName,
  shouldHealProductImage,
  shouldInlineProductImageData,
  validateCancelOrderInput,
  validateCheckoutMobile,
  validateCustomerLoginInput,
  validateDeliveryAddress,
  validateOrderCheckoutInput,
  validateShopRegistration,
} from './src/utils/commerce';

interface DatabaseState {
  shops: Array<Shop & { pin: string }>;
  products: Product[];
  customers: CustomerProfile[];
  orders: Order[];
  sessions: Record<string, string>; // token -> shopId
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'marketplace.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function createSeedState(): DatabaseState {
  const now = new Date().toISOString();
  const shops: Array<Shop & { pin: string }> = [
    {
      id: 'shop-101',
      shopCode: 'SHOP101',
      pin: '1234',
      name: 'Aarav Electronics & Living',
      ownerName: 'Aarav Mehta',
      mobile: '9876543210',
      address: 'Shop 14, Linking Road, Bandra West',
      city: 'Mumbai',
      category: 'Electronics & Home',
      tagline: 'Curated audio, wearables & architectural lighting',
      createdAt: now,
    },
    {
      id: 'shop-202',
      shopCode: 'SHOP202',
      pin: '2222',
      name: 'FreshBasket Artisanal Pantry',
      ownerName: 'Neha Kulkarni',
      mobile: '9811122233',
      address: 'Plot 8, 100 Feet Road, Indiranagar',
      city: 'Bengaluru',
      category: 'Grocery & Pantry',
      tagline: 'Small-batch honey, organic teas & daily pantry staples',
      createdAt: now,
    },
    {
      id: 'shop-303',
      shopCode: 'SHOP303',
      pin: '3333',
      name: 'Vastra Handloom Studio',
      ownerName: 'Kabir Singhania',
      mobile: '9822033445',
      address: '22 Johari Bazaar, MI Road',
      city: 'Jaipur',
      category: 'Fashion',
      tagline: 'Breathable handloom cotton-linen apparel',
      createdAt: now,
    },
  ];

  const products: Product[] = [
    {
      id: 'prod-1',
      shopId: 'shop-101',
      name: 'Studio ANC Wireless Headphones',
      category: 'Electronics',
      price: 3499,
      description:
        'Matte charcoal over-ear headphones with hybrid active noise cancellation, memory foam cushions, and crisp studio acoustics.',
      brandOrMaterial: 'Brushed Aluminum & Protein Leather',
      specs: ['40-hour battery life', 'USB-C fast charging', 'Bluetooth 5.3 multipoint'],
      stock: 18,
      imageUrl: '/src/assets/images/product_wireless_headphones_1796584208856.jpg',
      createdAt: now,
    },
    {
      id: 'prod-2',
      shopId: 'shop-101',
      name: 'Apex Titanium Smartwatch',
      category: 'Electronics',
      price: 4999,
      description:
        'Lightweight titanium-finish smartwatch with woven slate strap, heart-rate tracking, and bright all-day AMOLED display.',
      brandOrMaterial: 'Titanium Alloy & Woven Nylon',
      specs: ['7-day battery', '5ATM water resistant', 'AMOLED always-on display'],
      stock: 14,
      imageUrl: '/src/assets/images/product_smartwatch_pro_1796584210146.jpg',
      createdAt: now,
    },
    {
      id: 'prod-3',
      shopId: 'shop-101',
      name: 'Brushed Brass Architectural Desk Lamp',
      category: 'Home & Living',
      price: 2799,
      description:
        'Warm directional task lamp with solid brushed brass stem and matte alabaster shade for study desks and bedside tables.',
      brandOrMaterial: 'Brushed Brass & Matte Steel',
      specs: ['Warm 3000K LED included', 'Adjustable swivel arm', 'Braided linen cord'],
      stock: 9,
      imageUrl: '/src/assets/images/product_brass_desk_lamp_1796584210824.jpg',
      createdAt: now,
    },
    {
      id: 'prod-4',
      shopId: 'shop-202',
      name: 'Wildflower Honey & Chamomile Tea Duo',
      category: 'Grocery',
      price: 649,
      description:
        'Unfiltered golden Himalayan wildflower honey paired with soothing whole-flower chamomile loose leaf tea in a ceramic caddy.',
      brandOrMaterial: 'Raw Apiary Harvest',
      specs: ['250g raw honey jar', '80g chamomile tin', 'Zero added sugar'],
      stock: 32,
      imageUrl: '/src/assets/images/product_organic_honey_tea_1796584210922.jpg',
      createdAt: now,
    },
    {
      id: 'prod-5',
      shopId: 'shop-303',
      name: 'Indigo Handloom Linen Overshirt',
      category: 'Fashion',
      price: 1899,
      description:
        'Tailored breathable indigo overshirt woven by Jaipur artisans, finished with natural coconut-wood buttons and utility chest pocket.',
      brandOrMaterial: '100% Handloom Cotton-Linen',
      specs: ['Pre-washed soft finish', 'Natural wood buttons', 'Sizes S to XL'],
      stock: 22,
      imageUrl: '/src/assets/images/product_linen_kurta_jacket_1796584210211.jpg',
      createdAt: now,
    },
  ];

  const customers: CustomerProfile[] = [
    {
      id: 'cust-demo',
      name: 'Rahul Sharma',
      mobile: '9123456789',
      address: 'Flat 402, Green Park Enclave, Bandra East, Mumbai',
      createdAt: now,
    },
  ];

  const orders: Order[] = [
    {
      id: 'ORD-1042',
      shopId: 'shop-101',
      shopName: 'Aarav Electronics & Living',
      shopMobile: '9876543210',
      shopAddress: 'Shop 14, Linking Road, Bandra West, Mumbai',
      customerName: 'Rahul Sharma',
      customerMobile: '9123456789',
      customerAddress: 'Flat 402, Green Park Enclave, Bandra East, Mumbai',
      items: [
        {
          productId: 'prod-1',
          name: 'Studio ANC Wireless Headphones',
          category: 'Electronics',
          price: 3499,
          quantity: 1,
          imageUrl: '/src/assets/images/product_wireless_headphones_1796584208856.jpg',
        },
      ],
      subtotal: 3499,
      deliveryFee: 0,
      total: 3499,
      paymentMethod: 'COD',
      currentStage: 'out_for_delivery',
      currentLocation: 'Bandra Kurla Complex Hub, Mumbai',
      courierName: 'Ramesh Yadav',
      courierMobile: '9988776655',
      trackingHistory: [
        {
          id: 'trk-1',
          stage: 'placed',
          location: 'Aarav Electronics & Living, Bandra West',
          courierName: 'Pending Assignment',
          courierMobile: '-',
          note: 'Order confirmed via Cash on Delivery.',
          updatedAt: new Date(Date.now() - 1000 * 60 * 140).toISOString(),
        },
        {
          id: 'trk-2',
          stage: 'packed',
          location: 'Aarav Electronics & Living, Bandra West',
          courierName: 'Pending Assignment',
          courierMobile: '-',
          note: 'Headphones tested and sealed with warranty card.',
          updatedAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
        },
        {
          id: 'trk-3',
          stage: 'out_for_delivery',
          location: 'Bandra Kurla Complex Hub, Mumbai',
          courierName: 'Ramesh Yadav',
          courierMobile: '9988776655',
          note: 'Rider left BKC hub, reaching Bandra East in 25 minutes.',
          updatedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
        },
      ],
      createdAt: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    },
    {
      id: 'ORD-1043',
      shopId: 'shop-202',
      shopName: 'FreshBasket Artisanal Pantry',
      shopMobile: '9811122233',
      shopAddress: 'Plot 8, 100 Feet Road, Indiranagar, Bengaluru',
      customerName: 'Rahul Sharma',
      customerMobile: '9123456789',
      customerAddress: 'Flat 402, Green Park Enclave, Bandra East, Mumbai',
      items: [
        {
          productId: 'prod-4',
          name: 'Wildflower Honey & Chamomile Tea Duo',
          category: 'Grocery',
          price: 649,
          quantity: 1,
          imageUrl: '/src/assets/images/product_organic_honey_tea_1796584210922.jpg',
        },
      ],
      subtotal: 649,
      deliveryFee: 49,
      total: 698,
      paymentMethod: 'UPI',
      currentStage: 'packed',
      currentLocation: 'FreshBasket Packing Desk, Indiranagar',
      courierName: 'Assigning Courier',
      courierMobile: '-',
      trackingHistory: [
        {
          id: 'trk-4',
          stage: 'placed',
          location: 'FreshBasket Artisanal Pantry, Indiranagar',
          courierName: 'Pending',
          courierMobile: '-',
          note: 'Order received by FreshBasket Mart.',
          updatedAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
        },
        {
          id: 'trk-5',
          stage: 'packed',
          location: 'FreshBasket Packing Desk, Indiranagar',
          courierName: 'Pending',
          courierMobile: '-',
          note: 'Glass jar bubble-wrapped and ready for pickup.',
          updatedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
        },
      ],
      createdAt: new Date(Date.now() - 1000 * 60 * 65).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    },
  ];

  return {
    shops,
    products,
    customers,
    orders,
    sessions: {},
  };
}

function isLocalUploadPresent(url: string): boolean {
  const clean = url.trim();
  if (!clean.startsWith('/uploads/') && !clean.startsWith('/api/uploads/')) {
    return true;
  }
  const filename = path.basename(clean.split('?')[0]);
  return Boolean(filename) && fs.existsSync(path.join(UPLOADS_DIR, filename));
}

function normalizeNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadDb(): DatabaseState {
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedState();
    saveDb(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseState;
    const rawProducts = parsed.products ?? [];

    // Build lookup preferring inline/static or disk-present images by name
    const workingImgByName = new Map<string, string>();
    for (const p of rawProducts) {
      const candidate = pickValidImageUrl(p.imageUrl, p.image, p.photo);
      if (!candidate || !isLocalUploadPresent(candidate)) continue;
      const key = normalizeNameKey(p.name ?? '');
      if (!key) continue;
      const existing = workingImgByName.get(key);
      if (!existing || (candidate.startsWith('data:image/') && !existing.startsWith('data:image/'))) {
        workingImgByName.set(key, candidate);
      }
    }

    const products = rawProducts.map((p) => {
      const current = pickValidImageUrl(p.imageUrl, p.image, p.photo);
      if (current && isLocalUploadPresent(current)) {
        return current === p.imageUrl ? p : { ...p, imageUrl: current };
      }
      const healed = workingImgByName.get(normalizeNameKey(p.name ?? '')) || '';
      return healed ? { ...p, imageUrl: healed } : { ...p, imageUrl: current || p.imageUrl || '' };
    });

    const prodById = new Map(products.map((p) => [p.id, p]));
    const prodByName = new Map<string, Product>();
    for (const p of products) {
      const key = normalizeNameKey(p.name ?? '');
      if (!key) continue;
      const existing = prodByName.get(key);
      const img = pickValidImageUrl(p.imageUrl, p.image, p.photo);
      const existingImg = existing
        ? pickValidImageUrl(existing.imageUrl, existing.image, existing.photo)
        : '';
      if (!existing || (img && isLocalUploadPresent(img) && (!existingImg || !isLocalUploadPresent(existingImg)))) {
        prodByName.set(key, p);
      }
    }

    const orders = (parsed.orders ?? []).map((o) => ({
      ...o,
      items: (o.items ?? []).map((item) => {
        const prod =
          prodById.get(item.productId) ??
          prodByName.get(normalizeNameKey(item.name ?? ''));
        const prodImg = prod
          ? pickValidImageUrl(prod.imageUrl, prod.image, prod.photo)
          : '';
        const itemImg = pickValidImageUrl(item.imageUrl, item.image, item.photo);
        const itemImgUsable = Boolean(itemImg) && isLocalUploadPresent(itemImg);
        const prodImgUsable = Boolean(prodImg) && isLocalUploadPresent(prodImg);

        let hydratedImage = itemImg;
        if (!itemImgUsable && prodImgUsable) {
          hydratedImage = prodImg;
        } else if (
          (itemImg.startsWith('/uploads/') || itemImg.startsWith('/api/uploads/')) &&
          prodImg.startsWith('data:image/')
        ) {
          hydratedImage = prodImg;
        } else if (!hydratedImage) {
          hydratedImage = prodImg;
        }

        return {
          ...item,
          category: item.category || prod?.category || 'General',
          imageUrl: hydratedImage,
          ...(hydratedImage ? { image: hydratedImage, photo: hydratedImage } : {}),
        };
      }),
    }));
    return {
      shops: parsed.shops ?? [],
      products,
      customers: parsed.customers ?? [],
      orders,
      sessions: parsed.sessions ?? {},
    };
  } catch {
    const seed = createSeedState();
    saveDb(seed);
    return seed;
  }
}

function saveDb(state: DatabaseState): void {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

function publicShop(shop: Shop & { pin?: string }): Shop {
  const { pin: _pin, ...rest } = shop;
  return rest;
}

function saveBase64Upload(base64Data: string, mimeType: string): string {
  const cleanBase64 = base64Data.includes(',')
    ? base64Data.split(',')[1]
    : base64Data;
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : 'jpg';
  const filename = `prod_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const filePath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(filePath, Buffer.from(cleanBase64, 'base64'));
  return `/uploads/${filename}`;
}

function resolveDurableProductImage(rawInput: string, mimeType: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const dataUri = trimmed.startsWith('data:')
    ? trimmed
    : `data:${mimeType || 'image/jpeg'};base64,${trimmed}`;
  if (shouldInlineProductImageData(dataUri)) {
    return dataUri;
  }
  return saveBase64Upload(trimmed, mimeType);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Public Marketplace Data (Shops without PIN + Products)
  app.get('/api/marketplace', (_req, res) => {
    const db = loadDb();
    res.json({
      shops: db.shops.map(publicShop),
      products: db.products,
    });
  });

  // Restore locally saved shops & products if server container restarted
  app.post('/api/marketplace/restore', (req, res) => {
    const incomingShops = Array.isArray(req.body?.shops) ? req.body.shops : [];
    const incomingProducts = Array.isArray(req.body?.products) ? req.body.products : [];
    const db = loadDb();
    let restoredShops = 0;
    let restoredProducts = 0;

    for (const rawShop of incomingShops) {
      if (!rawShop?.id || !rawShop?.name) continue;
      if (!db.shops.some((s) => s.id === rawShop.id)) {
        db.shops.push({
          id: String(rawShop.id),
          shopCode: String(rawShop.shopCode || `SHOP${101 + db.shops.length * 101}`),
          pin: '1234',
          name: String(rawShop.name).trim(),
          ownerName: String(rawShop.ownerName || 'Branch Manager').trim(),
          mobile: normalizeMobile(String(rawShop.mobile || '9876543210')) || '9876543210',
          address: String(rawShop.address || 'Local Branch').trim(),
          city: String(rawShop.city || 'India').trim(),
          category: String(rawShop.category || 'General Retail').trim(),
          tagline: String(rawShop.tagline || 'Independent Shop Branch').trim(),
          createdAt: String(rawShop.createdAt || new Date().toISOString()),
        });
        restoredShops++;
      }
    }

    for (const rawProd of incomingProducts) {
      if (
        !rawProd?.id ||
        !rawProd?.shopId ||
        !rawProd?.name ||
        !(Number(rawProd.price) > 0)
      ) {
        continue;
      }
      const incomingImageUrl = String(rawProd.imageUrl || '').trim();
      const existingIdx = db.products.findIndex((p) => p.id === rawProd.id);
      if (existingIdx < 0) {
        db.products.unshift({
          id: String(rawProd.id),
          shopId: String(rawProd.shopId),
          name: String(rawProd.name).trim(),
          category: normalizeProductCategory(String(rawProd.category || '')) || 'Accessories',
          price: Math.round(Number(rawProd.price)),
          description: String(rawProd.description || '').trim(),
          brandOrMaterial: String(rawProd.brandOrMaterial || 'Local Quality').trim(),
          specs: Array.isArray(rawProd.specs) ? rawProd.specs.map(String) : [],
          stock: Math.max(0, Math.round(Number(rawProd.stock) || 15)),
          imageUrl: incomingImageUrl,
          createdAt: String(rawProd.createdAt || new Date().toISOString()),
        });
        restoredProducts++;
      } else if (
        shouldHealProductImage(db.products[existingIdx].imageUrl, incomingImageUrl)
      ) {
        db.products[existingIdx] = {
          ...db.products[existingIdx],
          imageUrl: incomingImageUrl,
        };
        restoredProducts++;
      }
    }

    if (restoredShops > 0 || restoredProducts > 0) {
      saveDb(db);
    }
    res.json({ restoredShops, restoredProducts });
  });

  // Fast ("Fatafat") Customer Login — only Name + Mobile required
  app.post('/api/auth/customer', (req, res) => {
    const { name, mobile, address } = req.body ?? {};
    const validation = validateCustomerLoginInput({
      name: String(name ?? ''),
      mobile: String(mobile ?? ''),
    });

    if (!validation.valid || !validation.normalizedMobile) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const db = loadDb();
    const existingIdx = db.customers.findIndex(
      (c) => normalizeMobile(c.mobile) === validation.normalizedMobile
    );
    const incomingAddress = String(address ?? '').trim();

    let profile: CustomerProfile;
    if (existingIdx >= 0) {
      profile = {
        ...db.customers[existingIdx],
        name: String(name).trim(),
        address: incomingAddress || db.customers[existingIdx].address || '',
      };
      db.customers[existingIdx] = profile;
    } else {
      profile = {
        id: `cust-${crypto.randomBytes(4).toString('hex')}`,
        name: String(name).trim(),
        mobile: validation.normalizedMobile,
        address: incomingAddress,
        createdAt: new Date().toISOString(),
      };
      db.customers.push(profile);
    }

    saveDb(db);
    const orders = db.orders.filter(
      (o) => normalizeMobile(o.customerMobile) === validation.normalizedMobile
    );
    res.json({ customer: profile, orders });
  });

  // Save or Edit Customer Default Delivery Address
  app.patch('/api/customers/:mobile/address', (req, res) => {
    const mobile = normalizeMobile(req.params.mobile);
    const check = validateDeliveryAddress(String(req.body?.address ?? ''));
    if (!check.valid || !check.trimmed) {
      res.status(400).json({ error: check.error });
      return;
    }

    const db = loadDb();
    const idx = db.customers.findIndex((c) => normalizeMobile(c.mobile) === mobile);
    if (idx < 0) {
      res.status(404).json({ error: 'Customer profile not found.' });
      return;
    }

    db.customers[idx] = {
      ...db.customers[idx],
      address: check.trimmed,
    };
    saveDb(db);
    res.json({ customer: db.customers[idx] });
  });

  // Customer Orders by Mobile
  app.get('/api/orders/customer/:mobile', (req, res) => {
    const mobile = normalizeMobile(req.params.mobile);
    const db = loadDb();
    const orders = db.orders.filter(
      (o) => normalizeMobile(o.customerMobile) === mobile
    );
    res.json({ orders });
  });

  // Separate Shop Admin Login
  app.post('/api/auth/shop-login', (req, res) => {
    const shopCode = String(req.body?.shopCode ?? '').trim().toUpperCase();
    const pin = String(req.body?.pin ?? '').trim();

    if (!shopCode || !pin) {
      res.status(400).json({ error: 'Shop Code and PIN are required.' });
      return;
    }

    const db = loadDb();
    const shop = db.shops.find(
      (s) => s.shopCode.toUpperCase() === shopCode && s.pin === pin
    );

    if (!shop) {
      res.status(401).json({ error: 'Invalid Shop Code or PIN. Please check and try again.' });
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = shop.id;
    saveDb(db);

    res.json({
      token,
      shop: publicShop(shop),
      products: db.products.filter((p) => p.shopId === shop.id),
      orders: db.orders.filter((o) => o.shopId === shop.id),
    });
  });

  // Register a New Shop (gets its own separate Shop Code & Admin Panel)
  app.post('/api/auth/shop-register', (req, res) => {
    const { name, ownerName, mobile, address, city, category, tagline, pin } =
      req.body ?? {};
    const validation = validateShopRegistration({
      name: String(name ?? ''),
      ownerName: String(ownerName ?? ''),
      mobile: String(mobile ?? ''),
      address: String(address ?? ''),
      city: String(city ?? ''),
      pin: String(pin ?? ''),
    });

    if (!validation.valid || !validation.normalizedMobile) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const db = loadDb();
    const nextNum = 101 + db.shops.length * 101;
    let shopCode = `SHOP${nextNum}`;
    while (db.shops.some((s) => s.shopCode === shopCode)) {
      shopCode = `SHOP${Math.floor(400 + Math.random() * 599)}`;
    }

    const newShop: Shop & { pin: string } = {
      id: `shop-${crypto.randomBytes(4).toString('hex')}`,
      shopCode,
      pin: String(pin).trim(),
      name: String(name).trim(),
      ownerName: String(ownerName).trim(),
      mobile: validation.normalizedMobile,
      address: String(address).trim(),
      city: String(city).trim(),
      category: String(category || 'General Retail').trim(),
      tagline: String(tagline || 'Quality local products with fast delivery').trim(),
      createdAt: new Date().toISOString(),
    };

    const token = crypto.randomBytes(24).toString('hex');
    db.shops.push(newShop);
    db.sessions[token] = newShop.id;
    saveDb(db);

    res.status(201).json({
      token,
      shop: publicShop(newShop),
      products: [],
      orders: [],
    });
  });

  // Middleware to protect per-shop admin routes
  function requireShopAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    const token = String(req.headers['x-shop-token'] ?? '');
    const shopId = String(req.params.shopId ?? '');
    const db = loadDb();
    const authedShopId = db.sessions[token];
    if (!token || !authedShopId || authedShopId !== shopId) {
      res.status(403).json({ error: 'Unauthorized shop admin session.' });
      return;
    }
    next();
  }

  // Shop Admin Dashboard Data (isolated by shopId)
  app.get('/api/admin/shops/:shopId/dashboard', requireShopAuth, (req, res) => {
    const db = loadDb();
    const shop = db.shops.find((s) => s.id === req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }
    res.json({
      shop: publicShop(shop),
      products: db.products.filter((p) => p.shopId === shop.id),
      orders: db.orders.filter((o) => o.shopId === shop.id),
    });
  });

  // Update Shop Details (Name, Address, Mobile, City, Tagline)
  app.patch('/api/admin/shops/:shopId', requireShopAuth, (req, res) => {
    const db = loadDb();
    const idx = db.shops.findIndex((s) => s.id === req.params.shopId);
    if (idx < 0) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const current = db.shops[idx];
    const name = String(req.body?.name ?? current.name).trim();
    const ownerName = String(req.body?.ownerName ?? current.ownerName).trim();
    const mobile = normalizeMobile(String(req.body?.mobile ?? current.mobile));
    const address = String(req.body?.address ?? current.address).trim();
    const city = String(req.body?.city ?? current.city).trim();
    const category = String(req.body?.category ?? current.category).trim();
    const tagline = String(req.body?.tagline ?? current.tagline).trim();

    if (name.length < 2 || !/^[6-9]\d{9}$/.test(mobile) || address.length < 5) {
      res.status(400).json({ error: 'Please provide valid Shop Name, 10-digit Mobile, and Address.' });
      return;
    }

    db.shops[idx] = {
      ...current,
      name,
      ownerName,
      mobile,
      address,
      city,
      category,
      tagline,
    };
    saveDb(db);
    res.json({ shop: publicShop(db.shops[idx]) });
  });

  // AI Automatic Product Detail Extraction from Uploaded Image
  app.post('/api/ai/analyze-product-image', async (req, res) => {
    const token = String(req.headers['x-shop-token'] ?? '');
    const db = loadDb();
    if (!token || !db.sessions[token]) {
      res.status(403).json({ error: 'Please log in as a shop admin to analyze product images.' });
      return;
    }

    const imageBase64 = String(req.body?.imageBase64 ?? '');
    const mimeType = String(req.body?.mimeType ?? 'image/jpeg');
    const fileName = String(req.body?.fileName ?? '');
    if (!imageBase64) {
      res.status(400).json({ error: 'Image file data is required.' });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;
    const savedImageUrl = resolveDurableProductImage(imageBase64, mimeType);
    const smartFallback = inferProductDetailsFromPhoto({ fileName, mimeType });

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        imageUrl: savedImageUrl,
        error: 'Gemini API key is not configured on the server. Please enter product details manually.',
      });
      return;
    }

    const promptText =
      'Analyze this product photo for an Indian e-commerce marketplace. Read any visible brand name, label, packaging text, or product type carefully from the image. Extract realistic, accurate e-commerce listing details: exact product name (including brand/variant visible on pack), best matching category (choose strictly one of: TV, Mobile, Mobile Charger, Electronics, Fashion, Grocery, Home & Living, Beauty, Accessories), estimated fair market price in INR (integer), clear 2-sentence product description, brand or primary material, 3 concise key feature specs, and suggested stock count.';

    const modelsToTry: Array<{ model: string; useThinking: boolean; timeoutMs: number }> = [
      { model: 'gemini-4-hydrogen', useThinking: true, timeoutMs: 6000 },
      { model: 'gemini-3.5-flash-lite', useThinking: false, timeoutMs: 12000 },
    ];

    let lastReason = 'AI image analysis unavailable right now.';
    for (const candidate of modelsToTry) {
      try {
        const geminiPromise = ai.models.generateContent({
          model: candidate.model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            ...(candidate.useThinking
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                category: { type: Type.STRING },
                price: { type: Type.INTEGER },
                description: { type: Type.STRING },
                brandOrMaterial: { type: Type.STRING },
                specs: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                stock: { type: Type.INTEGER },
              },
              required: [
                'name',
                'category',
                'price',
                'description',
                'brandOrMaterial',
                'specs',
                'stock',
              ],
            },
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`AI vision request timed out on ${candidate.model}`)),
            candidate.timeoutMs
          )
        );

        const response = await Promise.race([geminiPromise, timeoutPromise]);
        const rawText = (response.text ?? '{}').trim();
        const jsonBody = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(jsonBody);

        const cleanCategory =
          normalizeProductCategory(String(parsed.category || '')) || smartFallback.category;
        const cleanName = sanitizeExtractedProductName(
          String(parsed.name || ''),
          smartFallback.name
        );

        res.json({
          imageUrl: savedImageUrl,
          extracted: {
            name: cleanName,
            category: cleanCategory,
            price: Math.max(10, Number(parsed.price) || smartFallback.price),
            description: String(parsed.description || smartFallback.description),
            brandOrMaterial: String(parsed.brandOrMaterial || smartFallback.brandOrMaterial),
            specs: Array.isArray(parsed.specs)
              ? parsed.specs.slice(0, 4).map(String)
              : smartFallback.specs,
            stock: Math.max(1, Number(parsed.stock) || smartFallback.stock),
          },
          source: 'gemini-vision',
          modelUsed: candidate.model,
        });
        return;
      } catch (error) {
        lastReason = error instanceof Error ? error.message : String(error);
        console.warn(`Gemini Vision attempt failed (${candidate.model}):`, lastReason);
      }
    }

    res.status(503).json({
      imageUrl: savedImageUrl,
      error: 'Auto image recognition is temporarily busy. Please try again or enter the product name and category manually.',
      details: lastReason,
    });
  });

  // Add Product to Shop
  app.post('/api/admin/shops/:shopId/products', requireShopAuth, (req, res) => {
    const {
      name,
      category,
      price,
      description,
      brandOrMaterial,
      specs,
      stock,
      imageUrl,
      imageBase64,
      mimeType,
    } = req.body ?? {};

    if (!String(name ?? '').trim() || Number(price) <= 0) {
      res.status(400).json({ error: 'Product name and valid price are required.' });
      return;
    }

    const normalizedCategory = normalizeProductCategory(String(category ?? ''));
    if (!normalizedCategory) {
      res.status(400).json({ error: 'Please select a product category.' });
      return;
    }

    let finalImageUrl = String(imageUrl ?? '').trim();
    if (imageBase64 && String(imageBase64).trim()) {
      finalImageUrl = resolveDurableProductImage(
        String(imageBase64),
        String(mimeType || 'image/jpeg')
      );
    }
    if (!finalImageUrl) {
      res.status(400).json({ error: 'Please upload or provide a product image.' });
      return;
    }

    const db = loadDb();
    const product: Product = {
      id: `prod-${crypto.randomBytes(4).toString('hex')}`,
      shopId: req.params.shopId,
      name: String(name).trim(),
      category: normalizedCategory,
      price: Math.round(Number(price)),
      description: String(description || '').trim(),
      brandOrMaterial: String(brandOrMaterial || 'Local Craft').trim(),
      specs: Array.isArray(specs)
        ? specs.map((s) => String(s).trim()).filter(Boolean)
        : String(specs ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      stock: Math.max(0, Math.round(Number(stock) || 10)),
      imageUrl: finalImageUrl,
      createdAt: new Date().toISOString(),
    };

    db.products.unshift(product);
    saveDb(db);
    res.status(201).json({ product });
  });

  // Update / Correct Existing Shop Product
  app.patch(
    '/api/admin/shops/:shopId/products/:productId',
    requireShopAuth,
    (req, res) => {
      const db = loadDb();
      const idx = db.products.findIndex(
        (p) => p.id === req.params.productId && p.shopId === req.params.shopId
      );
      if (idx < 0) {
        res.status(404).json({ error: 'Product not found in this shop.' });
        return;
      }

      const current = db.products[idx];
      const {
        name,
        category,
        price,
        description,
        brandOrMaterial,
        specs,
        stock,
        imageUrl,
        imageBase64,
        mimeType,
      } = req.body ?? {};

      const nextName = String(name ?? current.name).trim();
      const nextPrice =
        price !== undefined ? Math.round(Number(price)) : current.price;

      if (nextName.length < 2 || !Number.isFinite(nextPrice) || nextPrice <= 0) {
        res
          .status(400)
          .json({ error: 'Valid product name and positive price are required.' });
        return;
      }

      let nextImageUrl = current.imageUrl;
      if (imageBase64 && String(imageBase64).trim()) {
        nextImageUrl = resolveDurableProductImage(
          String(imageBase64),
          String(mimeType || 'image/jpeg')
        );
      } else if (imageUrl && String(imageUrl).trim()) {
        nextImageUrl = String(imageUrl).trim();
      }

      const nextStock =
        stock !== undefined
          ? Math.max(0, Math.round(Number(stock) || 0))
          : current.stock;

      const nextSpecs =
        specs === undefined
          ? current.specs
          : Array.isArray(specs)
          ? specs.map((s) => String(s).trim()).filter(Boolean)
          : String(specs)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);

      db.products[idx] = {
        ...current,
        name: nextName,
        category:
          category !== undefined
            ? normalizeProductCategory(String(category)) || current.category
            : current.category,
        price: nextPrice,
        description:
          description !== undefined
            ? String(description).trim()
            : current.description,
        brandOrMaterial:
          brandOrMaterial !== undefined
            ? String(brandOrMaterial).trim() || 'Local Craft'
            : current.brandOrMaterial,
        specs: nextSpecs,
        stock: nextStock,
        imageUrl: nextImageUrl,
      };

      saveDb(db);
      res.json({ product: db.products[idx] });
    }
  );

  // Delete Product
  app.delete(
    '/api/admin/shops/:shopId/products/:productId',
    requireShopAuth,
    (req, res) => {
      const db = loadDb();
      const idx = db.products.findIndex(
        (p) => p.id === req.params.productId && p.shopId === req.params.shopId
      );
      if (idx < 0) {
        res.status(404).json({ error: 'Product not found in this shop.' });
        return;
      }
      db.products.splice(idx, 1);
      saveDb(db);
      res.json({ deleted: true });
    }
  );

  // Place Order (from Customer Checkout — automatically creates per-shop orders without requiring mobile)
  app.post('/api/orders', (req, res) => {
    const { customerName, customerMobile, customerAddress, items, paymentMethod } =
      req.body ?? {};
    const validation = validateOrderCheckoutInput({
      name: String(customerName ?? ''),
      address: String(customerAddress ?? ''),
    });

    if (!validation.valid || !validation.trimmedName || !validation.trimmedAddress) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const mobileCheck = validateCheckoutMobile(
      String(customerMobile ?? ''),
      false
    );
    if (!mobileCheck.valid) {
      res.status(400).json({ error: mobileCheck.error });
      return;
    }
    const normalizedMobile = mobileCheck.normalizedMobile;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    const db = loadDb();
    let dbMutated = false;
    const grouped: Record<
      string,
      Array<{ product: Product; quantity: number; itemImageUrl: string }>
    > = {};

    for (const rawItem of items) {
      let product =
        db.products.find((p) => p.id === rawItem.productId) ??
        (rawItem.name
          ? db.products.find(
              (p) =>
                normalizeNameKey(p.name) === normalizeNameKey(String(rawItem.name))
            )
          : undefined);
      const quantity = Math.max(1, Math.round(Number(rawItem.quantity) || 1));
      const rawItemImg = pickValidImageUrl(
        rawItem.imageUrl,
        rawItem.image,
        rawItem.photo,
        rawItem.productSnapshot?.imageUrl,
        rawItem.productSnapshot?.image,
        rawItem.productSnapshot?.photo
      );

      if (!product && rawItem.productSnapshot?.id && rawItem.productSnapshot?.name && Number(rawItem.productSnapshot.price) > 0) {
        const snap = rawItem.productSnapshot as Product;
        if (rawItem.shopSnapshot?.id && !db.shops.some((s) => s.id === rawItem.shopSnapshot.id)) {
          const shopSnap = rawItem.shopSnapshot as Shop;
          db.shops.push({
            ...shopSnap,
            pin: '1234',
          });
        }
        product = {
          id: String(snap.id),
          shopId: String(snap.shopId),
          name: String(snap.name).trim(),
          category: normalizeProductCategory(String(snap.category || '')) || 'Accessories',
          price: Math.round(Number(snap.price)),
          description: String(snap.description || '').trim(),
          brandOrMaterial: String(snap.brandOrMaterial || 'Local Quality').trim(),
          specs: Array.isArray(snap.specs) ? snap.specs.map(String) : [],
          stock: Math.max(1, Math.round(Number(snap.stock) || 15)),
          imageUrl: rawItemImg || String(snap.imageUrl || '').trim(),
          createdAt: String(snap.createdAt || new Date().toISOString()),
        };
        db.products.unshift(product);
        dbMutated = true;
      }

      if (!product) continue;

      if (
        rawItemImg &&
        isLocalUploadPresent(rawItemImg) &&
        (!product.imageUrl ||
          !isLocalUploadPresent(product.imageUrl) ||
          shouldHealProductImage(product.imageUrl, rawItemImg))
      ) {
        product.imageUrl = rawItemImg;
        dbMutated = true;
      }

      const resolvedProductImg = pickValidImageUrl(
        product.imageUrl,
        product.image,
        product.photo
      );
      const itemImageUrl =
        resolvedProductImg && isLocalUploadPresent(resolvedProductImg)
          ? resolvedProductImg
          : rawItemImg && isLocalUploadPresent(rawItemImg)
          ? rawItemImg
          : resolvedProductImg || rawItemImg;

      if (!grouped[product.shopId]) grouped[product.shopId] = [];
      grouped[product.shopId].push({ product, quantity, itemImageUrl });
    }

    if (dbMutated) {
      saveDb(db);
    }

    const createdOrders: Order[] = [];
    const now = new Date().toISOString();

    for (const [shopId, shopItems] of Object.entries(grouped)) {
      const shop = db.shops.find((s) => s.id === shopId);
      if (!shop) continue;

      const subtotal = shopItems.reduce(
        (sum, entry) => sum + entry.product.price * entry.quantity,
        0
      );
      const deliveryFee =
        subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
      const total = subtotal + deliveryFee;
      const orderNum = 1044 + db.orders.length + createdOrders.length;

      const order: Order = {
        id: `ORD-${orderNum}`,
        shopId: shop.id,
        shopName: shop.name,
        shopMobile: shop.mobile,
        shopAddress: `${shop.address}, ${shop.city}`,
        customerName: validation.trimmedName,
        customerMobile: normalizedMobile,
        customerAddress: validation.trimmedAddress,
        items: shopItems.map((entry) => ({
          productId: entry.product.id,
          name: entry.product.name,
          category: entry.product.category,
          price: entry.product.price,
          quantity: entry.quantity,
          imageUrl: entry.itemImageUrl,
          image: entry.itemImageUrl,
          photo: entry.itemImageUrl,
        })),
        subtotal,
        deliveryFee,
        total,
        paymentMethod: paymentMethod === 'UPI' ? 'UPI' : 'COD',
        currentStage: 'placed',
        currentLocation: `${shop.name}, ${shop.city}`,
        courierName: 'Assigning Courier',
        courierMobile: '-',
        trackingHistory: [
          {
            id: `trk-${crypto.randomBytes(3).toString('hex')}`,
            stage: 'placed',
            location: `${shop.name}, ${shop.city}`,
            courierName: 'Pending Assignment',
            courierMobile: '-',
            note: `Order placed (${paymentMethod === 'UPI' ? 'UPI Paid' : 'Cash on Delivery'}). Waiting for shop confirmation.`,
            updatedAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      createdOrders.push(order);
      db.orders.unshift(order);
    }

    // Also save/update customer's default delivery address upon checkout when linked
    if (normalizedMobile) {
      const custIdx = db.customers.findIndex(
        (c) => normalizeMobile(c.mobile) === normalizedMobile
      );
      if (custIdx >= 0) {
        db.customers[custIdx] = {
          ...db.customers[custIdx],
          name: validation.trimmedName,
          address: validation.trimmedAddress,
        };
      } else {
        db.customers.push({
          id: `cust-${crypto.randomBytes(4).toString('hex')}`,
          name: validation.trimmedName,
          mobile: normalizedMobile,
          address: validation.trimmedAddress,
          createdAt: now,
        });
      }
    }

    saveDb(db);
    res.status(201).json({ orders: createdOrders });
  });

  // Customer Edits Delivery Address After Placing Order (allowed until Out for Delivery / Delivered)
  app.patch('/api/orders/:orderId/address', (req, res) => {
    const mobile = normalizeMobile(String(req.body?.customerMobile ?? ''));
    const check = validateDeliveryAddress(String(req.body?.address ?? ''));
    if (!check.valid || !check.trimmed) {
      res.status(400).json({ error: check.error });
      return;
    }

    const db = loadDb();
    const idx = db.orders.findIndex(
      (o) =>
        o.id === req.params.orderId &&
        (!o.customerMobile || normalizeMobile(o.customerMobile) === mobile)
    );
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found for this customer.' });
      return;
    }

    const order = db.orders[idx];
    if (!canEditOrderAddress(order.currentStage)) {
      res.status(400).json({
        error: 'Address can no longer be edited once the order is out for delivery or delivered.',
      });
      return;
    }

    const now = new Date().toISOString();
    order.customerAddress = check.trimmed;
    order.updatedAt = now;
    order.trackingHistory.push({
      id: `trk-${crypto.randomBytes(3).toString('hex')}`,
      stage: order.currentStage,
      location: order.currentLocation,
      courierName: order.courierName,
      courierMobile: order.courierMobile,
      note: `Delivery address updated by customer to: ${check.trimmed}`,
      updatedAt: now,
    });

    const custIdx = db.customers.findIndex(
      (c) => normalizeMobile(c.mobile) === mobile
    );
    if (custIdx >= 0) {
      db.customers[custIdx].address = check.trimmed;
    }

    saveDb(db);
    res.json({ order });
  });

  // Customer Cancels Order with Reason (allowed until Out for Delivery / Delivered)
  app.post('/api/orders/:orderId/cancel', (req, res) => {
    const mobile = normalizeMobile(String(req.body?.customerMobile ?? ''));
    const reasonCheck = validateCancelOrderInput({
      reason: String(req.body?.reason ?? ''),
    });
    if (!reasonCheck.valid || !reasonCheck.trimmedReason) {
      res.status(400).json({ error: reasonCheck.error });
      return;
    }

    const db = loadDb();
    const idx = db.orders.findIndex(
      (o) =>
        o.id === req.params.orderId &&
        (!o.customerMobile || normalizeMobile(o.customerMobile) === mobile)
    );
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found for this customer.' });
      return;
    }

    const order = db.orders[idx];
    if (!canCancelOrder(order.currentStage)) {
      res.status(400).json({
        error:
          order.currentStage === 'cancelled'
            ? 'This order is already cancelled.'
            : 'Order can no longer be cancelled once it is out for delivery or delivered.',
      });
      return;
    }

    const now = new Date().toISOString();
    order.currentStage = 'cancelled';
    order.cancellationReason = reasonCheck.trimmedReason;
    order.cancelledAt = now;
    order.cancelledBy = 'customer';
    order.updatedAt = now;
    order.trackingHistory.push({
      id: `trk-${crypto.randomBytes(3).toString('hex')}`,
      stage: 'cancelled',
      location: order.currentLocation,
      courierName: order.courierName,
      courierMobile: order.courierMobile,
      note: `Cancelled by customer · Reason: ${reasonCheck.trimmedReason}`,
      updatedAt: now,
    });

    // Restore stock for cancelled items
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (prod) {
        prod.stock =
          Math.max(0, Number(prod.stock) || 0) +
          Math.max(1, Number(item.quantity) || 1);
      }
    }

    saveDb(db);
    res.json({ order });
  });

  // Shop Admin Updates Customer Delivery Address on Order (allowed until Out for Delivery / Delivered)
  app.patch(
    '/api/admin/shops/:shopId/orders/:orderId/address',
    requireShopAuth,
    (req, res) => {
      const check = validateDeliveryAddress(String(req.body?.address ?? ''));
      if (!check.valid || !check.trimmed) {
        res.status(400).json({ error: check.error });
        return;
      }

      const db = loadDb();
      const idx = db.orders.findIndex(
        (o) => o.id === req.params.orderId && o.shopId === req.params.shopId
      );
      if (idx < 0) {
        res.status(404).json({ error: 'Order not found for this shop.' });
        return;
      }

      const order = db.orders[idx];
      if (!canEditOrderAddress(order.currentStage)) {
        res.status(400).json({
          error: 'Address can no longer be edited once the order is out for delivery or delivered.',
        });
        return;
      }

      const now = new Date().toISOString();
      order.customerAddress = check.trimmed;
      order.updatedAt = now;
      order.trackingHistory.push({
        id: `trk-${crypto.randomBytes(3).toString('hex')}`,
        stage: order.currentStage,
        location: order.currentLocation,
        courierName: order.courierName,
        courierMobile: order.courierMobile,
        note: `Delivery address updated by shop admin to: ${check.trimmed}`,
        updatedAt: now,
      });

      saveDb(db);
      res.json({ order });
    }
  );

  // Admin Updates Delivery Status, Current Location, Courier Details & Note
  app.patch(
    '/api/admin/shops/:shopId/orders/:orderId/tracking',
    requireShopAuth,
    (req, res) => {
      const { stage, location, courierName, courierMobile, note } = req.body ?? {};
      const validStage = DELIVERY_STAGES.some((s) => s.key === stage);
      if (!validStage) {
        res.status(400).json({ error: 'Invalid delivery stage.' });
        return;
      }
      if (!String(location ?? '').trim()) {
        res.status(400).json({ error: 'Current delivery location is required.' });
        return;
      }

      const db = loadDb();
      const idx = db.orders.findIndex(
        (o) => o.id === req.params.orderId && o.shopId === req.params.shopId
      );
      if (idx < 0) {
        res.status(404).json({ error: 'Order not found for this shop.' });
        return;
      }

      const now = new Date().toISOString();
      const order = db.orders[idx];
      if (order.currentStage === 'cancelled') {
        res.status(400).json({
          error: 'This order was cancelled by the customer and cannot be updated.',
        });
        return;
      }
      const nextStage = stage as DeliveryStage;
      const nextLocation = String(location).trim();
      const nextCourierName = String(courierName || order.courierName || 'Shop Rider').trim();
      const nextCourierMobile = String(courierMobile || order.courierMobile || '-').trim();
      const nextNote = String(note || `Shipment moved to ${nextLocation}`).trim();

      order.currentStage = nextStage;
      order.currentLocation = nextLocation;
      order.courierName = nextCourierName;
      order.courierMobile = nextCourierMobile;
      order.updatedAt = now;
      order.trackingHistory.push({
        id: `trk-${crypto.randomBytes(3).toString('hex')}`,
        stage: nextStage,
        location: nextLocation,
        courierName: nextCourierName,
        courierMobile: nextCourierMobile,
        note: nextNote,
        updatedAt: now,
      });

      saveDb(db);
      res.json({ order });
    }
  );

  // Vite or Static Frontend
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BazaarHub server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
