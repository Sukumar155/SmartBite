export type FitnessGoal =
  | 'WEIGHT_MANAGEMENT'
  | 'GENERAL_FITNESS'
  | 'MUSCLE_BUILDING'
  | 'STRENGTH_IMPROVEMENT'
  | 'ENDURANCE'
  | 'DAILY_ACTIVITY_IMPROVEMENT'
  | 'HEALTHY_LIFESTYLE';

export type ActivityLevel =
  | 'sedentary'
  | 'lightly_active'
  | 'moderately_active'
  | 'highly_active'
  | 'insufficient_data';

export interface FitnessProfile {
  id: string;
  userId: string;
  name: string;
  age: number;
  genderOptional?: string | null;
  height: number;
  weight: number;
  fitnessGoal: FitnessGoal;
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
  onboardingCompleted: boolean;
  fitnessFoodSuggestionsEnabled: boolean;
  healthLimitations?: string[];
  likedFoods?: string[];
  dislikedFoods?: string[];
  allergies?: string[];
  preferredActivities?: string[];
  activitySuggestionsEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyActivity {
  id?: string;
  userId?: string;
  date: string;
  steps: number | null;
  caloriesBurned: number | null;
  activeMinutes: number | null;
  distance: number | null;
  waterIntake: number | null;
  sleepHours: number | null;
  workoutMinutes: number | null;
  source?: string;
  isReliable?: boolean;
  notes?: string | null;
  updatedAt?: string;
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
  safetyLevel: string;
}

export interface DailyRecommendationBriefing {
  date: string;
  greeting: string;
  todayGoal: string;
  activityLevel: {
    level: ActivityLevel;
    confidence: 'high' | 'moderate' | 'low';
    rationale: string;
    dataStatus: 'confident' | 'provisional' | 'insufficient_data';
    ruleVersion: string;
  };
  stepGoal: {
    targetSteps: number;
    baselineSteps: number;
    adjustment: number;
    rationale: string;
    provisional: boolean;
    ruleVersion: string;
  };
  sections: RecommendationSection[];
  foodContext?: {
    recommendedCategories: string[];
    rationale: string;
    suggestionsEnabled: boolean;
  };
  disclaimer: string;
  generatedAt: string;
  ruleVersion: string;
}

export interface WeeklyReport {
  weekEnding: string;
  totalSteps: number;
  averageDailySteps: number | null;
  totalWorkouts: number;
  totalActiveMinutes: number;
  averageSleepHours: number | null;
  totalWaterLiters: number;
  goalCompletionPercent: number;
  daysLoggedCount: number;
  missingDaysCount: number;
  mostActiveDay: { date: string; steps: number } | null;
  leastActiveDay: { date: string; steps: number } | null;
  targetSteps: number;
  insight: string;
  insightComparison: string;
  dataStatus: string;
  dailyBreakdown: any[];
}

export interface MonthlyReport {
  month: string;
  totalSteps: number;
  averageDailySteps: number | null;
  totalWorkouts: number;
  daysRecorded: number;
  stepTrends: {
    date: string;
    steps: number | null;
    activeMinutes: number | null;
    hasData: boolean;
  }[];
}

export interface FitnessFoodItem {
  id: string;
  name: string;
  description: string;
  price: number;
  isVeg: boolean;
  imageUrl?: string;
  restaurantId: string;
  restaurantName: string;
  rating: number;
}

export interface FitnessFoodRecommendationsResponse {
  success: boolean;
  enabled: boolean;
  fitnessGoal?: string;
  rationale?: string;
  categories: string[];
  items: FitnessFoodItem[];
  disclaimer: string;
}

export interface FitnessNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link_url?: string;
  is_read: boolean;
  created_at: string;
}
