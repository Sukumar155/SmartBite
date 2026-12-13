import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

// Fresh PGlite databases take ~90s for migrations + ~35s for seeding because
// DDL runs in single-threaded WASM. Real Postgres is far faster.
jest.setTimeout(240000);

const REQUIRED_TABLES = [
  'schema_migrations',
  'users',
  'otp_codes',
  'refresh_tokens',
  'external_identities',
  'user_addresses',
  'addresses',
  'audit_events',
  'restaurants',
  'categories',
  'food_items',
  'menu_tags',
  'food_item_tags',
  'favorites',
  'carts',
  'cart_items',
  'orders',
  'order_items',
  'order_status_history',
  'payments',
  'payment_events',
  'refunds',
  'delivery_partners',
  'delivery_assignments',
  'delivery_locations',
  'coupons',
  'coupon_redemptions',
  'reviews',
  'support_tickets',
  'ticket_messages',
  'notifications',
  'device_tokens',
  'fitness_profiles',
  'daily_activity',
  'workout_history',
  'fitness_goals',
  'fitness_recommendations',
  'fitness_progress',
  'notification_preferences',
  'fitness_input_snapshots',
  'fitness_target_history',
  'fitness_notifications',
];

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 240000);

describe('Database Schema Hardening, Constraints & Seeding Tests', () => {
  it('1. All required tables and orderable_restaurants view exist', async () => {
    const tablesRes = await query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const existingTables = new Set(tablesRes.rows.map((r) => r.table_name));

    for (const table of REQUIRED_TABLES) {
      expect(existingTables.has(table)).toBe(true);
    }

    const viewRes = await query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.views
       WHERE table_schema = 'public' AND table_name = 'orderable_restaurants'`
    );
    expect(viewRes.rows.length).toBe(1);
  });

  it('2. Every table has created_at and updated_at as TIMESTAMPTZ', async () => {
    const colRes = await query<{ table_name: string; column_name: string; data_type: string }>(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = ANY($1)
         AND column_name IN ('created_at', 'updated_at')`,
      [REQUIRED_TABLES]
    );

    const map = new Map<string, Map<string, string>>();
    for (const row of colRes.rows) {
      if (!map.has(row.table_name)) map.set(row.table_name, new Map());
      map.get(row.table_name)!.set(row.column_name, row.data_type);
    }

    for (const table of REQUIRED_TABLES) {
      const cols = map.get(table);
      expect(cols?.get('created_at')).toBe('timestamp with time zone');
      expect(cols?.get('updated_at')).toBe('timestamp with time zone');
    }
  });

  it('3. Money columns use NUMERIC(12,2) and never FLOAT', async () => {
    const moneyCols = await query<{
      table_name: string;
      column_name: string;
      data_type: string;
      numeric_precision: number;
      numeric_scale: number;
    }>(
      `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND (
           (table_name = 'food_items' AND column_name IN ('price', 'discount')) OR
           (table_name = 'orders' AND column_name IN ('item_total', 'subtotal', 'packaging_fee', 'delivery_fee', 'platform_fee', 'gst_amount', 'tax', 'discount_amount', 'discount', 'total_amount')) OR
           (table_name = 'order_items' AND column_name IN ('item_price_snapshot', 'price_snapshot', 'discount_snapshot', 'subtotal')) OR
           (table_name = 'payments' AND column_name = 'amount') OR
           (table_name = 'refunds' AND column_name = 'amount') OR
           (table_name = 'delivery_assignments' AND column_name IN ('estimated_earnings', 'earnings'))
         )`
    );

    expect(moneyCols.rows.length).toBeGreaterThanOrEqual(18);
    for (const col of moneyCols.rows) {
      expect(col.data_type).toBe('numeric');
      expect(col.numeric_precision).toBe(12);
      expect(col.numeric_scale).toBe(2);
    }
  });

  it('4. Rejects duplicate unique keys (coupon code, user email/phone, payment_events, daily_activity, reviews)', async () => {
    // Duplicate coupon code
    await expect(
      query(
        `INSERT INTO coupons (id, code, discount_type, discount_value)
         VALUES ('c-dup-test', 'WELCOME50', 'FLAT', 50.00)`
      )
    ).rejects.toThrow();

    // Duplicate user email
    await expect(
      query(
        `INSERT INTO users (id, name, email, phone, password_hash, role)
         VALUES ('u-dup-email', 'Dup', 'rahul@gmail.com', '+919999900001', 'hash', 'CUSTOMER')`
      )
    ).rejects.toThrow();

    // Duplicate payment_events.gateway_event_id
    await expect(
      query(
        `INSERT INTO payment_events (id, payment_id, gateway_event_id, payload)
         VALUES ('pe-dup-test', 'pay-01', 'evt_rzp_9001', '{}'::jsonb)`
      )
    ).rejects.toThrow();

    // Duplicate reviews (order_id, target_type)
    await expect(
      query(
        `INSERT INTO reviews (id, order_id, customer_id, restaurant_id, target_type, restaurant_rating)
         VALUES ('rev-dup-test', 'order-demo-02', 'u-customer-02', 'rest-dosa-house', 'restaurant', 5)`
      )
    ).rejects.toThrow();

    // Duplicate daily_activity (user_id, date, source)
    const existingAct = await query<{ user_id: string; date: string; source: string }>(
      `SELECT user_id, date::text AS date, source FROM daily_activity WHERE id = 'act-gym-01'`
    );
    expect(existingAct.rows.length).toBe(1);
    const row = existingAct.rows[0];
    await expect(
      query(
        `INSERT INTO daily_activity (id, user_id, date, steps, source)
         VALUES ('act-dup-test', $1, $2, 5000, $3)`,
        [row.user_id, row.date, row.source]
      )
    ).rejects.toThrow();
  });

  it('5. Enforces CHECK constraints (rating of 6, negative price, bad statuses, invalid coords, bad steps/sleep)', async () => {
    // Rating of 6 rejected on reviews
    await expect(
      query(
        `INSERT INTO reviews (id, order_id, customer_id, restaurant_id, target_type, restaurant_rating)
         VALUES ('rev-bad-rating', 'order-demo-01', 'u-customer-01', 'rest-spice-junction', 'restaurant', 6)`
      )
    ).rejects.toThrow();

    // Negative price rejected on food_items
    await expect(
      query(
        `INSERT INTO food_items (id, restaurant_id, name, price)
         VALUES ('food-bad-price', 'rest-spice-junction', 'Negative Dish', -10.00)`
      )
    ).rejects.toThrow();

    // Invalid order status rejected
    await expect(
      query(
        `INSERT INTO orders (
           id, order_number, customer_id, restaurant_id, delivery_address_snapshot,
           status, item_total, total_amount, payment_method, payment_status
         ) VALUES (
           'ord-bad-status', 'SB-BAD-01', 'u-customer-01', 'rest-spice-junction', '{}'::jsonb,
           'UNKNOWN_STATUS', 100.00, 100.00, 'UPI', 'PENDING'
         )`
      )
    ).rejects.toThrow();

    // Invalid latitude (> 90) rejected
    await expect(
      query(
        `INSERT INTO addresses (id, user_id, address_line, city, state, pincode, latitude, longitude)
         VALUES ('addr-bad-lat', 'u-customer-01', 'Line 1', 'Bengaluru', 'KA', '560001', 95.0, 77.6)`
      )
    ).rejects.toThrow();

    // Out-of-range steps (> 150000) and sleep (> 24) rejected
    await expect(
      query(
        `INSERT INTO daily_activity (id, user_id, date, steps, source)
         VALUES ('act-bad-steps', 'u-persona-gym', '2025-01-01', 250000, 'MANUAL')`
      )
    ).rejects.toThrow();

    await expect(
      query(
        `INSERT INTO daily_activity (id, user_id, date, sleep_hours, source)
         VALUES ('act-bad-sleep', 'u-persona-gym', '2025-01-02', 30.0, 'MANUAL')`
      )
    ).rejects.toThrow();
  });

  it('6. Enforces foreign keys with deliberate RESTRICT and CASCADE behaviors', async () => {
    // Non-existent customer_id rejected
    await expect(
      query(
        `INSERT INTO orders (
           id, order_number, customer_id, restaurant_id, delivery_address_snapshot,
           status, item_total, total_amount, payment_method, payment_status
         ) VALUES (
           'ord-bad-fk', 'SB-BAD-FK', 'u-does-not-exist', 'rest-spice-junction', '{}'::jsonb,
           'PLACED', 100.00, 100.00, 'UPI', 'PENDING'
         )`
      )
    ).rejects.toThrow();

    // ON DELETE RESTRICT prevents deleting an order that has payments/order_items
    await expect(query(`DELETE FROM orders WHERE id = 'order-demo-01'`)).rejects.toThrow();

    // ON DELETE CASCADE deletes user-owned fitness data when user is deleted
    const tempUserId = 'u-temp-cascade-test';
    await query(
      `INSERT INTO users (id, name, email, phone, password_hash, role)
       VALUES ($1, 'Cascade Test', 'cascade.test@smartbite.com', '+919999900099', 'hash', 'CUSTOMER')
       ON CONFLICT (id) DO NOTHING`,
      [tempUserId]
    );
    await query(
      `INSERT INTO fitness_profiles (
         id, user_id, name, age, height, weight, fitness_goal, activity_level_input,
         average_daily_steps, gym_status, sleep_duration, water_intake
       ) VALUES (
         'fp-temp-cascade', $1, 'Cascade Test', 30, 170, 70, 'GENERAL_FITNESS', 'MODERATELY_ACTIVE',
         5000, 'NON_GYM', 7.5, 2.0
       )`,
      [tempUserId]
    );
    await query(
      `INSERT INTO daily_activity (id, user_id, date, steps, source)
       VALUES ('act-temp-cascade', $1, '2025-02-01', 5100, 'MANUAL')`,
      [tempUserId]
    );

    await query(`DELETE FROM users WHERE id = $1`, [tempUserId]);

    const profAfter = await query(`SELECT id FROM fitness_profiles WHERE user_id = $1`, [tempUserId]);
    const actAfter = await query(`SELECT id FROM daily_activity WHERE user_id = $1`, [tempUserId]);
    expect(profAfter.rows.length).toBe(0);
    expect(actAfter.rows.length).toBe(0);
  });

  it('7. Preserves NULL steps as NULL (distinct from 0)', async () => {
    const testId = 'act-null-steps-check';
    await query(`DELETE FROM daily_activity WHERE id = $1`, [testId]);

    try {
      await query(
        `INSERT INTO daily_activity (id, user_id, date, steps, water_intake, source)
         VALUES ($1, 'u-persona-moderate', '2025-03-01', NULL, 2.5, 'MANUAL')`,
        [testId]
      );

      const res = await query<{ steps: number | null; water_intake: string }>(
        `SELECT steps, water_intake FROM daily_activity WHERE id = $1`,
        [testId]
      );
      expect(res.rows.length).toBe(1);
      expect(res.rows[0].steps).toBeNull();
      expect(res.rows[0].steps).not.toBe(0);
      expect(Number(res.rows[0].water_intake)).toBe(2.5);
    } finally {
      await query(`DELETE FROM daily_activity WHERE id = $1`, [testId]);
    }
  });

  it('8. Seeding is idempotent and creates 14 days of fitness data for all 4 personas plus schema_migrations tracking', async () => {
    const migRes = await query<{ version: string }>(`SELECT version FROM schema_migrations ORDER BY version`);
    expect(migRes.rows.length).toBeGreaterThanOrEqual(4);

    // Run seed twice and ensure counts remain exact
    await seedDatabase();

    const personaIds = ['u-persona-gym', 'u-persona-moderate', 'u-persona-low', 'u-persona-intense'];
    for (const uid of personaIds) {
      const countRes = await query<{ cnt: string }>(
        `SELECT COUNT(*) AS cnt FROM daily_activity WHERE user_id = $1`,
        [uid]
      );
      expect(parseInt(countRes.rows[0].cnt, 10)).toBe(14);
    }

    // Verify NULL steps preserved in seeded moderate & low personas
    const nullStepsRes = await query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM daily_activity WHERE user_id IN ('u-persona-moderate', 'u-persona-low') AND steps IS NULL`
    );
    expect(parseInt(nullStepsRes.rows[0].cnt, 10)).toBeGreaterThanOrEqual(2);

    // Verify all 7 menu tags exist
    const tagsRes = await query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM menu_tags`);
    expect(parseInt(tagsRes.rows[0].cnt, 10)).toBeGreaterThanOrEqual(7);
  });
});
