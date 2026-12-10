import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANCEL_ORDER_REASONS,
  MAX_INLINE_IMAGE_DATA_LENGTH,
  PRODUCT_CATEGORIES,
  addProductToCart,
  buildShopAdminShareUrl,
  buildShopAdminWhatsAppUrl,
  calculateCartTotals,
  canCancelOrder,
  canEditOrderAddress,
  composeDeliveryAddress,
  computeFlyToCartWaypoints,
  computeShopStats,
  filterOrdersForCustomer,
  filterOrdersForShop,
  filterProducts,
  formatBookingDateTime,
  formatINR,
  getStageIndex,
  getStageMeta,
  groupCartByShop,
  groupProductsByCategory,
  inferProductDetailsFromPhoto,
  isProductWishlisted,
  mergePersistentOrders,
  mergePersistentProducts,
  mergePersistentShops,
  mergeSpokenCancellationReason,
  normalizeMobile,
  normalizeProductCategory,
  parseAdminRouteParams,
  parseDeliveryAddress,
  popNavHistory,
  pushNavHistory,
  resolveCheckoutCustomerDefaults,
  resolveOrderItemPackingInfo,
  resolveOrderPackingDetails,
  sanitizeExtractedProductName,
  shouldHealProductImage,
  shouldInlineProductImageData,
  toggleWishlistId,
  updateCartItemQuantity,
  validateCheckoutMobile,
  validateCancelOrderInput,
  validateCustomerInput,
  validateCustomerLoginInput,
  validateDeliveryAddress,
  validateOrderCheckoutInput,
  validateProductDraft,
  validateShopRegistration,
  validateStructuredDeliveryAddress,
} from './commerce';
import type { Order, Product } from '../types/commerce';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    shopId: 'shop-1',
    name: 'Studio ANC Headphones',
    category: 'Electronics',
    price: 2499,
    description: 'Wireless matte headphones',
    brandOrMaterial: 'Aarav Audio',
    specs: ['40h battery'],
    stock: 12,
    imageUrl: '/img/1.jpg',
    createdAt: '2026-01-01',
  },
  {
    id: 'p2',
    shopId: 'shop-2',
    name: 'Wildflower Raw Honey',
    category: 'Grocery',
    price: 450,
    description: 'Organic pure honey',
    brandOrMaterial: 'Meadows',
    specs: ['250g jar'],
    stock: 20,
    imageUrl: '/img/2.jpg',
    createdAt: '2026-01-01',
  },
];

