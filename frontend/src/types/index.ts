export type UserRole = 'CUSTOMER' | 'RESTAURANT_OWNER' | 'DELIVERY_PARTNER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isVerified: boolean;
  isBlocked?: boolean;
}

export interface UserAddress {
  id: string;
  user_id: string;
  label: string;
  address_line1: string;
  address_line2?: string;
  landmark?: string;
  locality?: string;
  city: string;
  state: string;
  postal_code: string;
  latitude: number;
  longitude: number;
  is_default: boolean;
}

export interface FoodItem {
  id: string;
  restaurant_id: string;
  category_id?: string;
  name: string;
  description?: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url?: string;
  preparation_time_minutes: number;
  ingredients?: string[];
  allergens?: string[] | null;
  allergen_status?: 'unknown' | 'known';
  approx_calories?: number | null;
  recommendationReason?: string;
}

export interface Category {
  id: string;
  restaurant_id: string;
  name: string;
  display_order: number;
  is_active: boolean;
}

export interface Restaurant {
  id: string;
  owner_id: string;
  name: string;
  description?: string;
  cuisine_types: string[];
  image_url?: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  delivery_radius_km: number;
  is_approved: boolean;
  is_online: boolean;
  is_open: boolean;
  opening_time: string;
  closing_time: string;
  min_order_amount: number;
  avg_rating: number;
  rating_count: number;
  distanceKm?: number;
  isWithinRadius?: boolean;
  isCurrentlyOrderable?: boolean;
  etaMinutes?: number;
}

export interface CartItem {
  id: string;
  cart_id: string;
  food_item_id: string;
  quantity: number;
  special_instructions?: string;
  name: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url?: string;
}

export interface CartTotals {
  itemTotal: number;
  packagingFee: number;
  deliveryFee: number;
  gstAmount: number;
  discountAmount: number;
  totalAmount: number;
}

export type OrderStatus =
  | 'PLACED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'PICKED_UP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'FAILED'
  | 'REFUND_INITIATED'
  | 'REFUNDED';

export interface OrderItemSnapshot {
  id: string;
  food_item_id: string;
  item_name_snapshot: string;
  item_price_snapshot: number;
  is_veg_snapshot: boolean;
  quantity: number;
  subtotal: number;
  special_instructions?: string;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string;
  restaurant_id: string;
  delivery_partner_id?: string;
  delivery_address_snapshot: {
    label?: string;
    address_line1: string;
    address_line2?: string;
    landmark?: string;
    city: string;
    postal_code: string;
    latitude: number;
    longitude: number;
  };
  status: OrderStatus;
  item_total: number;
  packaging_fee: number;
  delivery_fee: number;
  gst_amount: number;
  discount_amount: number;
  total_amount: number;
  payment_method: 'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET' | 'COD';
  payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  cancellation_reason?: string;
  special_instructions?: string;
  estimated_delivery_minutes: number;
  created_at: string;
  restaurant_name?: string;
  restaurant_image?: string;
  restaurant_address?: string;
  restaurant_latitude?: number;
  restaurant_longitude?: number;
  delivery_partner_name?: string;
  delivery_partner_phone?: string;
  items?: OrderItemSnapshot[];
  live_location?: {
    latitude: number;
    longitude: number;
    heading: number;
  };
  review?: {
    restaurant_rating: number;
    restaurant_review?: string;
    delivery_rating?: number;
    delivery_review?: string;
  };
}

export interface Coupon {
  id: string;
  code: string;
  discount_type: 'PERCENTAGE' | 'FLAT' | 'FREE_DELIVERY';
  discount_value: number;
  min_order_amount: number;
  max_discount_amount?: number;
  valid_from?: string;
  valid_to?: string;
  usage_limit: number;
  times_used: number;
  is_first_order_only: boolean;
  is_active: boolean;
}

export interface SupportTicket {
  id: string;
  ticket_number: string;
  customer_id: string;
  order_id?: string;
  issue_type: string;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REOPENED' | 'CLOSED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  resolution_notes?: string;
  created_at: string;
  order_number?: string;
  restaurant_name?: string;
}
