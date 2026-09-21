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

export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED', 'FAILED'],
  CONFIRMED: ['PREPARING', 'CANCELLED', 'REFUND_INITIATED'],
  PREPARING: ['READY_FOR_PICKUP', 'CANCELLED', 'REFUND_INITIATED'],
  READY_FOR_PICKUP: ['PICKED_UP', 'CANCELLED', 'REFUND_INITIATED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: ['REFUND_INITIATED'],
  FAILED: ['REFUND_INITIATED'],
  REFUND_INITIATED: ['REFUNDED'],
  REFUNDED: [],
};

export function isValidOrderTransition(current: OrderStatus, next: OrderStatus): boolean {
  const allowed = ALLOWED_STATUS_TRANSITIONS[current] || [];
  return allowed.includes(next);
}

export function validateOrderTransition(current: OrderStatus, next: OrderStatus): void {
  if (!isValidOrderTransition(current, next)) {
    throw new Error(`Invalid order status transition from '${current}' to '${next}'. Allowed next states: [${(ALLOWED_STATUS_TRANSITIONS[current] || []).join(', ')}]`);
  }
}
