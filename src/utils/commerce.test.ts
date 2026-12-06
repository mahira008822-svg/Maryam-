import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCartTotals,
  canEditOrderAddress,
  computeShopStats,
  filterOrdersForCustomer,
  filterOrdersForShop,
  filterProducts,
  formatINR,
  getStageIndex,
  groupCartByShop,
  normalizeMobile,
  validateCustomerInput,
  validateCustomerLoginInput,
  validateDeliveryAddress,
  validateShopRegistration,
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
