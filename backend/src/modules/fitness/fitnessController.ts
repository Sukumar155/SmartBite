import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, transaction } from '../../db/index.js';
import {
  fitnessProfileSchema,
  dailyActivitySchema,
  workoutHistorySchema,
  notificationPreferencesSchema,
  foodPreferenceSchema,
} from './fitnessValidators.js';
import {
  getDailyRecommendation,
  calculateActivityLevel,
  calculatePersonalizedStepGoal,
  getWorkoutSuggestion,
  getRecoverySuggestion,
  getHydrationReminder,
  generateFitnessInsight,
  ActivityDay,
  WorkoutRecord,
  FitnessProfileData,
  PERSISTENT_DISCLAIMER,
  RULE_VERSION,
} from '../../services/fitnessRecommendationService.js';
import {
  getUserNotifications,
  markNotificationAsRead,
  createNotificationIfEligible,
} from '../../services/fitnessNotificationService.js';

// =========================================================================
// 1. Fitness Profile
// =========================================================================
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
          fitness_food_suggestions_enabled = $17, updated_at = NOW()
        WHERE id = $18`,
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
          onboarding_completed, fitness_food_suggestions_enabled, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, true, $19, NOW(), NOW()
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

    return { profileId, ...data };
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

  // 1. Fetch Profile
  const profileRes = await query<any>('SELECT * FROM fitness_profiles WHERE user_id = $1', [userId]);
  if (profileRes.rows.length === 0) {
    return res.status(404).json({
      success: false,
      message: 'Fitness profile required to generate personalized recommendations.',
      needsOnboarding: true,
      disclaimer: PERSISTENT_DISCLAIMER,
    });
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

  // 2. Fetch Recent Activities (14 days)
  const actRes = await query<any>(
    `SELECT * FROM daily_activity 
     WHERE user_id = $1 AND date <= $2 AND date >= ($2::date - INTERVAL '14 days')
     ORDER BY date ASC`,
    [userId, dateStr]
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

  // 3. Fetch Recent Workouts (7 days)
  const workRes = await query<any>(
    `SELECT * FROM workout_history
     WHERE user_id = $1 AND date <= $2 AND date >= ($2::date - INTERVAL '7 days')
     ORDER BY date DESC`,
    [userId, dateStr]
  );
  const recentWorkouts: WorkoutRecord[] = workRes.rows.map((r) => ({
    date: r.date,
    workoutType: r.workout_type,
    durationMinutes: r.duration_minutes,
    intensityBand: r.intensity_band,
    completed: r.completed,
  }));

  // 4. Current & previous day activities
  const currentDayActivity = recentActivity.find((a) => a.date === dateStr) || null;
  const prevDate = new Date(dateStr);
  prevDate.setDate(prevDate.getDate() - 1);
  const prevDateStr = prevDate.toISOString().split('T')[0];
  const previousDayActivity = recentActivity.find((a) => a.date === prevDateStr) || null;

  // 5. Current target
  const goalRes = await query<any>(
    "SELECT target_value FROM fitness_goals WHERE user_id = $1 AND target_metric = 'STEPS' AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1",
    [userId]
  );
  const currentTarget = goalRes.rows[0]?.target_value ? Number(goalRes.rows[0].target_value) : null;

  // 6. Generate Snapshot ID
  const snapshotId = `snap-${uuidv4().slice(0, 8)}`;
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

  // 7. Execute recommendation service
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

  // 8. Persist target if changed
  if (briefing.stepGoal.adjustment !== 0 && currentTarget !== null) {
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

  // 9. Persist sections in recommendations table
  for (const sec of briefing.sections) {
    await query(
      `INSERT INTO fitness_recommendations (
        id, user_id, date, recommendation_type, title, description, target, priority,
        completed, rationale, safety_level, input_snapshot_id, rule_version, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
      ON CONFLICT (id) DO NOTHING`,
      [
        sec.id,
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
  }

  res.json({
    success: true,
    briefing,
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
    'SELECT fitness_goal, dietary_preference, fitness_food_suggestions_enabled FROM fitness_profiles WHERE user_id = $1',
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

  const { fitness_goal, dietary_preference } = profRes.rows[0];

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
     LIMIT 8`,
    [preferredTags]
  );

  res.json({
    success: true,
    enabled: true,
    fitnessGoal: fitness_goal,
    dietaryPreference: dietary_preference,
    rationale,
    categories: recommendedCategories,
    recommendedTags: preferredTags,
    items: itemsRes.rows.map((i: any) => ({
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
    })),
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
