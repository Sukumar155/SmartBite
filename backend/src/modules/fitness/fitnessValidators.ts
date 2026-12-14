import { z } from 'zod';

export const fitnessGoalsList = [
  'WEIGHT_MANAGEMENT',
  'GENERAL_FITNESS',
  'MUSCLE_BUILDING',
  'STRENGTH_IMPROVEMENT',
  'ENDURANCE',
  'DAILY_ACTIVITY_IMPROVEMENT',
  'HEALTHY_LIFESTYLE',
] as const;

export const activityLevelsList = [
  'SEDENTARY',
  'LIGHTLY_ACTIVE',
  'MODERATELY_ACTIVE',
  'HIGHLY_ACTIVE',
] as const;

const chipListSchema = z.array(z.string().trim().min(1).max(80)).max(30).optional().default([]);

export const fitnessProfileSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  age: z.number().int().min(10, 'Age must be at least 10').max(120, 'Invalid age'),
  genderOptional: z.string().optional().nullable(),
  height: z.number().min(50, 'Height must be at least 50 cm').max(280, 'Height must be under 280 cm'),
  weight: z.number().min(20, 'Weight must be at least 20 kg').max(400, 'Weight must be under 400 kg'),
  fitnessGoal: z.string().min(1, 'Fitness goal is required'),
  activityLevelInput: z.string().min(1, 'Activity level is required'),
  averageDailySteps: z.number().int().min(0, 'Average daily steps cannot be negative').max(100000),
  gymStatus: z.string().min(1, 'Gym status is required'),
  workoutType: z.string().optional().nullable(),
  workoutFrequency: z.number().int().min(0).max(14).default(0),
  preferredWorkoutTime: z.string().optional().nullable(),
  dietaryPreference: z.string().optional().nullable(),
  sleepDuration: z.number().min(0).max(24, 'Sleep hours must be between 0 and 24'),
  waterIntake: z.number().min(0).max(20, 'Water intake must be between 0 and 20 liters'),
  limitationsText: z.string().optional().nullable(),
  fitnessFoodSuggestionsEnabled: z.boolean().default(true),
  healthLimitations: chipListSchema,
  likedFoods: chipListSchema,
  dislikedFoods: chipListSchema,
  allergies: chipListSchema,
  preferredActivities: chipListSchema,
  activitySuggestionsEnabled: z.boolean().optional().default(true),
});

export const dailyActivitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  steps: z.number().int().min(0).max(150000).nullable().optional(),
  caloriesBurned: z.number().min(0).max(20000).nullable().optional(),
  activeMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  distance: z.number().min(0).max(200).nullable().optional(),
  waterIntake: z.number().min(0).max(20).nullable().optional(),
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  workoutMinutes: z.number().int().min(0).max(720).nullable().optional(),
  source: z.string().default('MANUAL'),
  sourceRecordId: z.string().nullable().optional(),
  isReliable: z.boolean().default(true),
  notes: z.string().nullable().optional(),
});

export const workoutHistorySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  workoutType: z.string().min(1, 'Workout type is required'),
  durationMinutes: z.number().int().min(1).max(720),
  intensityBand: z.enum(['LIGHT', 'MODERATE', 'HIGH', 'EXTREME']),
  completed: z.boolean().default(true),
  source: z.string().default('MANUAL'),
  notes: z.string().nullable().optional(),
});

export const notificationPreferencesSchema = z.object({
  inactivityEnabled: z.boolean().optional(),
  stepProximityEnabled: z.boolean().optional(),
  workoutReminderEnabled: z.boolean().optional(),
  hydrationEnabled: z.boolean().optional(),
  recoveryEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  dailyLimit: z.number().int().min(1).max(20).optional(),
});

export const foodPreferenceSchema = z.object({
  enabled: z.boolean(),
});

export const mealIntakeSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  items: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        portionFraction: z.number().min(0).max(5),
      })
    )
    .min(1, 'Select portion info for at least one item'),
  notes: z.string().max(400).optional().nullable(),
});