const sampleOrders: Order[] = [
  {
    id: 'ORD-1001',
    shopId: 'shop-1',
    shopName: 'Aarav Electronics',
    shopMobile: '9876543210',
    shopAddress: 'Shop 12, MG Road, Pune',
    customerName: 'Rahul Sharma',
    customerMobile: '9123456789',
    customerAddress: 'Flat 402, Kothrud, Pune',
    items: [
      {
        productId: 'p1',
        name: 'Studio ANC Headphones',
        price: 2499,
        quantity: 1,
        imageUrl: '/img/1.jpg',
      },
    ],
    subtotal: 2499,
    deliveryFee: 0,
    total: 2499,
    paymentMethod: 'COD',
    currentStage: 'out_for_delivery',
    currentLocation: 'Deccan Hub, Pune',
    courierName: 'Vikram',
    courierMobile: '9988776655',
    trackingHistory: [],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  {
    id: 'ORD-1002',
    shopId: 'shop-2',
    shopName: 'FreshBasket Mart',
    shopMobile: '9811122233',
    shopAddress: 'Plot 5, Indiranagar, Bengaluru',
    customerName: 'Priya Nair',
    customerMobile: '9988001122',
    customerAddress: '12th Main, HAL, Bengaluru',
    items: [
      {
        productId: 'p2',
        name: 'Wildflower Raw Honey',
        price: 450,
        quantity: 1,
        imageUrl: '/img/2.jpg',
      },
    ],
    subtotal: 450,
    deliveryFee: 49,
    total: 499,
    paymentMethod: 'UPI',
    currentStage: 'delivered',
    currentLocation: 'Delivered at Gate',
    courierName: 'Suresh',
    courierMobile: '9765432100',
    trackingHistory: [],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
];

test('normalizeMobile strips country code and non-digits', () => {
  assert.equal(normalizeMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeMobile('9123456789'), '9123456789');
});

test('validateCustomerInput enforces name, 10-digit mobile, and address', () => {
  assert.equal(validateCustomerInput({ name: 'A', mobile: '9876543210', address: '123 Street' }).valid, false);
  assert.equal(validateCustomerInput({ name: 'Rahul', mobile: '12345', address: '123 Street' }).valid, false);
  assert.equal(validateCustomerInput({ name: 'Rahul', mobile: '9876543210', address: 'abc' }).valid, false);
  const ok = validateCustomerInput({
    name: 'Rahul Verma',
    mobile: '+91 98765 43210',
    address: '45 Link Road, Mumbai',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedMobile, '9876543210');
});

test('validateCustomerLoginInput succeeds with just name and mobile (no address required at login)', () => {
  assert.equal(validateCustomerLoginInput({ name: 'A', mobile: '9876543210' }).valid, false);
  assert.equal(validateCustomerLoginInput({ name: 'Rahul', mobile: '12345' }).valid, false);
  const ok = validateCustomerLoginInput({ name: 'Rahul Sharma', mobile: '+91 9123456789' });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedMobile, '9123456789');
});

test('validateDeliveryAddress enforces complete address length', () => {
  assert.equal(validateDeliveryAddress('Pune').valid, false);
  const ok = validateDeliveryAddress('Flat 12, MG Road, Pune');
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmed, 'Flat 12, MG Road, Pune');
});

test('validateShopRegistration validates all shop fields', () => {
  const bad = validateShopRegistration({
    name: 'X',
    ownerName: 'Owner',
    mobile: '9876543210',
    address: 'Main Market',
    city: 'Delhi',
    pin: '1234',
  });
  assert.equal(bad.valid, false);

  const ok = validateShopRegistration({
    name: 'Kiran General Store',
    ownerName: 'Kiran Patel',
    mobile: '9820012345',
    address: 'Shop 9, Station Road',
    city: 'Surat',
    pin: '4321',
  });
  assert.equal(ok.valid, true);
});

test('calculateCartTotals applies free delivery threshold at ₹999', () => {
  const below = calculateCartTotals([{ product: sampleProducts[1], quantity: 1 }]);
  assert.equal(below.subtotal, 450);
  assert.equal(below.deliveryFee, 49);
  assert.equal(below.total, 499);
  assert.equal(below.freeDeliveryRemaining, 549);

  const above = calculateCartTotals([{ product: sampleProducts[0], quantity: 1 }]);
  assert.equal(above.subtotal, 2499);
  assert.equal(above.deliveryFee, 0);
  assert.equal(above.total, 2499);
  assert.equal(above.freeDeliveryRemaining, 0);
});

test('groupCartByShop separates multi-shop items cleanly', () => {
  const grouped = groupCartByShop([
    { product: sampleProducts[0], quantity: 1 },
    { product: sampleProducts[1], quantity: 2 },
  ]);
  assert.equal(Object.keys(grouped).length, 2);
  assert.equal(grouped['shop-1'].length, 1);
  assert.equal(grouped['shop-2'][0].quantity, 2);
});

test('multi-shop isolation filters products and orders strictly by shopId', () => {
  assert.equal(filterProducts(sampleProducts, { shopId: 'shop-1' }).length, 1);
  assert.equal(filterOrdersForShop(sampleOrders, 'shop-1').length, 1);
  assert.equal(filterOrdersForShop(sampleOrders, 'shop-1')[0].id, 'ORD-1001');
  assert.equal(filterOrdersForShop(sampleOrders, 'shop-2')[0].id, 'ORD-1002');
});

test('customer orders filter matches normalized mobile number', () => {
  const list = filterOrdersForCustomer(sampleOrders, {
    id: 'c1',
    name: 'Rahul',
    mobile: '+91 91234 56789',
    address: 'Pune',
    createdAt: '2026-01-01',
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'ORD-1001');
});

test('delivery stage index and shop stats compute accurately', () => {
  assert.equal(getStageIndex('placed'), 0);
  assert.equal(getStageIndex('out_for_delivery'), 3);
  assert.equal(getStageIndex('delivered'), 4);

  const stats = computeShopStats(sampleProducts, sampleOrders, 'shop-1');
  assert.equal(stats.productCount, 1);
  assert.equal(stats.orderCount, 1);
  assert.equal(stats.revenue, 2499);
  assert.equal(stats.activeDeliveries, 1);
  assert.equal(formatINR(stats.revenue), '₹2,499');
});

test('canEditOrderAddress allows edits until Out for Delivery or Delivered', () => {
  assert.equal(canEditOrderAddress('placed'), true);
  assert.equal(canEditOrderAddress('packed'), true);
  assert.equal(canEditOrderAddress('dispatched'), true);
  assert.equal(canEditOrderAddress('out_for_delivery'), false);
  assert.equal(canEditOrderAddress('delivered'), false);
});

test('navigation history stack pushes distinct views and pops cleanly back', () => {
  let stack = ['overview'];
  stack = pushNavHistory(stack, 'overview');
  assert.deepEqual(stack, ['overview']);
  stack = pushNavHistory(stack, 'products');
  stack = pushNavHistory(stack, 'orders');
  assert.deepEqual(stack, ['overview', 'products', 'orders']);

  const firstPop = popNavHistory(stack);
  assert.equal(firstPop.previous, 'products');
  assert.deepEqual(firstPop.nextStack, ['overview', 'products']);

  const secondPop = popNavHistory(firstPop.nextStack);
  assert.equal(secondPop.previous, 'overview');
  assert.deepEqual(secondPop.nextStack, ['overview']);

  const rootPop = popNavHistory(secondPop.nextStack);
  assert.equal(rootPop.previous, null);
  assert.deepEqual(rootPop.nextStack, ['overview']);
});

test('validateProductDraft checks name, price, stock, and image presence', () => {
  assert.equal(
    validateProductDraft({ name: 'A', price: 100, stock: 5, imageUrl: '/a.jpg' }).valid,
    false
  );
  assert.equal(
    validateProductDraft({ name: 'Lamp', price: 0, stock: 5, imageUrl: '/a.jpg' }).valid,
    false
  );
  assert.equal(
    validateProductDraft({ name: 'Lamp', price: 499, stock: -1, imageUrl: '/a.jpg' }).valid,
    false
  );
  assert.equal(
    validateProductDraft({ name: 'Lamp', price: 499, stock: 5 }).valid,
    false
  );
  assert.equal(
    validateProductDraft({ name: 'Brass Lamp', price: 1499, stock: 8, imageUrl: '/lamp.jpg' })
      .valid,
    true
  );
  assert.equal(
    validateProductDraft({
      name: '4K Smart TV',
      category: '',
      price: 29999,
      stock: 5,
      imageUrl: '/tv.jpg',
    }).valid,
    false
  );
  assert.equal(
    validateProductDraft({
      name: '4K Smart TV',
      category: 'TV',
      price: 29999,
      stock: 5,
      imageUrl: '/tv.jpg',
    }).valid,
    true
  );
});

test('category routing, search, and grouping support TV, Mobile, and Mobile Charger', () => {
  assert.ok(PRODUCT_CATEGORIES.includes('TV'));
  assert.ok(PRODUCT_CATEGORIES.includes('Mobile'));
  assert.ok(PRODUCT_CATEGORIES.includes('Mobile Charger'));

  assert.equal(normalizeProductCategory('tv'), 'TV');
  assert.equal(normalizeProductCategory('mobile charger'), 'Mobile Charger');
  assert.equal(normalizeProductCategory('mobile'), 'Mobile');

  const catalog: Product[] = [
    ...sampleProducts,
    {
      id: 'p-tv',
      shopId: 'shop-1',
      name: 'VisionX 55-inch 4K QLED TV',
      category: 'TV',
      price: 42999,
      description: 'Ultra HD smart television with Dolby Vision',
      brandOrMaterial: 'VisionX',
      specs: ['55-inch 4K', 'Dolby Audio'],
      stock: 6,
      imageUrl: '/img/tv.jpg',
      createdAt: '2026-01-02',
    },
    {
      id: 'p-mobile',
      shopId: 'shop-1',
      name: 'Nova Pro 5G Smartphone',
      category: 'Mobile',
      price: 24999,
      description: '120Hz AMOLED 5G phone',
      brandOrMaterial: 'Nova',
      specs: ['8GB RAM', '256GB'],
      stock: 10,
      imageUrl: '/img/mobile.jpg',
      createdAt: '2026-01-02',
    },
    {
      id: 'p-charger',
      shopId: 'shop-1',
      name: 'Turbo 65W GaN Fast Charger',
      category: 'Mobile Charger',
      price: 1499,
      description: 'Dual-port USB-C PD mobile charger',
      brandOrMaterial: 'VoltCraft',
      specs: ['65W GaN', 'USB-C PD'],
      stock: 25,
      imageUrl: '/img/charger.jpg',
      createdAt: '2026-01-02',
    },
  ];

  const tvOnly = filterProducts(catalog, { category: 'TV' });
  assert.equal(tvOnly.length, 1);
  assert.equal(tvOnly[0].id, 'p-tv');

  const mobileOnly = filterProducts(catalog, { category: 'Mobile' });
  assert.equal(mobileOnly.length, 1);
  assert.equal(mobileOnly[0].id, 'p-mobile');

  const chargerOnly = filterProducts(catalog, { category: 'Mobile Charger' });
  assert.equal(chargerOnly.length, 1);
  assert.equal(chargerOnly[0].id, 'p-charger');

  const searchCharger = filterProducts(catalog, { category: 'All', query: 'Mobile Charger' });
  assert.equal(searchCharger.length, 1);
  assert.equal(searchCharger[0].id, 'p-charger');

  const grouped = groupProductsByCategory(catalog);
  assert.deepEqual(
    grouped.map((g) => g.category),
    ['TV', 'Mobile', 'Mobile Charger', 'Electronics', 'Grocery']
  );
});

test('wishlist toggle adds and removes product IDs without duplicates', () => {
  let list: string[] = [];
  assert.equal(isProductWishlisted(list, 'p1'), false);

  list = toggleWishlistId(list, 'p1');
  assert.equal(isProductWishlisted(list, 'p1'), true);
  assert.deepEqual(list, ['p1']);

  list = toggleWishlistId(list, 'p2');
  assert.deepEqual(list, ['p2', 'p1']);

  list = toggleWishlistId(list, 'p1');
  assert.equal(isProductWishlisted(list, 'p1'), false);
  assert.deepEqual(list, ['p2']);
});

test('inferProductDetailsFromPhoto detects TV, Mobile, Mobile Charger and generic photos cleanly', () => {
  const tv = inferProductDetailsFromPhoto({ fileName: 'smart_4k_tv.png' });
  assert.equal(tv.category, 'TV');
  assert.ok(tv.name.includes('TV'));
  assert.ok(tv.price > 0);
  assert.ok(tv.description.length > 10);

  const mobile = inferProductDetailsFromPhoto({ fileName: 'samsung_galaxy_mobile_5g.jpg' });
  assert.equal(mobile.category, 'Mobile');
  assert.ok(mobile.name.includes('Samsung'));

  const charger = inferProductDetailsFromPhoto({ fileName: 'fast_type_c_charger.webp' });
  assert.equal(charger.category, 'Mobile Charger');
  assert.ok(charger.name.includes('Charger'));

  const generic = inferProductDetailsFromPhoto({ fileName: 'IMG_20261208_1201.jpg' });
  assert.equal(generic.name, 'New Store Product');
  assert.ok(generic.category.length > 0);
  assert.ok(generic.price > 0);
});

test('formatBookingDateTime outputs readable date and clock time', () => {
  const formatted = formatBookingDateTime('2026-12-08T10:45:00.000Z');
  assert.ok(formatted.includes('2026'));
  assert.ok(formatted.includes(':'));
  assert.ok(/am|pm/i.test(formatted));
  assert.equal(formatBookingDateTime('not-a-date'), 'Date unavailable');
});

test('validateOrderCheckoutInput validates only name and address without requiring mobile', () => {
  const ok = validateOrderCheckoutInput({
    name: 'Ananya Verma',
    address: 'Flat 204, Indiranagar, Bengaluru',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmedName, 'Ananya Verma');
  assert.equal(ok.trimmedAddress, 'Flat 204, Indiranagar, Bengaluru');

  const shortName = validateOrderCheckoutInput({
    name: 'A',
    address: 'Flat 204, Indiranagar, Bengaluru',
  });
  assert.equal(shortName.valid, false);

  const shortAddr = validateOrderCheckoutInput({
    name: 'Ananya Verma',
    address: '123',
  });
  assert.equal(shortAddr.valid, false);
});

test('structured delivery address composes, parses, and validates Full Address, Nearby Landmark, and 6-digit Pin Code', () => {
  const composed = composeDeliveryAddress({
    fullAddress: 'Flat 302, Green Park Residency, Pune',
    nearbyLandmark: 'Opposite City Mall',
    pinCode: '411001',
  });
  assert.equal(
    composed,
    'Flat 302, Green Park Residency, Pune · Nearby: Opposite City Mall · Pin Code: 411001'
  );

  const parsed = parseDeliveryAddress(composed);
  assert.equal(parsed.fullAddress, 'Flat 302, Green Park Residency, Pune');
  assert.equal(parsed.nearbyLandmark, 'Opposite City Mall');
  assert.equal(parsed.pinCode, '411001');

  const legacyParsed = parseDeliveryAddress('House 12, Sector 4, Gurugram 122001');
  assert.equal(legacyParsed.fullAddress, 'House 12, Sector 4, Gurugram');
  assert.equal(legacyParsed.pinCode, '122001');

  const badPin = validateStructuredDeliveryAddress({
    name: 'Riya Patel',
    fullAddress: 'Flat 101, MG Road, Bengaluru',
    nearbyLandmark: 'Near Metro Station',
    pinCode: '5600',
  });
  assert.equal(badPin.valid, false);

  const missingNearby = validateStructuredDeliveryAddress({
    name: 'Riya Patel',
    fullAddress: 'Flat 101, MG Road, Bengaluru',
    nearbyLandmark: '',
    pinCode: '560001',
  });
  assert.equal(missingNearby.valid, false);

  const ok = validateStructuredDeliveryAddress({
    name: 'Riya Patel',
    fullAddress: 'Flat 101, MG Road, Bengaluru',
    nearbyLandmark: 'Near Trinity Metro',
    pinCode: '560001',
  });
  assert.equal(ok.valid, true);
  assert.equal(
    ok.formattedAddress,
    'Flat 101, MG Road, Bengaluru · Nearby: Near Trinity Metro · Pin Code: 560001'
  );
});

test('addProductToCart adds items directly, increments existing quantity, and updateCartItemQuantity removes at 0', () => {
  let cart = addProductToCart([], sampleProducts[0]);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 1);

  cart = addProductToCart(cart, sampleProducts[0]);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);

  cart = addProductToCart(cart, sampleProducts[1]);
  assert.equal(cart.length, 2);
  assert.equal(calculateCartTotals(cart).itemCount, 3);

  cart = updateCartItemQuantity(cart, sampleProducts[0].id, -2);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].product.id, sampleProducts[1].id);
});

