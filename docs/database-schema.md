# SmartBite Database Schema Documentation

## Overview & Design Decisions

- **Engine Compatibility**: Pure raw SQL compatible with both standard **PostgreSQL** (`pg.Pool` when `DATABASE_URL` is set) and embedded **PGlite** (`@electric-sql/pglite` when `DATABASE_URL` is blank). No PostgreSQL-only extensions (such as PostGIS) are used; coordinates use `DOUBLE PRECISION` `latitude` (`-90..90`) and `longitude` (`-180..180`) columns with B-tree composite indexes.
- **Money Columns**: Standardized on `NUMERIC(12, 2)` in INR (`₹`), matching the existing application convention (`Number(...)` parsing in TypeScript) and avoiding floating-point rounding errors.
- **Timestamps**: Every table includes `created_at` and `updated_at` as `TIMESTAMPTZ` (`TIMESTAMP WITH TIME ZONE`, stored in UTC).
- **Foreign Key `ON DELETE` Policy**:
  - **Orders, Order Items, Payments, Payment Events, Refunds, Coupon Redemptions**: `ON DELETE RESTRICT` to protect financial and order history from accidental cascade deletion.
  - **User-Owned Fitness Data & User Access Tokens/Addresses**: `ON DELETE CASCADE` so deleting a user cleanly removes their personal fitness, address, OTP, and token records.
  - **Menu Items & Restaurants**: Soft delete via `deleted_at TIMESTAMPTZ` (with `ON DELETE RESTRICT` from `order_items.food_item_id`).
  - **Audit / Historical Actor References**: `ON DELETE SET NULL` where appropriate (`audit_events.actor_id`, `order_status_history.actor_id`, `ticket_messages.sender_id`).
- **Restaurant Orderability Rule**: A restaurant can only be ordered from when `is_approved = true` (`approval_state = 'APPROVED'`), `is_online = true`, and `deleted_at IS NULL`. Documented by the `orderable_restaurants` view and enforced in application queries (not triggers).
- **Migrations**: Managed by `backend/src/db/migrate.ts` using idempotent raw SQL DDL tracked in `schema_migrations`.

---

## Table List & Column Summary

### 0. Migration Tracking

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `schema_migrations` | Tracks applied database migrations | `version` (PK), `name`, `applied_at`, `created_at`, `updated_at` |

### 1. Users & Access

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `users` | Platform accounts across all roles | `id` (PK), `role` (`CHECK` customer/restaurant/delivery/admin/support + uppercase app enums), `name`, `email` (`UNIQUE`), `phone` (`UNIQUE`), `password_hash`, `status` (`ACTIVE`/`INACTIVE`/`SUSPENDED`/`BLOCKED`/`PENDING`), `timezone` (`Asia/Kolkata`), `is_verified`, `is_blocked`, `otp_code`, `otp_expires_at`, `created_at`, `updated_at` |
| `otp_codes` | OTP verification records | `id` (PK), `user_id` (FK `users` `CASCADE`), `phone`, `code_hash`, `purpose`, `expires_at`, `attempts` (`>= 0`), `used_at`, `CHECK (user_id IS NOT NULL OR phone IS NOT NULL)`, `created_at`, `updated_at` |
| `refresh_tokens` | Rotatable/revocable refresh tokens | `id` (PK), `user_id` (FK `users` `CASCADE`), `token_hash` (`UNIQUE`), `expires_at`, `revoked_at`, `created_at`, `updated_at` |
| `external_identities` | OAuth / SSO external provider links | `id` (PK), `user_id` (FK `users` `CASCADE`), `provider`, `provider_user_id`, `UNIQUE (provider, provider_user_id)`, `created_at`, `updated_at` |
| `user_addresses` | Saved delivery addresses (active app table) | `id` (PK), `user_id` (FK `users` `CASCADE`), `label`, `address_line1`, `address_line2`, `landmark`, `locality`, `city`, `state`, `postal_code`, `latitude` (`-90..90`), `longitude` (`-180..180`), `is_default`, `created_at`, `updated_at` |
| `addresses` | Normalized address table | `id` (PK), `user_id` (FK `users` `CASCADE`), `label`, `address_line`, `locality`, `city`, `state`, `pincode`, `latitude` (`-90..90`), `longitude` (`-180..180`), `is_default`, `created_at`, `updated_at` |
| `audit_events` | Immutable admin & compliance audit trail | `id` (PK), `actor_id` (FK `users` `SET NULL`), `actor_role`, `action`, `entity`, `entity_id`, `reason`, `metadata` (`JSONB`), `created_at`, `updated_at` |

