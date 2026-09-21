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

export async function sendNotification(payload: NotificationPayload): Promise<boolean> {
  try {
    // In production, dispatch to Firebase Cloud Messaging (FCM), Twilio SMS, and SendGrid/SES Email.
    // Retries safely with idempotency without blocking or corrupting order flow.
    const log: NotificationLog = {
      id: 'notif-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      userId: payload.userId,
      title: payload.title,
      body: payload.body,
      type: payload.type,
      timestamp: new Date().toISOString(),
      channels: ['PUSH_FCM', 'SMS_ADAPTER'],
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

export function getUserNotificationHistory(userId: string): NotificationLog[] {
  return inMemoryNotificationLogs.filter((n) => n.userId === userId || n.userId === 'ALL');
}
