import { v4 as uuidv4 } from 'uuid';
import { DbClient } from '../db/index.js';

export interface OrderStatusHistoryInput {
  orderId: string;
  fromStatus: string | null;
  toStatus: string;
  actorId?: string | null;
  reason?: string | null;
}

/**
 * Appends an immutable transition entry to order_status_history inside the caller's transaction.
 */
export async function recordOrderStatusHistory(
  client: DbClient,
  params: OrderStatusHistoryInput
): Promise<void> {
  await client.query(
    `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, reason, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
    [
      'osh-' + uuidv4().substring(0, 12),
      params.orderId,
      params.fromStatus,
      params.toStatus,
      params.actorId || null,
      params.reason || null,
    ]
  );
}