### 2. Restaurants & Menu

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `restaurants` | Restaurant storefronts & geo metadata | `id` (PK), `owner_id` (FK `users` `CASCADE`), `name`, `description`, `phone`, `cuisine`, `cuisine_types` (`TEXT[]`), `address`, `city`, `latitude` (`-90..90`), `longitude` (`-180..180`), `delivery_radius_km` (`> 0`), `is_approved`, `approval_state`, `is_online`, `is_open`, `status`, `opening_time`, `closing_time`, `min_order_amount` (`NUMERIC(12,2) >= 0`), `rating`, `avg_rating` (`0..5`), `rating_count` (`>= 0`), `deleted_at`, `created_at`, `updated_at`. Indexed on `(latitude, longitude, approval_state, is_online)` |
| `categories` | Menu categories per restaurant | `id` (PK), `restaurant_id` (FK `restaurants` `CASCADE`), `name`, `image`, `display_order`, `is_active`, `status`, `created_at`, `updated_at` |
| `food_items` | Menu items with soft delete | `id` (PK), `restaurant_id` (FK `restaurants` `CASCADE`), `category_id` (FK `categories` `SET NULL`), `name`, `description`, `price` (`NUMERIC(12,2) >= 0`), `discount` (`NUMERIC(12,2) >= 0`), `is_veg`, `dietary_label`, `is_available`, `image_url`, `image`, `preparation_time_minutes`, `prep_time_minutes`, `deleted_at`, `created_at`, `updated_at`. Indexed on `(restaurant_id, is_available)` |
| `menu_tags` | Fitness & nutritional tags | `id` (PK), `name` (`UNIQUE`, e.g. `protein_rich`, `post_workout`, `balanced`, `vegetable_rich`, `portion_conscious`, `light`, `hydration`), `description`, `created_at`, `updated_at` |
| `food_item_tags` | Many-to-many item-to-tag mapping | `id` (PK), `food_item_id` (FK `food_items` `CASCADE`), `tag_id` (FK `menu_tags` `CASCADE`), `UNIQUE (food_item_id, tag_id)`, `created_at`, `updated_at` |
| `favorites` | User favorite restaurants or food items | `id` (PK), `user_id` (FK `users` `CASCADE`), `restaurant_id` (FK `restaurants` `CASCADE`), `food_item_id` (FK `food_items` `CASCADE`), `CHECK` exactly one target non-null, partial unique indexes per target, `created_at`, `updated_at` |

