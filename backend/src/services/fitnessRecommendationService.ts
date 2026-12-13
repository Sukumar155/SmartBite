/**
 * Smart Fitness Monitor — Modular Recommendation Service
 * Implements strict rule-based recommendation contract, safety enforcement,
 * adaptive step targets, and recovery overrides.
 */

export const RULE_VERSION = '1.0.0';

export const PERSISTENT_DISCLAIMER =
  'Smart Fitness Monitor provides general wellness guidance only. It is not medical advice, does not diagnose or treat disease, and is not a substitute for advice from a qualified health professional.';

export interface ActivityDay {
  date: string;
  steps: number | null;
  caloriesBurned: number | null;
  activeMinutes: number | null;
  distance: number | null;
  waterIntake: number | null;
  sleepHours: number | null;
  workoutMinutes: number | null;
  isReliable?: boolean;
}

export interface WorkoutRecord {
  date: string;
  workoutType: string;
  durationMinutes: number;
  intensityBand: 'LIGHT' | 'MODERATE' | 'HIGH' | 'EXTREME';
  completed?: boolean;
}

export interface FitnessProfileData {
  name: string;
  age: number;
  genderOptional?: string | null;
  height: number;
  weight: number;
  fitnessGoal: string;
  activityLevelInput: string;
  averageDailySteps: number;
  gymStatus: string;
  workoutType?: string | null;
  workoutFrequency: number;
  preferredWorkoutTime?: string | null;
  dietaryPreference?: string | null;
  sleepDuration: number;
  waterIntake: number;
  limitationsText?: string | null;
  fitnessFoodSuggestionsEnabled?: boolean;
}

export interface RecommendationInput {
  date: string;
  profile: FitnessProfileData;
  recentActivity: ActivityDay[]; // past 7 to 14 days
  recentWorkouts: WorkoutRecord[]; // past 7 days
  currentDayActivity?: ActivityDay | null;
  previousDayActivity?: ActivityDay | null;
  currentTarget?: number | null;
  inputSnapshotId?: string;
}

export interface ActivityLevelResult {
  level: 'sedentary' | 'lightly_active' | 'moderately_active' | 'highly_active' | 'insufficient_data';
  confidence: 'high' | 'moderate' | 'low';
  rationale: string;
  dataStatus: 'confident' | 'provisional' | 'insufficient_data';
  ruleVersion: string;
}

export interface StepGoalResult {
  targetSteps: number;
  baselineSteps: number;
  adjustment: number;
  rationale: string;
  provisional: boolean;
  ruleVersion: string;
}

export interface WorkoutSuggestionResult {
  recommendationType: 'STRENGTH' | 'CARDIO' | 'MOBILITY' | 'STRETCHING' | 'RECOVERY' | 'WALKING';
  title: string;
  description: string;
  intensityBand: 'LIGHT' | 'MODERATE' | 'HIGH';
  target: string;
  duration: number; // in minutes
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  safetyLevel: 'SAFE';
}

export interface RecoverySuggestionResult {
  recommendationType: 'REST' | 'ACTIVE_RECOVERY' | 'LIGHT_MOBILITY' | 'GENTLE_WALK';
  title: string;
  description: string;
  target: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  safetyLevel: 'SAFE';
  isOverrideTriggered: boolean;
}

export interface HydrationReminderResult {
  title: string;
  description: string;
  target: string; // e.g. "2.5 L"
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  safetyLevel: 'SAFE';
}

export interface FitnessInsightResult {
  text: string;
  comparison: string;
  metricsUsed: string[];
  dataStatus: 'confident' | 'provisional' | 'insufficient_data';
}

export interface RecommendationSection {
  id: string;
  type: 'WALKING' | 'WORKOUT' | 'RECOVERY' | 'HYDRATION' | 'SLEEP' | 'HABIT';
  title: string;
  description: string;
  target?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  rationale: string;
  completed: boolean;
  safetyLevel: 'SAFE';
}

