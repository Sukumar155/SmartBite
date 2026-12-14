import fs from 'fs';
import path from 'path';
import { DbClient, query, transaction } from './index.js';
import { resolveIndianLocationCoordinates } from '../data/indianLocations.js';
import { calculateDistanceKm } from '../services/locationService.js';

interface MigrationStep {
  version: string;
  name: string;
  up: (client: DbClient) => Promise<void>;
}

function splitSqlStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function addConstraintIfMissing(
  client: DbClient,
  tableName: string,
  constraintName: string,
  definitionSql: string
): Promise<void> {
  const existing = await client.query<{ conname: string }>(
    `SELECT c.conname
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND t.relname = $1 AND c.conname = $2`,
    [tableName, constraintName]
  );

  if (existing.rows.length === 0) {
    await client.query(`ALTER TABLE ${tableName} ADD CONSTRAINT ${constraintName} ${definitionSql}`);
  }
}

async function ensureForeignKeyDeleteRule(
  client: DbClient,
  tableName: string,
  columnName: string,
  refTable: string,
  refColumn: string,
  expectedRule: 'RESTRICT' | 'CASCADE' | 'SET NULL',
  constraintName: string
): Promise<void> {
  const ruleCharMap: Record<'RESTRICT' | 'CASCADE' | 'SET NULL', string> = {
    RESTRICT: 'r',
    CASCADE: 'c',
    'SET NULL': 'n',
  };
  const expectedChar = ruleCharMap[expectedRule];

  const existing = await client.query<{ conname: string; confdeltype: string }>(
    `SELECT c.conname, c.confdeltype::text AS confdeltype
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
     WHERE n.nspname = 'public'
       AND t.relname = $1
       AND c.contype = 'f'
       AND array_length(c.conkey, 1) = 1
       AND a.attname = $2`,
    [tableName, columnName]
  );

  if (existing.rows.length > 0) {
    const current = existing.rows[0];
    if (current.confdeltype === expectedChar) {
      return;
    }
    await client.query(`ALTER TABLE ${tableName} DROP CONSTRAINT ${current.conname}`);
  }

  await client.query(
    `ALTER TABLE ${tableName}
     ADD CONSTRAINT ${constraintName}
     FOREIGN KEY (${columnName}) REFERENCES ${refTable}(${refColumn}) ON DELETE ${expectedRule}`
  );
}

export async function backfillAddresses(client: DbClient): Promise<void> {
  // Normalize missing locality on legacy user_addresses rows before syncing so both tables match identically
  await client.query(`
    UPDATE user_addresses
    SET locality = COALESCE(locality, landmark, address_line2),
        updated_at = NOW()
    WHERE locality IS NULL
      AND COALESCE(landmark, address_line2) IS NOT NULL
  `);

  await client.query(`
    INSERT INTO addresses (
      id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default, created_at, updated_at
    )
    SELECT
      ua.id,
      ua.user_id,
      COALESCE(ua.label, 'Home'),
      ua.address_line1,
      ua.locality,
      ua.city,
      ua.state,
      ua.postal_code,
      ua.latitude,
      ua.longitude,
      COALESCE(ua.is_default, false),
      COALESCE(ua.created_at, NOW()),
      COALESCE(ua.updated_at, NOW())
    FROM user_addresses ua
    ON CONFLICT (id) DO UPDATE
    SET label = EXCLUDED.label,
        address_line = EXCLUDED.address_line,
        locality = EXCLUDED.locality,
        city = EXCLUDED.city,
        state = EXCLUDED.state,
        pincode = EXCLUDED.pincode,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        is_default = EXCLUDED.is_default,
        updated_at = EXCLUDED.updated_at
  `);

  await client.query(`
    INSERT INTO user_addresses (
      id, user_id, label, address_line1, locality, city, state, postal_code, latitude, longitude, is_default, created_at, updated_at
    )
    SELECT
      a.id,
      a.user_id,
      a.label,
      a.address_line,
      a.locality,
      a.city,
      a.state,
      a.pincode,
      a.latitude,
      a.longitude,
      a.is_default,
      COALESCE(a.created_at, NOW()),
      COALESCE(a.updated_at, NOW())
    FROM addresses a
    ON CONFLICT (id) DO NOTHING
  `);
}