### 3. Orders, Payments & Delivery

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `carts` | Single-restaurant active user cart | `id` (PK), `user_id` (`UNIQUE`, FK `users` `CASCADE`), `restaurant_id` (FK `restaurants` `CASCADE`), `created_at`, `updated_at` |
| `cart_items` | Line items inside a cart | `id` (PK), `cart_id` (FK `carts` `CASCADE`), `food_item_id` (FK `food_items` `CASCADE`), `quantity` (`> 0`), `special_instructions`, `instructions`, `price_snapshot` (`NUMERIC(12,2) >= 0`), `UNIQUE (cart_id, food_item_id)`, `created_at`, `updated_at` |
| `orders` | Authoritative customer orders | `id` (PK), `order_number` (`UNIQUE`), `customer_id` (FK `users` `RESTRICT`), `restaurant_id` (FK `restaurants` `RESTRICT`), `delivery_partner_id` (FK `users` `SET NULL`), `address_id` (FK `user_addresses` `SET NULL`), `delivery_address_snapshot` (`JSONB`), `status` & `order_status` (`CHECK` 11 states), `item_total`, `subtotal`, `packaging_fee`, `delivery_fee`, `platform_fee`, `gst_amount`, `tax`, `discount_amount`, `discount`, `total_amount` (`NUMERIC(12,2) >= 0`), `coupon_id` (FK `coupons` `SET NULL`), `payment_method`, `payment_status`, `cancellation_reason`, `placed_at`, `confirmed_at`, `delivered_at`, `cancelled_at`, `created_at`, `updated_at`. Indexed on `(customer_id, status, created_at DESC)` |
| `order_items` | Immutable line-item snapshots | `id` (PK), `order_id` (FK `orders` `RESTRICT`), `food_item_id` (FK `food_items` `RESTRICT`), `item_name_snapshot`, `name_snapshot`, `item_price_snapshot`, `price_snapshot`, `discount_snapshot`, `is_veg_snapshot`, `quantity` (`> 0`), `subtotal` (`NUMERIC(12,2) >= 0`), `special_instructions`, `created_at`, `updated_at` |
| `order_status_history` | Append-only order transition log | `id` (PK), `order_id` (FK `orders` `RESTRICT`), `from_status`, `to_status` (`CHECK` 11 states), `actor_id` (FK `users` `SET NULL`), `reason`, `created_at`, `updated_at` |
| `payments` | Payment records per order | `id` (PK), `order_id` (`UNIQUE`, FK `orders` `RESTRICT`), `gateway`, `gateway_order_id`, `gateway_payment_id`, `transaction_id`, `gateway_signature`, `amount` (`NUMERIC(12,2) >= 0`), `currency`, `status` (`PENDING`/`AUTHORIZED`/`CAPTURED`/`FAILED`/`REFUNDED`), `failure_reason`, `paid_at`, `idempotency_key` (`UNIQUE`), `raw_response` (`JSONB`), `created_at`, `updated_at`. Indexed on `(gateway_order_id, transaction_id)` |
| `payment_events` | Idempotent gateway webhook log | `id` (PK), `payment_id` (FK `payments` `RESTRICT`), `gateway_event_id` (`UNIQUE`), `event_type`, `payload` (`JSONB`), `processed_at`, `status`, `created_at`, `updated_at` |
| `refunds` | Refund records linked to payment & order | `id` (PK), `payment_id` (FK `payments` `RESTRICT`), `order_id` (FK `orders` `RESTRICT`), `amount` (`NUMERIC(12,2) >= 0`), `status`, `reason`, `gateway_refund_id`, `created_at`, `updated_at` |
| `delivery_partners` | Delivery rider profile & verification | `id` (PK), `user_id` (`UNIQUE`, FK `users` `CASCADE`), `vehicle_type`, `verification_status`, `is_available`, `service_area`, `created_at`, `updated_at` |
| `delivery_assignments` | Rider dispatch & earnings | `id` (PK), `order_id` (FK `orders` `RESTRICT`), `delivery_partner_id` (FK `users` `SET NULL`), `partner_id` (FK `delivery_partners` `SET NULL`), `status`, `pickup_latitude`, `pickup_longitude`, `drop_latitude`, `drop_longitude`, `estimated_earnings`, `earnings` (`NUMERIC(12,2) >= 0`), `pickup_time`, `delivered_time`, `accepted_at`, `picked_up_at`, `completed_at`, `cancelled_at`, `distance_km` (`>= 0`), `created_at`, `updated_at` |
| `delivery_locations` | Live & simulated GPS telemetry | `id` (PK), `order_id` (FK `orders` `RESTRICT`), `assignment_id` (FK `delivery_assignments` `CASCADE`), `delivery_partner_id` (FK `users` `SET NULL`), `latitude` (`-90..90`), `longitude` (`-180..180`), `heading`, `speed` (`>= 0`), `source` (`live`/`simulated`), `recorded_at`, `created_at`, `updated_at` |