export interface DailyRecommendationResult {
  date: string;
  greeting: string;
  todayGoal: string;
  activityLevel: ActivityLevelResult;
  stepGoal: StepGoalResult;
  sections: RecommendationSection[];
  foodContext?: {
    recommendedCategories: string[];
    rationale: string;
    suggestionsEnabled: boolean;
  };
  disclaimer: string;
  generatedAt: string;
  inputSnapshotId?: string;
  ruleVersion: string;
}

// -------------------------------------------------------------------------
// Helper: Filter reliable activity records
// -------------------------------------------------------------------------
function getReliableDays(activities: ActivityDay[]): ActivityDay[] {
  return activities.filter(a => a.isReliable !== false && a.steps !== null && a.steps !== undefined);
}

function calculateMedian(numbers: number[]): number {
  if (numbers.length === 0) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// -------------------------------------------------------------------------
// 1. calculateActivityLevel
// -------------------------------------------------------------------------
export function calculateActivityLevel(input: {
  profile: FitnessProfileData;
  recentActivity: ActivityDay[];
}): ActivityLevelResult {
  const reliableDays = getReliableDays(input.recentActivity);

  // Minimum 3 reliable days required in a 7-day window to avoid jumping to conclusions
  if (reliableDays.length < 3) {
    return {
      level: 'insufficient_data',
      confidence: 'low',
      rationale: 'Fewer than 3 reliable days recorded recently. Please log your activity for at least 3 days for an accurate activity classification.',
      dataStatus: 'insufficient_data',
      ruleVersion: RULE_VERSION,
    };
  }

  const stepValues = reliableDays.map(d => d.steps as number);
  const activeMinValues = reliableDays.map(d => d.activeMinutes || 0);

  const avgSteps = Math.round(stepValues.reduce((acc, v) => acc + v, 0) / stepValues.length);
  const avgActiveMins = Math.round(activeMinValues.reduce((acc, v) => acc + v, 0) / activeMinValues.length);

  // Classification thresholds
  if (avgSteps >= 10000 || (avgActiveMins >= 60 && input.profile.workoutFrequency >= 4)) {
    return {
      level: 'highly_active',
      confidence: reliableDays.length >= 5 ? 'high' : 'moderate',
      rationale: `Consistent high activity observed with an average of ${avgSteps.toLocaleString()} steps and ${avgActiveMins} active minutes daily.`,
      dataStatus: reliableDays.length >= 5 ? 'confident' : 'provisional',
      ruleVersion: RULE_VERSION,
    };
  }

  if (avgSteps >= 7000 || avgActiveMins >= 35) {
    return {
      level: 'moderately_active',
      confidence: reliableDays.length >= 5 ? 'high' : 'moderate',
      rationale: `Regular movement with an average of ${avgSteps.toLocaleString()} steps and ${avgActiveMins} active minutes daily.`,
      dataStatus: reliableDays.length >= 5 ? 'confident' : 'provisional',
      ruleVersion: RULE_VERSION,
    };
  }

  if (avgSteps >= 4500 || avgActiveMins >= 15) {
    return {
      level: 'lightly_active',
      confidence: reliableDays.length >= 5 ? 'high' : 'moderate',
      rationale: `Light everyday movement with an average of ${avgSteps.toLocaleString()} steps daily.`,
      dataStatus: reliableDays.length >= 5 ? 'confident' : 'provisional',
      ruleVersion: RULE_VERSION,
    };
  }

  return {
    level: 'sedentary',
    confidence: reliableDays.length >= 5 ? 'high' : 'moderate',
    rationale: `Lower movement volume observed (${avgSteps.toLocaleString()} avg steps daily). A gentle progressive walking routine is recommended.`,
    dataStatus: reliableDays.length >= 5 ? 'confident' : 'provisional',
    ruleVersion: RULE_VERSION,
  };
}

// -------------------------------------------------------------------------
// 2. calculatePersonalizedStepGoal
// -------------------------------------------------------------------------
function hasConsecutiveHeavyWorkouts(workouts: WorkoutRecord[]): boolean {
  const heavyDates = Array.from(
    new Set(
      workouts
        .filter((w) => w.intensityBand === 'HIGH' || w.intensityBand === 'EXTREME' || w.durationMinutes >= 60)
        .map((w) => w.date)
    )
  ).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));

  for (let i = 0; i < heavyDates.length - 1; i++) {
    const curr = new Date(`${heavyDates[i]}T00:00:00Z`).getTime();
    const prev = new Date(`${heavyDates[i + 1]}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86400000);
    if (diffDays <= 1) {
      return true;
    }
  }
  return false;
}

export function calculatePersonalizedStepGoal(input: {
  profile: FitnessProfileData;
  recentActivity: ActivityDay[];
  currentTarget?: number | null;
  recentWorkouts?: WorkoutRecord[];
}): StepGoalResult {
  const reliableDays = getReliableDays(input.recentActivity);
  const isProvisional = reliableDays.length < 5;

  // Baseline determination
  let baselineSteps: number;
  if (isProvisional) {
    baselineSteps = input.profile.averageDailySteps || 4000;
  } else {
    baselineSteps = calculateMedian(reliableDays.map(d => d.steps as number));
  }

  // Safety limits: Never force 10,000 steps
  const current = input.currentTarget || baselineSteps;

  // Check consecutive heavy workout override
  if (hasConsecutiveHeavyWorkouts(input.recentWorkouts || [])) {
    // Suppress increase; maintain or reduce target
    const targetSteps = Math.min(current, Math.max(baselineSteps, 3000));
    return {
      targetSteps,
      baselineSteps,
      adjustment: targetSteps - current,
      rationale: 'Target maintained at a moderate level to prioritize recovery following consecutive intense workout sessions.',
      provisional: isProvisional,
      ruleVersion: RULE_VERSION,
    };
  }

  // If provisional baseline, set gentle realistic target
  if (isProvisional) {
    let target = baselineSteps;
    if (input.profile.fitnessGoal === 'DAILY_ACTIVITY_IMPROVEMENT' || input.profile.fitnessGoal === 'GENERAL_FITNESS') {
      target = Math.min(baselineSteps + 400, Math.round(baselineSteps * 1.08));
    }
    return {
      targetSteps: Math.max(target, 3000),
      baselineSteps,
      adjustment: target - baselineSteps,
      rationale: `Provisional baseline based on your initial profile (${baselineSteps.toLocaleString()} steps). Aiming for gradual progress without forcing arbitrary targets.`,
      provisional: true,
      ruleVersion: RULE_VERSION,
    };
  }

  // Rule 3: Adaptive adjustment over last 7 reliable days
  const last7Days = reliableDays.slice(-7);
  if (last7Days.length < 4) {
    // Missing more than half the review window -> maintain current target
    return {
      targetSteps: current,
      baselineSteps,
      adjustment: 0,
      rationale: 'Maintaining your existing daily target while additional activity data is logged.',
      provisional: false,
      ruleVersion: RULE_VERSION,
    };
  }

  const daysMeeting80Percent = last7Days.filter(d => (d.steps as number) >= current * 0.8).length;
  const daysBelow50Percent = last7Days.filter(d => (d.steps as number) < current * 0.5).length;

  // Consistent success: >=80% on >=5 of 7 days
  if (daysMeeting80Percent >= 5) {
    const cappedIncrease = Math.min(Math.round(current * 0.08), 500); // max 8% or 500 steps
    const newTarget = current + cappedIncrease;
    return {
      targetSteps: newTarget,
      baselineSteps,
      adjustment: cappedIncrease,
      rationale: `Great consistency! You achieved at least 80% of your target on ${daysMeeting80Percent} of the last 7 recorded days. Gradually increasing by ${cappedIncrease} steps.`,
      provisional: false,
      ruleVersion: RULE_VERSION,
    };
  }

  // Sustained drop: <50% on >=4 of 7 days
  if (daysBelow50Percent >= 4) {
    const loweredTarget = Math.max(Math.round(baselineSteps * 0.9), 3000);
    const adjustment = loweredTarget - current;
    return {
      targetSteps: loweredTarget,
      baselineSteps,
      adjustment,
      rationale: `Lowering target toward your recent baseline (${loweredTarget.toLocaleString()} steps) to keep goals realistic and supportive.`,
      provisional: false,
      ruleVersion: RULE_VERSION,
    };
  }

  // Stable performance: 50% to 79%
  return {
    targetSteps: current,
    baselineSteps,
    adjustment: 0,
    rationale: `You are maintaining steady effort near your target. Keeping today's target steady at ${current.toLocaleString()} steps.`,
    provisional: false,
    ruleVersion: RULE_VERSION,
  };
}

