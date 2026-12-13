import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/index.js';

export interface NotificationPreference {
  inactivityEnabled: boolean;
  stepProximityEnabled: boolean;
  workoutReminderEnabled: boolean;
  hydrationEnabled: boolean;
  recoveryEnabled: boolean;
  quietHoursStart: string; // "22:00"
  quietHoursEnd: string;   // "07:00"
  dailyLimit: number;
}

export function getLocalDateAndMinutes(date: Date = new Date(), timeZone: string = 'Asia/Kolkata') {
  const safeTz = timeZone || 'Asia/Kolkata';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    const rawHour = Number(get('hour'));
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = Number(get('minute'));

    return {
      localDateStr: `${year}-${month}-${day}`,
      currentMinutes: hour * 60 + minute,
      timeZone: safeTz,
    };
  } catch {
    return getLocalDateAndMinutes(date, 'UTC');
  }
}

export function isWithinQuietHours(
  start: string,
  end: string,
  date: Date = new Date(),
  timeZone: string = 'Asia/Kolkata'
): boolean {
  const { currentMinutes } = getLocalDateAndMinutes(date, timeZone);
  const [startH, startM] = start.split(':').map(Number);
  const [endH, endM] = end.split(':').map(Number);

  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes > endMinutes) {
    // Spans midnight (e.g. 22:00 to 07:00)
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
}

export async function createNotificationIfEligible(params: {
  userId: string;
  type: 'INACTIVITY' | 'STEP_PROXIMITY' | 'WORKOUT_REMINDER' | 'HYDRATION' | 'RECOVERY';
  title: string;
  message: string;
  linkUrl?: string;
  now?: Date;
  dedupeSameTypeForDay?: boolean;
}): Promise<boolean> {
  const { userId, type, title, message, linkUrl, now = new Date(), dedupeSameTypeForDay = false } = params;

  // 1. Fetch user notification preferences & timezone
  const [prefRes, userRes] = await Promise.all([
    query<any>('SELECT * FROM notification_preferences WHERE user_id = $1', [userId]),
    query<{ timezone: string | null }>('SELECT timezone FROM users WHERE id = $1', [userId]),
  ]);

  const prefs = prefRes.rows[0] || {
    inactivity_enabled: true,
    step_proximity_enabled: true,
    workout_reminder_enabled: true,
    hydration_enabled: true,
    recovery_enabled: true,
    quiet_hours_start: '22:00',
    quiet_hours_end: '07:00',
    daily_limit: 3,
  };
  const timeZone = userRes.rows[0]?.timezone || 'Asia/Kolkata';

  // 2. Check type toggle
  if (type === 'INACTIVITY' && !prefs.inactivity_enabled) return false;
  if (type === 'STEP_PROXIMITY' && !prefs.step_proximity_enabled) return false;
  if (type === 'WORKOUT_REMINDER' && !prefs.workout_reminder_enabled) return false;
  if (type === 'HYDRATION' && !prefs.hydration_enabled) return false;
  if (type === 'RECOVERY' && !prefs.recovery_enabled) return false;

  // 3. Quiet hours check in user's local timezone
  if (isWithinQuietHours(prefs.quiet_hours_start || '22:00', prefs.quiet_hours_end || '07:00', now, timeZone)) {
    return false;
  }

  // 4. Fetch recent fitness notifications (last 36h) and check local-day total limit & type dedup in user's timezone
  const { localDateStr } = getLocalDateAndMinutes(now, timeZone);
  const recentRes = await query<{ type: string; created_at: string }>(
    `SELECT type, created_at FROM fitness_notifications
     WHERE user_id = $1 AND created_at > $2::timestamptz - INTERVAL '36 hours'`,
    [userId, now.toISOString()]
  );

  let sentTodayCount = 0;
  let sameTypeSentToday = false;
  for (const row of recentRes.rows) {
    const rowLocal = getLocalDateAndMinutes(new Date(row.created_at), timeZone);
    if (rowLocal.localDateStr === localDateStr) {
      sentTodayCount++;
      if (row.type === type) {
        sameTypeSentToday = true;
      }
    }
  }

  if (sentTodayCount >= (prefs.daily_limit || 3)) {
    return false;
  }

  if (dedupeSameTypeForDay && sameTypeSentToday) {
    return false;
  }

  // 5. Cooldown check: No identical notification of same type within last 2 hours
  const cooldownRes = await query<any>(
    `SELECT id FROM fitness_notifications
     WHERE user_id = $1 AND type = $2 AND created_at > $3::timestamptz - INTERVAL '2 hours'
     LIMIT 1`,
    [userId, type, now.toISOString()]
  );
  if (cooldownRes.rows.length > 0) {
    return false;
  }

  // 6. Insert notification
  const id = `notif-${uuidv4().slice(0, 8)}`;
  await query(
    `INSERT INTO fitness_notifications (id, user_id, type, title, message, link_url, is_read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, false, $7::timestamptz)`,
    [id, userId, type, title, message, linkUrl || '/fitness', now.toISOString()]
  );

  return true;
}

export async function getUserNotifications(userId: string) {
  const res = await query<any>(
    `SELECT * FROM fitness_notifications 
     WHERE user_id = $1 
     ORDER BY created_at DESC 
     LIMIT 20`,
    [userId]
  );
  return res.rows;
}

export async function markNotificationAsRead(userId: string, notificationId: string) {
  const res = await query(
    `UPDATE fitness_notifications 
     SET is_read = true 
     WHERE id = $1 AND user_id = $2`,
    [notificationId, userId]
  );
  return res.rowCount ? res.rowCount > 0 : false;
}
