import { config } from '../config/env.js';

export interface CalculationInputItem {
  price: number;
  quantity: number;
}

export interface CalculationResult {
  itemTotal: number;
  packagingFee: number;
  deliveryFee: number;
  gstAmount: number;
  discountAmount: number;
  totalAmount: number;
}

export interface CouponDiscountInput {
  discountType: 'PERCENTAGE' | 'FLAT' | 'FREE_DELIVERY';
  discountValue: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
}

/**
 * Backend is sole source of truth for pricing calculations.
 * Never trust client computed totals.
 */
export function calculateOrderTotals(
  items: CalculationInputItem[],
  distanceKm: number = 2.0,
  coupon?: CouponDiscountInput | null
): CalculationResult {
  // 1. Calculate raw item total
  const itemTotal = items.reduce((acc, it) => acc + Number(it.price) * it.quantity, 0);

  // 2. Calculate packaging fee
  const packagingFee = items.length > 0 ? config.pricing.packagingFee : 0;

  // 3. Calculate delivery fee based on distance
  let deliveryFee = 0;
  if (items.length > 0) {
    if (distanceKm <= config.pricing.freeDeliveryThresholdKm) {
      deliveryFee = config.pricing.baseDeliveryFee;
    } else {
      const extraKm = distanceKm - config.pricing.freeDeliveryThresholdKm;
      deliveryFee = config.pricing.baseDeliveryFee + extraKm * config.pricing.perKmDeliveryFee;
    }
  }

  // 4. Calculate GST (e.g. 5% on food items)
  const gstAmount = Number(((itemTotal * config.pricing.gstPercent) / 100).toFixed(2));

  // 5. Calculate Coupon Discount if eligible
  let discountAmount = 0;
  if (coupon && itemTotal >= (coupon.minOrderAmount || 0)) {
    if (coupon.discountType === 'PERCENTAGE') {
      const computed = (itemTotal * coupon.discountValue) / 100;
      discountAmount = coupon.maxDiscountAmount ? Math.min(computed, coupon.maxDiscountAmount) : computed;
    } else if (coupon.discountType === 'FLAT') {
      discountAmount = Math.min(coupon.discountValue, itemTotal);
    } else if (coupon.discountType === 'FREE_DELIVERY') {
      discountAmount = deliveryFee;
    }
  }

  discountAmount = Number(discountAmount.toFixed(2));

  // 6. Total Amount
  const totalAmount = Math.max(0, Number((itemTotal + packagingFee + deliveryFee + gstAmount - discountAmount).toFixed(2)));

  return {
    itemTotal: Number(itemTotal.toFixed(2)),
    packagingFee: Number(packagingFee.toFixed(2)),
    deliveryFee: Number(deliveryFee.toFixed(2)),
    gstAmount: Number(gstAmount.toFixed(2)),
    discountAmount: Number(discountAmount.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
  };
}

export function calculateDeliveryPartnerEarnings(distanceKm: number = 2.0): number {
  const payout = config.pricing.deliveryBasePayout + Math.max(0, distanceKm) * config.pricing.deliveryPerKmPayout;
  return Number(payout.toFixed(2));
}