// -------------------------------------------------------------------------
// 3. getRecoverySuggestion (Recovery Override Check)
// -------------------------------------------------------------------------
export function getRecoverySuggestion(input: {
  recentWorkouts: WorkoutRecord[];
  previousDayActivity?: ActivityDay | null;
}): RecoverySuggestionResult {
  const workouts = input.recentWorkouts || [];

  // Check consecutive intense days
  const heavyWorkouts = workouts.filter(
    w => w.intensityBand === 'HIGH' || w.intensityBand === 'EXTREME' || w.durationMinutes >= 60
  );

  const prevDayIntense =
    heavyWorkouts.length > 0 &&
    workouts[0]?.date === input.previousDayActivity?.date &&
    (workouts[0]?.intensityBand === 'HIGH' ||
      workouts[0]?.intensityBand === 'EXTREME' ||
      workouts[0]?.durationMinutes >= 60);

  const consecutiveHeavy = hasConsecutiveHeavyWorkouts(workouts);

  if (consecutiveHeavy || prevDayIntense) {
    return {
      recommendationType: 'LIGHT_MOBILITY',
      title: 'Active Recovery & Joint Mobility',
      description:
        'Your body has logged intense physical load over recent days. Prioritize low-impact walking, gentle dynamic stretching, and joint decompression today rather than heavy lifting or intense cardio.',
      target: '20 mins gentle movement',
      priority: 'HIGH',
      safetyLevel: 'SAFE',
      isOverrideTriggered: true,
    };
  }

  return {
    recommendationType: 'GENTLE_WALK',
    title: 'Rest & Decompression',
    description: 'Ensure adequate recovery between workouts with 15–20 minutes of relaxed walking and hydration.',
    target: '15 mins relaxed walk',
    priority: 'LOW',
    safetyLevel: 'SAFE',
    isOverrideTriggered: false,
  };
}

