export type DeliveryStage =
  | 'placed'
  | 'packed'
  | 'dispatched'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface Shop {
  id: string;
  shopCode: string;
  pin?: string;
  name: string;
  ownerName: string;
  mobile: string;
  address: string;
  city: string;
  category: string;
  tagline: string;
  createdAt: string;
}

export interface Product {
  id: string;
  shopId: string;
  name: string;
  category: string;
  price: number;
  description: string;
  brandOrMaterial: string;
  specs: string[];
  stock: number;
  imageUrl: string;
  image?: string;
  photo?: string;
  createdAt: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  mobile: string;
  address: string;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  category?: string;
  price: number;
  quantity: number;
  imageUrl: string;
  image?: string;
  photo?: string;
}

export interface TrackingUpdate {
  id: string;
  stage: DeliveryStage;
  location: string;
  courierName: string;
  courierMobile: string;
  note: string;
  updatedAt: string;
}

export interface Order {
  id: string;
  shopId: string;
  shopName: string;
  shopMobile: string;
  shopAddress: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: 'COD' | 'UPI';
  currentStage: DeliveryStage;
  currentLocation: string;
  courierName: string;
  courierMobile: string;
  trackingHistory: TrackingUpdate[];
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledBy?: 'customer' | 'shop';
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedProductDetails {
  name: string;
  category: string;
  price: number;
  description: string;
  brandOrMaterial: string;
  specs: string[];
  stock: number;
}
