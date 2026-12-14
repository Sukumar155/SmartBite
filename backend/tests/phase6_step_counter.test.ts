import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';

jest.setTimeout(30000);

describe('Phase 6 — Motion-Sensor Step Counter & Multi-Source No Double Counting', () => {
  const email = `p6-${uuidv4().slice(0, 8)}@test.smartbite.local`;
  const phone = `96${Math.floor(10000000 + Math.random() * 89999999)}`;
  let userId = '';
  let token = '';
  const testDate = '2026-12-10';

  beforeAll(async () => {
    await runMigrations();

    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Phase6 Walker',
        email,
        phone,
        password: 'Password@123',
        role: 'CUSTOMER',
      });
    userId = regRes.body.user.id;
    token = regRes.body.token;

    await request(app)
      .post('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Phase6 Walker',
        age: 32,
        height: 174,
        weight: 70,
        fitnessGoal: 'DAILY_ACTIVITY_IMPROVEMENT',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 5000,
        gymStatus: 'NON_GYM',
        sleepDuration: 7.5,
        waterIntake: 2.5,
      });
  });

  afterAll(async () => {
    if (userId) {
      await query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('1. Saves SENSOR steps repeatedly without creating duplicate rows or double counting with MANUAL entry', async () => {
    // 1. Save sensor session 1 (2400 steps)
    const sensorRes1 = await request(app)
      .post('/api/fitness/activity')
      .set('Authorization', `Bearer ${token}`)
      .send({
        date: testDate,
        steps: 2400,
        distance: 1.8,
        activeMinutes: 25,
        caloriesBurned: 96,
        source: 'SENSOR',
      });
    expect(sensorRes1.status).toBe(200);

    // 2. Save updated cumulative sensor total 3100 (idempotent upsert for source='SENSOR')
    const sensorRes2 = await request(app)
      .post('/api/fitness/activity')
      .set('Authorization', `Bearer ${token}`)
      .send({
        date: testDate,
        steps: 3100,
        distance: 2.33,
        activeMinutes: 32,
        caloriesBurned: 124,
        source: 'SENSOR',
      });
    expect(sensorRes2.status).toBe(200);

    // 3. Log manual sleep/water + lower manual step count 1500 on same date
    const manualRes = await request(app)
      .post('/api/fitness/activity')
      .set('Authorization', `Bearer ${token}`)
      .send({
        date: testDate,
        steps: 1500,
        waterIntake: 2.8,
        sleepHours: 7.5,
        source: 'MANUAL',
      });
    expect(manualRes.status).toBe(200);

    // Merged day MUST report max(3100, 1500) = 3100 (NOT 3100 + 1500 = 4600!)
    const dayRes = await request(app)
      .get(`/api/fitness/activity?date=${testDate}`)
      .set('Authorization', `Bearer ${token}`);

    expect(dayRes.status).toBe(200);
    expect(dayRes.body.sensorSteps).toBe(3100);
    expect(dayRes.body.manualSteps).toBe(1500);
    expect(dayRes.body.activity.steps).toBe(3100);
    expect(dayRes.body.activity.waterIntake).toBe(2.8);
    expect(dayRes.body.activity.sleepHours).toBe(7.5);
    expect(dayRes.body.activity.source).toBe('MERGED');

    // Weekly report must count 1 day (not 2!) and 3100 total steps
    const weekRes = await request(app)
      .get(`/api/fitness/reports/weekly?week=${testDate}`)
      .set('Authorization', `Bearer ${token}`);

    expect(weekRes.status).toBe(200);
    expect(weekRes.body.report.daysLoggedCount).toBe(1);
    expect(weekRes.body.report.totalSteps).toBe(3100);
  });

  it('2. Keeps NULL steps as NULL when only water/sleep logged manually', async () => {
    const sleepOnlyDate = '2026-12-09';
    await request(app)
      .post('/api/fitness/activity')
      .set('Authorization', `Bearer ${token}`)
      .send({
        date: sleepOnlyDate,
        steps: null,
        sleepHours: 8,
        source: 'MANUAL',
      });

    const getRes = await request(app)
      .get(`/api/fitness/activity?date=${sleepOnlyDate}`)
      .set('Authorization', `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.activity.steps).toBeNull();
    expect(getRes.body.activity.sleepHours).toBe(8);
  });
});