// -------------------------------------------------------------------------
// 4. getWorkoutSuggestion
// -------------------------------------------------------------------------
export function getWorkoutSuggestion(input: {
  profile: FitnessProfileData;
  recentWorkouts: WorkoutRecord[];
  activityLevel: ActivityLevelResult;
  recoveryResult: RecoverySuggestionResult;
}): WorkoutSuggestionResult {
  // If recovery override is triggered, enforce safe recovery activity
  if (input.recoveryResult.isOverrideTriggered) {
    return {
      recommendationType: 'MOBILITY',
      title: 'Restorative Mobility & Foam Rolling',
      description: 'Focus on full-body mobility, hamstrings/hip flexor stretches, and deep diaphragmatic breathing to assist muscular recovery.',
      intensityBand: 'LIGHT',
      target: '20 mins light mobility',
      duration: 20,
      priority: 'HIGH',
      safetyLevel: 'SAFE',
    };
  }

  const isGymUser = input.profile.gymStatus === 'GYM_GOER' || input.profile.gymStatus === 'HOME_WORKOUT';
  const goal = input.profile.fitnessGoal;

  if (isGymUser) {
    if (goal === 'MUSCLE_BUILDING' || goal === 'STRENGTH_IMPROVEMENT') {
      return {
        recommendationType: 'STRENGTH',
        title: 'Structured Strength & Hypertrophy Session',
        description:
          'Warm up for 8–10 minutes, followed by compound resistance exercises with controlled eccentric tempo. Keep 2–3 repetitions in reserve per set.',
        intensityBand: 'MODERATE',
        target: '45–50 mins structured strength',
        duration: 45,
        priority: 'MEDIUM',
        safetyLevel: 'SAFE',
      };
    }

    if (goal === 'ENDURANCE') {
      return {
        recommendationType: 'CARDIO',
        title: 'Aerobic Base Conditioning',
        description: 'Zone 2 steady-state cardiovascular training (conversational pace) to build aerobic capacity safely.',
        intensityBand: 'MODERATE',
        target: '35 mins steady cardio',
        duration: 35,
        priority: 'MEDIUM',
        safetyLevel: 'SAFE',
      };
    }
  }

  // Less-active or general wellness
  if (input.activityLevel.level === 'sedentary' || input.profile.fitnessGoal === 'DAILY_ACTIVITY_IMPROVEMENT') {
    return {
      recommendationType: 'WALKING',
      title: 'Brisk Low-Impact Walking',
      description: 'Break your day into two 15-minute brisk walking blocks. Low impact, joint-friendly, and elevates your daily movement baseline.',
      intensityBand: 'LIGHT',
      target: '30 mins total walking',
      duration: 30,
      priority: 'MEDIUM',
      safetyLevel: 'SAFE',
    };
  }

  // General fitness default
  return {
    recommendationType: 'CARDIO',
    title: 'Balanced Cardio & Core Circuit',
    description: 'Combine bodyweight movements (squats, planks, lunges) with brisk walking or cycling at a moderate, sustainable effort.',
    intensityBand: 'MODERATE',
    target: '30 mins circuit',
    duration: 30,
    priority: 'MEDIUM',
    safetyLevel: 'SAFE',
  };
}