test('persistent merge helpers preserve uploaded products, shops, and orders across server resets', () => {
  const uploadedCharger: Product = {
    id: 'prod-custom-charger',
    shopId: 'shop-404',
    name: 'Turbo 65W Charger',
    category: 'Mobile Charger',
    price: 1299,
    description: 'Fast USB-C charger',
    brandOrMaterial: 'VoltCraft',
    specs: ['65W'],
    stock: 20,
    imageUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    createdAt: '2026-12-09T08:00:00.000Z',
  };

  // Even when server resets to default products only, saved uploaded charger stays merged
  const merged = mergePersistentProducts(sampleProducts, [uploadedCharger], []);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'prod-custom-charger');
  assert.equal(merged[0].category, 'Mobile Charger');

  // If server has the product with /api/uploads path, compact data: URL backup is preserved
  const serverCopy = { ...uploadedCharger, imageUrl: '/api/uploads/temp.jpg', price: 1399 };
  const mergedWithEdit = mergePersistentProducts(
    [serverCopy, ...sampleProducts],
    [uploadedCharger],
    []
  );
  assert.equal(mergedWithEdit[0].price, 1399);
  assert.equal(mergedWithEdit[0].imageUrl, 'data:image/jpeg;base64,/9j/4AAQ');

  // Explicitly deleted products stay deleted
  const afterDelete = mergePersistentProducts(
    sampleProducts,
    [uploadedCharger],
    ['prod-custom-charger']
  );
  assert.equal(afterDelete.some((p) => p.id === 'prod-custom-charger'), false);

  const customShop = {
    id: 'shop-404',
    shopCode: 'SHOP404',
    name: 'TechZone Branch 2',
    ownerName: 'Kiran Patel',
    mobile: '9820012345',
    address: 'Shop 4, FC Road',
    city: 'Pune',
    category: 'Electronics',
    tagline: 'Branch 2',
    createdAt: '2026-12-09T08:00:00.000Z',
  };
  const mergedShops = mergePersistentShops([], [customShop]);
  assert.equal(mergedShops.length, 1);
  assert.equal(mergedShops[0].shopCode, 'SHOP404');

  const mergedOrders = mergePersistentOrders([sampleOrders[0]], [sampleOrders[1]]);
  assert.equal(mergedOrders.length, 2);
});

