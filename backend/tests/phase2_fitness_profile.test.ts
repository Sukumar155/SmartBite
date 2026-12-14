import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';

jest.setTimeout(30000);

describe('Phase 2 — Health Profile (Preset + Custom Chips & Editable Profile)', () => {
  const email = `p2-${uuidv4().slice(0, 8)}@test.smartbite.local`;
  const phone = `99${Math.floor(10000000 + Math.random() * 89999999)}`;
  let userId: string;
  let token: string;

  beforeAll(async () => {
    await runMigrations();
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Phase2 User',
        email,
        phone,
        password: 'Password@123',
        role: 'CUSTOMER',
      });
    userId = regRes.body.user.id;
    token = regRes.body.token;
  });

  afterAll(async () => {
    if (userId) {
      await query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('1. Saves first-visit profile with preset and custom chips for limitations, likes, dislikes, allergies, and activities', async () => {
    const createRes = await request(app)
      .post('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Ananya',
        age: 26,
        height: 164,
        weight: 59,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 3,
        dietaryPreference: 'VEGETARIAN',
        sleepDuration: 7.5,
        waterIntake: 2.5,
        healthLimitations: ['Knee sensitivity', 'Ankle sprain recovery'],
        likedFoods: ['Paneer & Tofu', 'Ragi Dosa'],
        dislikedFoods: ['Deep-fried snacks', 'Bitter gourd'],
        allergies: ['Peanuts', 'peanuts', 'Mustard seeds'],
        preferredActivities: ['Brisk walking', 'Badminton'],
        fitnessFoodSuggestionsEnabled: true,
        activitySuggestionsEnabled: true,
      });

    expect(createRes.status).toBe(200);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.profile.allergies).toEqual(['Peanuts', 'Mustard seeds']);
    expect(createRes.body.profile.likedFoods).toEqual(['Paneer & Tofu', 'Ragi Dosa']);
    expect(createRes.body.profile.dislikedFoods).toEqual(['Deep-fried snacks', 'Bitter gourd']);
    expect(createRes.body.profile.healthLimitations).toEqual(['Knee sensitivity', 'Ankle sprain recovery']);
    expect(createRes.body.profile.preferredActivities).toEqual(['Brisk walking', 'Badminton']);

    const getRes = await request(app)
      .get('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.profile.dietaryPreference).toBe('VEGETARIAN');
    expect(getRes.body.profile.allergies).toEqual(['Peanuts', 'Mustard seeds']);
    expect(getRes.body.profile.likedFoods).toEqual(['Paneer & Tofu', 'Ragi Dosa']);
    expect(getRes.body.profile.activitySuggestionsEnabled).toBe(true);
  });

  it('2. Updates editable fields including age, allergies, diet type, and activity suggestion opt-out', async () => {
    const updateRes = await request(app)
      .put('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Ananya K',
        age: 27,
        height: 164,
        weight: 58,
        fitnessGoal: 'WEIGHT_MANAGEMENT',
        activityLevelInput: 'HIGHLY_ACTIVE',
        averageDailySteps: 7200,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 4,
        dietaryPreference: 'VEGAN',
        sleepDuration: 8,
        waterIntake: 3,
        healthLimitations: ['Prefer low-impact only'],
        likedFoods: ['Fresh Salads & Bowls'],
        dislikedFoods: ['Creamy heavy sauces'],
        allergies: ['Tree nuts', 'Sesame'],
        preferredActivities: ['Cycling', 'Yoga / Stretching'],
        fitnessFoodSuggestionsEnabled: true,
        activitySuggestionsEnabled: false,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.profile.age).toBe(27);
    expect(updateRes.body.profile.dietaryPreference).toBe('VEGAN');
    expect(updateRes.body.profile.allergies).toEqual(['Tree nuts', 'Sesame']);
    expect(updateRes.body.profile.activitySuggestionsEnabled).toBe(false);

    const getRes = await request(app)
      .get('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.profile.age).toBe(27);
    expect(getRes.body.profile.fitnessGoal).toBe('WEIGHT_MANAGEMENT');
    expect(getRes.body.profile.dietaryPreference).toBe('VEGAN');
    expect(getRes.body.profile.allergies).toEqual(['Tree nuts', 'Sesame']);
    expect(getRes.body.profile.activitySuggestionsEnabled).toBe(false);
  });
});
