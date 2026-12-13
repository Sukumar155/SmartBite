import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/index.js';
import { createNotificationIfEligible, getLocalDateAndMinutes } from './fitnessNotificationService.js';
import {
  ActivityDay,
  DailyRecommendationResult,
  FitnessProfileData,
  RULE_VERSION,
  WorkoutRecord,
  getDailyRecommendation,
} from './fitnessRecommendationService.js';

export interface DailyBriefingPersistResult {
  briefing: DailyRecommendationResult;
  recommendationsInserted: number;
}

export interface ScheduledFitnessRunSummary {
  processedUsers: number;
  recommendationsInserted: number;
  notificationsSent: number;
  errors: number;
}

function toDateStr(val: string | Date): string {
  if (val instanceof Date) {
    return val.toISOString().split('T')[0];
  }
  return String(val).split('T')[0];
}

function previousDateStr(dateStr: string): string {
  const prev = new Date(`${dateStr}T00:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  return prev.toISOString().split('T')[0];
}

export async function generateAndPersistDailyBriefingForUser(
  userId: string,
  dateStr: string
): Promise<DailyBriefingPersistResult | null> {
  const profileRes = await query<any>('SELECT * FROM fitness_profiles WHERE user_id = $1', [userId]);
  if (profileRes.rows.length === 0) {
    return null;
  }

  const rawP = profileRes.rows[0];
  const profile: FitnessProfileData = {
    name: rawP.name,
    age: rawP.age,
    genderOptional: rawP.gender_optional,
    height: Number(rawP.height),
    weight: Number(rawP.weight),
    fitnessGoal: rawP.fitness_goal,
    activityLevelInput: rawP.activity_level_input,
    averageDailySteps: rawP.average_daily_steps,
    gymStatus: rawP.gym_status,
    workoutType: rawP.workout_type,
    workoutFrequency: rawP.workout_frequency,
    preferredWorkoutTime: rawP.preferred_workout_time,
    dietaryPreference: rawP.dietary_preference,
    sleepDuration: Number(rawP.sleep_duration),
    waterIntake: Number(rawP.water_intake),
    limitationsText: rawP.limitations_text,
    fitnessFoodSuggestionsEnabled: rawP.fitness_food_suggestions_enabled,
  };

  const actRes = await query<any>(
    `SELECT * FROM daily_activity
     WHERE user_id = $1 AND date <= $2::date AND date >= ($2::date - INTERVAL '14 days')
     ORDER BY date ASC`,
    [userId, dateStr]
  );
  const recentActivity: ActivityDay[] = actRes.rows.map((r) => ({
    date: toDateStr(r.date),
    steps: r.steps,
    caloriesBurned: r.calories_burned !== null ? Number(r.calories_burned) : null,
    activeMinutes: r.active_minutes,
    distance: r.distance !== null ? Number(r.distance) : null,
    waterIntake: r.water_intake !== null ? Number(r.water_intake) : null,
    sleepHours: r.sleep_hours !== null ? Number(r.sleep_hours) : null,
    workoutMinutes: r.workout_minutes,
    isReliable: r.is_reliable,
  }));

  const workRes = await query<any>(
    `SELECT * FROM workout_history
     WHERE user_id = $1 AND date <= $2::date AND date >= ($2::date - INTERVAL '7 days')
     ORDER BY date DESC`,
    [userId, dateStr]
  );
  const recentWorkouts: WorkoutRecord[] = workRes.rows.map((r) => ({
    date: toDateStr(r.date),
    workoutType: r.workout_type,
    durationMinutes: r.duration_minutes,
    intensityBand: r.intensity_band,
    completed: r.completed,
  }));

  const currentDayActivity = recentActivity.find((a) => a.date === dateStr) || null;
  const prevDate = previousDateStr(dateStr);
  const previousDayActivity = recentActivity.find((a) => a.date === prevDate) || null;

  const goalRes = await query<any>(
    "SELECT target_value FROM fitness_goals WHERE user_id = $1 AND target_metric = 'STEPS' AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1",
    [userId]
  );
  const currentTarget = goalRes.rows[0]?.target_value ? Number(goalRes.rows[0].target_value) : null;

  const existingSnapRes = await query<{ id: string }>(
    `SELECT id FROM fitness_input_snapshots
     WHERE user_id = $1 AND date = $2::date AND profile_version = $3
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, dateStr, RULE_VERSION]
  );

  let snapshotId: string;
  if (existingSnapRes.rows.length > 0) {
    snapshotId = existingSnapRes.rows[0].id;
  } else {
    snapshotId = `snap-${uuidv4().slice(0, 8)}`;
    await query(
      `INSERT INTO fitness_input_snapshots (id, user_id, date, profile_version, activity_window, workout_window, data_status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      [
        snapshotId,
        userId,
        dateStr,
        RULE_VERSION,
        JSON.stringify(recentActivity),
        JSON.stringify(recentWorkouts),
        recentActivity.length >= 5 ? 'confident' : 'provisional',
      ]
    );
  }

  const briefing = getDailyRecommendation({
    date: dateStr,
    profile,
    recentActivity,
    recentWorkouts,
    currentDayActivity,
    previousDayActivity,
    currentTarget,
    inputSnapshotId: snapshotId,
  });

  // Record target change at most once per user per effective_date
  if (briefing.stepGoal.adjustment !== 0 && currentTarget !== null) {
    const existingChange = await query<{ id: string }>(
      `SELECT id FROM fitness_target_history
       WHERE user_id = $1 AND metric = 'STEPS' AND effective_date = $2::date
       LIMIT 1`,
      [userId, dateStr]
    );

    if (existingChange.rows.length === 0) {
      await query(
        `INSERT INTO fitness_target_history (id, user_id, metric, old_target, new_target, reason, rule_version, effective_date, created_at)
         VALUES ($1, $2, 'STEPS', $3, $4, $5, $6, $7, NOW())`,
        [
          `th-${uuidv4().slice(0, 8)}`,
          userId,
          currentTarget,
          briefing.stepGoal.targetSteps,
          briefing.stepGoal.rationale,
          RULE_VERSION,
          dateStr,
        ]
      );

      await query(
        "UPDATE fitness_goals SET target_value = $1, updated_at = NOW() WHERE user_id = $2 AND target_metric = 'STEPS' AND status = 'ACTIVE'",
        [briefing.stepGoal.targetSteps, userId]
      );
    }
  }

  let recommendationsInserted = 0;
  for (const sec of briefing.sections) {
    const recId = `rec-${userId}-${dateStr}-${sec.type}`.slice(0, 64);
    const insertRes = await query<{ id: string }>(
      `INSERT INTO fitness_recommendations (
        id, user_id, date, recommendation_type, title, description, target, priority,
        completed, rationale, safety_level, input_snapshot_id, rule_version, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
      ON CONFLICT (user_id, date, recommendation_type, rule_version) DO NOTHING
      RETURNING id`,
      [
        recId,
        userId,
        dateStr,
        sec.type,
        sec.title,
        sec.description,
        sec.target || null,
        sec.priority,
        sec.completed,
        sec.rationale,
        sec.safetyLevel,
        snapshotId,
        RULE_VERSION,
      ]
    );
    if (insertRes.rows.length > 0) {
      recommendationsInserted++;
    }
  }

  return { briefing, recommendationsInserted };
}

export async function runDailyFitnessJob(referenceDate: Date = new Date()): Promise<ScheduledFitnessRunSummary> {
  const summary: ScheduledFitnessRunSummary = {
    processedUsers: 0,
    recommendationsInserted: 0,
    notificationsSent: 0,
    errors: 0,
  };

  const usersRes = await query<{
    user_id: string;
    timezone: string | null;
    workout_frequency: number | null;
  }>(
    `SELECT fp.user_id, u.timezone, fp.workout_frequency
     FROM fitness_profiles fp
     JOIN users u ON u.id = fp.user_id
     WHERE fp.onboarding_completed = true AND u.is_blocked = false`
  );

  for (const row of usersRes.rows) {
    try {
      const { localDateStr, currentMinutes } = getLocalDateAndMinutes(
        referenceDate,
        row.timezone || 'Asia/Kolkata'
      );
      const result = await generateAndPersistDailyBriefingForUser(row.user_id, localDateStr);
      if (!result) continue;

      summary.processedUsers++;
      summary.recommendationsInserted += result.recommendationsInserted;

      const { briefing } = result;
      const recoverySec = briefing.sections.find((s) => s.type === 'RECOVERY');
      if (recoverySec) {
        const sent = await createNotificationIfEligible({
          userId: row.user_id,
          type: 'RECOVERY',
          title: 'Active Recovery Reminder',
          message: recoverySec.description,
          linkUrl: '/fitness',
          now: referenceDate,
          dedupeSameTypeForDay: true,
        });
        if (sent) summary.notificationsSent++;
      } else if ((row.workout_frequency || 0) > 0 && currentMinutes >= 8 * 60) {
        const workoutSec = briefing.sections.find((s) => s.type === 'WORKOUT');
        if (workoutSec) {
          const sent = await createNotificationIfEligible({
            userId: row.user_id,
            type: 'WORKOUT_REMINDER',
            title: workoutSec.title,
            message: workoutSec.description,
            linkUrl: '/fitness',
            now: referenceDate,
            dedupeSameTypeForDay: true,
          });
          if (sent) summary.notificationsSent++;
        }
      }

      if (currentMinutes >= 10 * 60) {
        const hydrationSec = briefing.sections.find((s) => s.type === 'HYDRATION');
        if (hydrationSec) {
          const sent = await createNotificationIfEligible({
            userId: row.user_id,
            type: 'HYDRATION',
            title: hydrationSec.title,
            message: hydrationSec.description,
            linkUrl: '/fitness',
            now: referenceDate,
            dedupeSameTypeForDay: true,
          });
          if (sent) summary.notificationsSent++;
        }
      }
    } catch (error) {
      summary.errors++;
      console.error(`[Fitness Scheduler] Error processing user ${row.user_id}:`, error);
    }
  }

  return summary;
}

export function startFitnessScheduler(intervalMs: number = 60 * 60 * 1000): () => void {
  if (process.env.NODE_ENV === 'test') {
    return () => {};
  }

  const initialTimer = setTimeout(() => {
    runDailyFitnessJob().catch((err) => {
      console.error('[Fitness Scheduler] Initial run failed:', err);
    });
  }, 5000);
  if (typeof initialTimer.unref === 'function') {
    initialTimer.unref();
  }

  const intervalTimer = setInterval(() => {
    runDailyFitnessJob().catch((err) => {
      console.error('[Fitness Scheduler] Periodic run failed:', err);
    });
  }, intervalMs);
  if (typeof intervalTimer.unref === 'function') {
    intervalTimer.unref();
  }

  return () => {
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  };
}
