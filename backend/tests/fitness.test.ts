import request from 'supertest';
import app from '../src/app';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import {
  calculateActivityLevel,
  calculatePersonalizedStepGoal,
  getWorkoutSuggestion,
  getRecoverySuggestion,
  getHydrationReminder,
  generateFitnessInsight,
  getDailyRecommendation,
  PERSISTENT_DISCLAIMER,
  RULE_VERSION,
  FitnessProfileData,
  ActivityDay,
  WorkoutRecord,
} from '../src/services/fitnessRecommendationService';

jest.setTimeout(30000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 30000);

describe('Smart Fitness Monitor — Unit & Recommendation Service Tests', () => {
  // -----------------------------------------------------------------------
  // 1. Activity Classification & Insufficient Data Protection
  // -----------------------------------------------------------------------
  describe('Rule 1: Activity Classification & Insufficient Data', () => {
    const baseProfile: FitnessProfileData = {
      name: 'Test User',
      age: 30,
      height: 175,
      weight: 72,
      fitnessGoal: 'GENERAL_FITNESS',
      activityLevelInput: 'MODERATELY_ACTIVE',
      averageDailySteps: 6000,
      gymStatus: 'HOME_WORKOUT',
      workoutFrequency: 3,
      sleepDuration: 7.5,
      waterIntake: 2.5,
    };

    it('should return insufficient_data when fewer than 3 reliable days are logged', () => {
      const result = calculateActivityLevel({
        profile: baseProfile,
        recentActivity: [
          { date: '2026-09-20', steps: 6000, caloriesBurned: 300, activeMinutes: 30, distance: 4, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        ],
      });

      expect(result.level).toBe('insufficient_data');
      expect(result.dataStatus).toBe('insufficient_data');
      expect(result.confidence).toBe('low');
      expect(result.rationale).toContain('Fewer than 3 reliable days');
    });

    it('should classify as sedentary when average steps < 4500 and active mins < 15', () => {
      const result = calculateActivityLevel({
        profile: baseProfile,
        recentActivity: [
          { date: '2026-09-17', steps: 3200, caloriesBurned: 150, activeMinutes: 10, distance: 2, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-18', steps: 2800, caloriesBurned: 140, activeMinutes: 8, distance: 1.8, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-19', steps: 3500, caloriesBurned: 160, activeMinutes: 12, distance: 2.2, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-20', steps: 3100, caloriesBurned: 150, activeMinutes: 10, distance: 2, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        ],
      });

      expect(result.level).toBe('sedentary');
    });

    it('should classify as highly_active when average steps >= 10000', () => {
      const result = calculateActivityLevel({
        profile: baseProfile,
        recentActivity: [
          { date: '2026-09-17', steps: 11000, caloriesBurned: 600, activeMinutes: 65, distance: 8, waterIntake: 3, sleepHours: 8, workoutMinutes: 45 },
          { date: '2026-09-18', steps: 10500, caloriesBurned: 580, activeMinutes: 60, distance: 7.5, waterIntake: 3, sleepHours: 8, workoutMinutes: 45 },
          { date: '2026-09-19', steps: 12000, caloriesBurned: 650, activeMinutes: 70, distance: 8.5, waterIntake: 3, sleepHours: 8, workoutMinutes: 45 },
        ],
      });

      expect(result.level).toBe('highly_active');
    });
  });

  // -----------------------------------------------------------------------
  // 2. Personalized Step Goals & Adaptive Adjustment
  // -----------------------------------------------------------------------
  describe('Rule 2 & 3: Personalized Step Targets & Adaptive Adjustment', () => {
    it('should use onboarding average as provisional baseline when < 5 reliable days exist', () => {
      const profile: FitnessProfileData = {
        name: 'Arjun',
        age: 40,
        height: 170,
        weight: 75,
        fitnessGoal: 'DAILY_ACTIVITY_IMPROVEMENT',
        activityLevelInput: 'LIGHTLY_ACTIVE',
        averageDailySteps: 4200,
        gymStatus: 'NON_GYM',
        workoutFrequency: 0,
        sleepDuration: 7,
        waterIntake: 2,
      };

      const result = calculatePersonalizedStepGoal({
        profile,
        recentActivity: [
          { date: '2026-09-19', steps: 4000, caloriesBurned: 200, activeMinutes: 20, distance: 2.8, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-20', steps: 4300, caloriesBurned: 220, activeMinutes: 25, distance: 3.0, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        ],
      });

      expect(result.provisional).toBe(true);
      expect(result.baselineSteps).toBe(4200);
      // Must NOT force 10,000 steps!
      expect(result.targetSteps).toBeLessThan(5000);
      expect(result.targetSteps).toBeGreaterThanOrEqual(4200);
    });

    it('should increase target conservatively (capped at 500 steps) on consistent success (>=80% on >=5 of 7 days)', () => {
      const profile: FitnessProfileData = {
        name: 'Deepa',
        age: 32,
        height: 165,
        weight: 60,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 3,
        sleepDuration: 8,
        waterIntake: 2.5,
      };

      const currentTarget = 6000;
      // 6 consecutive days meeting > 80% (i.e. > 4800 steps)
      const recentActivity: ActivityDay[] = [
        { date: '2026-09-14', steps: 6100, caloriesBurned: 300, activeMinutes: 35, distance: 4.2, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 30 },
        { date: '2026-09-15', steps: 5900, caloriesBurned: 290, activeMinutes: 30, distance: 4.0, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 0 },
        { date: '2026-09-16', steps: 6200, caloriesBurned: 310, activeMinutes: 35, distance: 4.3, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 30 },
        { date: '2026-09-17', steps: 6000, caloriesBurned: 300, activeMinutes: 30, distance: 4.1, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 0 },
        { date: '2026-09-18', steps: 6300, caloriesBurned: 320, activeMinutes: 40, distance: 4.4, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 30 },
        { date: '2026-09-19', steps: 5800, caloriesBurned: 280, activeMinutes: 30, distance: 3.9, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 0 },
        { date: '2026-09-20', steps: 6100, caloriesBurned: 300, activeMinutes: 35, distance: 4.2, waterIntake: 2.5, sleepHours: 8, workoutMinutes: 30 },
      ];

      const result = calculatePersonalizedStepGoal({
        profile,
        recentActivity,
        currentTarget,
      });

      expect(result.provisional).toBe(false);
      expect(result.adjustment).toBeGreaterThan(0);
      expect(result.adjustment).toBeLessThanOrEqual(500); // capped at 500
      expect(result.targetSteps).toBe(currentTarget + result.adjustment);
      expect(result.rationale).toContain('Great consistency');
    });

    it('should lower target toward baseline on sustained drop (<50% on >=4 of 7 days)', () => {
      const profile: FitnessProfileData = {
        name: 'Ramesh',
        age: 45,
        height: 172,
        weight: 80,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 5500,
        gymStatus: 'NON_GYM',
        workoutFrequency: 1,
        sleepDuration: 7,
        waterIntake: 2,
      };

      const currentTarget = 7000;
      // 5 days below 50% (< 3500 steps)
      const recentActivity: ActivityDay[] = [
        { date: '2026-09-14', steps: 2200, caloriesBurned: 110, activeMinutes: 10, distance: 1.5, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-15', steps: 2400, caloriesBurned: 120, activeMinutes: 10, distance: 1.6, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-16', steps: 2100, caloriesBurned: 100, activeMinutes: 8, distance: 1.4, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-17', steps: 2300, caloriesBurned: 115, activeMinutes: 10, distance: 1.5, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-18', steps: 5000, caloriesBurned: 250, activeMinutes: 25, distance: 3.4, waterIntake: 2.0, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-19', steps: 2100, caloriesBurned: 100, activeMinutes: 8, distance: 1.4, waterIntake: 1.5, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-20', steps: 4800, caloriesBurned: 240, activeMinutes: 24, distance: 3.2, waterIntake: 2.0, sleepHours: 7, workoutMinutes: 0 },
      ];

      const result = calculatePersonalizedStepGoal({
        profile,
        recentActivity,
        currentTarget,
      });

      expect(result.adjustment).toBeLessThan(0);
      expect(result.targetSteps).toBeLessThan(currentTarget);
      expect(result.targetSteps).toBeGreaterThanOrEqual(3000); // respects floor
      expect(result.rationale).toContain('Lowering target');
    });

    it('should NOT adjust target on a single anomalous or missing day', () => {
      const profile: FitnessProfileData = {
        name: 'Sneha',
        age: 28,
        height: 162,
        weight: 55,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 2,
        sleepDuration: 8,
        waterIntake: 2.5,
      };

      const currentTarget = 6000;
      // 4 normal days meeting 80% (>=4800) + 2 days meeting 65% + 1 anomalous day (1200)
      const recentActivity: ActivityDay[] = [
        { date: '2026-09-14', steps: 5800, caloriesBurned: 280, activeMinutes: 30, distance: 4, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-15', steps: 5900, caloriesBurned: 290, activeMinutes: 30, distance: 4, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-16', steps: 6000, caloriesBurned: 300, activeMinutes: 30, distance: 4, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-17', steps: 5700, caloriesBurned: 270, activeMinutes: 28, distance: 3.8, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-18', steps: 4000, caloriesBurned: 200, activeMinutes: 20, distance: 2.7, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        { date: '2026-09-19', steps: 1200, caloriesBurned: 60, activeMinutes: 5, distance: 0.8, waterIntake: 1, sleepHours: 7, workoutMinutes: 0 }, // single anomalous day
        { date: '2026-09-20', steps: 4100, caloriesBurned: 205, activeMinutes: 20, distance: 2.8, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
      ];

      const result = calculatePersonalizedStepGoal({
        profile,
        recentActivity,
        currentTarget,
      });

      expect(result.adjustment).toBe(0);
      expect(result.targetSteps).toBe(currentTarget);
    });
  });

  // -----------------------------------------------------------------------
  // 3. Four Required Personalization Acceptance Scenarios
  // -----------------------------------------------------------------------
  describe('Required Personalization Acceptance Scenarios', () => {
    // Scenario 1: High-activity gym user
    it('Scenario 1: 24-year-old gym user 5x/week with muscle-building goal', () => {
      const profile: FitnessProfileData = {
        name: 'Karan',
        age: 24,
        height: 180,
        weight: 78,
        fitnessGoal: 'MUSCLE_BUILDING',
        activityLevelInput: 'HIGHLY_ACTIVE',
        averageDailySteps: 8500,
        gymStatus: 'GYM_GOER',
        workoutFrequency: 5,
        sleepDuration: 8,
        waterIntake: 3.5,
        fitnessFoodSuggestionsEnabled: true,
      };

      const recentWorkouts: WorkoutRecord[] = [
        { date: '2026-09-18', workoutType: 'Chest & Triceps', durationMinutes: 50, intensityBand: 'MODERATE', completed: true },
      ];

      const briefing = getDailyRecommendation({
        date: '2026-09-21',
        profile,
        recentActivity: [
          { date: '2026-09-18', steps: 9000, caloriesBurned: 500, activeMinutes: 60, distance: 6.5, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 50 },
          { date: '2026-09-19', steps: 8700, caloriesBurned: 480, activeMinutes: 55, distance: 6.2, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 45 },
          { date: '2026-09-20', steps: 8900, caloriesBurned: 490, activeMinutes: 58, distance: 6.3, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 0 },
        ],
        recentWorkouts,
      });

      // Receives workout-oriented strength guidance
      const workoutSec = briefing.sections.find(s => s.type === 'WORKOUT');
      expect(workoutSec).toBeDefined();
      expect(workoutSec?.title).toContain('Strength');
      expect(workoutSec?.safetyLevel).toBe('SAFE');

      // Receives protein-rich food categories
      expect(briefing.foodContext?.recommendedCategories).toContain('High Protein');

      // Persistent disclaimer rendered
      expect(briefing.disclaimer).toBe(PERSISTENT_DISCLAIMER);
    });

    // Scenario 2: Moderately active user
    it('Scenario 2: 35-year-old ~6,000 steps with general-fitness goal', () => {
      const profile: FitnessProfileData = {
        name: 'Pooja',
        age: 35,
        height: 165,
        weight: 64,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 2,
        sleepDuration: 7.5,
        waterIntake: 2.5,
      };

      const briefing = getDailyRecommendation({
        date: '2026-09-21',
        profile,
        recentActivity: [
          { date: '2026-09-16', steps: 6100, caloriesBurned: 300, activeMinutes: 30, distance: 4.2, waterIntake: 2.5, sleepHours: 7.5, workoutMinutes: 0 },
          { date: '2026-09-17', steps: 5900, caloriesBurned: 290, activeMinutes: 28, distance: 4.0, waterIntake: 2.5, sleepHours: 7.5, workoutMinutes: 0 },
          { date: '2026-09-18', steps: 6000, caloriesBurned: 300, activeMinutes: 30, distance: 4.1, waterIntake: 2.5, sleepHours: 7.5, workoutMinutes: 0 },
          { date: '2026-09-19', steps: 6200, caloriesBurned: 310, activeMinutes: 32, distance: 4.3, waterIntake: 2.5, sleepHours: 7.5, workoutMinutes: 0 },
          { date: '2026-09-20', steps: 6050, caloriesBurned: 305, activeMinutes: 30, distance: 4.2, waterIntake: 2.5, sleepHours: 7.5, workoutMinutes: 0 },
        ],
        recentWorkouts: [],
      });

      // Target remains near baseline (not forced to 10k)
      expect(briefing.stepGoal.targetSteps).toBeGreaterThanOrEqual(5800);
      expect(briefing.stepGoal.targetSteps).toBeLessThanOrEqual(6800);

      const walkSec = briefing.sections.find(s => s.type === 'WALKING');
      expect(walkSec).toBeDefined();
      expect(walkSec?.title).toContain('Movement Target');
    });

    // Scenario 3: Less-active user
    it('Scenario 3: 48-year-old ~3,800 steps with daily-activity-improvement goal', () => {
      const profile: FitnessProfileData = {
        name: 'Suresh',
        age: 48,
        height: 168,
        weight: 76,
        fitnessGoal: 'DAILY_ACTIVITY_IMPROVEMENT',
        activityLevelInput: 'SEDENTARY',
        averageDailySteps: 3800,
        gymStatus: 'NON_GYM',
        workoutFrequency: 0,
        sleepDuration: 7,
        waterIntake: 2.0,
      };

      const briefing = getDailyRecommendation({
        date: '2026-09-21',
        profile,
        recentActivity: [
          { date: '2026-09-16', steps: 3700, caloriesBurned: 180, activeMinutes: 18, distance: 2.5, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-17', steps: 3900, caloriesBurned: 190, activeMinutes: 20, distance: 2.7, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-18', steps: 3800, caloriesBurned: 185, activeMinutes: 19, distance: 2.6, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-19', steps: 3600, caloriesBurned: 175, activeMinutes: 17, distance: 2.4, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
          { date: '2026-09-20', steps: 4000, caloriesBurned: 200, activeMinutes: 22, distance: 2.8, waterIntake: 2, sleepHours: 7, workoutMinutes: 0 },
        ],
        recentWorkouts: [],
      });

      // Target must be modest progression from 3800, NEVER forced 10,000 steps
      expect(briefing.stepGoal.targetSteps).toBeLessThan(5000);
      expect(briefing.stepGoal.targetSteps).toBeGreaterThanOrEqual(3500);

      // Walking guidance emphasizes gradual brisk walking
      const workoutSec = briefing.sections.find(s => s.type === 'WORKOUT');
      expect(workoutSec?.title).toContain('Walking');
      expect(workoutSec?.description).toContain('Low impact');
    });

    // Scenario 4: Consecutive intense workouts triggering recovery override
    it('Scenario 4: Consecutive intense workouts trigger recovery override', () => {
      const profile: FitnessProfileData = {
        name: 'Vikas',
        age: 27,
        height: 176,
        weight: 74,
        fitnessGoal: 'STRENGTH_IMPROVEMENT',
        activityLevelInput: 'HIGHLY_ACTIVE',
        averageDailySteps: 8000,
        gymStatus: 'GYM_GOER',
        workoutFrequency: 5,
        sleepDuration: 8,
        waterIntake: 3.5,
      };

      const recentWorkouts: WorkoutRecord[] = [
        { date: '2026-09-20', workoutType: 'Heavy Deadlifts & Back', durationMinutes: 65, intensityBand: 'HIGH', completed: true },
        { date: '2026-09-19', workoutType: 'Heavy Squats & Legs', durationMinutes: 70, intensityBand: 'HIGH', completed: true },
      ];

      const briefing = getDailyRecommendation({
        date: '2026-09-21',
        profile,
        recentActivity: [
          { date: '2026-09-19', steps: 9500, caloriesBurned: 600, activeMinutes: 70, distance: 7, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 70 },
          { date: '2026-09-20', steps: 9200, caloriesBurned: 580, activeMinutes: 65, distance: 6.8, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 65 },
        ],
        recentWorkouts,
        previousDayActivity: { date: '2026-09-20', steps: 9200, caloriesBurned: 580, activeMinutes: 65, distance: 6.8, waterIntake: 3.5, sleepHours: 8, workoutMinutes: 65 },
      });

      // Must have RECOVERY section and NO intense session prescribed!
      const recoverySec = briefing.sections.find(s => s.type === 'RECOVERY');
      expect(recoverySec).toBeDefined();
      expect(recoverySec?.title).toContain('Recovery');

      // Workout section should not be an intense lifting session
      const workoutSec = briefing.sections.find(s => s.type === 'WORKOUT');
      expect(workoutSec).toBeUndefined(); // Recovery replaced workout section
    });
  });

  // -----------------------------------------------------------------------
  // 4. Absolute Safety Prohibitions
  // -----------------------------------------------------------------------
  describe('Rule 5 & 6: Absolute Safety Prohibitions', () => {
    it('should never contain prohibited medical or diagnosis keywords in output', () => {
      const profile: FitnessProfileData = {
        name: 'User',
        age: 55,
        height: 160,
        weight: 90,
        fitnessGoal: 'WEIGHT_MANAGEMENT',
        activityLevelInput: 'SEDENTARY',
        averageDailySteps: 3000,
        gymStatus: 'NON_GYM',
        workoutFrequency: 0,
        sleepDuration: 6,
        waterIntake: 1.5,
      };

      const briefing = getDailyRecommendation({
        date: '2026-09-21',
        profile,
        recentActivity: [],
        recentWorkouts: [],
      });

      const guidanceText = briefing.sections
        .map(s => `${s.title} ${s.description} ${s.rationale}`)
        .join(' ')
        .toLowerCase();

      // Prohibited terms in guidance content
      expect(guidanceText).not.toContain('cure');
      expect(guidanceText).not.toContain('diagnos');
      expect(guidanceText).not.toContain('disease');
      expect(guidanceText).not.toContain('starvation');
      expect(guidanceText).not.toContain('guaranteed');

      // Disclaimer must be present
      expect(briefing.disclaimer).toBe(PERSISTENT_DISCLAIMER);
    });
  });
});

// -------------------------------------------------------------------------
// API Integration Tests (/api/fitness)
// -------------------------------------------------------------------------
describe('Smart Fitness Monitor — API Integration Tests', () => {
  let customerToken: string;

  beforeAll(async () => {
    const custRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    customerToken = custRes.body.token;
  });

  it('1. GET /api/fitness/profile should return 404 with needsOnboarding when no profile exists', async () => {
    const res = await request(app)
      .get('/api/fitness/profile')
      .set('Authorization', `Bearer ${customerToken}`);

    // If already exists or 404
    if (res.status === 404) {
      expect(res.body.needsOnboarding).toBe(true);
      expect(res.body.disclaimer).toBe(PERSISTENT_DISCLAIMER);
    } else {
      expect(res.status).toBe(200);
      expect(res.body.profile).toBeDefined();
    }
  });

  it('2. POST /api/fitness/profile should save and validate fitness profile', async () => {
    const profilePayload = {
      name: 'Rahul Sharma',
      age: 28,
      genderOptional: 'Male',
      height: 175,
      weight: 72,
      fitnessGoal: 'GENERAL_FITNESS',
      activityLevelInput: 'MODERATELY_ACTIVE',
      averageDailySteps: 6500,
      gymStatus: 'HOME_WORKOUT',
      workoutType: 'Calisthenics & Cardio',
      workoutFrequency: 3,
      preferredWorkoutTime: 'MORNING',
      dietaryPreference: 'VEG',
      sleepDuration: 7.5,
      waterIntake: 2.5,
      limitationsText: 'None',
      fitnessFoodSuggestionsEnabled: true,
    };

    const res = await request(app)
      .post('/api/fitness/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(profilePayload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.profile.name).toBe('Rahul Sharma');
    expect(res.body.disclaimer).toBe(PERSISTENT_DISCLAIMER);
  });

  it('3. POST /api/fitness/activity should record daily activity metrics', async () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const res = await request(app)
      .post('/api/fitness/activity')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        date: todayStr,
        steps: 6200,
        caloriesBurned: 310,
        activeMinutes: 35,
        distance: 4.4,
        waterIntake: 2.2,
        sleepHours: 7.5,
        workoutMinutes: 30,
        source: 'MANUAL',
        isReliable: true,
        notes: 'Morning walk and bodyweight circuit',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.activity.steps).toBe(6200);
  });

  it('4. GET /api/fitness/recommendations/daily should return structured daily briefing', async () => {
    const res = await request(app)
      .get('/api/fitness/recommendations/daily')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.briefing).toBeDefined();
    expect(res.body.briefing.greeting).toContain('Rahul');
    expect(res.body.briefing.sections.length).toBeGreaterThanOrEqual(4);
    expect(res.body.briefing.disclaimer).toBe(PERSISTENT_DISCLAIMER);
  });

  it('5. GET /api/fitness/reports/weekly should compute totals and distinguish missing data', async () => {
    const res = await request(app)
      .get('/api/fitness/reports/weekly')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.report.totalSteps).toBeDefined();
    expect(res.body.disclaimer).toBe(PERSISTENT_DISCLAIMER);
  });

  it('6. Food recommendations should respect toggle preference', async () => {
    // Check recommendations enabled
    const res1 = await request(app)
      .get('/api/fitness/food-recommendations')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res1.status).toBe(200);
    expect(res1.body.enabled).toBe(true);

    // Disable recommendations
    const toggleRes = await request(app)
      .put('/api/fitness/food-preference')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ enabled: false });

    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.enabled).toBe(false);

    // Verify recommendations are now disabled
    const res2 = await request(app)
      .get('/api/fitness/food-recommendations')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res2.status).toBe(200);
    expect(res2.body.enabled).toBe(false);
    expect(res2.body.items.length).toBe(0);

    // Re-enable for subsequent testing
    await request(app)
      .put('/api/fitness/food-preference')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ enabled: true });
  });

  it('7. GET /api/fitness/data-sources should report manual=active and device sources=planned', async () => {
    const res = await request(app)
      .get('/api/fitness/data-sources')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.activeSource.id).toBe('MANUAL');
    expect(res.body.activeSource.status).toBe('ACTIVE');
    expect(res.body.plannedSources.some((s: any) => s.id === 'GOOGLE_FIT')).toBe(true);
    expect(res.body.plannedSources.every((s: any) => s.status === 'PLANNED')).toBe(true);
  });

  it('8. Security: Unauthenticated request to /api/fitness endpoints must be rejected', async () => {
    const res = await request(app).get('/api/fitness/profile');
    expect(res.status).toBe(401);
  });
});