### 4. Marketplace

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `coupons` | Promotional discount rules | `id` (PK), `code` (`UNIQUE`), `discount_type`, `discount_value` (`> 0`), `min_order_amount`, `minimum_order`, `max_discount_amount`, `maximum_discount`, `valid_from`, `valid_to`, `start_date`, `end_date`, `usage_limit` (`> 0`), `per_user_limit` (`> 0`), `times_used` (`>= 0`), `restaurant_id` (FK `restaurants` `CASCADE`), `is_first_order_only`, `is_active`, `status`, `created_at`, `updated_at` |
| `coupon_redemptions` | Per-order coupon usage tracking | `id` (PK), `coupon_id` (FK `coupons` `RESTRICT`), `user_id` (FK `users` `RESTRICT`), `order_id` (`UNIQUE`, FK `orders` `RESTRICT`), `discount_applied` (`NUMERIC(12,2) >= 0`), `created_at`, `updated_at` |
| `reviews` | Order ratings & moderation | `id` (PK), `order_id` (`UNIQUE`, FK `orders` `RESTRICT`), `customer_id` & `user_id` (FK `users` `RESTRICT`), `restaurant_id` (FK `restaurants` `RESTRICT`), `delivery_partner_id` (FK `users` `SET NULL`), `target_type` (`restaurant`/`delivery_partner`), `target_id`, `rating` (`1..5`), `dimension_ratings` (`JSONB`), `comment`, `moderation_state`, `restaurant_rating` (`1..5`), `delivery_rating` (`1..5`), `UNIQUE (order_id, target_type)`, `created_at`, `updated_at` |
| `support_tickets` | Customer support cases | `id` (PK), `ticket_number` (`UNIQUE`), `customer_id` & `user_id` (FK `users` `RESTRICT`), `order_id` (FK `orders` `SET NULL`), `issue_type`, `category`, `subject`, `description`, `status` (indexed), `priority`, `assigned_admin_id` & `assigned_to` (FK `users` `SET NULL`), `resolution_notes`, `created_at`, `updated_at` |
| `ticket_messages` | Threaded replies on support tickets | `id` (PK), `ticket_id` (FK `support_tickets` `CASCADE`), `sender_id` (FK `users` `SET NULL`), `sender_role`, `message`, `is_internal`, `created_at`, `updated_at` |
| `notifications` | General platform notifications | `id` (PK), `user_id` (FK `users` `CASCADE`), `type`, `title`, `body`, `data` (`JSONB`), `is_read`, `read_at`, `created_at`, `updated_at` |
| `device_tokens` | Push notification device tokens | `id` (PK), `user_id` (FK `users` `CASCADE`), `token` (`UNIQUE`), `platform` (`ANDROID`/`IOS`/`WEB`), `is_active`, `last_seen_at`, `created_at`, `updated_at` |

