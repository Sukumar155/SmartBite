import { isValidOrderTransition, validateOrderTransition } from '../src/utils/stateMachine';

describe('Order State Machine & Allowed Lifecycle Transitions', () => {
  it('should allow valid sequential progression through the normal delivery lifecycle', () => {
    expect(isValidOrderTransition('PLACED', 'CONFIRMED')).toBe(true);
    expect(isValidOrderTransition('CONFIRMED', 'PREPARING')).toBe(true);
    expect(isValidOrderTransition('PREPARING', 'READY_FOR_PICKUP')).toBe(true);
    expect(isValidOrderTransition('READY_FOR_PICKUP', 'PICKED_UP')).toBe(true);
    expect(isValidOrderTransition('PICKED_UP', 'OUT_FOR_DELIVERY')).toBe(true);
    expect(isValidOrderTransition('OUT_FOR_DELIVERY', 'DELIVERED')).toBe(true);
  });

  it('should allow valid cancellation and refund transitions', () => {
    expect(isValidOrderTransition('PLACED', 'CANCELLED')).toBe(true);
    expect(isValidOrderTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(isValidOrderTransition('PREPARING', 'CANCELLED')).toBe(true);
    expect(isValidOrderTransition('CANCELLED', 'REFUND_INITIATED')).toBe(true);
    expect(isValidOrderTransition('REFUND_INITIATED', 'REFUNDED')).toBe(true);
  });

  it('should strictly prohibit invalid skipping or backward transitions', () => {
    // Prohibit skipping steps
    expect(isValidOrderTransition('PLACED', 'DELIVERED')).toBe(false);
    expect(isValidOrderTransition('PLACED', 'OUT_FOR_DELIVERY')).toBe(false);
    expect(isValidOrderTransition('PREPARING', 'DELIVERED')).toBe(false);

    // Prohibit backward transitions
    expect(isValidOrderTransition('DELIVERED', 'PLACED')).toBe(false);
    expect(isValidOrderTransition('OUT_FOR_DELIVERY', 'PREPARING')).toBe(false);

    // Throw error when validateOrderTransition is called on invalid transition
    expect(() => validateOrderTransition('DELIVERED', 'CONFIRMED')).toThrow(
      /Invalid order status transition/
    );
  });
});
