import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { evaluateFoodAllergenSafety } from '../src/utils/foodNutrition';

jest.setTimeout(30000);

describe('Phase 3 — Food Recommendations, Unknown Allergens & Privacy Isolation', () => {
  const email = `p3-${uuidv4().slice(0, 8)}@test.smartbite.local`;
  const phone = `98${Math.floor(10000000 + Math.random() * 89999999)}`;
  let userId = '';
  let customerToken = '';
  let restaurantOwnerToken = '';
  let dairyRestaurantId = '';

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Allergy Test User',
        email,
        phone,
        password: 'Password@123',
        role: 'CUSTOMER',
      });
    userId = regRes.body.user.id;
    customerToken = regRes.body.token;

    // Create profile with Dairy allergy + Vegan/Vegetarian preference
    await request(app)
      .post('/api/fitness/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        name: 'Allergy Test User',
        age: 29,
        height: 170,
        weight: 66,
        fitnessGoal: 'MUSCLE_BUILDING',
        activityLevelInput: 'MODERATELY_ACTIVE',
        averageDailySteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutFrequency: 4,
        dietaryPreference: 'VEGETARIAN',
        sleepDuration: 7.5,
        waterIntake: 2.5,
        allergies: ['Dairy / Milk'],
        likedFoods: ['Salad', 'Sprouts'],
        fitnessFoodSuggestionsEnabled: true,
      });

    // Spice Garden India (rest-01) has dairy & non-dairy items, plus food-05 (allergens NULL -> unknown)
    const restRes = await query<{ id: string }>(
      `SELECT DISTINCT restaurant_id AS id FROM food_items WHERE id = 'food-01' LIMIT 1`
    );
    dairyRestaurantId = restRes.rows[0].id;

    const ownerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'spice@smartbite.com', password: 'Password@123' });
    restaurantOwnerToken = ownerLogin.body.token;
  });

  afterAll(async () => {
    if (userId) {
      await query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('1. Marks NULL allergens strictly as unknown (never safe)', () => {
    const nullResult = evaluateFoodAllergenSafety(['Dairy'], null);
    expect(nullResult.allergenStatus).toBe('unknown');
    expect(nullResult.itemAllergens).toBeNull();
    expect(nullResult.hasAllergyConflict).toBe(false);

    const emptyKnown = evaluateFoodAllergenSafety(['Dairy'], []);
    expect(emptyKnown.allergenStatus).toBe('known');
    expect(emptyKnown.hasAllergyConflict).toBe(false);

    const conflictResult = evaluateFoodAllergenSafety(['Dairy / Milk'], ['Dairy']);
    expect(conflictResult.allergenStatus).toBe('known');
    expect(conflictResult.hasAllergyConflict).toBe(true);
    expect(conflictResult.matchedAllergens).toContain('Dairy / Milk');
  });

  it('2. Excludes allergy-matching and unknown-allergen dishes from restaurant recommendations and flags them in safetyMap', async () => {
    // Test FitBite Kitchen (rest containing food-08 chicken/sesame, food-09 paneer/dairy, food-10 avocado salad vegan [])
    const fitRestRes = await query<{ restaurant_id: string }>(
      `SELECT restaurant_id FROM food_items WHERE id = 'food-09' LIMIT 1`
    );
    const fitRestId = fitRestRes.rows[0].restaurant_id;

    const recRes = await request(app)
      .get(`/api/fitness/restaurants/${fitRestId}/recommendations`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(recRes.status).toBe(200);
    expect(recRes.body.success).toBe(true);

    const recIds = recRes.body.recommendedItems.map((i: any) => i.id);
    // food-09 contains Dairy (matches user allergy 'Dairy / Milk') -> MUST NOT be recommended
    expect(recIds).not.toContain('food-09');
    // food-08 is Chicken (non-veg, conflicts with VEGETARIAN) -> MUST NOT be recommended
    expect(recIds).not.toContain('food-08');
    // food-10 Avocado Sprout Salad is vegetarian & [] allergens -> SAFE to recommend
    expect(recIds).toContain('food-10');

    // Safety map must flag food-09 conflict for pre-cart confirmation
    expect(recRes.body.itemSafetyMap['food-09'].hasAllergyConflict).toBe(true);
    expect(recRes.body.itemSafetyMap['food-09'].warningMessage).toContain('Confirm');

    // Check unknown allergen item (food-05 belongs to rest-02)
    const unknownItemRest = await query<{ restaurant_id: string }>(
      `SELECT restaurant_id FROM food_items WHERE id = 'food-05' LIMIT 1`
    );
    const unknownRestId = unknownItemRest.rows[0].restaurant_id;

    const rest2RecRes = await request(app)
      .get(`/api/fitness/restaurants/${unknownRestId}/recommendations`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(rest2RecRes.status).toBe(200);
    expect(rest2RecRes.body.itemSafetyMap['food-05'].allergenStatus).toBe('unknown');
    expect(rest2RecRes.body.itemSafetyMap['food-05'].warningMessage).toContain('unknown');
    const rest2RecIds = rest2RecRes.body.recommendedItems.map((i: any) => i.id);
    expect(rest2RecIds).not.toContain('food-05');
  });

  it('3. Exposes ingredients, approx_calories, and allergen_status on menu endpoint without leaking customer health profile', async () => {
    const unknownItemRest = await query<{ restaurant_id: string }>(
      `SELECT restaurant_id FROM food_items WHERE id = 'food-05' LIMIT 1`
    );
    const unknownRestId = unknownItemRest.rows[0].restaurant_id;

    const menuRes1 = await request(app).get(`/api/restaurants/${dairyRestaurantId}`);
    expect(menuRes1.status).toBe(200);
    const paneer = menuRes1.body.menuItems.find((m: any) => m.id === 'food-01');
    expect(Array.isArray(paneer.ingredients)).toBe(true);
    expect(typeof paneer.approx_calories).toBe('number');
    expect(paneer.allergen_status).toBe('known');

    const menuRes2 = await request(app).get(`/api/restaurants/${unknownRestId}`);
    expect(menuRes2.status).toBe(200);
    const noodles = menuRes2.body.menuItems.find((m: any) => m.id === 'food-05');
    expect(noodles.allergens).toBeNull();
    expect(noodles.allergen_status).toBe('unknown');

    // Restaurant operator MUST NOT access customer fitness profile or recommendations
    const opForbidden = await request(app)
      .get('/api/fitness/profile')
      .set('Authorization', `Bearer ${restaurantOwnerToken}`);
    expect(opForbidden.status).toBe(403);

    const opRecForbidden = await request(app)
      .get(`/api/fitness/restaurants/${dairyRestaurantId}/recommendations`)
      .set('Authorization', `Bearer ${restaurantOwnerToken}`);
    expect(opRecForbidden.status).toBe(403);
  });
});
