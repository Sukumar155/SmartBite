import { calculateOrderTotals, calculateDeliveryPartnerEarnings } from '../src/utils/calculator';

describe('Pricing and Fee Calculation Engine', () => {
  it('should calculate basic item total, default packaging fee, base delivery fee, and 5% GST accurately', () => {
    const items = [
      { price: 200, quantity: 2 }, // 400
      { price: 100, quantity: 1 }, // 100
    ]; // Total item = 500

    const totals = calculateOrderTotals(items, 2.0); // <= 3km -> base delivery fee 30

    expect(totals.itemTotal).toBe(500);
    expect(totals.packagingFee).toBe(20);
    expect(totals.deliveryFee).toBe(30);
    expect(totals.gstAmount).toBe(25); // 5% of 500 = 25
    expect(totals.discountAmount).toBe(0);
    expect(totals.totalAmount).toBe(575); // 500 + 20 + 30 + 25 = 575
  });

  it('should calculate distance-based incremental delivery fees for distances > 3 km', () => {
    const items = [{ price: 300, quantity: 1 }];
    const totals = calculateOrderTotals(items, 6.0); // 6 km -> 3 base + 3km extra * 10 = 60

    expect(totals.deliveryFee).toBe(60);
    expect(totals.totalAmount).toBe(395); // 300 + 20 + 60 + 15
  });

  it('should apply percentage discount coupon capped at maxDiscountAmount', () => {
    const items = [{ price: 400, quantity: 1 }];
    const coupon = {
      discountType: 'PERCENTAGE' as const,
      discountValue: 50, // 50% of 400 = 200, but capped at 100
      minOrderAmount: 199,
      maxDiscountAmount: 100,
    };

    const totals = calculateOrderTotals(items, 2.0, coupon);

    expect(totals.discountAmount).toBe(100);
    expect(totals.totalAmount).toBe(370); // 400 + 20 + 30 + 20 - 100 = 370
  });

  it('should apply flat discount coupon and free delivery coupon correctly', () => {
    const items = [{ price: 500, quantity: 1 }];
    const flatCoupon = {
      discountType: 'FLAT' as const,
      discountValue: 75,
      minOrderAmount: 300,
    };

    const totalsFlat = calculateOrderTotals(items, 2.0, flatCoupon);
    expect(totalsFlat.discountAmount).toBe(75);

    const freeDelCoupon = {
      discountType: 'FREE_DELIVERY' as const,
      discountValue: 30,
      minOrderAmount: 200,
    };
    const totalsFreeDel = calculateOrderTotals(items, 2.0, freeDelCoupon);
    expect(totalsFreeDel.discountAmount).toBe(totalsFreeDel.deliveryFee);
  });

  it('should calculate delivery partner earnings based on base payout + per-km distance rate', () => {
    const earnings2km = calculateDeliveryPartnerEarnings(2.0); // 40 + 2 * 12 = 64
    expect(earnings2km).toBe(64);

    const earnings5km = calculateDeliveryPartnerEarnings(5.0); // 40 + 5 * 12 = 100
    expect(earnings5km).toBe(100);
  });
});
