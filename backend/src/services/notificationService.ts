import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/index.js';

export interface NotificationPayload {
  userId: string;
  title: string;
  body: string;
  type: 'ORDER_UPDATE' | 'PAYMENT_UPDATE' | 'ASSIGNMENT_NEW' | 'PROMO' | 'SYSTEM';
  data?: Record<string, any>;
}

export interface NotificationLog {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: string;
  timestamp: string;
  channels: string[];
  status: 'DELIVERED' | 'FAILED';
}

const inMemoryNotificationLogs: NotificationLog[] = [];

/**
 * Persists notifications to the `notifications` table using top-level pool queries
 * (never joining the caller's order/payment transaction) and never throws, so a
 * notification or device_tokens failure can never roll back an order or payment.
 */
export async function sendNotification(payload: NotificationPayload): Promise<boolean> {
  try {
    const id = 'notif-' + uuidv4().substring(0, 12);
    const channels: string[] = ['IN_APP'];

    // Verify recipient is an actual users.id before inserting (e.g. unregistered phone strings skip DB insert)
    const userCheck = await query<{ id: string }>('SELECT id FROM users WHERE id = $1', [payload.userId]);
    if (userCheck.rows.length > 0) {
      const tokensRes = await query<{ token: string; platform: string }>(
        'SELECT token, platform FROM device_tokens WHERE user_id = $1 AND is_active = true',
        [payload.userId]
      );
      if (tokensRes.rows.length > 0) {
        channels.push('PUSH_FCM');
      }

      await query(
        `INSERT INTO notifications (id, user_id, type, title, body, data, is_read, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, false, NOW(), NOW())`,
        [
          id,
          payload.userId,
          payload.type,
          payload.title,
          payload.body,
          payload.data ? JSON.stringify(payload.data) : null,
        ]
      );
    }

    const log: NotificationLog = {
      id,
      userId: payload.userId,
      title: payload.title,
      body: payload.body,
      type: payload.type,
      timestamp: new Date().toISOString(),
      channels,
      status: 'DELIVERED',
    };

    inMemoryNotificationLogs.unshift(log);
    if (inMemoryNotificationLogs.length > 200) {
      inMemoryNotificationLogs.pop();
    }

    console.log(`[Notification Dispatch] To User ${payload.userId} [${payload.type}]: ${payload.title} - ${payload.body}`);
    return true;
  } catch (error) {
    console.error('Notification dispatch warning (non-blocking):', error);
    return false;
  }
}

export async function listUserNotifications(userId: string) {
  const res = await query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [userId]
  );
  return res.rows;
}

export async function markUserNotificationRead(userId: string, notificationId: string) {
  const res = await query(
    `UPDATE notifications
     SET is_read = true, read_at = COALESCE(read_at, NOW()), updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING *`,
    [notificationId, userId]
  );
  return res.rows[0] || null;
}

export function getUserNotificationHistory(userId: string): NotificationLog[] {
  return inMemoryNotificationLogs.filter((n) => n.userId === userId || n.userId === 'ALL');
}