export interface AddressRepairReport {
  userAddressesUpdated: number;
  addressesUpdated: number;
  totalRowsChanged: number;
  repairedAddressIds: string[];
}

export async function repairSavedAddressCoordinates(client: DbClient): Promise<AddressRepairReport> {
  const repairedIds = new Set<string>();
  let userAddressesUpdated = 0;
  let addressesUpdated = 0;

  const isMissingOrWrong = (
    latVal: unknown,
    lngVal: unknown,
    targetLat: number,
    targetLng: number
  ): boolean => {
    if (latVal === null || latVal === undefined || lngVal === null || lngVal === undefined) {
      return true;
    }
    const lat = Number(latVal);
    const lng = Number(lngVal);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
    if (lat === 0 && lng === 0) return true;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return true;
    return calculateDistanceKm(lat, lng, targetLat, targetLng) > 25;
  };

  const uaRows = await client.query<{
    id: string;
    state: string;
    city: string;
    latitude: number | string | null;
    longitude: number | string | null;
  }>(`SELECT id, state, city, latitude, longitude FROM user_addresses`);

  for (const row of uaRows.rows) {
    const resolved = resolveIndianLocationCoordinates(row.state || '', row.city || '');
    if (!resolved) continue;
    if (!isMissingOrWrong(row.latitude, row.longitude, resolved.latitude, resolved.longitude)) {
      continue;
    }

    await client.query(
      `UPDATE user_addresses
       SET state = $1, city = $2, latitude = $3, longitude = $4, updated_at = NOW()
       WHERE id = $5`,
      [resolved.canonicalState, resolved.canonicalCity, resolved.latitude, resolved.longitude, row.id]
    );
    userAddressesUpdated++;
    repairedIds.add(row.id);
  }

  const addrRows = await client.query<{
    id: string;
    state: string;
    city: string;
    latitude: number | string | null;
    longitude: number | string | null;
  }>(`SELECT id, state, city, latitude, longitude FROM addresses`);

  for (const row of addrRows.rows) {
    const resolved = resolveIndianLocationCoordinates(row.state || '', row.city || '');
    if (!resolved) continue;
    if (!isMissingOrWrong(row.latitude, row.longitude, resolved.latitude, resolved.longitude)) {
      continue;
    }

    await client.query(
      `UPDATE addresses
       SET state = $1, city = $2, latitude = $3, longitude = $4, updated_at = NOW()
       WHERE id = $5`,
      [resolved.canonicalState, resolved.canonicalCity, resolved.latitude, resolved.longitude, row.id]
    );
    addressesUpdated++;
    repairedIds.add(row.id);
  }

  return {
    userAddressesUpdated,
    addressesUpdated,
    totalRowsChanged: userAddressesUpdated + addressesUpdated,
    repairedAddressIds: Array.from(repairedIds),
  };
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: '001_create_tables',
    name: 'Create all baseline and newly required tables from schema.sql',
    up: async (client) => {
      const schemaPath = path.resolve(process.cwd(), 'src', 'db', 'schema.sql');
      const sql = fs.readFileSync(schemaPath, 'utf-8');
      const statements = splitSqlStatements(sql).filter((stmt) =>
        /^(CREATE TABLE IF NOT EXISTS)\b/i.test(stmt.replace(/^(--[^\n]*\n|\s)+/g, ''))
      );

      for (const statement of statements) {
        await client.query(statement);
      }
    },
  },
  {
    version: '002_additive_columns_and_money_precision',
    name: 'Add missing columns to existing tables, widen money columns to NUMERIC(12,2), and backfill defaults',
    up: async (client) => {
      const alterStatements = [
        // Users & Access
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata'`,
        `ALTER TABLE user_addresses ADD COLUMN IF NOT EXISTS locality VARCHAR(150)`,
        `ALTER TABLE user_addresses ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,

        // Restaurants & Menu
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS phone VARCHAR(30)`,
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS cuisine VARCHAR(150)`,
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS approval_state VARCHAR(30) NOT NULL DEFAULT 'PENDING'`,
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`,
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 2) DEFAULT 4.50`,
        `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`,
        `ALTER TABLE restaurants ALTER COLUMN min_order_amount TYPE NUMERIC(12, 2)`,

        `ALTER TABLE categories ADD COLUMN IF NOT EXISTS image TEXT`,
        `ALTER TABLE categories ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`,
        `ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,

        `ALTER TABLE food_items ADD COLUMN IF NOT EXISTS discount NUMERIC(12, 2) NOT NULL DEFAULT 0.00`,
        `ALTER TABLE food_items ADD COLUMN IF NOT EXISTS image TEXT`,
        `ALTER TABLE food_items ADD COLUMN IF NOT EXISTS dietary_label VARCHAR(50)`,
        `ALTER TABLE food_items ADD COLUMN IF NOT EXISTS prep_time_minutes INTEGER`,
        `ALTER TABLE food_items ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`,
        `ALTER TABLE food_items ALTER COLUMN price TYPE NUMERIC(12, 2)`,

        // Carts & Coupons
        `ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS instructions TEXT`,
        `ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS price_snapshot NUMERIC(12, 2)`,

        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS minimum_order NUMERIC(12, 2)`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS maximum_discount NUMERIC(12, 2)`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS start_date TIMESTAMPTZ`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS per_user_limit INTEGER NOT NULL DEFAULT 1`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`,
        `ALTER TABLE coupons ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE coupons ALTER COLUMN discount_value TYPE NUMERIC(12, 2)`,
        `ALTER TABLE coupons ALTER COLUMN min_order_amount TYPE NUMERIC(12, 2)`,
        `ALTER TABLE coupons ALTER COLUMN max_discount_amount TYPE NUMERIC(12, 2)`,

        // Orders, Order Items, Payments, Delivery
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_status VARCHAR(50)`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC(12, 2)`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS platform_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax NUMERIC(12, 2)`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount NUMERIC(12, 2)`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS placed_at TIMESTAMPTZ DEFAULT NOW()`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ`,
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ`,
        `ALTER TABLE orders ALTER COLUMN item_total TYPE NUMERIC(12, 2)`,
        `ALTER TABLE orders ALTER COLUMN packaging_fee TYPE NUMERIC(12, 2)`,
        `ALTER TABLE orders ALTER COLUMN delivery_fee TYPE NUMERIC(12, 2)`,
        `ALTER TABLE orders ALTER COLUMN gst_amount TYPE NUMERIC(12, 2)`,
        `ALTER TABLE orders ALTER COLUMN discount_amount TYPE NUMERIC(12, 2)`,
        `ALTER TABLE orders ALTER COLUMN total_amount TYPE NUMERIC(12, 2)`,

        `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS name_snapshot VARCHAR(255)`,
        `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS price_snapshot NUMERIC(12, 2)`,
        `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS discount_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0.00`,
        `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE order_items ALTER COLUMN item_price_snapshot TYPE NUMERIC(12, 2)`,
        `ALTER TABLE order_items ALTER COLUMN subtotal TYPE NUMERIC(12, 2)`,

        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(255)`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS failure_reason TEXT`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`,
        `ALTER TABLE payments ALTER COLUMN amount TYPE NUMERIC(12, 2)`,

        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS partner_id TEXT`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS pickup_latitude DOUBLE PRECISION`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS pickup_longitude DOUBLE PRECISION`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS drop_latitude DOUBLE PRECISION`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS drop_longitude DOUBLE PRECISION`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS earnings NUMERIC(12, 2)`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ`,
        `ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ`,
        `ALTER TABLE delivery_assignments ALTER COLUMN estimated_earnings TYPE NUMERIC(12, 2)`,

        `ALTER TABLE delivery_locations ADD COLUMN IF NOT EXISTS assignment_id TEXT`,
        `ALTER TABLE delivery_locations ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'live'`,
        `ALTER TABLE delivery_locations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE delivery_locations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,

        // Marketplace
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id TEXT`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS target_type VARCHAR(30) NOT NULL DEFAULT 'restaurant'`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS target_id TEXT`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS rating INTEGER`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS dimension_ratings JSONB`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS comment TEXT`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS moderation_state VARCHAR(30) NOT NULL DEFAULT 'APPROVED'`,
        `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,

        `ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS user_id TEXT`,
        `ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS category VARCHAR(50)`,
        `ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS assigned_to TEXT`,

        // Fitness timestamps & missing preference column
        `ALTER TABLE workout_history ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE fitness_recommendations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE fitness_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS fitness_food_suggestions_enabled BOOLEAN NOT NULL DEFAULT true`,
        `ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE fitness_input_snapshots ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE fitness_target_history ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
        `ALTER TABLE fitness_notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      ];

      for (const stmt of alterStatements) {
        await client.query(stmt);
      }

      // Safe additive backfills on existing rows
      await client.query(`
        UPDATE users
        SET status = CASE WHEN is_blocked THEN 'BLOCKED' ELSE 'ACTIVE' END
        WHERE status IS NULL OR (is_blocked = true AND status = 'ACTIVE')
      `);
      await client.query(`
        UPDATE restaurants
        SET approval_state = CASE WHEN is_approved THEN 'APPROVED' ELSE 'PENDING' END,
            rating = COALESCE(rating, avg_rating),
            cuisine = COALESCE(cuisine, array_to_string(cuisine_types, ', '))
      `);
      await client.query(`
        UPDATE food_items
        SET image = COALESCE(image, image_url),
            prep_time_minutes = COALESCE(prep_time_minutes, preparation_time_minutes),
            dietary_label = COALESCE(dietary_label, CASE WHEN is_veg THEN 'VEG' ELSE 'NON_VEG' END)
      `);
      await client.query(`
        UPDATE coupons
        SET minimum_order = COALESCE(minimum_order, min_order_amount),
            maximum_discount = COALESCE(maximum_discount, max_discount_amount),
            start_date = COALESCE(start_date, valid_from),
            end_date = COALESCE(end_date, valid_to),
            status = CASE WHEN is_active THEN 'ACTIVE' ELSE 'INACTIVE' END
      `);
      await client.query(`
        UPDATE orders
        SET order_status = COALESCE(order_status, status),
            subtotal = COALESCE(subtotal, item_total),
            tax = COALESCE(tax, gst_amount),
            discount = COALESCE(discount, discount_amount),
            placed_at = COALESCE(placed_at, created_at)
      `);
      await client.query(`
        UPDATE order_items
        SET name_snapshot = COALESCE(name_snapshot, item_name_snapshot),
            price_snapshot = COALESCE(price_snapshot, item_price_snapshot)
      `);
      await client.query(`
        UPDATE delivery_assignments
        SET earnings = COALESCE(earnings, estimated_earnings)
      `);
      await client.query(`
        UPDATE reviews
        SET user_id = COALESCE(user_id, customer_id),
            target_id = COALESCE(target_id, restaurant_id),
            rating = COALESCE(rating, restaurant_rating),
            comment = COALESCE(comment, restaurant_review)
      `);
      await client.query(`
        UPDATE support_tickets
        SET user_id = COALESCE(user_id, customer_id),
            category = COALESCE(category, issue_type),
            assigned_to = COALESCE(assigned_to, assigned_admin_id)
      `);
    },
  },
  {
    version: '003_constraints_and_foreign_keys',
    name: 'Harden CHECK constraints, UNIQUE constraints, and ON DELETE foreign key behaviors',
    up: async (client) => {
      // Expand users.role check constraint to include SUPPORT and lowercase role names
      const roleCheck = await client.query<{ conname: string; def: string }>(
        `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
         FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         WHERE t.relname = 'users' AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%role%'`
      );
      for (const row of roleCheck.rows) {
        if (!row.def.includes('SUPPORT')) {
          await client.query(`ALTER TABLE users DROP CONSTRAINT ${row.conname}`);
        }
      }
      await addConstraintIfMissing(
        client,
        'users',
        'chk_users_role_valid',
        `CHECK (role IN ('CUSTOMER', 'RESTAURANT_OWNER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPPORT', 'customer', 'restaurant', 'delivery', 'admin', 'support'))`
      );
      await addConstraintIfMissing(
        client,
        'users',
        'chk_users_status_valid',
        `CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING'))`
      );

      // Deliberate ON DELETE behaviors on core tables
      await ensureForeignKeyDeleteRule(client, 'audit_events', 'actor_id', 'users', 'id', 'SET NULL', 'fk_audit_events_actor');
      await ensureForeignKeyDeleteRule(client, 'orders', 'customer_id', 'users', 'id', 'RESTRICT', 'fk_orders_customer');
      await ensureForeignKeyDeleteRule(client, 'orders', 'restaurant_id', 'restaurants', 'id', 'RESTRICT', 'fk_orders_restaurant');
      await ensureForeignKeyDeleteRule(client, 'orders', 'delivery_partner_id', 'users', 'id', 'SET NULL', 'fk_orders_delivery_partner');
      await ensureForeignKeyDeleteRule(client, 'orders', 'address_id', 'user_addresses', 'id', 'SET NULL', 'fk_orders_address');
      await ensureForeignKeyDeleteRule(client, 'orders', 'coupon_id', 'coupons', 'id', 'SET NULL', 'fk_orders_coupon');
      await ensureForeignKeyDeleteRule(client, 'order_items', 'order_id', 'orders', 'id', 'RESTRICT', 'fk_order_items_order');
      await ensureForeignKeyDeleteRule(client, 'order_items', 'food_item_id', 'food_items', 'id', 'RESTRICT', 'fk_order_items_food_item');
      await ensureForeignKeyDeleteRule(client, 'payments', 'order_id', 'orders', 'id', 'RESTRICT', 'fk_payments_order');
      await ensureForeignKeyDeleteRule(client, 'delivery_assignments', 'order_id', 'orders', 'id', 'RESTRICT', 'fk_delivery_assignments_order');
      await ensureForeignKeyDeleteRule(client, 'delivery_assignments', 'delivery_partner_id', 'users', 'id', 'SET NULL', 'fk_delivery_assignments_user');
      await ensureForeignKeyDeleteRule(client, 'delivery_assignments', 'partner_id', 'delivery_partners', 'id', 'SET NULL', 'fk_delivery_assignments_partner');
      await ensureForeignKeyDeleteRule(client, 'delivery_locations', 'order_id', 'orders', 'id', 'RESTRICT', 'fk_delivery_locations_order');
      await ensureForeignKeyDeleteRule(client, 'delivery_locations', 'assignment_id', 'delivery_assignments', 'id', 'CASCADE', 'fk_delivery_locations_assignment');
      await ensureForeignKeyDeleteRule(client, 'delivery_locations', 'delivery_partner_id', 'users', 'id', 'SET NULL', 'fk_delivery_locations_partner');
      await ensureForeignKeyDeleteRule(client, 'reviews', 'order_id', 'orders', 'id', 'RESTRICT', 'fk_reviews_order');
      await ensureForeignKeyDeleteRule(client, 'reviews', 'customer_id', 'users', 'id', 'RESTRICT', 'fk_reviews_customer');
      await ensureForeignKeyDeleteRule(client, 'reviews', 'user_id', 'users', 'id', 'RESTRICT', 'fk_reviews_user');
      await ensureForeignKeyDeleteRule(client, 'reviews', 'restaurant_id', 'restaurants', 'id', 'RESTRICT', 'fk_reviews_restaurant');
      await ensureForeignKeyDeleteRule(client, 'reviews', 'delivery_partner_id', 'users', 'id', 'SET NULL', 'fk_reviews_delivery_partner');
      await ensureForeignKeyDeleteRule(client, 'support_tickets', 'customer_id', 'users', 'id', 'RESTRICT', 'fk_support_tickets_customer');
      await ensureForeignKeyDeleteRule(client, 'support_tickets', 'user_id', 'users', 'id', 'RESTRICT', 'fk_support_tickets_user');
      await ensureForeignKeyDeleteRule(client, 'support_tickets', 'order_id', 'orders', 'id', 'SET NULL', 'fk_support_tickets_order');
      await ensureForeignKeyDeleteRule(client, 'support_tickets', 'assigned_admin_id', 'users', 'id', 'SET NULL', 'fk_support_tickets_admin');
      await ensureForeignKeyDeleteRule(client, 'support_tickets', 'assigned_to', 'users', 'id', 'SET NULL', 'fk_support_tickets_assigned_to');
      await ensureForeignKeyDeleteRule(client, 'fitness_recommendations', 'input_snapshot_id', 'fitness_input_snapshots', 'id', 'SET NULL', 'fk_fitness_rec_snapshot');

      // Coordinate bounds & positive checks
      await addConstraintIfMissing(client, 'user_addresses', 'chk_user_addresses_lat', `CHECK (latitude BETWEEN -90 AND 90)`);
      await addConstraintIfMissing(client, 'user_addresses', 'chk_user_addresses_lng', `CHECK (longitude BETWEEN -180 AND 180)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_lat', `CHECK (latitude BETWEEN -90 AND 90)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_lng', `CHECK (longitude BETWEEN -180 AND 180)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_radius', `CHECK (delivery_radius_km > 0)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_min_order', `CHECK (min_order_amount >= 0)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_avg_rating', `CHECK (avg_rating BETWEEN 0 AND 5)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_rating', `CHECK (rating IS NULL OR (rating BETWEEN 0 AND 5))`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_rating_count', `CHECK (rating_count >= 0)`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_approval_state', `CHECK (approval_state IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'))`);
      await addConstraintIfMissing(client, 'restaurants', 'chk_restaurants_status', `CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED'))`);

      await addConstraintIfMissing(client, 'categories', 'chk_categories_status', `CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED'))`);
      await addConstraintIfMissing(client, 'food_items', 'chk_food_items_discount', `CHECK (discount >= 0)`);
      await addConstraintIfMissing(client, 'food_items', 'chk_food_items_prep_time', `CHECK (preparation_time_minutes >= 0)`);
      await addConstraintIfMissing(client, 'food_items', 'chk_food_items_prep_time_alias', `CHECK (prep_time_minutes IS NULL OR prep_time_minutes >= 0)`);
      await addConstraintIfMissing(client, 'cart_items', 'chk_cart_items_price_snapshot', `CHECK (price_snapshot IS NULL OR price_snapshot >= 0)`);

      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_min_order', `CHECK (min_order_amount >= 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_minimum_order', `CHECK (minimum_order IS NULL OR minimum_order >= 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_max_discount', `CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_maximum_discount', `CHECK (maximum_discount IS NULL OR maximum_discount >= 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_usage_limit', `CHECK (usage_limit > 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_per_user_limit', `CHECK (per_user_limit > 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_times_used', `CHECK (times_used >= 0)`);
      await addConstraintIfMissing(client, 'coupons', 'chk_coupons_status', `CHECK (status IN ('ACTIVE', 'INACTIVE', 'EXPIRED', 'EXHAUSTED'))`);

      await addConstraintIfMissing(
        client,
        'orders',
        'chk_orders_order_status',
        `CHECK (order_status IS NULL OR order_status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED'))`
      );
      await addConstraintIfMissing(client, 'orders', 'chk_orders_item_total', `CHECK (item_total >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_subtotal', `CHECK (subtotal IS NULL OR subtotal >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_packaging_fee', `CHECK (packaging_fee >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_delivery_fee', `CHECK (delivery_fee >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_platform_fee', `CHECK (platform_fee >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_gst_amount', `CHECK (gst_amount >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_tax', `CHECK (tax IS NULL OR tax >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_discount_amount', `CHECK (discount_amount >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_discount', `CHECK (discount IS NULL OR discount >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_total_amount', `CHECK (total_amount >= 0)`);
      await addConstraintIfMissing(client, 'orders', 'chk_orders_eta', `CHECK (estimated_delivery_minutes >= 0)`);

      await addConstraintIfMissing(client, 'order_items', 'chk_order_items_item_price', `CHECK (item_price_snapshot >= 0)`);
      await addConstraintIfMissing(client, 'order_items', 'chk_order_items_price_snapshot', `CHECK (price_snapshot IS NULL OR price_snapshot >= 0)`);
      await addConstraintIfMissing(client, 'order_items', 'chk_order_items_discount_snapshot', `CHECK (discount_snapshot >= 0)`);
      await addConstraintIfMissing(client, 'order_items', 'chk_order_items_subtotal', `CHECK (subtotal >= 0)`);

      await addConstraintIfMissing(client, 'payments', 'chk_payments_amount', `CHECK (amount >= 0)`);

      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_pickup_lat', `CHECK (pickup_latitude IS NULL OR (pickup_latitude BETWEEN -90 AND 90))`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_pickup_lng', `CHECK (pickup_longitude IS NULL OR (pickup_longitude BETWEEN -180 AND 180))`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_drop_lat', `CHECK (drop_latitude IS NULL OR (drop_latitude BETWEEN -90 AND 90))`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_drop_lng', `CHECK (drop_longitude IS NULL OR (drop_longitude BETWEEN -180 AND 180))`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_est_earnings', `CHECK (estimated_earnings >= 0)`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_earnings', `CHECK (earnings IS NULL OR earnings >= 0)`);
      await addConstraintIfMissing(client, 'delivery_assignments', 'chk_da_distance', `CHECK (distance_km >= 0)`);

      await addConstraintIfMissing(client, 'delivery_locations', 'chk_dl_lat', `CHECK (latitude BETWEEN -90 AND 90)`);
      await addConstraintIfMissing(client, 'delivery_locations', 'chk_dl_lng', `CHECK (longitude BETWEEN -180 AND 180)`);
      await addConstraintIfMissing(client, 'delivery_locations', 'chk_dl_speed', `CHECK (speed >= 0)`);
      await addConstraintIfMissing(client, 'delivery_locations', 'chk_dl_source', `CHECK (source IN ('live', 'simulated', 'LIVE', 'SIMULATED'))`);

      await addConstraintIfMissing(client, 'reviews', 'chk_reviews_target_type', `CHECK (target_type IN ('restaurant', 'delivery_partner'))`);
      await addConstraintIfMissing(client, 'reviews', 'chk_reviews_rating', `CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5))`);
      await addConstraintIfMissing(client, 'reviews', 'chk_reviews_moderation', `CHECK (moderation_state IN ('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED'))`);
      await addConstraintIfMissing(client, 'reviews', 'uq_reviews_order_target', `UNIQUE (order_id, target_type)`);

      // Fitness plausible ranges & unique constraints
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_age_range', `CHECK (age BETWEEN 10 AND 120)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_height_range', `CHECK (height BETWEEN 50 AND 280)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_weight_range', `CHECK (weight BETWEEN 20 AND 400)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_steps_range', `CHECK (average_daily_steps BETWEEN 0 AND 150000)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_freq_range', `CHECK (workout_frequency BETWEEN 0 AND 14)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_sleep_range', `CHECK (sleep_duration BETWEEN 0 AND 24)`);
      await addConstraintIfMissing(client, 'fitness_profiles', 'chk_fp_water_range', `CHECK (water_intake BETWEEN 0 AND 20)`);

      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_steps_range', `CHECK (steps IS NULL OR (steps BETWEEN 0 AND 150000))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_calories_range', `CHECK (calories_burned IS NULL OR (calories_burned BETWEEN 0 AND 20000))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_active_min_range', `CHECK (active_minutes IS NULL OR (active_minutes BETWEEN 0 AND 1440))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_distance_range', `CHECK (distance IS NULL OR (distance BETWEEN 0 AND 200))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_water_range', `CHECK (water_intake IS NULL OR (water_intake BETWEEN 0 AND 20))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_sleep_range', `CHECK (sleep_hours IS NULL OR (sleep_hours BETWEEN 0 AND 24))`);
      await addConstraintIfMissing(client, 'daily_activity', 'chk_da_workout_min_range', `CHECK (workout_minutes IS NULL OR (workout_minutes BETWEEN 0 AND 720))`);

      await addConstraintIfMissing(client, 'workout_history', 'chk_wh_duration_range', `CHECK (duration_minutes BETWEEN 1 AND 720)`);
      await addConstraintIfMissing(client, 'fitness_goals', 'chk_fg_target_nonneg', `CHECK (target_value >= 0)`);
      await addConstraintIfMissing(client, 'fitness_goals', 'chk_fg_dates', `CHECK (end_date IS NULL OR end_date >= start_date)`);
      await addConstraintIfMissing(client, 'fitness_recommendations', 'uq_fitness_rec_user_date_type_ver', `UNIQUE (user_id, date, recommendation_type, rule_version)`);
      await addConstraintIfMissing(client, 'fitness_progress', 'chk_fprog_target_nonneg', `CHECK (target_value >= 0)`);
      await addConstraintIfMissing(client, 'fitness_progress', 'chk_fprog_actual_nonneg', `CHECK (actual_value IS NULL OR actual_value >= 0)`);
      await addConstraintIfMissing(client, 'fitness_progress', 'chk_fprog_pct_nonneg', `CHECK (completion_percent IS NULL OR completion_percent >= 0)`);
      await addConstraintIfMissing(client, 'fitness_progress', 'chk_fprog_baseline_nonneg', `CHECK (baseline_value IS NULL OR baseline_value >= 0)`);
      await addConstraintIfMissing(client, 'notification_preferences', 'chk_np_daily_limit', `CHECK (daily_limit BETWEEN 1 AND 50)`);
      await addConstraintIfMissing(client, 'fitness_target_history', 'chk_fth_old_nonneg', `CHECK (old_target IS NULL OR old_target >= 0)`);
      await addConstraintIfMissing(client, 'fitness_target_history', 'chk_fth_new_nonneg', `CHECK (new_target >= 0)`);
    },
  },
  {
    version: '004_indexes_views_and_comments',
    name: 'Create all performance indexes, orderability view, and documentation comments',
    up: async (client) => {
      const schemaPath = path.resolve(process.cwd(), 'src', 'db', 'schema.sql');
      const sql = fs.readFileSync(schemaPath, 'utf-8');
      const statements = splitSqlStatements(sql).filter((stmt) =>
        /^(CREATE (UNIQUE )?INDEX IF NOT EXISTS|CREATE OR REPLACE VIEW|COMMENT ON)\b/i.test(
          stmt.replace(/^(--[^\n]*\n|\s)+/g, '')
        )
      );

      for (const statement of statements) {
        await client.query(statement);
      }
    },
  },
  {
    version: '005_backfill_addresses_sync',
    name: 'Backfill addresses and user_addresses symmetrically so both tables stay identical',
    up: async (client) => {
      await backfillAddresses(client);
    },
  },
  {
    version: '006_normalize_addresses_locality_sync',
    name: 'Normalize legacy user_addresses.locality before syncing addresses and user_addresses',
    up: async (client) => {
      await backfillAddresses(client);
    },
  },
  {
    version: '007_repair_address_coordinates',
    name: 'Repair missing or clearly wrong coordinates on saved addresses without overwriting valid ones',
    up: async (client) => {
      const summary = await repairSavedAddressCoordinates(client);
      console.log(
        `[Address Repair] Updated ${summary.userAddressesUpdated} user_addresses rows and ${summary.addressesUpdated} addresses rows (${summary.repairedAddressIds.length} distinct addresses repaired).`
      );
    },
  },
  {
    version: '008_fitness_health_profile_fields',
    name: 'Add structured health limitations, likes, dislikes, allergies, preferred activities, and activity suggestion toggle to fitness_profiles',
    up: async (client) => {
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS health_limitations JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS liked_foods JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS disliked_foods JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS allergies JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS preferred_activities JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE fitness_profiles ADD COLUMN IF NOT EXISTS activity_suggestions_enabled BOOLEAN NOT NULL DEFAULT true`);
    },
  },
  {
    version: '009_food_items_nutrition_allergens',
    name: 'Add ingredients, nullable allergens (null = unknown), and approx_calories to food_items',
    up: async (client) => {
      await client.query(`ALTER TABLE food_items ADD COLUMN IF NOT EXISTS ingredients JSONB NOT NULL DEFAULT '[]'::jsonb`);
      await client.query(`ALTER TABLE food_items ADD COLUMN IF NOT EXISTS allergens JSONB`);
      await client.query(`ALTER TABLE food_items ADD COLUMN IF NOT EXISTS approx_calories INTEGER`);
      await addConstraintIfMissing(
        client,
        'food_items',
        'chk_food_items_approx_calories',
        `CHECK (approx_calories IS NULL OR approx_calories >= 0)`
      );
    },
  },
  {
    version: '010_meal_intake_logs',
    name: 'Create meal_intake_logs table for post-delivery calorie check-ins',
    up: async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS meal_intake_logs (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          order_id TEXT REFERENCES orders(id) ON DELETE RESTRICT,
          logged_date DATE NOT NULL DEFAULT CURRENT_DATE,
          items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_estimated_calories INTEGER NOT NULL CHECK (total_estimated_calories >= 0 AND total_estimated_calories <= 15000),
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_meal_intake_user_order UNIQUE (user_id, order_id)
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_meal_intake_user_date ON meal_intake_logs(user_id, logged_date DESC)`);
    },
  },
];

export async function runMigrations() {
  console.log('Running database migrations...');

  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRes = await query<{ version: string }>('SELECT version FROM schema_migrations');
  const appliedVersions = new Set(appliedRes.rows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    await transaction(async (client) => {
      await migration.up(client);
      await client.query(
        `INSERT INTO schema_migrations (version, name, applied_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         ON CONFLICT (version) DO NOTHING`,
        [migration.version, migration.name]
      );
    });
  }

  console.log('Database migrations completed successfully.');
}

if (process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.js')) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
