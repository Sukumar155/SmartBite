import { query, transaction } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';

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

export function isWithinQuietHours(start: string, end: string, date: Date = new Date()): boolean {
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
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
}): Promise<boolean> {
  const { userId, type, title, message, linkUrl } = params;

  // 1. Fetch user notification preferences
  const prefRes = await query<any>(
    'SELECT * FROM notification_preferences WHERE user_id = $1',
    [userId]
  );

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

  // 2. Check type toggle
  if (type === 'INACTIVITY' && !prefs.inactivity_enabled) return false;
  if (type === 'STEP_PROXIMITY' && !prefs.step_proximity_enabled) return false;
  if (type === 'WORKOUT_REMINDER' && !prefs.workout_reminder_enabled) return false;
  if (type === 'HYDRATION' && !prefs.hydration_enabled) return false;
  if (type === 'RECOVERY' && !prefs.recovery_enabled) return false;

  // 3. Quiet hours check
  if (isWithinQuietHours(prefs.quiet_hours_start || '22:00', prefs.quiet_hours_end || '07:00')) {
    return false;
  }

  // 4. Daily limit check (today's notifications count)
  const todayStr = new Date().toISOString().split('T')[0];
  const countRes = await query<any>(
    `SELECT COUNT(*) as count FROM fitness_notifications 
     WHERE user_id = $1 AND DATE(created_at) = $2 AND type = $3`,
    [userId, todayStr, type]
  );
  const sentToday = parseInt(countRes.rows[0]?.count || '0', 10);
  if (sentToday >= (prefs.daily_limit || 3)) {
    return false;
  }

  // 5. Cooldown check: No identical notification of same type within last 2 hours
  const cooldownRes = await query<any>(
    `SELECT id FROM fitness_notifications
     WHERE user_id = $1 AND type = $2 AND created_at > NOW() - INTERVAL '2 hours'
     LIMIT 1`,
    [userId, type]
  );
  if (cooldownRes.rows.length > 0) {
    return false;
  }

  // 6. Insert notification
  const id = `notif-${uuidv4().slice(0, 8)}`;
  await query(
    `INSERT INTO fitness_notifications (id, user_id, type, title, message, link_url, is_read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, false, NOW())`,
    [id, userId, type, title, message, linkUrl || '/fitness']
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