test('shop admin share URLs and route parsing preserve branch codes without secrets', () => {
  const shareUrl = buildShopAdminShareUrl('https://bazaarhub.app/', 'shop202');
  assert.equal(shareUrl, 'https://bazaarhub.app/?portal=admin&shop=SHOP202');

  const waUrl = buildShopAdminWhatsAppUrl(shareUrl, 'FreshBasket Pantry', 'shop202');
  assert.equal(waUrl.startsWith('https://wa.me/?text='), true);
  assert.equal(decodeURIComponent(waUrl).includes('SHOP202'), true);
  assert.equal(decodeURIComponent(waUrl).includes(shareUrl), true);

  assert.deepEqual(parseAdminRouteParams('?portal=admin&shop=shop303', ''), {
    isAdminRoute: true,
    requestedShopCode: 'SHOP303',
    forceDemoAdmin: false,
  });

  assert.deepEqual(parseAdminRouteParams('', '#admin'), {
    isAdminRoute: true,
    requestedShopCode: null,
    forceDemoAdmin: false,
  });

  assert.deepEqual(parseAdminRouteParams('', ''), {
    isAdminRoute: false,
    requestedShopCode: null,
    forceDemoAdmin: false,
  });
});

test('inline image durability and /uploads self-healing helpers behave accurately', () => {
  const validCompact = `data:image/jpeg;base64,${'A'.repeat(100)}`;
  assert.equal(shouldInlineProductImageData(validCompact), true);
  assert.equal(shouldInlineProductImageData('data:image/jpeg;base64,short'), false);
  assert.equal(
    shouldInlineProductImageData(`data:image/jpeg;base64,${'A'.repeat(MAX_INLINE_IMAGE_DATA_LENGTH)}`),
    false
  );
  assert.equal(shouldInlineProductImageData('/uploads/prod_1.jpg'), false);

  assert.equal(shouldHealProductImage('/uploads/prod_1.jpg', validCompact), true);
  assert.equal(shouldHealProductImage('/api/uploads/prod_1.jpg', validCompact), true);
  assert.equal(shouldHealProductImage('', validCompact), true);
  assert.equal(shouldHealProductImage(validCompact, validCompact), false);
  assert.equal(shouldHealProductImage('/uploads/prod_1.jpg', '/uploads/prod_2.jpg'), false);
});

