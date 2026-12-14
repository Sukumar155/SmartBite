-- SmartBite PostgreSQL & PGlite Compatible Schema
-- Money columns use NUMERIC(12, 2) in INR (never FLOAT).
-- All timestamps use TIMESTAMPTZ (stored in UTC).

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(100) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- 1. USERS AND ACCESS
-- =========================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(30) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL CHECK (
    role IN (
      'CUSTOMER', 'RESTAURANT_OWNER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPPORT',
      'customer', 'restaurant', 'delivery', 'admin', 'support'
    )
  ),
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING')),
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  is_verified BOOLEAN DEFAULT false,
  is_blocked BOOLEAN DEFAULT false,
  otp_code VARCHAR(10),
  otp_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  phone VARCHAR(30),
  code_hash VARCHAR(255) NOT NULL,
  purpose VARCHAR(50) NOT NULL CHECK (purpose IN ('LOGIN', 'REGISTER', 'PHONE_VERIFY', 'PASSWORD_RESET', 'DELIVERY_CONFIRM')),
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_otp_codes_target CHECK (user_id IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS external_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL,
  provider_user_id VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_external_identity_provider UNIQUE (provider, provider_user_id)
);

CREATE TABLE IF NOT EXISTS user_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(50) DEFAULT 'Home',
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  landmark TEXT,
  locality VARCHAR(150),
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(50) NOT NULL DEFAULT 'Home',
  address_line TEXT NOT NULL,
  locality VARCHAR(150),
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  pincode VARCHAR(20) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(50) NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity VARCHAR(100) NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- 2. RESTAURANTS AND MENU
-- =========================================================================

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  phone VARCHAR(30),
  cuisine VARCHAR(150),
  cuisine_types TEXT[] NOT NULL DEFAULT '{}',
  image_url TEXT,
  address TEXT NOT NULL,
  city VARCHAR(100) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  delivery_radius_km DOUBLE PRECISION DEFAULT 10.0 CHECK (delivery_radius_km > 0),
  is_approved BOOLEAN DEFAULT false,
  approval_state VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (approval_state IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
  is_online BOOLEAN DEFAULT true,
  is_open BOOLEAN DEFAULT true,
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
  opening_time VARCHAR(10) DEFAULT '09:00',
  closing_time VARCHAR(10) DEFAULT '23:00',
  min_order_amount NUMERIC(12, 2) DEFAULT 0.00 CHECK (min_order_amount >= 0),
  rating NUMERIC(3, 2) DEFAULT 4.50 CHECK (rating IS NULL OR (rating BETWEEN 0 AND 5)),
  avg_rating NUMERIC(3, 2) DEFAULT 4.50 CHECK (avg_rating BETWEEN 0 AND 5),
  rating_count INTEGER DEFAULT 0 CHECK (rating_count >= 0),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  image TEXT,
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_items (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount >= 0),
  is_veg BOOLEAN DEFAULT true,
  dietary_label VARCHAR(50),
  is_available BOOLEAN DEFAULT true,
  image_url TEXT,
  image TEXT,
  preparation_time_minutes INTEGER DEFAULT 20 CHECK (preparation_time_minutes >= 0),
  prep_time_minutes INTEGER CHECK (prep_time_minutes IS NULL OR prep_time_minutes >= 0),
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergens JSONB,
  approx_calories INTEGER CHECK (approx_calories IS NULL OR approx_calories >= 0),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_tags (
  id TEXT PRIMARY KEY,
  name VARCHAR(50) UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_item_tags (
  id TEXT PRIMARY KEY,
  food_item_id TEXT NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES menu_tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_food_item_tag UNIQUE (food_item_id, tag_id)
);

CREATE TABLE IF NOT EXISTS favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT REFERENCES restaurants(id) ON DELETE CASCADE,
  food_item_id TEXT REFERENCES food_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_favorite_target CHECK (
    (restaurant_id IS NOT NULL AND food_item_id IS NULL) OR
    (restaurant_id IS NULL AND food_item_id IS NOT NULL)
  )
);

-- =========================================================================
-- 3. ORDERS, PAYMENTS, DELIVERY
-- =========================================================================

CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  food_item_id TEXT NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  special_instructions TEXT,
  instructions TEXT,
  price_snapshot NUMERIC(12, 2) CHECK (price_snapshot IS NULL OR price_snapshot >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cart_food_item UNIQUE (cart_id, food_item_id)
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code VARCHAR(50) UNIQUE NOT NULL,
  discount_type VARCHAR(50) NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FLAT', 'FREE_DELIVERY')),
  discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
  min_order_amount NUMERIC(12, 2) DEFAULT 0.00 CHECK (min_order_amount >= 0),
  minimum_order NUMERIC(12, 2) CHECK (minimum_order IS NULL OR minimum_order >= 0),
  max_discount_amount NUMERIC(12, 2) CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0),
  maximum_discount NUMERIC(12, 2) CHECK (maximum_discount IS NULL OR maximum_discount >= 0),
  valid_from TIMESTAMPTZ DEFAULT NOW(),
  valid_to TIMESTAMPTZ,
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  usage_limit INTEGER DEFAULT 1000 CHECK (usage_limit > 0),
  per_user_limit INTEGER NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  times_used INTEGER DEFAULT 0 CHECK (times_used >= 0),
  restaurant_id TEXT REFERENCES restaurants(id) ON DELETE CASCADE,
  is_first_order_only BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'EXPIRED', 'EXHAUSTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number VARCHAR(50) UNIQUE NOT NULL,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  delivery_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  address_id TEXT REFERENCES user_addresses(id) ON DELETE SET NULL,
  delivery_address_snapshot JSONB NOT NULL,
  status VARCHAR(50) NOT NULL CHECK (
    status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED')
  ),
  order_status VARCHAR(50) CHECK (
    order_status IS NULL OR
    order_status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED')
  ),
  item_total NUMERIC(12, 2) NOT NULL CHECK (item_total >= 0),
  subtotal NUMERIC(12, 2) CHECK (subtotal IS NULL OR subtotal >= 0),
  packaging_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (packaging_fee >= 0),
  delivery_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (delivery_fee >= 0),
  platform_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (platform_fee >= 0),
  gst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (gst_amount >= 0),
  tax NUMERIC(12, 2) CHECK (tax IS NULL OR tax >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  discount NUMERIC(12, 2) CHECK (discount IS NULL OR discount >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  coupon_id TEXT REFERENCES coupons(id) ON DELETE SET NULL,
  payment_method VARCHAR(50) NOT NULL CHECK (payment_method IN ('UPI', 'CARD', 'NET_BANKING', 'WALLET', 'COD')),
  payment_status VARCHAR(50) NOT NULL CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  cancellation_reason TEXT,
  special_instructions TEXT,
  estimated_delivery_minutes INTEGER DEFAULT 35 CHECK (estimated_delivery_minutes >= 0),
  placed_at TIMESTAMPTZ DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  food_item_id TEXT REFERENCES food_items(id) ON DELETE RESTRICT,
  item_name_snapshot VARCHAR(255) NOT NULL,
  name_snapshot VARCHAR(255),
  item_price_snapshot NUMERIC(12, 2) NOT NULL CHECK (item_price_snapshot >= 0),
  price_snapshot NUMERIC(12, 2) CHECK (price_snapshot IS NULL OR price_snapshot >= 0),
  discount_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_snapshot >= 0),
  is_veg_snapshot BOOLEAN DEFAULT true,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  special_instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  from_status VARCHAR(50) CHECK (
    from_status IS NULL OR
    from_status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED')
  ),
  to_status VARCHAR(50) NOT NULL CHECK (
    to_status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED')
  ),
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  gateway VARCHAR(50) NOT NULL DEFAULT 'RAZORPAY',
  gateway_order_id VARCHAR(255),
  gateway_payment_id VARCHAR(255),
  transaction_id VARCHAR(255),
  gateway_signature VARCHAR(255),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  currency VARCHAR(10) DEFAULT 'INR',
  status VARCHAR(50) NOT NULL CHECK (status IN ('PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  idempotency_key VARCHAR(255) UNIQUE,
  raw_response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  payment_id TEXT REFERENCES payments(id) ON DELETE RESTRICT,
  gateway_event_id VARCHAR(255) UNIQUE NOT NULL,
  event_type VARCHAR(100),
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSED', 'FAILED', 'IGNORED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  status VARCHAR(30) NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('PENDING', 'INITIATED', 'PROCESSED', 'COMPLETED', 'FAILED', 'CANCELLED')),
  reason TEXT,
  gateway_refund_id VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_partners (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_type VARCHAR(50) NOT NULL CHECK (vehicle_type IN ('BIKE', 'SCOOTER', 'BICYCLE', 'EV', 'CAR')),
  verification_status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  is_available BOOLEAN NOT NULL DEFAULT false,
  service_area VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_assignments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  delivery_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  partner_id TEXT REFERENCES delivery_partners(id) ON DELETE SET NULL,
  status VARCHAR(50) NOT NULL CHECK (status IN ('REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED')),
  pickup_latitude DOUBLE PRECISION CHECK (pickup_latitude IS NULL OR (pickup_latitude BETWEEN -90 AND 90)),
  pickup_longitude DOUBLE PRECISION CHECK (pickup_longitude IS NULL OR (pickup_longitude BETWEEN -180 AND 180)),
  drop_latitude DOUBLE PRECISION CHECK (drop_latitude IS NULL OR (drop_latitude BETWEEN -90 AND 90)),
  drop_longitude DOUBLE PRECISION CHECK (drop_longitude IS NULL OR (drop_longitude BETWEEN -180 AND 180)),
  estimated_earnings NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_earnings >= 0),
  earnings NUMERIC(12, 2) CHECK (earnings IS NULL OR earnings >= 0),
  pickup_time TIMESTAMPTZ,
  delivered_time TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  distance_km DOUBLE PRECISION DEFAULT 0.0 CHECK (distance_km >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_locations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  assignment_id TEXT REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  delivery_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  heading DOUBLE PRECISION DEFAULT 0.0,
  speed DOUBLE PRECISION DEFAULT 0.0 CHECK (speed >= 0),
  source VARCHAR(20) NOT NULL DEFAULT 'live' CHECK (source IN ('live', 'simulated', 'LIVE', 'SIMULATED')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- 4. MARKETPLACE
-- =========================================================================

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL REFERENCES coupons(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  discount_applied NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_applied >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  delivery_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_type VARCHAR(30) NOT NULL DEFAULT 'restaurant' CHECK (target_type IN ('restaurant', 'delivery_partner')),
  target_id TEXT,
  rating INTEGER CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  dimension_ratings JSONB,
  comment TEXT,
  moderation_state VARCHAR(30) NOT NULL DEFAULT 'APPROVED' CHECK (moderation_state IN ('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED')),
  restaurant_rating INTEGER NOT NULL CHECK (restaurant_rating BETWEEN 1 AND 5),
  restaurant_review TEXT,
  delivery_rating INTEGER CHECK (delivery_rating IS NULL OR (delivery_rating BETWEEN 1 AND 5)),
  delivery_review TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reviews_order_target UNIQUE (order_id, target_type)
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  ticket_number VARCHAR(50) UNIQUE NOT NULL,
  customer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  issue_type VARCHAR(50) NOT NULL CHECK (issue_type IN ('ORDER_DELAYED', 'WRONG_ITEMS', 'MISSING_ITEMS', 'FOOD_QUALITY', 'PAYMENT_ISSUE', 'OTHER')),
  category VARCHAR(50),
  subject VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'REOPENED', 'CLOSED')),
  priority VARCHAR(50) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  assigned_admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sender_role VARCHAR(50),
  message TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  data JSONB,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  platform VARCHAR(20) NOT NULL CHECK (platform IN ('ANDROID', 'IOS', 'WEB', 'android', 'ios', 'web')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- 5. SMART FITNESS MONITOR (User-owned data: ON DELETE CASCADE)
-- =========================================================================

CREATE TABLE IF NOT EXISTS fitness_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  age INTEGER NOT NULL CHECK (age BETWEEN 10 AND 120),
  gender_optional VARCHAR(50),
  height NUMERIC(5, 2) NOT NULL CHECK (height BETWEEN 50 AND 280),
  weight NUMERIC(5, 2) NOT NULL CHECK (weight BETWEEN 20 AND 400),
  fitness_goal VARCHAR(100) NOT NULL,
  activity_level_input VARCHAR(50) NOT NULL,
  average_daily_steps INTEGER NOT NULL CHECK (average_daily_steps BETWEEN 0 AND 150000),
  gym_status VARCHAR(50) NOT NULL,
  workout_type VARCHAR(100),
  workout_frequency INTEGER DEFAULT 0 CHECK (workout_frequency BETWEEN 0 AND 14),
  preferred_workout_time VARCHAR(50),
  dietary_preference VARCHAR(100),
  sleep_duration NUMERIC(4, 1) NOT NULL CHECK (sleep_duration BETWEEN 0 AND 24),
  water_intake NUMERIC(4, 1) NOT NULL CHECK (water_intake BETWEEN 0 AND 20),
  limitations_text TEXT,
  onboarding_completed BOOLEAN DEFAULT true,
  fitness_food_suggestions_enabled BOOLEAN DEFAULT true,
  health_limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
  liked_foods JSONB NOT NULL DEFAULT '[]'::jsonb,
  disliked_foods JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergies JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_suggestions_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_activity (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  steps INTEGER CHECK (steps IS NULL OR (steps BETWEEN 0 AND 150000)),
  calories_burned NUMERIC(8, 2) CHECK (calories_burned IS NULL OR (calories_burned BETWEEN 0 AND 20000)),
  active_minutes INTEGER CHECK (active_minutes IS NULL OR (active_minutes BETWEEN 0 AND 1440)),
  distance NUMERIC(8, 2) CHECK (distance IS NULL OR (distance BETWEEN 0 AND 200)),
  water_intake NUMERIC(5, 2) CHECK (water_intake IS NULL OR (water_intake BETWEEN 0 AND 20)),
  sleep_hours NUMERIC(4, 1) CHECK (sleep_hours IS NULL OR (sleep_hours BETWEEN 0 AND 24)),
  workout_minutes INTEGER CHECK (workout_minutes IS NULL OR (workout_minutes BETWEEN 0 AND 720)),
  source VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
  source_record_id TEXT,
  is_reliable BOOLEAN DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_daily_activity UNIQUE (user_id, date, source)
);

CREATE TABLE IF NOT EXISTS workout_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  workout_type VARCHAR(100) NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 720),
  intensity_band VARCHAR(50) NOT NULL CHECK (intensity_band IN ('LIGHT', 'MODERATE', 'HIGH', 'EXTREME')),
  completed BOOLEAN DEFAULT true,
  source VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fitness_goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_type VARCHAR(100) NOT NULL,
  target_metric VARCHAR(100) NOT NULL,
  target_value NUMERIC(10, 2) NOT NULL CHECK (target_value >= 0),
  start_date DATE NOT NULL,
  end_date DATE,
  status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'PAUSED', 'ABANDONED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_fitness_goals_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS fitness_input_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  profile_version VARCHAR(50),
  activity_window JSONB,
  workout_window JSONB,
  data_status VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fitness_recommendations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  recommendation_type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  target VARCHAR(100),
  priority VARCHAR(50) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  completed BOOLEAN DEFAULT false,
  rationale TEXT,
  safety_level VARCHAR(50) NOT NULL DEFAULT 'SAFE',
  input_snapshot_id TEXT REFERENCES fitness_input_snapshots(id) ON DELETE SET NULL,
  rule_version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT uq_fitness_rec_user_date_type_ver UNIQUE (user_id, date, recommendation_type, rule_version)
);

CREATE TABLE IF NOT EXISTS fitness_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  metric VARCHAR(100) NOT NULL,
  target_value NUMERIC(10, 2) NOT NULL CHECK (target_value >= 0),
  actual_value NUMERIC(10, 2) CHECK (actual_value IS NULL OR actual_value >= 0),
  completion_percent NUMERIC(5, 2) CHECK (completion_percent IS NULL OR completion_percent >= 0),
  baseline_value NUMERIC(10, 2) CHECK (baseline_value IS NULL OR baseline_value >= 0),
  adjustment_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inactivity_enabled BOOLEAN DEFAULT true,
  step_proximity_enabled BOOLEAN DEFAULT true,
  workout_reminder_enabled BOOLEAN DEFAULT true,
  hydration_enabled BOOLEAN DEFAULT true,
  recovery_enabled BOOLEAN DEFAULT true,
  quiet_hours_start VARCHAR(10) DEFAULT '22:00',
  quiet_hours_end VARCHAR(10) DEFAULT '07:00',
  daily_limit INTEGER DEFAULT 3 CHECK (daily_limit BETWEEN 1 AND 50),
  fitness_food_suggestions_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fitness_target_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric VARCHAR(100) NOT NULL,
  old_target NUMERIC(10, 2) CHECK (old_target IS NULL OR old_target >= 0),
  new_target NUMERIC(10, 2) NOT NULL CHECK (new_target >= 0),
  reason TEXT,
  rule_version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fitness_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  link_url VARCHAR(255),
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
);

-- =========================================================================
-- 6. INDEXES & VIEWS
-- =========================================================================

-- Users & Access
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_otp_codes_user ON otp_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON otp_codes(phone);
CREATE INDEX IF NOT EXISTS idx_otp_codes_expires ON otp_codes(expires_at);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_external_identities_user ON external_identities(user_id);
CREATE INDEX IF NOT EXISTS idx_user_addresses_user ON user_addresses(user_id);
CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_actor ON audit_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at DESC);

-- Restaurants & Menu
CREATE INDEX IF NOT EXISTS idx_restaurants_owner ON restaurants(owner_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_status ON restaurants(is_approved, is_online, is_open);
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
CREATE INDEX IF NOT EXISTS idx_restaurants_geo_orderable ON restaurants(latitude, longitude, approval_state, is_online);
CREATE INDEX IF NOT EXISTS idx_restaurants_active_lookup ON restaurants(is_approved, is_online, deleted_at);
CREATE INDEX IF NOT EXISTS idx_categories_restaurant ON categories(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_food_items_restaurant ON food_items(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_food_items_category ON food_items(category_id);
CREATE INDEX IF NOT EXISTS idx_food_items_available ON food_items(is_available);
CREATE INDEX IF NOT EXISTS idx_food_items_rest_available ON food_items(restaurant_id, is_available);
CREATE INDEX IF NOT EXISTS idx_food_item_tags_item ON food_item_tags(food_item_id);
CREATE INDEX IF NOT EXISTS idx_food_item_tags_tag ON food_item_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_user_restaurant ON favorites(user_id, restaurant_id) WHERE restaurant_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_user_food_item ON favorites(user_id, food_item_id) WHERE food_item_id IS NOT NULL;

-- Orders, Payments & Delivery
CREATE INDEX IF NOT EXISTS idx_carts_user ON carts(user_id);
CREATE INDEX IF NOT EXISTS idx_carts_restaurant ON carts(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_partner ON orders(delivery_partner_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_customer_status_created ON orders(customer_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_food_item ON order_items(food_item_id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON order_status_history(order_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_idempotency ON payments(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_payments_gateway_order ON payments(gateway_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_transaction_id ON payments(transaction_id);
CREATE INDEX IF NOT EXISTS idx_payments_gateway_tx ON payments(gateway_order_id, transaction_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_status ON payment_events(status);
CREATE INDEX IF NOT EXISTS idx_refunds_payment ON refunds(payment_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_delivery_partners_availability ON delivery_partners(verification_status, is_available);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_order ON delivery_assignments(order_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_partner ON delivery_assignments(delivery_partner_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_dp_profile ON delivery_assignments(partner_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_status ON delivery_assignments(status);
CREATE INDEX IF NOT EXISTS idx_delivery_locations_order_time ON delivery_locations(order_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_delivery_locations_assignment_time ON delivery_locations(assignment_id, recorded_at DESC);

-- Marketplace
CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_user ON coupon_redemptions(coupon_id, user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_restaurant ON reviews(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_customer ON support_tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens(user_id, is_active);

-- Fitness
CREATE INDEX IF NOT EXISTS idx_fitness_profiles_user ON fitness_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_daily_activity_user_date ON daily_activity(user_id, date);
CREATE INDEX IF NOT EXISTS idx_workout_history_user_date ON workout_history(user_id, date);
CREATE INDEX IF NOT EXISTS idx_fitness_goals_user_status ON fitness_goals(user_id, status);
CREATE INDEX IF NOT EXISTS idx_fitness_goals_user_date ON fitness_goals(user_id, start_date);
CREATE INDEX IF NOT EXISTS idx_fitness_input_snapshots_user_date ON fitness_input_snapshots(user_id, date);
CREATE INDEX IF NOT EXISTS idx_fitness_recommendations_user_date ON fitness_recommendations(user_id, date);
CREATE INDEX IF NOT EXISTS idx_fitness_progress_user_date ON fitness_progress(user_id, date);
CREATE INDEX IF NOT EXISTS idx_notification_preferences_user ON notification_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_fitness_target_history_user ON fitness_target_history(user_id);
CREATE INDEX IF NOT EXISTS idx_fitness_target_history_user_date ON fitness_target_history(user_id, effective_date);
CREATE INDEX IF NOT EXISTS idx_fitness_notifications_user ON fitness_notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_fitness_notifications_user_date ON fitness_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meal_intake_user_date ON meal_intake_logs(user_id, logged_date DESC);

-- Orderability documentation view (enforced in application queries, not triggers)
CREATE OR REPLACE VIEW orderable_restaurants AS
SELECT *
FROM restaurants
WHERE is_approved = true
  AND is_online = true
  AND deleted_at IS NULL;

COMMENT ON VIEW orderable_restaurants IS 'A restaurant can only be ordered from when approved (is_approved = true / approval_state = APPROVED), online (is_online = true), and not soft-deleted (deleted_at IS NULL). Enforced in application queries, not triggers.';
COMMENT ON TABLE order_items IS 'Immutable order line-item snapshots after creation. Do not mutate price, name, or quantity snapshots post-order.';
