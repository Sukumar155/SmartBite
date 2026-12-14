import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, transaction } from '../../db/index.js';
import {
  fitnessProfileSchema,
  dailyActivitySchema,
  workoutHistorySchema,
  notificationPreferencesSchema,
  foodPreferenceSchema,
  mealIntakeSchema,
} from './fitnessValidators.js';
import {
  calculatePersonalizedStepGoal,
  generateFitnessInsight,
  ActivityDay,
  PERSISTENT_DISCLAIMER,
} from '../../services/fitnessRecommendationService.js';
import {
  getUserNotifications,
  markNotificationAsRead,
  createNotificationIfEligible,
} from '../../services/fitnessNotificationService.js';
import { generateAndPersistDailyBriefingForUser } from '../../services/fitnessSchedulerService.js';
import {
  evaluateFoodAllergenSafety,
  matchesDietaryPreference,
  normalizeJsonArray,
} from '../../utils/foodNutrition.js';
import { buildFriendlyActivityIdeas } from '../../utils/mealActivityHelper.js';

// =========================================================================
// 1. Fitness Profile
// =========================================================================
function normalizeChipArray(raw: unknown): string[] {
  let items: unknown[] = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = raw.split(',').map((s) => s.trim());
    }
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

export async function getFitnessProfile(req: Request, res: Response) {
  const userId = req.user!.id;
  const result = await query<any>(
    'SELECT * FROM fitness_profiles WHERE user_id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({
      success: false,
      message: 'Fitness profile not found. Please complete onboarding.',
      needsOnboarding: true,
      disclaimer: PERSISTENT_DISCLAIMER,
    });
  }

  const p = result.rows[0];
  res.json({
    success: true,
    profile: {
      id: p.id,
      userId: p.user_id,
      name: p.name,
      age: p.age,
      genderOptional: p.gender_optional,
      height: Number(p.height),
      weight: Number(p.weight),
      fitnessGoal: p.fitness_goal,
      activityLevelInput: p.activity_level_input,
      averageDailySteps: p.average_daily_steps,
      gymStatus: p.gym_status,
      workoutType: p.workout_type,
      workoutFrequency: p.workout_frequency,
      preferredWorkoutTime: p.preferred_workout_time,
      dietaryPreference: p.dietary_preference,
      sleepDuration: Number(p.sleep_duration),
      waterIntake: Number(p.water_intake),
      limitationsText: p.limitations_text,
      onboardingCompleted: p.onboarding_completed,
      fitnessFoodSuggestionsEnabled: p.fitness_food_suggestions_enabled,
      healthLimitations: normalizeChipArray(p.health_limitations),
      likedFoods: normalizeChipArray(p.liked_foods),
      dislikedFoods: normalizeChipArray(p.disliked_foods),
      allergies: normalizeChipArray(p.allergies),
      preferredActivities: normalizeChipArray(p.preferred_activities),
      activitySuggestionsEnabled: p.activity_suggestions_enabled ?? true,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    },
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function saveFitnessProfile(req: Request, res: Response) {
  const userId = req.user!.id;
  const parseResult = fitnessProfileSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid profile information',
      errors: parseResult.error.errors,
    });
  }

  const data = parseResult.data;
  const healthLimitations = normalizeChipArray(data.healthLimitations);
  const likedFoods = normalizeChipArray(data.likedFoods);
  const dislikedFoods = normalizeChipArray(data.dislikedFoods);
  const allergies = normalizeChipArray(data.allergies);
  const preferredActivities = normalizeChipArray(data.preferredActivities);
  const activitySuggestionsEnabled = data.activitySuggestionsEnabled !== false;

  const savedProfile = await transaction(async (client) => {
    // Check if exists
    const existing = await client.query('SELECT id FROM fitness_profiles WHERE user_id = $1', [userId]);

    let profileId: string;
    if (existing.rows.length > 0) {
      profileId = existing.rows[0].id;
      await client.query(
        `UPDATE fitness_profiles SET
          name = $1, age = $2, gender_optional = $3, height = $4, weight = $5,
          fitness_goal = $6, activity_level_input = $7, average_daily_steps = $8,
          gym_status = $9, workout_type = $10, workout_frequency = $11,
          preferred_workout_time = $12, dietary_preference = $13,
          sleep_duration = $14, water_intake = $15, limitations_text = $16,
          fitness_food_suggestions_enabled = $17,
          health_limitations = $18::jsonb, liked_foods = $19::jsonb,
          disliked_foods = $20::jsonb, allergies = $21::jsonb,
          preferred_activities = $22::jsonb, activity_suggestions_enabled = $23,
          updated_at = NOW()
        WHERE id = $24`,
        [
          data.name,
          data.age,
          data.genderOptional || null,
          data.height,
          data.weight,
          data.fitnessGoal,
          data.activityLevelInput,
          data.averageDailySteps,
          data.gymStatus,
          data.workoutType || null,
          data.workoutFrequency,
          data.preferredWorkoutTime || null,
          data.dietaryPreference || null,
          data.sleepDuration,
          data.waterIntake,
          data.limitationsText || null,
          data.fitnessFoodSuggestionsEnabled !== false,
          JSON.stringify(healthLimitations),
          JSON.stringify(likedFoods),
          JSON.stringify(dislikedFoods),
          JSON.stringify(allergies),
          JSON.stringify(preferredActivities),
          activitySuggestionsEnabled,
          profileId,
        ]
      );
    } else {
      profileId = `fit-prof-${uuidv4().slice(0, 8)}`;
      await client.query(
        `INSERT INTO fitness_profiles (
          id, user_id, name, age, gender_optional, height, weight,
          fitness_goal, activity_level_input, average_daily_steps,
          gym_status, workout_type, workout_frequency, preferred_workout_time,
          dietary_preference, sleep_duration, water_intake, limitations_text,
          onboarding_completed, fitness_food_suggestions_enabled,
          health_limitations, liked_foods, disliked_foods, allergies,
          preferred_activities, activity_suggestions_enabled,
          created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, true, $19,
          $20::jsonb, $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb, $25,
          NOW(), NOW()
        )`,
        [
          profileId,
          userId,
          data.name,
          data.age,
          data.genderOptional || null,
          data.height,
          data.weight,
          data.fitnessGoal,
          data.activityLevelInput,
          data.averageDailySteps,
          data.gymStatus,
          data.workoutType || null,
          data.workoutFrequency,
          data.preferredWorkoutTime || null,
          data.dietaryPreference || null,
          data.sleepDuration,
          data.waterIntake,
          data.limitationsText || null,
          data.fitnessFoodSuggestionsEnabled !== false,
          JSON.stringify(healthLimitations),
          JSON.stringify(likedFoods),
          JSON.stringify(dislikedFoods),
          JSON.stringify(allergies),
          JSON.stringify(preferredActivities),
          activitySuggestionsEnabled,
        ]
      );

      // Create default notification preferences
      await client.query(
        `INSERT INTO notification_preferences (
          id, user_id, inactivity_enabled, step_proximity_enabled,
          workout_reminder_enabled, hydration_enabled, recovery_enabled,
          quiet_hours_start, quiet_hours_end, daily_limit, updated_at
        ) VALUES ($1, $2, true, true, true, true, true, '22:00', '07:00', 3, NOW())
        ON CONFLICT (user_id) DO NOTHING`,
        [`notif-pref-${uuidv4().slice(0, 8)}`, userId]
      );
    }

    // Set initial baseline goal
    const goalId = `fit-goal-${uuidv4().slice(0, 8)}`;
    await client.query(
      `INSERT INTO fitness_goals (
        id, user_id, goal_type, target_metric, target_value, start_date, status, created_at, updated_at
      ) VALUES ($1, $2, $3, 'STEPS', $4, CURRENT_DATE, 'ACTIVE', NOW(), NOW())
      ON CONFLICT DO NOTHING`,
      [goalId, userId, data.fitnessGoal, data.averageDailySteps || 4000]
    );

    return {
      profileId,
      ...data,
      healthLimitations,
      likedFoods,
      dislikedFoods,
      allergies,
      preferredActivities,
      activitySuggestionsEnabled,
    };
  });

  res.status(200).json({
    success: true,
    message: 'Fitness profile successfully saved.',
    profile: savedProfile,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

// =========================================================================
// 2. Preferences
// =========================================================================
export async function getFitnessPreferences(req: Request, res: Response) {
  const userId = req.user!.id;
  const prefRes = await query<any>(
    'SELECT * FROM notification_preferences WHERE user_id = $1',
    [userId]
  );
  const profRes = await query<any>(
    'SELECT fitness_food_suggestions_enabled FROM fitness_profiles WHERE user_id = $1',
    [userId]
  );

  const p = prefRes.rows[0] || {};
  res.json({
    success: true,
    preferences: {
      inactivityEnabled: p.inactivity_enabled ?? true,
      stepProximityEnabled: p.step_proximity_enabled ?? true,
      workoutReminderEnabled: p.workout_reminder_enabled ?? true,
      hydrationEnabled: p.hydration_enabled ?? true,
      recoveryEnabled: p.recovery_enabled ?? true,
      quietHoursStart: p.quiet_hours_start || '22:00',
      quietHoursEnd: p.quiet_hours_end || '07:00',
      dailyLimit: p.daily_limit || 3,
      fitnessFoodSuggestionsEnabled: profRes.rows[0]?.fitness_food_suggestions_enabled ?? true,
    },
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function updateFitnessPreferences(req: Request, res: Response) {
  const userId = req.user!.id;
  const parseResult = notificationPreferencesSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ success: false, errors: parseResult.error.errors });
  }

  const d = parseResult.data;
  await transaction(async (client) => {
    const existing = await client.query('SELECT id FROM notification_preferences WHERE user_id = $1', [userId]);
    if (existing.rows.length > 0) {
      await client.query(
        `UPDATE notification_preferences SET
          inactivity_enabled = COALESCE($1, inactivity_enabled),
          step_proximity_enabled = COALESCE($2, step_proximity_enabled),
          workout_reminder_enabled = COALESCE($3, workout_reminder_enabled),
          hydration_enabled = COALESCE($4, hydration_enabled),
          recovery_enabled = COALESCE($5, recovery_enabled),
          quiet_hours_start = COALESCE($6, quiet_hours_start),
          quiet_hours_end = COALESCE($7, quiet_hours_end),
          daily_limit = COALESCE($8, daily_limit),
          updated_at = NOW()
        WHERE user_id = $9`,
        [
          d.inactivityEnabled,
          d.stepProximityEnabled,
          d.workoutReminderEnabled,
          d.hydrationEnabled,
          d.recoveryEnabled,
          d.quietHoursStart,
          d.quietHoursEnd,
          d.dailyLimit,
          userId,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO notification_preferences (
          id, user_id, inactivity_enabled, step_proximity_enabled,
          workout_reminder_enabled, hydration_enabled, recovery_enabled,
          quiet_hours_start, quiet_hours_end, daily_limit, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
        [
          `notif-pref-${uuidv4().slice(0, 8)}`,
          userId,
          d.inactivityEnabled ?? true,
          d.stepProximityEnabled ?? true,
          d.workoutReminderEnabled ?? true,
          d.hydrationEnabled ?? true,
          d.recoveryEnabled ?? true,
          d.quietHoursStart || '22:00',
          d.quietHoursEnd || '07:00',
          d.dailyLimit || 3,
        ]
      );
    }
  });

  res.json({
    success: true,
    message: 'Preferences updated successfully.',
  });
}

// =========================================================================
// 3. Daily Activity (Manual Entry & Correction)
// =========================================================================
export async function getDailyActivity(req: Request, res: Response) {
  const userId = req.user!.id;
  const dateStr = (req.query.date as string) || new Date().toISOString().split('T')[0];

  const result = await query<any>(
    'SELECT * FROM daily_activity WHERE user_id = $1 AND date = $2',
    [userId, dateStr]
  );

  if (result.rows.length === 0) {
    return res.json({
      success: true,
      date: dateStr,
      hasData: false,
      activity: null,
      disclaimer: PERSISTENT_DISCLAIMER,
    });
  }

  const r = result.rows[0];
  res.json({
    success: true,
    date: dateStr,
    hasData: true,
    activity: {
      id: r.id,
      userId: r.user_id,
      date: r.date,
      steps: r.steps,
      caloriesBurned: r.calories_burned !== null ? Number(r.calories_burned) : null,
      activeMinutes: r.active_minutes,
      distance: r.distance !== null ? Number(r.distance) : null,
      waterIntake: r.water_intake !== null ? Number(r.water_intake) : null,
      sleepHours: r.sleep_hours !== null ? Number(r.sleep_hours) : null,
      workoutMinutes: r.workout_minutes,
      source: r.source,
      sourceRecordId: r.source_record_id,
      isReliable: r.is_reliable,
      notes: r.notes,
      updatedAt: r.updated_at,
    },
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function recordDailyActivity(req: Request, res: Response) {
  const userId = req.user!.id;
  const parseResult = dailyActivitySchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({ success: false, errors: parseResult.error.errors });
  }

  const d = parseResult.data;

  const activity = await transaction(async (client) => {
    // Check if record exists for this user, date, and source
    const existing = await client.query(
      'SELECT id FROM daily_activity WHERE user_id = $1 AND date = $2 AND source = $3',
      [userId, d.date, d.source]
    );

    let id: string;
    if (existing.rows.length > 0) {
      id = existing.rows[0].id;
      await client.query(
        `UPDATE daily_activity SET
          steps = $1, calories_burned = $2, active_minutes = $3, distance = $4,
          water_intake = $5, sleep_hours = $6, workout_minutes = $7,
          is_reliable = $8, notes = $9, updated_at = NOW()
        WHERE id = $10`,
        [
          d.steps ?? null,
          d.caloriesBurned ?? null,
          d.activeMinutes ?? null,
          d.distance ?? null,
          d.waterIntake ?? null,
          d.sleepHours ?? null,
          d.workoutMinutes ?? null,
          d.isReliable ?? true,
          d.notes ?? null,
          id,
        ]
      );
    } else {
      id = `act-${uuidv4().slice(0, 8)}`;
      await client.query(
        `INSERT INTO daily_activity (
          id, user_id, date, steps, calories_burned, active_minutes,
          distance, water_intake, sleep_hours, workout_minutes, source,
          source_record_id, is_reliable, notes, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), NOW())`,
        [
          id,
          userId,
          d.date,
          d.steps ?? null,
          d.caloriesBurned ?? null,
          d.activeMinutes ?? null,
          d.distance ?? null,
          d.waterIntake ?? null,
          d.sleepHours ?? null,
          d.workoutMinutes ?? null,
          d.source,
          d.sourceRecordId ?? null,
          d.isReliable ?? true,
          d.notes ?? null,
        ]
      );
    }

    return { id, ...d };
  });

  // Check step proximity notification trigger
  if (d.steps && d.steps > 0) {
    const goalRes = await query<any>(
      "SELECT target_value FROM fitness_goals WHERE user_id = $1 AND target_metric = 'STEPS' AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1",
      [userId]
    );
    const target = goalRes.rows[0]?.target_value ? Number(goalRes.rows[0].target_value) : null;
    if (target && d.steps >= target * 0.8 && d.steps < target) {
      await createNotificationIfEligible({
        userId,
        type: 'STEP_PROXIMITY',
        title: 'Step Goal Proximity!',
        message: `You are at ${d.steps.toLocaleString()} steps — almost at your ${target.toLocaleString()} step goal! A short evening walk will get you there.`,
        linkUrl: '/fitness',
      });
    }
  }

  res.status(200).json({
    success: true,
    message: 'Activity recorded successfully.',
    activity,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getActivityRange(req: Request, res: Response) {
  const userId = req.user!.id;
  const from = req.query.from as string;
  const to = req.query.to as string;

  if (!from || !to) {
    return res.status(400).json({ success: false, message: 'from and to date parameters are required' });
  }

  const result = await query<any>(
    `SELECT * FROM daily_activity 
     WHERE user_id = $1 AND date >= $2 AND date <= $3 
     ORDER BY date ASC`,
    [userId, from, to]
  );

  const activities = result.rows.map((r) => ({
    id: r.id,
    date: r.date,
    steps: r.steps,
    caloriesBurned: r.calories_burned !== null ? Number(r.calories_burned) : null,
    activeMinutes: r.active_minutes,
    distance: r.distance !== null ? Number(r.distance) : null,
    waterIntake: r.water_intake !== null ? Number(r.water_intake) : null,
    sleepHours: r.sleep_hours !== null ? Number(r.sleep_hours) : null,
    workoutMinutes: r.workout_minutes,
    source: r.source,
    isReliable: r.is_reliable,
  }));

  res.json({
    success: true,
    count: activities.length,
    from,
    to,
    activities,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

// =========================================================================
// 4. Daily Recommendation Briefing
// =========================================================================
export async function getDailyRecommendationBriefing(req: Request, res: Response) {
  const userId = req.user!.id;
  const dateStr = (req.query.date as string) || new Date().toISOString().split('T')[0];

  const result = await generateAndPersistDailyBriefingForUser(userId, dateStr);
  if (!result) {
    return res.status(404).json({
      success: false,
      message: 'Fitness profile required to generate personalized recommendations.',
      needsOnboarding: true,
      disclaimer: PERSISTENT_DISCLAIMER,
    });
  }

  res.json({
    success: true,
    briefing: result.briefing,
  });
}

export async function completeRecommendation(req: Request, res: Response) {
  const userId = req.user!.id;
  const recommendationId = req.params.id;

  const result = await query(
    `UPDATE fitness_recommendations 
     SET completed = true, completed_at = NOW() 
     WHERE id = $1 AND user_id = $2`,
    [recommendationId, userId]
  );

  res.json({
    success: true,
    message: 'Recommendation marked as completed.',
    updated: result.rowCount ? result.rowCount > 0 : false,
  });
}

// =========================================================================
// 5. Goals & Step Target
// =========================================================================
export async function getFitnessGoals(req: Request, res: Response) {
  const userId = req.user!.id;
  const result = await query<any>(
    'SELECT * FROM fitness_goals WHERE user_id = $1 ORDER BY created_at DESC',
    [userId]
  );

  res.json({
    success: true,
    goals: result.rows,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getStepTargetDetail(req: Request, res: Response) {
  const userId = req.user!.id;
  const profileRes = await query<any>('SELECT * FROM fitness_profiles WHERE user_id = $1', [userId]);
  if (profileRes.rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Profile not found' });
  }

  const actRes = await query<any>(
    "SELECT * FROM daily_activity WHERE user_id = $1 AND date >= CURRENT_DATE - INTERVAL '14 days' ORDER BY date ASC",
    [userId]
  );
  const recentActivity: ActivityDay[] = actRes.rows.map((r) => ({
    date: r.date,
    steps: r.steps,
    caloriesBurned: r.calories_burned !== null ? Number(r.calories_burned) : null,
    activeMinutes: r.active_minutes,
    distance: r.distance !== null ? Number(r.distance) : null,
    waterIntake: r.water_intake !== null ? Number(r.water_intake) : null,
    sleepHours: r.sleep_hours !== null ? Number(r.sleep_hours) : null,
    workoutMinutes: r.workout_minutes,
    isReliable: r.is_reliable,
  }));

  const goalRes = await query<any>(
    "SELECT target_value FROM fitness_goals WHERE user_id = $1 AND target_metric = 'STEPS' AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1",
    [userId]
  );
  const currentTarget = goalRes.rows[0]?.target_value ? Number(goalRes.rows[0].target_value) : null;

  const stepResult = calculatePersonalizedStepGoal({
    profile: {
      name: profileRes.rows[0].name,
      age: profileRes.rows[0].age,
      height: Number(profileRes.rows[0].height),
      weight: Number(profileRes.rows[0].weight),
      fitnessGoal: profileRes.rows[0].fitness_goal,
      activityLevelInput: profileRes.rows[0].activity_level_input,
      averageDailySteps: profileRes.rows[0].average_daily_steps,
      gymStatus: profileRes.rows[0].gym_status,
      workoutFrequency: profileRes.rows[0].workout_frequency,
      sleepDuration: Number(profileRes.rows[0].sleep_duration),
      waterIntake: Number(profileRes.rows[0].water_intake),
    },
    recentActivity,
    currentTarget,
  });

  const historyRes = await query<any>(
    "SELECT * FROM fitness_target_history WHERE user_id = $1 AND metric = 'STEPS' ORDER BY created_at DESC LIMIT 10",
    [userId]
  );

  res.json({
    success: true,
    stepTarget: stepResult,
    targetHistory: historyRes.rows,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

// =========================================================================
// 6. Reports (Weekly, Monthly, Progress)
// =========================================================================
export async function getWeeklyReport(req: Request, res: Response) {
  const userId = req.user!.id;
  const weekDateStr = (req.query.week as string) || new Date().toISOString().split('T')[0];

  // Past 7 days up to weekDateStr
  const actRes = await query<any>(
    `SELECT * FROM daily_activity 
     WHERE user_id = $1 AND date <= $2 AND date >= ($2::date - INTERVAL '6 days')
     ORDER BY date ASC`,
    [userId, weekDateStr]
  );

  const days = actRes.rows;
  const recordedStepsDays = days.filter((d: any) => d.steps !== null && d.steps !== undefined);
  const totalSteps = recordedStepsDays.reduce((acc: number, d: any) => acc + (d.steps || 0), 0);
  const avgSteps = recordedStepsDays.length > 0 ? Math.round(totalSteps / recordedStepsDays.length) : null;

  const recordedSleepDays = days.filter((d: any) => d.sleep_hours !== null && d.sleep_hours !== undefined);
  const avgSleep =
    recordedSleepDays.length > 0
      ? Number(
          (
            recordedSleepDays.reduce((acc: number, d: any) => acc + Number(d.sleep_hours || 0), 0) /
            recordedSleepDays.length
          ).toFixed(1)
        )
      : null;

  const totalWorkouts = days.reduce((acc: number, d: any) => acc + ((d.workout_minutes || 0) > 0 ? 1 : 0), 0);
  const totalActiveMinutes = days.reduce((acc: number, d: any) => acc + (d.active_minutes || 0), 0);
  const totalWater = days.reduce((acc: number, d: any) => acc + (d.water_intake !== null ? Number(d.water_intake) : 0), 0);

  // Most active and least active day
  let mostActiveDay: { date: string; steps: number } | null = null;
  let leastActiveDay: { date: string; steps: number } | null = null;

  if (recordedStepsDays.length > 0) {
    const sorted = [...recordedStepsDays].sort((a: any, b: any) => (b.steps || 0) - (a.steps || 0));
    mostActiveDay = { date: sorted[0].date, steps: sorted[0].steps };
    leastActiveDay = { date: sorted[sorted.length - 1].date, steps: sorted[sorted.length - 1].steps };
  }

  // Step goal
  const goalRes = await query<any>(
    "SELECT target_value FROM fitness_goals WHERE user_id = $1 AND target_metric = 'STEPS' AND status = 'ACTIVE' LIMIT 1",
    [userId]
  );
  const target = goalRes.rows[0]?.target_value ? Number(goalRes.rows[0].target_value) : 6000;
  const daysMetTarget = recordedStepsDays.filter((d: any) => (d.steps || 0) >= target).length;
  const goalCompletionPercent = recordedStepsDays.length > 0 ? Math.round((daysMetTarget / recordedStepsDays.length) * 100) : 0;

  // Generated insight
  const insight = generateFitnessInsight({
    profile: {
      name: '',
      age: 30,
      height: 170,
      weight: 70,
      fitnessGoal: 'GENERAL_FITNESS',
      activityLevelInput: 'MODERATELY_ACTIVE',
      averageDailySteps: target,
      gymStatus: 'HOME_WORKOUT',
      workoutFrequency: 3,
      sleepDuration: 7.5,
      waterIntake: 2.5,
    },
    recentActivity: days.map((r: any) => ({
      date: r.date,
      steps: r.steps,
      caloriesBurned: r.calories_burned ? Number(r.calories_burned) : null,
      activeMinutes: r.active_minutes,
      distance: r.distance ? Number(r.distance) : null,
      waterIntake: r.water_intake ? Number(r.water_intake) : null,
      sleepHours: r.sleep_hours ? Number(r.sleep_hours) : null,
      workoutMinutes: r.workout_minutes,
      isReliable: r.is_reliable,
    })),
  });

  res.json({
    success: true,
    report: {
      weekEnding: weekDateStr,
      totalSteps,
      averageDailySteps: avgSteps,
      totalWorkouts,
      totalActiveMinutes,
      averageSleepHours: avgSleep,
      totalWaterLiters: Number(totalWater.toFixed(1)),
      goalCompletionPercent,
      daysLoggedCount: days.length,
      missingDaysCount: 7 - days.length,
      mostActiveDay,
      leastActiveDay,
      targetSteps: target,
      insight: insight.text,
      insightComparison: insight.comparison,
      dataStatus: insight.dataStatus,
      dailyBreakdown: days,
    },
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getMonthlyReport(req: Request, res: Response) {
  const userId = req.user!.id;
  const monthStr = (req.query.month as string) || new Date().toISOString().slice(0, 7); // YYYY-MM

  const actRes = await query<any>(
    `SELECT * FROM daily_activity 
     WHERE user_id = $1 AND TO_CHAR(date, 'YYYY-MM') = $2
     ORDER BY date ASC`,
    [userId, monthStr]
  );

  const rows = actRes.rows;
  const stepTrends = rows.map((r: any) => ({
    date: r.date,
    steps: r.steps, // may be null to indicate missing
    activeMinutes: r.active_minutes,
    hasData: r.steps !== null,
  }));

  const recordedSteps = rows.filter((r: any) => r.steps !== null);
  const totalSteps = recordedSteps.reduce((acc: number, r: any) => acc + (r.steps || 0), 0);
  const avgMonthlySteps = recordedSteps.length > 0 ? Math.round(totalSteps / recordedSteps.length) : null;
  const totalWorkouts = rows.filter((r: any) => (r.workout_minutes || 0) > 0).length;

  res.json({
    success: true,
    month: monthStr,
    totalSteps,
    averageDailySteps: avgMonthlySteps,
    totalWorkouts,
    daysRecorded: recordedSteps.length,
    stepTrends,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

// =========================================================================
// 7. Fitness Food Recommendations
// =========================================================================
export async function getFitnessFoodRecommendations(req: Request, res: Response) {
  const userId = req.user!.id;

  const profRes = await query<any>(
    `SELECT fitness_goal, dietary_preference, fitness_food_suggestions_enabled,
            allergies, liked_foods, disliked_foods
     FROM fitness_profiles
     WHERE user_id = $1`,
    [userId]
  );

  if (profRes.rows.length === 0 || profRes.rows[0].fitness_food_suggestions_enabled === false) {
    return res.json({
      success: true,
      enabled: false,
      message: 'Fitness-based food recommendations are disabled or profile is not set.',
      categories: [],
      items: [],
      disclaimer: PERSISTENT_DISCLAIMER,
    });
  }

  const profileRow = profRes.rows[0];
  const { fitness_goal, dietary_preference } = profileRow;
  const userAllergies = normalizeChipArray(profileRow.allergies);
  const dislikedFoods = normalizeChipArray(profileRow.disliked_foods);

  let recommendedCategories = ['Healthy Bites', 'Balanced Meals'];
  let preferredTags = ['balanced', 'light', 'hydration'];
  let rationale = 'Wholesome options selected to support balanced nutrition and daily vitality.';

  if (fitness_goal === 'MUSCLE_BUILDING' || fitness_goal === 'STRENGTH_IMPROVEMENT') {
    recommendedCategories = ['High Protein', 'Protein Bowls', 'Tandoori & Grill'];
    preferredTags = ['protein_rich', 'post_workout'];
    rationale = 'Dishes with hearty protein density to support post-workout muscle repair and strength recovery.';
  } else if (fitness_goal === 'WEIGHT_MANAGEMENT') {
    recommendedCategories = ['Salads & Healthy Bowls', 'Portion-Conscious Meals', 'Fresh Juices'];
    preferredTags = ['vegetable_rich', 'portion_conscious', 'light'];
    rationale = 'Nutrient-rich, fiber-packed selections to support light, balanced meal choices.';
  } else if (fitness_goal === 'ENDURANCE') {
    recommendedCategories = ['Whole Grain Options', 'Balanced Indian Thalis', 'Fresh Juices'];
    preferredTags = ['balanced', 'hydration', 'post_workout'];
    rationale = 'Complex carbohydrates and natural electrolytes to fuel endurance movement.';
  }

  // Query eligible food items matching approved, online, open, non-deleted restaurants & menu_tags
  const itemsRes = await query<any>(
    `SELECT fi.id, fi.name, fi.description, fi.price, fi.is_veg, fi.image_url,
            fi.ingredients, fi.allergens, fi.approx_calories,
            r.id as restaurant_id, r.name as restaurant_name, r.avg_rating,
            COALESCE(
              ARRAY_AGG(DISTINCT mt.name) FILTER (WHERE mt.name IS NOT NULL),
              '{}'::text[]
            ) as tags,
            COUNT(DISTINCT CASE WHEN mt.name = ANY($1) THEN mt.id END) as tag_match_score
     FROM food_items fi
     JOIN restaurants r ON fi.restaurant_id = r.id
     LEFT JOIN food_item_tags fit ON fit.food_item_id = fi.id
     LEFT JOIN menu_tags mt ON mt.id = fit.tag_id
     WHERE r.is_approved = true
       AND r.is_online = true
       AND r.is_open = true
       AND r.deleted_at IS NULL
       AND fi.is_available = true
       AND fi.deleted_at IS NULL
     GROUP BY fi.id, r.id
     ORDER BY tag_match_score DESC, r.avg_rating DESC
     LIMIT 40`,
    [preferredTags]
  );

  const safeFiltered = itemsRes.rows.filter((i: any) => {
    const ingredients = normalizeJsonArray(i.ingredients) || [];
    const safety = evaluateFoodAllergenSafety(userAllergies, i.allergens);
    if (safety.hasAllergyConflict) return false;
    // Never recommend 'unknown' allergen items as safe when the customer declared allergies
    if (userAllergies.length > 0 && safety.allergenStatus === 'unknown') return false;
    if (!matchesDietaryPreference(dietary_preference, Boolean(i.is_veg), ingredients, safety.itemAllergens, i.name)) {
      return false;
    }
    const textBlob = `${i.name} ${ingredients.join(' ')}`.toLowerCase();
    if (dislikedFoods.some((d) => textBlob.includes(d.toLowerCase()))) return false;
    return true;
  }).slice(0, 8);

  res.json({
    success: true,
    enabled: true,
    fitnessGoal: fitness_goal,
    dietaryPreference: dietary_preference,
    rationale,
    categories: recommendedCategories,
    recommendedTags: preferredTags,
    items: safeFiltered.map((i: any) => ({
      id: i.id,
      name: i.name,
      description: i.description,
      price: Number(i.price),
      isVeg: i.is_veg,
      imageUrl: i.image_url,
      restaurantId: i.restaurant_id,
      restaurantName: i.restaurant_name,
      rating: Number(i.avg_rating),
      tags: i.tags || [],
      ingredients: normalizeJsonArray(i.ingredients) || [],
      allergens: i.allergens === null || i.allergens === undefined ? null : normalizeJsonArray(i.allergens),
      allergenStatus: i.allergens === null || i.allergens === undefined ? 'unknown' : 'known',
      approxCalories: i.approx_calories !== null && i.approx_calories !== undefined ? Number(i.approx_calories) : null,
    })),
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getRestaurantFoodRecommendations(req: Request, res: Response) {
  const userId = req.user!.id;
  const { restaurantId } = req.params;

  const restRes = await query('SELECT id FROM restaurants WHERE id = $1 AND deleted_at IS NULL', [restaurantId]);
  if (restRes.rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Restaurant not found' });
  }

  const profRes = await query<any>(
    `SELECT fitness_goal, dietary_preference, fitness_food_suggestions_enabled,
            allergies, liked_foods, disliked_foods
     FROM fitness_profiles
     WHERE user_id = $1`,
    [userId]
  );

  const profileRow = profRes.rows[0] || null;
  const hasProfile = Boolean(profileRow);
  const suggestionsEnabled = profileRow ? profileRow.fitness_food_suggestions_enabled !== false : false;
  const userAllergies = profileRow ? normalizeChipArray(profileRow.allergies) : [];
  const likedFoods = profileRow ? normalizeChipArray(profileRow.liked_foods) : [];
  const dislikedFoods = profileRow ? normalizeChipArray(profileRow.disliked_foods) : [];
  const fitnessGoal = profileRow?.fitness_goal || 'GENERAL_FITNESS';
  const dietaryPreference = profileRow?.dietary_preference || null;

  let preferredTags = ['balanced', 'light', 'hydration'];
  if (fitnessGoal === 'MUSCLE_BUILDING' || fitnessGoal === 'STRENGTH_IMPROVEMENT') {
    preferredTags = ['protein_rich', 'post_workout'];
  } else if (fitnessGoal === 'WEIGHT_MANAGEMENT') {
    preferredTags = ['vegetable_rich', 'portion_conscious', 'light'];
  } else if (fitnessGoal === 'ENDURANCE') {
    preferredTags = ['balanced', 'hydration', 'post_workout'];
  }

  const foodRes = await query<any>(
    `SELECT fi.id, fi.restaurant_id, fi.category_id, fi.name, fi.description, fi.price,
            fi.is_veg, fi.is_available, fi.image_url, fi.preparation_time_minutes,
            fi.ingredients, fi.allergens, fi.approx_calories,
            COALESCE((
              SELECT json_agg(mt.name ORDER BY mt.name)
              FROM food_item_tags fit
              JOIN menu_tags mt ON mt.id = fit.tag_id
              WHERE fit.food_item_id = fi.id
            ), '[]'::json) as tags
     FROM food_items fi
     WHERE fi.restaurant_id = $1 AND fi.deleted_at IS NULL
     ORDER BY fi.is_available DESC, fi.created_at ASC`,
    [restaurantId]
  );

  const itemSafetyMap: Record<
    string,
    {
      allergenStatus: 'unknown' | 'known';
      allergens: string[] | null;
      matchedAllergens: string[];
      hasAllergyConflict: boolean;
      warningMessage: string | null;
    }
  > = {};

  const scoredCandidates: Array<{ item: any; score: number; reason: string }> = [];

  for (const row of foodRes.rows) {
    const ingredients = normalizeJsonArray(row.ingredients) || [];
    const tags = Array.isArray(row.tags) ? row.tags : [];
    const safety = evaluateFoodAllergenSafety(userAllergies, row.allergens);

    let warningMessage: string | null = null;
    if (safety.hasAllergyConflict) {
      warningMessage = `Contains declared allergen match (${safety.matchedAllergens.join(', ')}). Confirm with the restaurant before adding.`;
    } else if (safety.allergenStatus === 'unknown' && userAllergies.length > 0) {
      warningMessage = 'Allergen data for this dish is unknown — please confirm directly with the restaurant.';
    }

    itemSafetyMap[row.id] = {
      allergenStatus: safety.allergenStatus,
      allergens: safety.itemAllergens,
      matchedAllergens: safety.matchedAllergens,
      hasAllergyConflict: safety.hasAllergyConflict,
      warningMessage,
    };

    if (!row.is_available || !hasProfile || !suggestionsEnabled) continue;
    // Hard safety exclusions from Recommendations
    if (safety.hasAllergyConflict) continue;
    if (safety.allergenStatus === 'unknown' && userAllergies.length > 0) continue;
    if (!matchesDietaryPreference(dietaryPreference, Boolean(row.is_veg), ingredients, safety.itemAllergens, row.name)) {
      continue;
    }

    const searchText = `${row.name} ${row.description || ''} ${ingredients.join(' ')}`.toLowerCase();
    if (dislikedFoods.some((d) => searchText.includes(d.toLowerCase()))) continue;

    let score = 0;
    const reasons: string[] = [];

    const matchedTags = tags.filter((t: string) => preferredTags.includes(t));
    if (matchedTags.length > 0) {
      score += matchedTags.length * 3;
      reasons.push(`Fits ${fitnessGoal.toLowerCase().replace(/_/g, ' ')}`);
    }

    const likedMatches = likedFoods.filter((like) => {
      const tokens = like.toLowerCase().split(/[\s/&]+/).filter((w) => w.length >= 3);
      return tokens.some((tok) => searchText.includes(tok));
    });
    if (likedMatches.length > 0) {
      score += likedMatches.length * 4;
      reasons.push(`Matches liked ${likedMatches[0]}`);
    }

    if (row.approx_calories !== null && row.approx_calories <= 450 && fitnessGoal === 'WEIGHT_MANAGEMENT') {
      score += 2;
      reasons.push('Lighter portion');
    } else if (score === 0) {
      score += 1;
      reasons.push('Compatible with your dietary & allergy profile');
    }

    scoredCandidates.push({
      item: {
        ...row,
        price: Number(row.price),
        ingredients,
        allergens: safety.itemAllergens,
        allergen_status: safety.allergenStatus,
        approx_calories: row.approx_calories !== null && row.approx_calories !== undefined ? Number(row.approx_calories) : null,
        recommendationReason: reasons.join(' · '),
      },
      score,
      reason: reasons.join(' · '),
    });
  }

  scoredCandidates.sort((a, b) => b.score - a.score);
  const recommendedItems = scoredCandidates.slice(0, 4).map((c) => c.item);

  return res.json({
    success: true,
    hasProfile,
    suggestionsEnabled,
    userAllergies,
    recommendedItems,
    itemSafetyMap,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function toggleFitnessFoodPreference(req: Request, res: Response) {
  const userId = req.user!.id;
  const parse = foodPreferenceSchema.safeParse(req.body);
  if (!parse.success) {
    return res.status(400).json({ success: false, errors: parse.error.errors });
  }

  await query(
    'UPDATE fitness_profiles SET fitness_food_suggestions_enabled = $1, updated_at = NOW() WHERE user_id = $2',
    [parse.data.enabled, userId]
  );

  res.json({
    success: true,
    enabled: parse.data.enabled,
    message: parse.data.enabled
      ? 'Fitness food suggestions enabled.'
      : 'Fitness food suggestions disabled.',
  });
}

// =========================================================================
// 8. Data Sources Status
// =========================================================================
export async function getDataSources(req: Request, res: Response) {
  res.json({
    success: true,
    activeSource: {
      id: 'MANUAL',
      name: 'Manual Activity Entry',
      status: 'ACTIVE',
      description: 'Record daily steps, workouts, sleep, and water directly in SmartBite.',
    },
    plannedSources: [
      {
        id: 'GOOGLE_FIT',
        name: 'Google Fit',
        status: 'PLANNED',
        description: 'Automatic activity sync (coming in future releases).',
      },
      {
        id: 'HEALTH_CONNECT',
        name: 'Android Health Connect',
        status: 'PLANNED',
        description: 'Android platform activity synchronization (coming in future releases).',
      },
      {
        id: 'APPLE_HEALTH',
        name: 'Apple Health',
        status: 'PLANNED',
        description: 'iOS HealthKit step and workout sync (coming in future releases).',
      },
      {
        id: 'SMARTWATCH',
        name: 'Smartwatch & Wearables',
        status: 'PLANNED',
        description: 'Wearable device companion sync (coming in future releases).',
      },
    ],
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

// =========================================================================
// 9. Notifications
// =========================================================================
export async function getNotificationsHandler(req: Request, res: Response) {
  const userId = req.user!.id;
  const notifs = await getUserNotifications(userId);
  res.json({
    success: true,
    notifications: notifs,
  });
}

export async function markNotificationReadHandler(req: Request, res: Response) {
  const userId = req.user!.id;
  const notifId = req.params.id;
  const updated = await markNotificationAsRead(userId, notifId);
  res.json({
    success: true,
    updated,
  });
}

// =========================================================================
// 10. Post-Delivery Meal Intake & Friendly Activity Ideas
// =========================================================================
async function loadActivityIdeasForUser(userId: string) {
  const profRes = await query<any>(
    `SELECT age, weight, height, activity_suggestions_enabled,
            preferred_activities, health_limitations, limitations_text
     FROM fitness_profiles
     WHERE user_id = $1`,
    [userId]
  );

  if (profRes.rows.length === 0) {
    return buildFriendlyActivityIdeas(null);
  }
  const p = profRes.rows[0];
  return buildFriendlyActivityIdeas({
    age: Number(p.age),
    weight: Number(p.weight),
    height: Number(p.height),
    activitySuggestionsEnabled: p.activity_suggestions_enabled !== false,
    preferredActivities: normalizeChipArray(p.preferred_activities),
    healthLimitations: normalizeChipArray(p.health_limitations),
    limitationsText: p.limitations_text,
  });
}

export async function logMealIntakeHandler(req: Request, res: Response) {
  const userId = req.user!.id;
  const parse = mealIntakeSchema.safeParse(req.body);
  if (!parse.success) {
    return res.status(400).json({ success: false, message: 'Invalid meal intake input', errors: parse.error.errors });
  }

  const { orderId, items, notes } = parse.data;

  const orderRes = await query<any>(
    `SELECT id, customer_id, status FROM orders WHERE id = $1`,
    [orderId]
  );
  if (orderRes.rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }
  const order = orderRes.rows[0];
  if (order.customer_id !== userId) {
    return res.status(403).json({ success: false, message: 'Not authorized to log this order' });
  }
  if (order.status !== 'DELIVERED') {
    return res.status(400).json({ success: false, message: 'Meal intake can only be logged after delivery' });
  }

  const orderItemsRes = await query<any>(
    `SELECT oi.food_item_id, oi.item_name_snapshot, oi.quantity, fi.approx_calories
     FROM order_items oi
     LEFT JOIN food_items fi ON fi.id = oi.food_item_id
     WHERE oi.order_id = $1`,
    [orderId]
  );

  const fractionByFoodId = new Map<string, number>();
  for (const it of items) {
    fractionByFoodId.set(it.foodItemId, it.portionFraction);
  }

  const loggedItems = orderItemsRes.rows.map((row: any) => {
    const portionFraction = fractionByFoodId.has(row.food_item_id)
      ? fractionByFoodId.get(row.food_item_id)!
      : 1;
    const baseCalories = row.approx_calories !== null && row.approx_calories !== undefined
      ? Number(row.approx_calories)
      : 380;
    const estimatedCalories = Math.round(baseCalories * Number(row.quantity || 1) * portionFraction);

    return {
      foodItemId: row.food_item_id,
      name: row.item_name_snapshot,
      orderedQuantity: Number(row.quantity || 1),
      portionFraction,
      baseCaloriesPerServing: baseCalories,
      estimatedCalories,
    };
  });

  const totalEstimatedCalories = loggedItems.reduce((sum: number, x: any) => sum + x.estimatedCalories, 0);
  const logId = `meal-${uuidv4().slice(0, 8)}`;

  const savedRes = await query<any>(
    `INSERT INTO meal_intake_logs (
       id, user_id, order_id, logged_date, items_json, total_estimated_calories, notes, created_at, updated_at
     ) VALUES ($1, $2, $3, CURRENT_DATE, $4::jsonb, $5, $6, NOW(), NOW())
     ON CONFLICT (user_id, order_id) DO UPDATE SET
       items_json = EXCLUDED.items_json,
       total_estimated_calories = EXCLUDED.total_estimated_calories,
       notes = EXCLUDED.notes,
       updated_at = NOW()
     RETURNING id, order_id, logged_date, items_json, total_estimated_calories, notes, created_at, updated_at`,
    [logId, userId, orderId, JSON.stringify(loggedItems), totalEstimatedCalories, notes || null]
  );

  const activityGuidance = await loadActivityIdeasForUser(userId);

  return res.status(200).json({
    success: true,
    mealLog: {
      id: savedRes.rows[0].id,
      orderId: savedRes.rows[0].order_id,
      loggedDate: savedRes.rows[0].logged_date,
      items: savedRes.rows[0].items_json,
      totalEstimatedCalories: Number(savedRes.rows[0].total_estimated_calories),
      notes: savedRes.rows[0].notes,
    },
    activityIdeasHidden: activityGuidance.hidden,
    activityBannerText: activityGuidance.bannerText,
    activityIdeas: activityGuidance.ideas,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getMealIntakeForOrderHandler(req: Request, res: Response) {
  const userId = req.user!.id;
  const { orderId } = req.params;

  const orderRes = await query<any>('SELECT id, customer_id, status FROM orders WHERE id = $1', [orderId]);
  if (orderRes.rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }
  if (orderRes.rows[0].customer_id !== userId) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  const logRes = await query<any>(
    `SELECT id, order_id, logged_date, items_json, total_estimated_calories, notes, updated_at
     FROM meal_intake_logs
     WHERE user_id = $1 AND order_id = $2`,
    [userId, orderId]
  );

  const activityGuidance = await loadActivityIdeasForUser(userId);

  return res.json({
    success: true,
    mealLog: logRes.rows[0]
      ? {
          id: logRes.rows[0].id,
          orderId: logRes.rows[0].order_id,
          loggedDate: logRes.rows[0].logged_date,
          items: logRes.rows[0].items_json,
          totalEstimatedCalories: Number(logRes.rows[0].total_estimated_calories),
          notes: logRes.rows[0].notes,
        }
      : null,
    activityIdeasHidden: activityGuidance.hidden,
    activityBannerText: activityGuidance.bannerText,
    activityIdeas: activityGuidance.ideas,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}

export async function getMealIntakeLogsHandler(req: Request, res: Response) {
  const userId = req.user!.id;

  const logsRes = await query<any>(
    `SELECT ml.id, ml.order_id, ml.logged_date, ml.items_json, ml.total_estimated_calories, ml.notes,
            o.order_number, r.name AS restaurant_name
     FROM meal_intake_logs ml
     LEFT JOIN orders o ON o.id = ml.order_id
     LEFT JOIN restaurants r ON r.id = o.restaurant_id
     WHERE ml.user_id = $1
     ORDER BY ml.logged_date DESC, ml.updated_at DESC
     LIMIT 10`,
    [userId]
  );

  const pendingDeliveredRes = await query<any>(
    `SELECT o.id, o.order_number, r.name AS restaurant_name, o.updated_at
     FROM orders o
     LEFT JOIN restaurants r ON r.id = o.restaurant_id
     LEFT JOIN meal_intake_logs ml ON ml.order_id = o.id AND ml.user_id = o.customer_id
     WHERE o.customer_id = $1 AND o.status = 'DELIVERED' AND ml.id IS NULL
     ORDER BY o.updated_at DESC
     LIMIT 3`,
    [userId]
  );

  const activityGuidance = await loadActivityIdeasForUser(userId);

  return res.json({
    success: true,
    logs: logsRes.rows.map((r: any) => ({
      id: r.id,
      orderId: r.order_id,
      orderNumber: r.order_number,
      restaurantName: r.restaurant_name,
      loggedDate: r.logged_date,
      items: r.items_json,
      totalEstimatedCalories: Number(r.total_estimated_calories),
      notes: r.notes,
    })),
    pendingDeliveredOrders: pendingDeliveredRes.rows,
    activityIdeasHidden: activityGuidance.hidden,
    activityBannerText: activityGuidance.bannerText,
    activityIdeas: activityGuidance.ideas,
    disclaimer: PERSISTENT_DISCLAIMER,
  });
}