test('inferProductDetailsFromPhoto strips numeric timestamps and handles plural electronics keywords', () => {
  const numericOnly = inferProductDetailsFromPhoto({ fileName: '12789.jpg' });
  assert.equal(numericOnly.name, 'New Store Product');
  assert.equal(numericOnly.name.includes('12789'), false);

  const headphones = inferProductDetailsFromPhoto({
    fileName: 'product_wireless_headphones_1796584208856.jpg',
  });
  assert.equal(headphones.category, 'Electronics');
  assert.equal(headphones.name, 'Wireless Headphones');

  assert.equal(
    sanitizeExtractedProductName('12789', 'Smart LED Desk Lamp'),
    'Smart LED Desk Lamp'
  );
});

test('resolveCheckoutCustomerDefaults returns empty fields for guest and active details for logged-in customer', () => {
  const guestDefaults = resolveCheckoutCustomerDefaults({
    id: 'cust-guest',
    name: '',
    mobile: '',
    address: '',
    createdAt: '2026-01-01',
  });
  assert.equal(guestDefaults.name, '');
  assert.equal(guestDefaults.mobile, '');

  const signedInDefaults = resolveCheckoutCustomerDefaults({
    id: 'cust-9',
    name: 'Aisha Khan',
    mobile: '+91 98765 43210',
    address: 'Flat 12, Rose Apartments, Pune · Nearby: Central Park · Pin Code: 411001',
    createdAt: '2026-01-01',
  });
  assert.equal(signedInDefaults.name, 'Aisha Khan');
  assert.equal(signedInDefaults.mobile, '9876543210');
  assert.equal(signedInDefaults.fullAddress, 'Flat 12, Rose Apartments, Pune');
  assert.equal(signedInDefaults.nearbyLandmark, 'Central Park');
  assert.equal(signedInDefaults.pinCode, '411001');
});