### 5. Smart Fitness Monitor (all linked to `users.id` with `ON DELETE CASCADE`)

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `fitness_profiles` | Onboarding profile & baseline metrics | `id` (PK), `user_id` (`UNIQUE`, FK `CASCADE`), `name`, `age` (`10..120`), `gender_optional`, `height` (`50..280`), `weight` (`20..400`), `fitness_goal`, `activity_level_input`, `average_daily_steps` (`0..150000`), `gym_status`, `workout_type`, `workout_frequency` (`0..14`), `preferred_workout_time`, `dietary_preference`, `sleep_duration` (`0..24`), `water_intake` (`0..20`), `limitations_text`, `onboarding_completed`, `fitness_food_suggestions_enabled`, `created_at`, `updated_at` |
| `daily_activity` | Daily step/sleep/water/calorie logs (`NULL` = missing) | `id` (PK), `user_id` (FK `CASCADE`), `date`, nullable `steps` (`0..150000`), `calories_burned` (`0..20000`), `active_minutes` (`0..1440`), `distance` (`0..200`), `water_intake` (`0..20`), `sleep_hours` (`0..24`), `workout_minutes` (`0..720`), `source`, `source_record_id`, `is_reliable`, `notes`, `UNIQUE (user_id, date, source)`, indexed `(user_id, date)`, `created_at`, `updated_at` |
| `workout_history` | Logged workout sessions | `id` (PK), `user_id` (FK `CASCADE`), `date`, `workout_type`, `duration_minutes` (`1..720`), `intensity_band` (`LIGHT`/`MODERATE`/`HIGH`/`EXTREME`), `completed`, `source`, `notes`, indexed `(user_id, date)`, `created_at`, `updated_at` |
| `fitness_goals` | Active & historical user fitness goals | `id` (PK), `user_id` (FK `CASCADE`), `goal_type`, `target_metric`, `target_value` (`>= 0`), `start_date`, `end_date` (`>= start_date`), `status`, indexed `(user_id, start_date)` & `(user_id, status)`, `created_at`, `updated_at` |
| `fitness_input_snapshots` | Input audit snapshots for recommendations | `id` (PK), `user_id` (FK `CASCADE`), `date`, `profile_version`, `activity_window` (`JSONB`), `workout_window` (`JSONB`), `data_status`, indexed `(user_id, date)`, `created_at`, `updated_at` |
| `fitness_recommendations` | Daily rule-based guidance cards | `id` (PK), `user_id` (FK `CASCADE`), `date`, `recommendation_type`, `title`, `description`, `target`, `priority`, `completed`, `rationale`, `safety_level`, `input_snapshot_id` (FK `fitness_input_snapshots` `SET NULL`), `rule_version`, `UNIQUE (user_id, date, recommendation_type, rule_version)`, indexed `(user_id, date)`, `created_at`, `updated_at`, `completed_at` |
| `fitness_progress` | Daily target vs. actual progress metrics | `id` (PK), `user_id` (FK `CASCADE`), `date`, `metric`, `target_value` (`>= 0`), `actual_value` (`>= 0`), `completion_percent` (`>= 0`), `baseline_value` (`>= 0`), `adjustment_reason`, indexed `(user_id, date)`, `created_at`, `updated_at` |
| `notification_preferences` | Fitness reminder & quiet-hours settings | `id` (PK), `user_id` (`UNIQUE`, FK `CASCADE`), `inactivity_enabled`, `step_proximity_enabled`, `workout_reminder_enabled`, `hydration_enabled`, `recovery_enabled`, `quiet_hours_start`, `quiet_hours_end`, `daily_limit` (`1..50`), `fitness_food_suggestions_enabled`, `created_at`, `updated_at` |
| `fitness_target_history` | Audit trail of adaptive target adjustments | `id` (PK), `user_id` (FK `CASCADE`), `metric`, `old_target`, `new_target` (`>= 0`), `reason`, `rule_version`, `effective_date`, indexed `(user_id, effective_date)`, `created_at`, `updated_at` |
| `fitness_notifications` | In-app fitness reminder feed | `id` (PK), `user_id` (FK `CASCADE`), `type`, `title`, `message`, `link_url`, `is_read`, indexed `(user_id, created_at DESC)`, `created_at`, `updated_at` |

### Views

- `orderable_restaurants`: `SELECT * FROM restaurants WHERE is_approved = true AND is_online = true AND deleted_at IS NULL;`

---

## Text ER Diagram