// -------------------------------------------------------------------------
// 5. getHydrationReminder
// -------------------------------------------------------------------------
export function getHydrationReminder(input: {
  profile: FitnessProfileData;
  recentActivity: ActivityDay[];
}): HydrationReminderResult {
  const baseTarget = input.profile.waterIntake || 2.5;
  const isGym = input.profile.gymStatus === 'GYM_GOER';
  const targetLiters = isGym ? (baseTarget + 0.5).toFixed(1) : baseTarget.toFixed(1);

  return {
    title: 'Daily Hydration Awareness',
    description: `Keep water readily accessible across your day. Aim for approximately ${targetLiters} L distributed regularly before, during, and after daily movement.`,
    target: `${targetLiters} L`,
    priority: 'MEDIUM',
    safetyLevel: 'SAFE',
  };
}

// -------------------------------------------------------------------------
// 6. generateFitnessInsight
// -------------------------------------------------------------------------
export function generateFitnessInsight(input: {
  profile: FitnessProfileData;
  recentActivity: ActivityDay[];
  recentWorkouts?: WorkoutRecord[];
}): FitnessInsightResult {
  const reliable = getReliableDays(input.recentActivity);

  if (reliable.length < 3) {
    return {
      text: 'Start logging your daily steps and workouts to unlock personalized weekly activity insights and goal tracking.',
      comparison: 'Awaiting baseline activity records',
      metricsUsed: ['steps', 'activeMinutes'],
      dataStatus: 'insufficient_data',
    };
  }

  const stepValues = reliable.map(d => d.steps as number);
  const avg = Math.round(stepValues.reduce((a, b) => a + b, 0) / stepValues.length);
  const max = Math.max(...stepValues);
  const min = Math.min(...stepValues);

  return {
    text: `Over your last ${reliable.length} recorded days, your daily movement averaged ${avg.toLocaleString()} steps, ranging between ${min.toLocaleString()} and ${max.toLocaleString()} steps.`,
    comparison: `Peak movement reached ${max.toLocaleString()} steps.`,
    metricsUsed: ['steps', 'reliableDays'],
    dataStatus: reliable.length >= 5 ? 'confident' : 'provisional',
  };
}

