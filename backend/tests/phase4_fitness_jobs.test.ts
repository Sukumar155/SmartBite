import request from 'supertest';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import {
  createNotificationIfEligible,
  isWithinQuietHours,
} from '../src/services/fitnessNotificationService';
import { PERSISTENT_DISCLAIMER } from '../src/services/fitnessRecommendationService';
import { runDailyFitnessJob } from '../src/services/fitnessSchedulerService';

jest.setTimeout(40000);

describe('Phase 4 — Fitness Personas, Timezone Quiet Hours & Scheduled Daily Jobs', () => {
  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();
    // Reset Suresh's seeded baseline goal so prior runs on persistent test DBs cannot drift above 5000
    await query(`UPDATE fitness_goals SET target_value = 4000 WHERE id = 'fit-goal-low'`);
  });

  it('1. Scheduled daily job generates recommendations & reminders idempotently without duplicates', async () => {
    // 11:00 UTC = 16:30 IST (outside default 22:00-07:00 quiet hours)
    const runDate = new Date('2026-12-20T11:00:00Z');
    const goalSnapshot = await query<{ id: string; target_value: string }>(
      `SELECT id, target_value FROM fitness_goals WHERE target_metric = 'STEPS' AND status = 'ACTIVE'`
    );
    await query(`DELETE FROM fitness_notifications WHERE created_at >= '2026-12-19T00:00:00Z'`);
    await query(`DELETE FROM fitness_recommendations WHERE date = '2026-12-20'`);
    await query(`DELETE FROM fitness_target_history WHERE effective_date = '2026-12-20'`);

    try {
      const firstRun = await runDailyFitnessJob(runDate);
      expect(firstRun.processedUsers).toBeGreaterThanOrEqual(4);
      expect(firstRun.recommendationsInserted).toBeGreaterThanOrEqual(4 * 4);
      expect(firstRun.errors).toBe(0);

      // Second run at a different time later that same local day must insert 0 duplicate recommendations & 0 duplicate reminders
      const secondRun = await runDailyFitnessJob(new Date('2026-12-20T13:30:00Z'));
      expect(secondRun.processedUsers).toBe(firstRun.processedUsers);
      expect(secondRun.recommendationsInserted).toBe(0);
      expect(secondRun.notificationsSent).toBe(0);

      const dupRecCheck = await query(
        `SELECT user_id, date, recommendation_type, rule_version, COUNT(*) as cnt
         FROM fitness_recommendations
         WHERE date = '2026-12-20'
         GROUP BY user_id, date, recommendation_type, rule_version
         HAVING COUNT(*) > 1`
      );
      expect(dupRecCheck.rows.length).toBe(0);
    } finally {
      // Cleanup test date entries and restore target_value baseline
      for (const g of goalSnapshot.rows) {
        await query(`UPDATE fitness_goals SET target_value = $1 WHERE id = $2`, [g.target_value, g.id]);
      }
      await query(`DELETE FROM fitness_target_history WHERE effective_date = '2026-12-20'`);
      await query(`DELETE FROM fitness_recommendations WHERE date = '2026-12-20'`);
      await query(`DELETE FROM fitness_input_snapshots WHERE date = '2026-12-20'`);
      await query(`DELETE FROM fitness_notifications WHERE created_at >= '2026-12-20T00:00:00Z'`);
    }
  });

  it('2. Respects user timezone quiet hours and notification preferences', async () => {
    // 17:30 UTC is 23:00 IST -> inside Asia/Kolkata 22:00-07:00 quiet hours!
    const nightIst = new Date('2026-12-21T17:30:00Z');
    expect(isWithinQuietHours('22:00', '07:00', nightIst, 'Asia/Kolkata')).toBe(true);
    expect(isWithinQuietHours('22:00', '07:00', nightIst, 'UTC')).toBe(false);

    const suppressedByQuiet = await createNotificationIfEligible({
      userId: 'u-persona-moderate',
      type: 'HYDRATION',
      title: 'Quiet Test',
      message: 'Should be blocked during IST quiet hours',
      now: nightIst,
      dedupeSameTypeForDay: true,
    });
    expect(suppressedByQuiet).toBe(false);

    // 06:00 UTC is 11:30 IST -> outside quiet hours
    const morningIst = new Date('2026-12-21T06:00:00Z');
    const allowedMorning = await createNotificationIfEligible({
      userId: 'u-persona-moderate',
      type: 'HYDRATION',
      title: 'Morning Hydration',
      message: 'Should succeed at 11:30 IST',
      now: morningIst,
      dedupeSameTypeForDay: true,
    });
    expect(allowedMorning).toBe(true);

    // Same type later the same local day is deduplicated
    const dupSameType = await createNotificationIfEligible({
      userId: 'u-persona-moderate',
      type: 'HYDRATION',
      title: 'Morning Hydration Repeat',
      message: 'Should be deduplicated',
      now: new Date('2026-12-21T09:00:00Z'),
      dedupeSameTypeForDay: true,
    });
    expect(dupSameType).toBe(false);

    await query(`DELETE FROM fitness_notifications WHERE created_at >= '2026-12-21T00:00:00Z'`);
  });

  it('3. API verifies personalized briefings across all 4 seeded fitness personas', async () => {
    const loginPersona = async (email: string) => {
      const res = await request(app).post('/api/auth/login').send({ email, password: 'Password@123' });
      expect(res.status).toBe(200);
      return res.body.token as string;
    };

    const [gymTok, modTok, lowTok, intenseTok] = await Promise.all([
      loginPersona('karan.gym@smartbite.com'),
      loginPersona('pooja.moderate@smartbite.com'),
      loginPersona('suresh.low@smartbite.com'),
      loginPersona('vikas.intense@smartbite.com'),
    ]);

    const [gymRes, modRes, lowRes, intenseRes] = await Promise.all([
      request(app).get('/api/fitness/recommendations/daily').set('Authorization', `Bearer ${gymTok}`),
      request(app).get('/api/fitness/recommendations/daily').set('Authorization', `Bearer ${modTok}`),
      request(app).get('/api/fitness/recommendations/daily').set('Authorization', `Bearer ${lowTok}`),
      request(app).get('/api/fitness/recommendations/daily').set('Authorization', `Bearer ${intenseTok}`),
    ]);

    expect(gymRes.status).toBe(200);
    expect(gymRes.body.briefing.disclaimer).toBe(PERSISTENT_DISCLAIMER);
    expect(gymRes.body.briefing.foodContext?.recommendedCategories).toContain('High Protein');

    expect(modRes.status).toBe(200);
    expect(modRes.body.briefing.stepGoal.targetSteps).toBeGreaterThanOrEqual(5500);
    expect(modRes.body.briefing.stepGoal.targetSteps).toBeLessThan(8000);

    expect(lowRes.status).toBe(200);
    expect(lowRes.body.briefing.stepGoal.targetSteps).toBeLessThan(5000);

    expect(intenseRes.status).toBe(200);
    const recSec = intenseRes.body.briefing.sections.find((s: any) => s.type === 'RECOVERY');
    const workSec = intenseRes.body.briefing.sections.find((s: any) => s.type === 'WORKOUT');
    expect(recSec).toBeDefined();
    expect(workSec).toBeUndefined();
  });
});