```text
+-----------------------------------------------------------------------------------+
|                                  USERS & ACCESS                                   |
+-----------------------------------------------------------------------------------+
  users (id PK)
    |--< otp_codes (user_id FK CASCADE)
    |--< refresh_tokens (user_id FK CASCADE)
    |--< external_identities (user_id FK CASCADE; UQ provider+provider_user_id)
    |--< user_addresses (user_id FK CASCADE)
    |--< addresses (user_id FK CASCADE)
    |--< audit_events (actor_id FK SET NULL)
    |--< notifications (user_id FK CASCADE)
    |--< device_tokens (user_id FK CASCADE)
    |--| delivery_partners (user_id FK CASCADE, UNIQUE)

+-----------------------------------------------------------------------------------+
|                                RESTAURANTS & MENU                                 |
+-----------------------------------------------------------------------------------+
  users (owner_id) --< restaurants (id PK; view: orderable_restaurants)
                         |--< categories (restaurant_id FK CASCADE)
                         |--< food_items (restaurant_id FK CASCADE, category_id FK SET NULL)
                                |--< food_item_tags >-- menu_tags (tag_id FK CASCADE)
                         |--< coupons (restaurant_id FK CASCADE, nullable)
  users --< favorites (restaurant_id FK CASCADE XOR food_item_id FK CASCADE)

+-----------------------------------------------------------------------------------+
|                            ORDERS, PAYMENTS & DELIVERY                            |
+-----------------------------------------------------------------------------------+
  users (user_id UNIQUE) --| carts (restaurant_id FK CASCADE)
                               |--< cart_items (food_item_id FK CASCADE)

  users (customer_id RESTRICT) --< orders (id PK; restaurant_id RESTRICT;
                                           delivery_partner_id SET NULL;
                                           address_id SET NULL; coupon_id SET NULL)
    |--< order_items (order_id RESTRICT, food_item_id RESTRICT)  [immutable snapshots]
    |--< order_status_history (order_id RESTRICT, actor_id SET NULL)
    |--| payments (order_id UNIQUE RESTRICT)
           |--< payment_events (payment_id RESTRICT; UQ gateway_event_id)
           |--< refunds (payment_id RESTRICT, order_id RESTRICT)
    |--< delivery_assignments (order_id RESTRICT, delivery_partner_id SET NULL,
                               partner_id -> delivery_partners SET NULL)
           |--< delivery_locations (assignment_id CASCADE, order_id RESTRICT)
    |--| coupon_redemptions (order_id UNIQUE RESTRICT, coupon_id RESTRICT, user_id RESTRICT)

+-----------------------------------------------------------------------------------+
|                             REVIEWS & CUSTOMER SUPPORT                            |
+-----------------------------------------------------------------------------------+
  orders --| reviews (order_id UNIQUE RESTRICT; UQ order_id+target_type)
  users  --< support_tickets (customer_id/user_id RESTRICT, order_id SET NULL,
                              assigned_admin_id/assigned_to SET NULL)
               |--< ticket_messages (ticket_id CASCADE, sender_id SET NULL)

+-----------------------------------------------------------------------------------+
|                        SMART FITNESS MONITOR (ALL CASCADE)                        |
+-----------------------------------------------------------------------------------+
  users (id PK)
    |--| fitness_profiles (user_id UNIQUE CASCADE)
    |--| notification_preferences (user_id UNIQUE CASCADE)
    |--< daily_activity (user_id CASCADE; UQ user_id+date+source; NULL metrics != 0)
    |--< workout_history (user_id CASCADE)
    |--< fitness_goals (user_id CASCADE)
    |--< fitness_input_snapshots (user_id CASCADE)
           |--< fitness_recommendations (user_id CASCADE, input_snapshot_id SET NULL;
                                         UQ user_id+date+recommendation_type+rule_version)
    |--< fitness_progress (user_id CASCADE)
    |--< fitness_target_history (user_id CASCADE)
    |--< fitness_notifications (user_id CASCADE)
```