// -------------------------------------------------------------------------
// 7. getDailyRecommendation (Composed Entry Point)
// -------------------------------------------------------------------------
export function getDailyRecommendation(input: RecommendationInput): DailyRecommendationResult {
  const activityLevel = calculateActivityLevel({
    profile: input.profile,
    recentActivity: input.recentActivity,
  });

  const stepGoal = calculatePersonalizedStepGoal({
    profile: input.profile,
    recentActivity: input.recentActivity,
    currentTarget: input.currentTarget,
    recentWorkouts: input.recentWorkouts,
  });

  const recovery = getRecoverySuggestion({
    recentWorkouts: input.recentWorkouts,
    previousDayActivity: input.previousDayActivity,
  });

  const workout = getWorkoutSuggestion({
    profile: input.profile,
    recentWorkouts: input.recentWorkouts,
    activityLevel,
    recoveryResult: recovery,
  });

  const hydration = getHydrationReminder({
    profile: input.profile,
    recentActivity: input.recentActivity,
  });

  // Compose structured sections
  const sections: RecommendationSection[] = [];

  // Section 1: Walking / Step Target
  sections.push({
    id: `sec-walk-${input.date}`,
    type: 'WALKING',
    title: `Today's Movement Target: ${stepGoal.targetSteps.toLocaleString()} Steps`,
    description: stepGoal.rationale,
    target: `${stepGoal.targetSteps.toLocaleString()} steps`,
    priority: 'HIGH',
    rationale: `Personalized based on ${stepGoal.provisional ? 'your onboarding profile' : 'your recent activity baseline'} (${stepGoal.baselineSteps.toLocaleString()} steps).`,
    completed: (input.currentDayActivity?.steps || 0) >= stepGoal.targetSteps,
    safetyLevel: 'SAFE',
  });

  // Section 2: Workout or Recovery
  if (recovery.isOverrideTriggered) {
    sections.push({
      id: `sec-rec-${input.date}`,
      type: 'RECOVERY',
      title: recovery.title,
      description: recovery.description,
      target: recovery.target,
      priority: recovery.priority,
      rationale: 'Active recovery prioritized due to high physical exertion over consecutive recent sessions.',
      completed: false,
      safetyLevel: 'SAFE',
    });
  } else {
    sections.push({
      id: `sec-work-${input.date}`,
      type: 'WORKOUT',
      title: workout.title,
      description: workout.description,
      target: workout.target,
      priority: workout.priority,
      rationale: `Tailored to your goal of ${input.profile.fitnessGoal.replace(/_/g, ' ').toLowerCase()} and ${input.profile.gymStatus.toLowerCase().replace(/_/g, ' ')}.`,
      completed: false,
      safetyLevel: 'SAFE',
    });
  }

  // Section 3: Hydration
  sections.push({
    id: `sec-hydr-${input.date}`,
    type: 'HYDRATION',
    title: hydration.title,
    description: hydration.description,
    target: hydration.target,
    priority: hydration.priority,
    rationale: 'Adequate hydration supports muscle recovery, alertness, and joint lubrication.',
    completed: (input.currentDayActivity?.waterIntake || 0) >= (input.profile.waterIntake || 2.5),
    safetyLevel: 'SAFE',
  });

  // Section 4: Sleep
  const targetSleep = input.profile.sleepDuration || 7.5;
  sections.push({
    id: `sec-sleep-${input.date}`,
    type: 'SLEEP',
    title: 'Rest & Circadian Consistency',
    description: `Target ${targetSleep} hours of consistent, restful sleep. Minimize blue light exposure 45 minutes before bedtime to encourage deep restorative sleep phases.`,
    target: `${targetSleep} hrs`,
    priority: 'MEDIUM',
    rationale: 'Quality sleep is essential for physical repair, cognitive clarity, and hormonal balance.',
    completed: (input.currentDayActivity?.sleepHours || 0) >= targetSleep,
    safetyLevel: 'SAFE',
  });

  // Section 5: Healthy Habit
  sections.push({
    id: `sec-habit-${input.date}`,
    type: 'HABIT',
    title: 'Mindful Mid-Day Movement',
    description: 'Break up long sitting intervals with a 2-minute posture stretch every 90 minutes. Gentle neck rolls and thoracic extensions relieve spinal strain.',
    target: '2 min stretch / 90 min',
    priority: 'LOW',
    rationale: 'Promotes micro-circulation and offsets postural fatigue.',
    completed: false,
    safetyLevel: 'SAFE',
  });

  // Food recommendation context (Category & Menu-Tag Level only)
  const suggestionsEnabled = input.profile.fitnessFoodSuggestionsEnabled !== false;
  let recommendedCategories: string[] = [];
  let foodRationale = '';

  if (suggestionsEnabled) {
    if (input.profile.fitnessGoal === 'MUSCLE_BUILDING' || input.profile.fitnessGoal === 'STRENGTH_IMPROVEMENT') {
      recommendedCategories = ['High Protein', 'Egg & Chicken Specialties', 'Protein Bowls', 'Paneer Platters'];
      foodRationale = 'Explore protein-rich meals and post-workout nutrition to complement resistance training.';
    } else if (input.profile.fitnessGoal === 'WEIGHT_MANAGEMENT') {
      recommendedCategories = ['Salads & Healthy Bowls', 'Portion-Conscious Meals', 'Soups & Broths', 'Fresh Juices'];
      foodRationale = 'Discover nutrient-dense, vegetable-rich dishes and lighter meal options.';
    } else if (input.profile.fitnessGoal === 'DAILY_ACTIVITY_IMPROVEMENT' || activityLevel.level === 'sedentary') {
      recommendedCategories = ['Balanced Indian Thalis', 'Fresh Juices & Tender Coconut', 'Light Meals'];
      foodRationale = 'Wholesome, balanced meals and natural hydration to support your daily movement routine.';
    } else {
      recommendedCategories = ['Balanced Meals', 'Whole Grain Options', 'Fresh Fruit Bowls', 'Healthy Beverages'];
      foodRationale = 'Balanced, nutritious options to support overall daily vitality.';
    }
  }

  // Greeting
  const hour = new Date().getHours();
  let timeGreeting = 'Hello';
  if (hour < 12) timeGreeting = 'Good morning';
  else if (hour < 17) timeGreeting = 'Good afternoon';
  else timeGreeting = 'Good evening';

  const greeting = `${timeGreeting}, ${input.profile.name || 'there'}! Here is your daily wellness guidance.`;

  return {
    date: input.date,
    greeting,
    todayGoal: `Daily Focus: ${input.profile.fitnessGoal.replace(/_/g, ' ')} (${stepGoal.targetSteps.toLocaleString()} steps)`,
    activityLevel,
    stepGoal,
    sections,
    foodContext: {
      recommendedCategories,
      rationale: foodRationale,
      suggestionsEnabled,
    },
    disclaimer: PERSISTENT_DISCLAIMER,
    generatedAt: new Date().toISOString(),
    inputSnapshotId: input.inputSnapshotId,
    ruleVersion: RULE_VERSION,
  };
}
