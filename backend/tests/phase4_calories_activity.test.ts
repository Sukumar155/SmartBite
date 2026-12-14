import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { buildFriendlyActivityIdeas } from '../src/utils/mealActivityHelper';

jest.setTimeout(30000);

describe('Phase 4 — Post-Delivery Calorie Check-In & Safe Friendly Activity Ideas', () => {
  const email = `p4-${uuidv4().slice(0, 8)}@test.smartbite.local`;
  const phone = `97${Math.floor(10000000 + Math.random() * 89999999)}`;
  let userId = '';
  let token = '';
  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Phase4 User',
        email,
        phone,
        password: 'Password@123',
        role: 'CUSTOMER',
      });
    userId = regRes.body.user.id;
    token = regRes.body.token;
  });

  afterAll(async () => {
    for (const oid of createdOrderIds) {
      await query('DELETE FROM meal_intake_logs WHERE order_id = $1', [oid]);
      await query('DELETE FROM order_items WHERE order_id = $1', [oid]);
      await query('DELETE FROM orders WHERE id = $1', [oid]);
    }
    if (userId) {
      await query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('1. Hides activity ideas for under-18 users, underweight (BMI < 18.5) users, and opt-outs, and caps duration <= 30 min', () => {
    const minorResult = buildFriendlyActivityIdeas({
      age: 16,
      weight: 60,
      height: 168,
      activitySuggestionsEnabled: true,
    });
    expect(minorResult.hidden).toBe(true);
    expect(minorResult.ideas).toEqual([]);

    const underweightResult = buildFriendlyActivityIdeas({
      age: 25,
      weight: 45,
      height: 170, // BMI ~15.6 < 18.5
      activitySuggestionsEnabled: true,
    });
    expect(underweightResult.hidden).toBe(true);
    expect(underweightResult.ideas).toEqual([]);

    const optOutResult = buildFriendlyActivityIdeas({
      age: 28,
      weight: 68,
      height: 172,
      activitySuggestionsEnabled: false,
    });
    expect(optOutResult.hidden).toBe(true);
    expect(optOutResult.ideas).toEqual([]);

    const eligibleResult = buildFriendlyActivityIdeas({
      age: 28,
      weight: 68,
      height: 172, // BMI ~23.0
      activitySuggestionsEnabled: true,
      preferredActivities: ['Brisk walking'],
    });
    expect(eligibleResult.hidden).toBe(false);
    expect(eligibleResult.ideas.length).toBeGreaterThanOrEqual(2);
    for (const idea of eligibleResult.ideas) {
      expect(idea.durationMinutes).toBeLessThanOrEqual(30);
    }
  });

  it('2. Calculates calories from portions on a delivered order and respects adult vs minor/opt-out rules', async () => {
    const foodRes = await query<{ id: string; restaurant_id: string; name: string; price: string; approx_calories: number }>(
      `SELECT id, restaurant_id, name, price, approx_calories FROM food_items WHERE id = 'food-01' LIMIT 1`
    );
    const food = foodRes.rows[0];
    const orderId = `ord-p4-${uuidv4().slice(0, 8)}`;
    createdOrderIds.push(orderId);

    await query(
      `INSERT INTO orders (
         id, order_number, customer_id, restaurant_id, status,
         delivery_address_snapshot, item_total, subtotal, total_amount, payment_method, payment_status
       ) VALUES (
         $1, $2, $3, $4, 'DELIVERED', '{"address_line1":"100 Main Rd"}'::jsonb, $5, $5, $5, 'COD', 'PAID'
       )`,
      [orderId, `SB-P4-${Date.now()}`, userId, food.restaurant_id, Number(food.price)]
    );

    await query(
      `INSERT INTO order_items (
         id, order_id, food_item_id, item_name_snapshot, item_price_snapshot, price_snapshot, quantity, subtotal
       ) VALUES ($1, $2, $3, $4, $5, $5, 2, $6)`,
      [`oi-p4-${uuidv4().slice(0, 8)}`, orderId, food.id, food.name, Number(food.price), Number(food.price) * 2]
    );

    // Adult eligible profile
    await request(app)
      .post('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Phase4 Adult',
        age: 30,
        height: 172,
        weight: 68,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        sleepDuration: 7.5,
        waterIntake: 2.5,
        activitySuggestionsEnabled: true,
      });

    // Log half portions (2 ordered * 0.5 portion = 1 serving of food-01 = 490 kcal)
    const logRes = await request(app)
      .post('/api/fitness/meal-intake')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId,
        items: [{ foodItemId: food.id, portionFraction: 0.5 }],
      });

    expect(logRes.status).toBe(200);
    expect(logRes.body.mealLog.totalEstimatedCalories).toBe(Number(food.approx_calories));
    expect(logRes.body.activityIdeasHidden).toBe(false);
    expect(logRes.body.activityIdeas.length).toBeGreaterThan(0);

    // Switch profile to age 16 -> activity ideas MUST become hidden
    await request(app)
      .put('/api/fitness/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Phase4 Teen',
        age: 16,
        height: 170,
        weight: 60,
        fitnessGoal: 'GENERAL_FITNESS',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        sleepDuration: 8,
        waterIntake: 2.5,
        activitySuggestionsEnabled: true,
      });

    const getOrderLogRes = await request(app)
      .get(`/api/fitness/meal-intake/order/${orderId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(getOrderLogRes.status).toBe(200);
    expect(getOrderLogRes.body.activityIdeasHidden).toBe(true);
    expect(getOrderLogRes.body.activityIdeas).toEqual([]);
  });
});