test('validateStructuredDeliveryAddress with requireMobile validates 10-digit Indian mobile number', () => {
  assert.equal(validateCheckoutMobile('', true).valid, false);
  assert.equal(validateCheckoutMobile('12345', true).valid, false);
  assert.equal(validateCheckoutMobile('+91 98765 43210', true).normalizedMobile, '9876543210');

  const missingMobile = validateStructuredDeliveryAddress({
    name: 'Aisha Khan',
    mobile: '',
    requireMobile: true,
    fullAddress: 'Flat 12, Rose Apartments, Pune',
    nearbyLandmark: 'Central Park',
    pinCode: '411001',
  });
  assert.equal(missingMobile.valid, false);

  const ok = validateStructuredDeliveryAddress({
    name: 'Aisha Khan',
    mobile: '+91 98765 43210',
    requireMobile: true,
    fullAddress: 'Flat 12, Rose Apartments, Pune',
    nearbyLandmark: 'Central Park',
    pinCode: '411001',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedMobile, '9876543210');
  assert.equal(ok.trimmedName, 'Aisha Khan');
});

test('resolveOrderPackingDetails always exposes Customer Name, Mobile, Full Address, Nearby Landmark, and Pin Code', () => {
  const structured = resolveOrderPackingDetails({
    customerName: 'Zoya Siddiqui',
    customerMobile: '+91 98201 55443',
    customerAddress:
      'Flat 14, Sapphire Residency, Andheri West · Nearby: Metro Station Gate 2 · Pin Code: 400053',
  });
  assert.equal(structured.customerName, 'Zoya Siddiqui');
  assert.equal(structured.customerMobile, '9820155443');
  assert.equal(structured.fullAddress, 'Flat 14, Sapphire Residency, Andheri West');
  assert.equal(structured.nearbyLandmark, 'Metro Station Gate 2');
  assert.equal(structured.pinCode, '400053');

  const legacy = resolveOrderPackingDetails({
    customerName: '',
    customerMobile: '',
    customerAddress: 'Shop 9, MG Road, Pune',
  });
  assert.equal(legacy.customerName, 'Guest Customer');
  assert.equal(legacy.customerMobile, 'Not provided');
  assert.equal(legacy.fullAddress, 'Shop 9, MG Road, Pune');
  assert.equal(legacy.nearbyLandmark, 'Not specified');
  assert.equal(legacy.pinCode, 'Not specified');
});

test('resolveOrderItemPackingInfo heals stripped or ephemeral images from live catalog and computes totals', () => {
  const dataImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const catalogWithInline: Product[] = [
    {
      ...sampleProducts[0],
      imageUrl: dataImg,
    },
  ];

  // Stripped image in saved localStorage order heals from catalog product match
  const healedEmpty = resolveOrderItemPackingInfo(
    {
      productId: 'p1',
      name: 'Studio ANC Headphones',
      price: 2499,
      quantity: 2,
      imageUrl: '',
    },
    catalogWithInline
  );
  assert.equal(healedEmpty.imageUrl, dataImg);
  assert.equal(healedEmpty.category, 'Electronics');
  assert.equal(healedEmpty.quantity, 2);
  assert.equal(healedEmpty.lineTotal, 4998);

  // Ephemeral /uploads/ URL upgrades to durable catalog data:image/ URL with fallback kept
  const healedUpload = resolveOrderItemPackingInfo(
    {
      productId: 'p1',
      name: 'Studio ANC Headphones',
      category: 'electronics',
      price: 2499,
      quantity: 1,
      imageUrl: '/uploads/ephemeral_1.jpg',
    },
    catalogWithInline
  );
  assert.equal(healedUpload.imageUrl, dataImg);
  assert.equal(healedUpload.fallbackImageUrl, '/uploads/ephemeral_1.jpg');
  assert.equal(healedUpload.category, 'Electronics');
});

test('computeFlyToCartWaypoints generates a smooth upward-arcing trajectory into the Cart target', () => {
  const result = computeFlyToCartWaypoints(
    { left: 60, top: 300, width: 120, height: 38 },
    { left: 320, top: 790, width: 24, height: 24 }
  );

  assert.equal(result.startX, 120);
  assert.equal(result.startY, 319);
  assert.equal(result.endX, 332);
  assert.equal(result.endY, 802);
  assert.equal(result.waypoints.length, 5);
  assert.equal(result.waypoints[0].offsetX, 0);
  assert.equal(result.waypoints[0].offsetY, 0);
  // Early waypoint arcs upward (negative offsetY) before descending into Cart at offsetY = 483
  assert.ok(result.waypoints[1].offsetY < 0);
  assert.ok(result.waypoints[2].offsetX > 0 && result.waypoints[2].offsetX < 212);
  assert.equal(result.waypoints[4].offsetX, 212);
  assert.equal(result.waypoints[4].offsetY, 483);
  assert.ok(result.waypoints[4].scale < 0.5);

  const smooth = computeFlyToCartWaypoints(
    { left: 60, top: 300, width: 120, height: 38 },
    { left: 320, top: 790, width: 24, height: 24 },
    17
  );
  assert.equal(smooth.waypoints.length, 17);
  assert.equal(smooth.waypoints[0].offsetX, 0);
  assert.equal(smooth.waypoints[16].offsetX, 212);
  assert.equal(smooth.waypoints[16].offsetY, 483);
  assert.ok(smooth.waypoints[16].opacity < 0.25);
});

test('order cancellation eligibility, reason presets/typing/voice merge, and stats updates', () => {
  assert.ok(CANCEL_ORDER_REASONS.length >= 4);

  assert.equal(canCancelOrder('placed'), true);
  assert.equal(canCancelOrder('packed'), true);
  assert.equal(canCancelOrder('dispatched'), true);
  assert.equal(canCancelOrder('out_for_delivery'), false);
  assert.equal(canCancelOrder('delivered'), false);
  assert.equal(canCancelOrder('cancelled'), false);

  assert.equal(canEditOrderAddress('cancelled'), false);
  assert.equal(getStageMeta('cancelled').label, 'Order Cancelled');
  assert.equal(getStageMeta('cancelled').shortLabel, 'Cancelled');

  assert.equal(validateCancelOrderInput({ reason: '  ' }).valid, false);
  assert.equal(validateCancelOrderInput({ reason: 'no' }).valid, false);
  const okReason = validateCancelOrderInput({ reason: '  Ordered   by mistake  ' });
  assert.equal(okReason.valid, true);
  assert.equal(okReason.trimmedReason, 'Ordered by mistake');

  assert.equal(
    mergeSpokenCancellationReason('', '  Delivery is too late  '),
    'Delivery is too late'
  );
  assert.equal(
    mergeSpokenCancellationReason('Ordered by mistake', 'wrong size'),
    'Ordered by mistake, wrong size'
  );
  assert.equal(
    mergeSpokenCancellationReason('Ordered by mistake', 'ordered by mistake'),
    'Ordered by mistake'
  );

  const cancelledOrder: Order = {
    ...sampleOrders[0],
    id: 'ORD-1099',
    currentStage: 'cancelled',
    cancellationReason: 'Ordered by mistake',
  };
  const statsWithCancel = computeShopStats(
    sampleProducts,
    [sampleOrders[0], cancelledOrder],
    'shop-1'
  );
  assert.equal(statsWithCancel.orderCount, 2);
  assert.equal(statsWithCancel.activeDeliveries, 1);
  assert.equal(statsWithCancel.cancelledCount, 1);
  assert.equal(statsWithCancel.revenue, 2499);
});

test('order item image lookup supports image/imageUrl/photo fields and productId or name fallback', () => {
  const inlineImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const catalog: Product[] = [
    {
      ...sampleProducts[0],
      id: 'prod-alpha',
      name: 'Amul Taaza Homogenised Toned Milk',
      category: 'Grocery',
      imageUrl: inlineImg,
    },
  ];

  // Supports alternate `photo` / `image` keys when `imageUrl` is empty
  const fromPhotoField = resolveOrderItemPackingInfo(
    {
      productId: 'unknown-id',
      name: 'Custom Charger',
      price: 599,
      quantity: 1,
      imageUrl: '',
      photo: 'https://example.com/charger.jpg',
    },
    catalog
  );
  assert.equal(fromPhotoField.imageUrl, 'https://example.com/charger.jpg');

  const fromImageField = resolveOrderItemPackingInfo(
    {
      productId: 'unknown-id',
      name: 'Custom Charger',
      price: 599,
      quantity: 1,
      imageUrl: '',
      image: 'https://example.com/charger-alt.jpg',
    },
    catalog
  );
  assert.equal(fromImageField.imageUrl, 'https://example.com/charger-alt.jpg');

  // Looks up by normalized product name when productId does not match and image fields are blank
  const byNameMatch = resolveOrderItemPackingInfo(
    {
      productId: 'old-prod-id',
      name: '  Amul Taaza, Homogenised Toned Milk! ',
      price: 77,
      quantity: 1,
      imageUrl: '',
    },
    catalog
  );
  assert.equal(byNameMatch.imageUrl, inlineImg);
  assert.equal(byNameMatch.category, 'Grocery');

  // Returns empty string (not invalid 'null') when no image exists anywhere so icon placeholder renders
  const noImageAnywhere = resolveOrderItemPackingInfo(
    {
      productId: 'missing-id',
      name: 'Unlisted Item',
      price: 100,
      quantity: 1,
      imageUrl: 'null',
    },
    catalog
  );
  assert.equal(noImageAnywhere.imageUrl, '');
});



