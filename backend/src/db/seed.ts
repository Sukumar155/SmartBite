import bcrypt from 'bcryptjs';
import { transaction } from './index.js';
import { runMigrations } from './migrate.js';
import { seedCityRestaurants } from './seedCities.js';
import { inferSeedNutritionForFoodItem } from '../utils/foodNutrition.js';

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().split('T')[0];
}

export async function seedDatabase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo accounts and sample data in production.');
  }
  console.log('Seeding database with realistic initial marketplace data...');
  await runMigrations();

  const passwordHash = await bcrypt.hash('Password@123', 10);
  const adminHash = await bcrypt.hash('Admin@123', 10);

  await transaction(async (client) => {
    // 1. Create Users (at least one user per role + 4 fitness personas)
    const adminId = 'u-admin-01';
    const supportId = 'u-support-01';
    const restOwner1Id = 'u-owner-01';
    const restOwner2Id = 'u-owner-02';
    const restOwner3Id = 'u-owner-03';
    const restOwner4Id = 'u-owner-04';
    const delivery1Id = 'u-delivery-01';
    const delivery2Id = 'u-delivery-02';
    const customer1Id = 'u-customer-01';
    const customer2Id = 'u-customer-02';

    // 4 Fitness Persona Users
    const personaGymId = 'u-persona-gym';
    const personaModerateId = 'u-persona-moderate';
    const personaLowId = 'u-persona-low';
    const personaIntenseId = 'u-persona-intense';

    await client.query(`
      INSERT INTO users (id, name, email, phone, password_hash, role, status, timezone, is_verified, is_blocked)
      VALUES
        ($1, 'Marketplace Admin', 'admin@smartbite.com', '+919876543210', $2, 'ADMIN', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($3, 'Chef Sanjeev (Spice Junction)', 'spice@smartbite.com', '+919876543211', $4, 'RESTAURANT_OWNER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($5, 'Harpreet Singh (Punjabi Rasoi)', 'punjabi@smartbite.com', '+919876543212', $4, 'RESTAURANT_OWNER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($6, 'Venkatesh Iyer (Dosa House)', 'dosa@smartbite.com', '+919876543213', $4, 'RESTAURANT_OWNER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($7, 'Rajesh Kumar (Verified Partner)', 'rajesh@smartbite.com', '+919876543214', $4, 'DELIVERY_PARTNER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($8, 'Amit Sharma (Unverified Partner)', 'amit@smartbite.com', '+919876543215', $4, 'DELIVERY_PARTNER', 'PENDING', 'Asia/Kolkata', false, false),
        ($9, 'Rahul Sharma (Customer)', 'rahul@gmail.com', '+919876543216', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($10, 'Priya Patel (Customer)', 'priya@gmail.com', '+919876543217', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($11, 'Ananya Rao (Support Specialist)', 'support@smartbite.com', '+919876543218', $4, 'SUPPORT', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($12, 'Meera Nair (Green Bowl Kitchen)', 'greenbowl@smartbite.com', '+919876543219', $4, 'RESTAURANT_OWNER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($13, 'Karan Verma (Gym Persona)', 'karan.gym@smartbite.com', '+919876543220', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($14, 'Pooja Mehta (Moderate Persona)', 'pooja.moderate@smartbite.com', '+919876543221', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($15, 'Suresh Kulkarni (Low-Activity Persona)', 'suresh.low@smartbite.com', '+919876543222', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false),
        ($16, 'Vikas Reddy (Intense Workout Persona)', 'vikas.intense@smartbite.com', '+919876543223', $4, 'CUSTOMER', 'ACTIVE', 'Asia/Kolkata', true, false)
      ON CONFLICT (id) DO NOTHING;
    `, [
      adminId, adminHash,
      restOwner1Id, passwordHash,
      restOwner2Id, restOwner3Id,
      delivery1Id, delivery2Id,
      customer1Id, customer2Id,
      supportId, restOwner4Id,
      personaGymId, personaModerateId, personaLowId, personaIntenseId,
    ]);

    // 1b. Delivery Partner Profiles
    await client.query(`
      INSERT INTO delivery_partners (id, user_id, vehicle_type, verification_status, is_available, service_area)
      VALUES
        ('dp-01', $1, 'BIKE', 'VERIFIED', true, 'Indiranagar & Koramangala, Bengaluru'),
        ('dp-02', $2, 'SCOOTER', 'PENDING', false, 'HSR Layout, Bengaluru')
      ON CONFLICT (id) DO NOTHING;
    `, [delivery1Id, delivery2Id]);

    // 2. Customer Saved Addresses (Bangalore coordinates for demo)
    const addr1Id = 'addr-rahul-home';
    const addr2Id = 'addr-rahul-work';
    const addr3Id = 'addr-priya-home';
    const addr4Id = 'addr-karan-home';

    await client.query(`
      INSERT INTO user_addresses (id, user_id, label, address_line1, address_line2, landmark, locality, city, state, postal_code, latitude, longitude, is_default)
      VALUES
        ($1, $2, 'Home', 'Flat 402, Sunshine Heights', '12th Main, Indiranagar', 'Near Metro Station', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9784, 77.6408, true),
        ($3, $2, 'Work', '4th Floor, Tech Hub Tower', 'Outer Ring Road, Bellandur', 'Opposite Ecospace', 'Bellandur', 'Bengaluru', 'Karnataka', '560103', 12.9279, 77.6836, false),
        ($4, $5, 'Home', 'Villa 12, Green Meadows', 'HSR Layout Sector 2', 'Near BDA Complex', 'HSR Layout', 'Bengaluru', 'Karnataka', '560102', 12.9121, 77.6446, true),
        ($6, $7, 'Home', 'Apt 304, FitLiving Residency', '80 Feet Road, Indiranagar', 'Near CMH Park', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9765, 77.6425, true)
      ON CONFLICT (id) DO NOTHING;
    `, [addr1Id, customer1Id, addr2Id, addr3Id, customer2Id, addr4Id, personaGymId]);

    await client.query(`
      INSERT INTO addresses (id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default)
      VALUES
        ('addr-rahul-home', $1, 'Home', 'Flat 402, Sunshine Heights', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9784, 77.6408, true),
        ('addr-rahul-work', $1, 'Work', '4th Floor, Tech Hub Tower', 'Bellandur', 'Bengaluru', 'Karnataka', '560103', 12.9279, 77.6836, false),
        ('addr-priya-home', $2, 'Home', 'Villa 12, Green Meadows', 'HSR Layout', 'Bengaluru', 'Karnataka', '560102', 12.9121, 77.6446, true),
        ('addr-karan-home', $3, 'Home', 'Apt 304, FitLiving Residency', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9765, 77.6425, true)
      ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, customer2Id, personaGymId]);

    // 3. Restaurants (4 total)
    const rest1Id = 'rest-spice-junction';
    const rest2Id = 'rest-punjabi-rasoi';
    const rest3Id = 'rest-dosa-house';
    const rest4Id = 'rest-green-bowl';

    await client.query(`
      INSERT INTO restaurants (
        id, owner_id, name, description, phone, cuisine, cuisine_types, image_url, address, city,
        latitude, longitude, delivery_radius_km, is_approved, approval_state, is_online, is_open, status,
        opening_time, closing_time, min_order_amount, rating, avg_rating, rating_count
      )
      VALUES
        ($1, $2, 'Spice Junction & Biryani', 'Authentic Hyderabadi Biryani, Kebabs and Rich North Indian curries.', '+918041234501', 'Biryani, North Indian, Mughlai', ARRAY['Biryani', 'North Indian', 'Mughlai'], 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&auto=format&fit=crop', '100 Feet Road, Indiranagar', 'Bengaluru', 12.9716, 77.6412, 12.0, true, 'APPROVED', true, true, 'ACTIVE', '11:00', '23:30', 150.00, 4.6, 4.6, 128),
        ($3, $4, 'Punjabi Rasoi', 'Homestyle creamy Paneer, Butter Chicken, and stuffed Amritsari Kulchas.', '+918041234502', 'North Indian, Punjabi, Tandoor', ARRAY['North Indian', 'Punjabi', 'Tandoor'], 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=600&auto=format&fit=crop', 'CMH Road, Indiranagar', 'Bengaluru', 12.9790, 77.6380, 10.0, true, 'APPROVED', true, true, 'ACTIVE', '10:00', '23:00', 100.00, 4.4, 4.4, 94),
        ($5, $6, 'Sri Dosa House', 'Crispy Ghee Podi Roast, Idlis, Vadas and filter coffee since 1985.', '+918041234503', 'South Indian, Breakfast, Filter Coffee', ARRAY['South Indian', 'Breakfast', 'Filter Coffee'], 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=600&auto=format&fit=crop', '12th Main, HAL 2nd Stage', 'Bengaluru', 12.9680, 77.6490, 8.0, true, 'APPROVED', true, true, 'ACTIVE', '07:00', '22:00', 80.00, 4.8, 4.8, 310),
        ($7, $8, 'Green Bowl & Protein Kitchen', 'Macro-balanced grain bowls, lean grilled proteins, salads and cold-pressed hydration.', '+918041234504', 'Healthy Bowls, High Protein, Salads', ARRAY['Healthy Bowls', 'High Protein', 'Salads'], 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600&auto=format&fit=crop', '12th Main Road, Indiranagar', 'Bengaluru', 12.9752, 77.6415, 10.0, true, 'APPROVED', true, true, 'ACTIVE', '08:00', '22:30', 120.00, 4.7, 4.7, 76)
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id, restOwner1Id, rest2Id, restOwner2Id, rest3Id, restOwner3Id, rest4Id, restOwner4Id]);

    // Ensure existing pre-seeded restaurants have phone populated if previously NULL
    await client.query(`UPDATE restaurants SET phone = COALESCE(phone, '+918041234501') WHERE id = $1`, [rest1Id]);
    await client.query(`UPDATE restaurants SET phone = COALESCE(phone, '+918041234502') WHERE id = $1`, [rest2Id]);
    await client.query(`UPDATE restaurants SET phone = COALESCE(phone, '+918041234503') WHERE id = $1`, [rest3Id]);

    // 4. Categories
    const cat1Id = 'cat-biryani';
    const cat2Id = 'cat-starters';
    const cat3Id = 'cat-punjabi-main';
    const cat4Id = 'cat-dosa-breakfast';
    const cat5Id = 'cat-protein-bowls';
    const cat6Id = 'cat-salads-hydration';

    await client.query(`
      INSERT INTO categories (id, restaurant_id, name, display_order, is_active, status)
      VALUES
        ($1, $2, 'Special Biryanis', 1, true, 'ACTIVE'),
        ($3, $2, 'Tandoori Starters', 2, true, 'ACTIVE'),
        ($4, $5, 'Curries & Breads', 1, true, 'ACTIVE'),
        ($6, $7, 'Signature Dosas & Tiffins', 1, true, 'ACTIVE'),
        ($8, $9, 'High Protein & Macro Bowls', 1, true, 'ACTIVE'),
        ($10, $9, 'Salads & Fresh Hydration', 2, true, 'ACTIVE')
      ON CONFLICT (id) DO NOTHING;
    `, [cat1Id, rest1Id, cat2Id, cat3Id, rest2Id, cat4Id, rest3Id, cat5Id, rest4Id, cat6Id]);

    // 5. Food Items
    await client.query(`
      INSERT INTO food_items (id, restaurant_id, category_id, name, description, price, discount, is_veg, dietary_label, is_available, image_url, image, preparation_time_minutes, prep_time_minutes)
      VALUES
        ('food-01', $1, $2, 'Hyderabadi Chicken Dum Biryani', 'Slow-cooked fragrant basmati rice with succulent chicken pieces, fried onions and saffron.', 320.00, 0.00, false, 'NON_VEG', true, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500&auto=format&fit=crop', 25, 25),
        ('food-02', $1, $2, 'Nawabi Paneer Dum Biryani', 'Marinated cottage cheese layered with aromatic spices and aged long grain basmati rice.', 280.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1642821373181-696a54913e9a?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1642821373181-696a54913e9a?w=500&auto=format&fit=crop', 20, 20),
        ('food-03', $1, $3, 'Murgh Malai Tikka', 'Tender chicken morsels marinated in cheese, cream, cardamom and char-grilled in tandoor.', 340.00, 0.00, false, 'NON_VEG', true, 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=500&auto=format&fit=crop', 20, 20),
        ('food-04', $4, $5, 'Butter Chicken & Butter Naan Combo', 'Rich tomato butter gravy with shredded tandoori chicken and two crisp garlic butter naans.', 360.00, 0.00, false, 'NON_VEG', true, 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=500&auto=format&fit=crop', 25, 25),
        ('food-05', $4, $5, 'Dal Makhani Special', 'Black lentils slow cooked overnight on charcoal with butter and fresh cream.', 240.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=500&auto=format&fit=crop', 15, 15),
        ('food-06', $6, $7, 'Ghee Butter Masala Dosa', 'Golden crispy rice crepe smeared with spiced red chutney, potato masala and topped with pure desi ghee.', 120.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=500&auto=format&fit=crop', 10, 10),
        ('food-07', $6, $7, 'Button Ghee Sambar Idli (4 pcs)', 'Mini steamed rice cakes immersed in piping hot aromatic vegetable sambar and topped with ghee.', 90.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=500&auto=format&fit=crop', 10, 10),
        ('food-08', $8, $9, 'Grilled Chicken & Quinoa Power Bowl', 'Herb-marinated chicken breast, fluffy quinoa, roasted broccoli, edamame and lemon tahini dressing.', 295.00, 15.00, false, 'HIGH_PROTEIN', true, 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop', 18, 18),
        ('food-09', $8, $9, 'Tandoori Paneer & Millet Bowl', 'Char-grilled cottage cheese cubes, foxtail millet, sautéed bell peppers and mint yogurt dip.', 260.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=500&auto=format&fit=crop', 15, 15),
        ('food-10', $8, $10, 'Avocado, Sprout & Kale Crunch Salad', 'Crisp kale, moong sprouts, cherry tomatoes, cucumber and avocado with cold-pressed olive dressing.', 220.00, 0.00, true, 'VEGAN', true, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500&auto=format&fit=crop', 12, 12),
        ('food-11', $8, $10, 'Tender Coconut & Mint Chia Cooler', 'Fresh tender coconut water infused with crushed mint, lime and soaked chia seeds.', 110.00, 0.00, true, 'VEGAN', true, 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=500&auto=format&fit=crop', 5, 5),
        ('food-12', $8, $9, 'Comfort Moong Dal Vegetable Khichdi', 'Lightly spiced split yellow moong dal and brown rice cooked with carrots, peas and bottle gourd.', 180.00, 0.00, true, 'VEG', true, 'https://images.unsplash.com/photo-1547592180-85f173990554?w=500&auto=format&fit=crop', 'https://images.unsplash.com/photo-1547592180-85f173990554?w=500&auto=format&fit=crop', 15, 15)
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id, cat1Id, cat2Id, rest2Id, cat3Id, rest3Id, cat4Id, rest4Id, cat5Id, cat6Id]);

    // 5b. Menu Tags & Food Item Tags
    await client.query(`
      INSERT INTO menu_tags (id, name, description)
      VALUES
        ('tag-protein-rich', 'protein_rich', 'Meals with higher protein density from lean meats, paneer, lentils or eggs'),
        ('tag-post-workout', 'post_workout', 'Balanced protein and complex carbs suited for post-exercise recovery'),
        ('tag-balanced', 'balanced', 'Well-proportioned macronutrients for steady daily energy'),
        ('tag-vegetable-rich', 'vegetable_rich', 'High-fiber greens and colorful vegetables'),
        ('tag-portion-conscious', 'portion_conscious', 'Moderate calorie and sensible portion sizing'),
        ('tag-light', 'light', 'Easy-to-digest, gently spiced meals'),
        ('tag-hydration', 'hydration', 'Natural fluids and electrolyte-rich beverages')
      ON CONFLICT (id) DO NOTHING;
    `);

    await client.query(`
      INSERT INTO food_item_tags (id, food_item_id, tag_id)
      VALUES
        ('fit-01', 'food-03', 'tag-protein-rich'),
        ('fit-02', 'food-05', 'tag-balanced'),
        ('fit-03', 'food-07', 'tag-light'),
        ('fit-04', 'food-07', 'tag-balanced'),
        ('fit-05', 'food-08', 'tag-protein-rich'),
        ('fit-06', 'food-08', 'tag-post-workout'),
        ('fit-07', 'food-09', 'tag-protein-rich'),
        ('fit-08', 'food-09', 'tag-balanced'),
        ('fit-09', 'food-10', 'tag-vegetable-rich'),
        ('fit-10', 'food-10', 'tag-portion-conscious'),
        ('fit-11', 'food-11', 'tag-hydration'),
        ('fit-12', 'food-11', 'tag-light'),
        ('fit-13', 'food-12', 'tag-light'),
        ('fit-14', 'food-12', 'tag-portion-conscious'),
        ('fit-15', 'food-12', 'tag-balanced')
      ON CONFLICT (id) DO NOTHING;
    `);

    // 5c. Sample Favorites
    await client.query(`
      INSERT INTO favorites (id, user_id, restaurant_id, food_item_id)
      VALUES
        ('fav-01', $1, $2, NULL),
        ('fav-02', $3, NULL, 'food-08')
      ON CONFLICT DO NOTHING;
    `, [customer1Id, rest1Id, personaGymId]);

    // 5d. Multi-city Tamil Nadu restaurants, menus & city owner accounts (additive & idempotent)
    await seedCityRestaurants(client, passwordHash);

    // 5e. Idempotent backfill of ingredients, allergens (keeping select items NULL -> unknown), and approx_calories
    const foodRowsRes = await client.query<{
      id: string;
      name: string;
      description: string | null;
      is_veg: boolean;
    }>(
      `SELECT id, name, description, is_veg
       FROM food_items
       WHERE approx_calories IS NULL`
    );
    for (const row of foodRowsRes.rows) {
      const info = inferSeedNutritionForFoodItem(row.id, row.name, row.description, row.is_veg);
      await client.query(
        `UPDATE food_items
         SET ingredients = $1::jsonb,
             allergens = $2::jsonb,
             approx_calories = $3
         WHERE id = $4 AND approx_calories IS NULL`,
        [
          JSON.stringify(info.ingredients),
          info.allergens === null ? null : JSON.stringify(info.allergens),
          info.approxCalories,
          row.id,
        ]
      );
    }

    // 6. Coupons
    await client.query(`
      INSERT INTO coupons (
        id, code, discount_type, discount_value, min_order_amount, minimum_order,
        max_discount_amount, maximum_discount, valid_from, valid_to, start_date, end_date,
        usage_limit, per_user_limit, times_used, restaurant_id, is_first_order_only, is_active, status
      )
      VALUES
        ('c-welcome50', 'WELCOME50', 'PERCENTAGE', 50.00, 199.00, 199.00, 100.00, 100.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 1000, 1, 5, NULL, true, true, 'ACTIVE'),
        ('c-tasty20', 'TASTY20', 'PERCENTAGE', 20.00, 250.00, 250.00, 120.00, 120.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 500, 500, 12, NULL, false, true, 'ACTIVE'),
        ('c-freedel', 'FREEDEL', 'FREE_DELIVERY', 30.00, 200.00, 200.00, 50.00, 50.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 500, 3, 2, NULL, false, true, 'ACTIVE'),
        ('c-spice100', 'SPICE100', 'FLAT', 100.00, 400.00, 400.00, 100.00, 100.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 200, 2, 1, $1, false, true, 'ACTIVE'),
        ('c-fitfuel15', 'FITFUEL15', 'PERCENTAGE', 15.00, 200.00, 200.00, 90.00, 90.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '45 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '45 days', 500, 3, 0, $2, false, true, 'ACTIVE')
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id, rest4Id]);

    await client.query(`
      UPDATE coupons
      SET per_user_limit = GREATEST(per_user_limit, 500), updated_at = NOW()
      WHERE id = 'c-tasty20' AND per_user_limit < 500
    `);

    // 7. Sample Orders in Different Statuses
    const sampleOrderId = 'order-demo-01';
    const deliveredOrderId = 'order-demo-02';
    const preparingOrderId = 'order-demo-03';
    const placedOrderId = 'order-demo-04';
    const cancelledOrderId = 'order-demo-05';
    const refundedOrderId = 'order-demo-06';

    await client.query(`
      INSERT INTO orders (
        id, order_number, customer_id, restaurant_id, delivery_partner_id, address_id,
        delivery_address_snapshot, status, order_status, item_total, subtotal, packaging_fee,
        delivery_fee, platform_fee, gst_amount, tax, discount_amount, discount, total_amount,
        coupon_id, payment_method, payment_status, cancellation_reason, special_instructions,
        estimated_delivery_minutes, placed_at, confirmed_at, delivered_at, cancelled_at
      ) VALUES
        (
          $1, 'SB-2026-9001', $2, $3, $4, 'addr-rahul-home',
          '{"label":"Home","address_line1":"Flat 402, Sunshine Heights","landmark":"Near Metro Station","city":"Bengaluru","postal_code":"560038","latitude":12.9784,"longitude":77.6408}'::jsonb,
          'OUT_FOR_DELIVERY', 'OUT_FOR_DELIVERY', 320.00, 320.00, 20.00, 30.00, 0.00, 16.00, 16.00, 50.00, 50.00, 336.00,
          'c-welcome50', 'UPI', 'PAID', NULL, 'Please ring bell and leave at door', 30,
          NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '32 minutes', NULL, NULL
        ),
        (
          $5, 'SB-2026-9002', $6, $7, $4, 'addr-priya-home',
          '{"label":"Home","address_line1":"Villa 12, Green Meadows","landmark":"Near BDA Complex","city":"Bengaluru","postal_code":"560102","latitude":12.9121,"longitude":77.6446}'::jsonb,
          'DELIVERED', 'DELIVERED', 210.00, 210.00, 20.00, 40.00, 0.00, 10.50, 10.50, 0.00, 0.00, 280.50,
          NULL, 'CARD', 'PAID', NULL, 'Extra sambar please', 25,
          NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '28 minutes', NULL
        ),
        (
          $8, 'SB-2026-9003', $9, $10, NULL, 'addr-karan-home',
          '{"label":"Home","address_line1":"Apt 304, FitLiving Residency","landmark":"Near CMH Park","city":"Bengaluru","postal_code":"560038","latitude":12.9765,"longitude":77.6425}'::jsonb,
          'PREPARING', 'PREPARING', 590.00, 590.00, 20.00, 30.00, 0.00, 29.50, 29.50, 118.00, 118.00, 551.50,
          'c-tasty20', 'UPI', 'PAID', NULL, 'No cutlery needed', 25,
          NOW() - INTERVAL '18 minutes', NOW() - INTERVAL '16 minutes', NULL, NULL
        ),
        (
          $11, 'SB-2026-9004', $12, $13, NULL, NULL,
          '{"label":"Home","address_line1":"5th Cross, Malleswaram","city":"Bengaluru","postal_code":"560003","latitude":13.0031,"longitude":77.5643}'::jsonb,
          'PLACED', 'PLACED', 240.00, 240.00, 20.00, 50.00, 0.00, 12.00, 12.00, 0.00, 0.00, 322.00,
          NULL, 'WALLET', 'PENDING', NULL, NULL, 35,
          NOW() - INTERVAL '5 minutes', NULL, NULL, NULL
        ),
        (
          $14, 'SB-2026-9005', $15, $7, NULL, NULL,
          '{"label":"Home","address_line1":"14th Main, Jayanagar","city":"Bengaluru","postal_code":"560011","latitude":12.9299,"longitude":77.5824}'::jsonb,
          'CANCELLED', 'CANCELLED', 120.00, 120.00, 20.00, 40.00, 0.00, 6.00, 6.00, 0.00, 0.00, 186.00,
          NULL, 'COD', 'PENDING', 'Customer changed delivery time preference', NULL, 30,
          NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day', NULL, NOW() - INTERVAL '23 hours'
        ),
        (
          $16, 'SB-2026-9006', $6, $3, NULL, 'addr-priya-home',
          '{"label":"Home","address_line1":"Villa 12, Green Meadows","city":"Bengaluru","postal_code":"560102","latitude":12.9121,"longitude":77.6446}'::jsonb,
          'REFUNDED', 'REFUNDED', 280.00, 280.00, 20.00, 40.00, 0.00, 14.00, 14.00, 0.00, 0.00, 354.00,
          NULL, 'NET_BANKING', 'REFUNDED', 'Item unavailable at kitchen dispatch', NULL, 35,
          NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days', NULL, NOW() - INTERVAL '3 days'
        )
      ON CONFLICT (id) DO NOTHING;
    `, [
      sampleOrderId, customer1Id, rest1Id, delivery1Id,
      deliveredOrderId, customer2Id, rest3Id,
      preparingOrderId, personaGymId, rest4Id,
      placedOrderId, personaModerateId, rest2Id,
      cancelledOrderId, personaLowId,
      refundedOrderId,
    ]);

    await client.query(`
      INSERT INTO order_items (
        id, order_id, food_item_id, item_name_snapshot, name_snapshot, item_price_snapshot, price_snapshot,
        discount_snapshot, is_veg_snapshot, quantity, subtotal, special_instructions
      ) VALUES
        ('oi-01', $1, 'food-01', 'Hyderabadi Chicken Dum Biryani', 'Hyderabadi Chicken Dum Biryani', 320.00, 320.00, 0.00, false, 1, 320.00, 'Extra salan and raita'),
        ('oi-02', $2, 'food-06', 'Ghee Butter Masala Dosa', 'Ghee Butter Masala Dosa', 120.00, 120.00, 0.00, true, 1, 120.00, 'Crisp roast'),
        ('oi-03', $2, 'food-07', 'Button Ghee Sambar Idli (4 pcs)', 'Button Ghee Sambar Idli (4 pcs)', 90.00, 90.00, 0.00, true, 1, 90.00, NULL),
        ('oi-04', $3, 'food-08', 'Grilled Chicken & Quinoa Power Bowl', 'Grilled Chicken & Quinoa Power Bowl', 295.00, 295.00, 0.00, false, 2, 590.00, 'Extra lemon dressing'),
        ('oi-05', $4, 'food-05', 'Dal Makhani Special', 'Dal Makhani Special', 240.00, 240.00, 0.00, true, 1, 240.00, NULL),
        ('oi-06', $5, 'food-06', 'Ghee Butter Masala Dosa', 'Ghee Butter Masala Dosa', 120.00, 120.00, 0.00, true, 1, 120.00, NULL),
        ('oi-07', $6, 'food-02', 'Nawabi Paneer Dum Biryani', 'Nawabi Paneer Dum Biryani', 280.00, 280.00, 0.00, true, 1, 280.00, NULL)
      ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, deliveredOrderId, preparingOrderId, placedOrderId, cancelledOrderId, refundedOrderId]);

    await client.query(`
      INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, reason)
      VALUES
        ('osh-01', $1, NULL, 'PLACED', $7, 'Order created'),
        ('osh-02', $1, 'PLACED', 'CONFIRMED', $7, 'Payment captured'),
        ('osh-03', $1, 'CONFIRMED', 'OUT_FOR_DELIVERY', $8, 'Picked up by delivery partner'),
        ('osh-04', $2, NULL, 'PLACED', $9, 'Order created'),
        ('osh-05', $2, 'OUT_FOR_DELIVERY', 'DELIVERED', $8, 'Handed to customer'),
        ('osh-06', $3, NULL, 'CONFIRMED', $10, 'Payment confirmed'),
        ('osh-07', $3, 'CONFIRMED', 'PREPARING', $11, 'Kitchen accepted order'),
        ('osh-08', $4, NULL, 'PLACED', $12, 'Awaiting payment confirmation'),
        ('osh-09', $5, 'CONFIRMED', 'CANCELLED', $13, 'Customer changed delivery time preference'),
        ('osh-10', $6, 'CANCELLED', 'REFUNDED', $14, 'Refund processed to source account')
      ON CONFLICT (id) DO NOTHING;
    `, [
      sampleOrderId, deliveredOrderId, preparingOrderId, placedOrderId, cancelledOrderId, refundedOrderId,
      customer1Id, delivery1Id, customer2Id, personaGymId, restOwner4Id, personaModerateId, personaLowId, adminId,
    ]);

    await client.query(`
      INSERT INTO payments (
        id, order_id, gateway, gateway_order_id, gateway_payment_id, transaction_id, gateway_signature,
        amount, currency, status, paid_at, idempotency_key
      ) VALUES
        ('pay-01', $1, 'RAZORPAY', 'order_rzp_mock_12345', 'pay_rzp_mock_67890', 'txn_rzp_9001', 'mock_sig_valid_123', 336.00, 'INR', 'CAPTURED', NOW() - INTERVAL '32 minutes', 'idemp_order_demo_01'),
        ('pay-02', $2, 'RAZORPAY', 'order_rzp_mock_9002', 'pay_rzp_mock_9002', 'txn_rzp_9002', 'mock_sig_valid_9002', 280.50, 'INR', 'CAPTURED', NOW() - INTERVAL '2 days', 'idemp_order_demo_02'),
        ('pay-03', $3, 'RAZORPAY', 'order_rzp_mock_9003', 'pay_rzp_mock_9003', 'txn_rzp_9003', 'mock_sig_valid_9003', 551.50, 'INR', 'CAPTURED', NOW() - INTERVAL '16 minutes', 'idemp_order_demo_03'),
        ('pay-04', $4, 'RAZORPAY', 'order_rzp_mock_9004', NULL, NULL, NULL, 322.00, 'INR', 'PENDING', NULL, 'idemp_order_demo_04'),
        ('pay-05', $5, 'RAZORPAY', 'order_rzp_mock_9006', 'pay_rzp_mock_9006', 'txn_rzp_9006', 'mock_sig_valid_9006', 354.00, 'INR', 'REFUNDED', NOW() - INTERVAL '3 days', 'idemp_order_demo_06')
      ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, deliveredOrderId, preparingOrderId, placedOrderId, refundedOrderId]);

    await client.query(`
      INSERT INTO payment_events (id, payment_id, gateway_event_id, event_type, payload, processed_at, status)
      VALUES
        ('pe-01', 'pay-01', 'evt_rzp_9001', 'payment.captured', '{"event":"payment.captured","order_id":"order_rzp_mock_12345"}'::jsonb, NOW() - INTERVAL '32 minutes', 'PROCESSED'),
        ('pe-02', 'pay-02', 'evt_rzp_9002', 'payment.captured', '{"event":"payment.captured","order_id":"order_rzp_mock_9002"}'::jsonb, NOW() - INTERVAL '2 days', 'PROCESSED'),
        ('pe-03', 'pay-05', 'evt_rzp_9006_refund', 'refund.processed', '{"event":"refund.processed","order_id":"order_rzp_mock_9006"}'::jsonb, NOW() - INTERVAL '3 days', 'PROCESSED')
      ON CONFLICT (id) DO NOTHING;
    `);

    await client.query(`
      INSERT INTO refunds (id, payment_id, order_id, amount, status, reason, gateway_refund_id)
      VALUES
        ('ref-01', 'pay-05', $1, 354.00, 'COMPLETED', 'Item unavailable at kitchen dispatch', 'rfnd_rzp_mock_9006')
      ON CONFLICT (id) DO NOTHING;
    `, [refundedOrderId]);

    await client.query(`
      INSERT INTO coupon_redemptions (id, coupon_id, user_id, order_id, discount_applied)
      VALUES
        ('cr-01', 'c-welcome50', $1, $2, 50.00),
        ('cr-02', 'c-tasty20', $3, $4, 118.00)
      ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, sampleOrderId, personaGymId, preparingOrderId]);

    await client.query(`
      INSERT INTO delivery_assignments (
        id, order_id, delivery_partner_id, partner_id, status,
        pickup_latitude, pickup_longitude, drop_latitude, drop_longitude,
        estimated_earnings, earnings, pickup_time, delivered_time, accepted_at, picked_up_at, completed_at, distance_km
      ) VALUES
        ('da-01', $1, $2, 'dp-01', 'ACCEPTED', 12.9716, 77.6412, 12.9784, 77.6408, 64.00, 64.00, NOW() - INTERVAL '15 minutes', NULL, NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '15 minutes', NULL, 2.8),
        ('da-02', $3, $2, 'dp-01', 'COMPLETED', 12.9680, 77.6490, 12.9121, 77.6446, 114.40, 114.40, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '28 minutes', NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '28 minutes', 6.2),
        ('da-03', $4, NULL, NULL, 'REQUESTED', 12.9790, 77.6380, 13.0031, 77.5643, 142.00, 142.00, NULL, NULL, NULL, NULL, NULL, 8.5)
      ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, delivery1Id, deliveredOrderId, placedOrderId]);

    await client.query(`
      INSERT INTO delivery_locations (
        id, order_id, assignment_id, delivery_partner_id, latitude, longitude, heading, speed, source
      ) VALUES
        ('dl-01', $1, 'da-01', $2, 12.9745, 77.6410, 45.0, 25.0, 'simulated'),
        ('dl-02', $3, 'da-02', $2, 12.9121, 77.6446, 180.0, 0.0, 'live')
      ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, delivery1Id, deliveredOrderId]);

    await client.query(`
      INSERT INTO reviews (
        id, order_id, customer_id, user_id, restaurant_id, delivery_partner_id,
        target_type, target_id, rating, dimension_ratings, comment, moderation_state,
        restaurant_rating, restaurant_review, delivery_rating, delivery_review
      ) VALUES (
        'rev-01', $1, $2, $2, $3, $4,
        'restaurant', $3, 5, '{"food_quality":5,"packaging":5,"portion_size":4}'::jsonb,
        'Crispy dosa and piping hot sambar, arrived right on time!', 'APPROVED',
        5, 'Crispy dosa and piping hot sambar, arrived right on time!', 5, 'Polite and quick delivery'
      ) ON CONFLICT (id) DO NOTHING;
    `, [deliveredOrderId, customer2Id, rest3Id, delivery1Id]);

    // 8. Sample Support Ticket & Messages
    await client.query(`
      INSERT INTO support_tickets (
        id, ticket_number, customer_id, user_id, order_id, issue_type, category,
        subject, description, status, priority, assigned_admin_id, assigned_to
      ) VALUES (
        'tkt-01', 'TKT-2026-001', $1, $1, $2, 'ORDER_DELAYED', 'ORDER_DELAYED',
        'Delivery taking longer than expected', 'The order has been out for delivery for a bit, checking status.',
        'IN_PROGRESS', 'MEDIUM', $3, $3
      ) ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, sampleOrderId, supportId]);

    await client.query(`
      INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_role, message, is_internal)
      VALUES
        ('tm-01', 'tkt-01', $1, 'CUSTOMER', 'Hi, could you check where my order is?', false),
        ('tm-02', 'tkt-01', $2, 'SUPPORT', 'Hi Rahul! Your rider Rajesh is 5 minutes away from Indiranagar 12th Main.', false)
      ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, supportId]);

    await client.query(`
      INSERT INTO notifications (id, user_id, type, title, body, data, is_read)
      VALUES
        ('notif-app-01', $1, 'ORDER_UPDATE', 'Order Out For Delivery', 'Order SB-2026-9001 is on the way!', '{"orderId":"order-demo-01"}'::jsonb, false),
        ('notif-app-02', $2, 'PAYMENT_UPDATE', 'Refund Completed', 'Refund of Rs. 354.00 for SB-2026-9006 is complete.', '{"orderId":"order-demo-06"}'::jsonb, true)
      ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, customer2Id]);

    // 9. Sample Audit Event
    await client.query(`
      INSERT INTO audit_events (
        id, actor_id, actor_role, action, entity, entity_id, reason, metadata
      ) VALUES (
        'ae-01', $1, 'ADMIN', 'APPROVE_RESTAURANT', 'RESTAURANT', $2, 'Verified FSSAI license and bank details', '{"approved_at":"2026-09-15"}'::jsonb
      ) ON CONFLICT (id) DO NOTHING;
    `, [adminId, rest1Id]);

    // =====================================================================
    // 10. Smart Fitness Monitor — 14 Days of Seed Data for 4 Test Personas
    // =====================================================================
    const personas = [
      {
        id: 'gym',
        userId: personaGymId,
        name: 'Karan Verma',
        age: 24,
        gender: 'Male',
        height: 180,
        weight: 78,
        goal: 'MUSCLE_BUILDING',
        activityLevel: 'HIGHLY_ACTIVE',
        avgSteps: 8500,
        gymStatus: 'GYM_GOER',
        workoutType: 'Strength & Hypertrophy',
        freq: 5,
        prefTime: 'EVENING',
        diet: 'NON_VEG',
        sleep: 8.0,
        water: 3.5,
        limitations: null,
        goalTarget: 8500,
        stepsSeries: [8200, 9100, 8800, 7900, 9400, 8600, 9000, 8400, 9200, 8700, 9500, 8100, 8900, 9050],
        sleepSeries: [8.0, 7.5, 8.2, 7.8, 8.0, 8.5, 7.9, 8.0, 7.6, 8.1, 8.0, 7.8, 8.2, 8.0],
        waterSeries: [3.5, 3.8, 3.4, 3.2, 3.6, 3.5, 3.7, 3.5, 3.6, 3.3, 3.8, 3.5, 3.6, 3.5],
        workouts: [
          { daysAgo: 13, type: 'Upper Body Push', dur: 50, band: 'MODERATE' },
          { daysAgo: 11, type: 'Pull & Back', dur: 55, band: 'MODERATE' },
          { daysAgo: 9, type: 'Leg Day', dur: 50, band: 'HIGH' },
          { daysAgo: 7, type: 'Chest & Triceps', dur: 45, band: 'MODERATE' },
          { daysAgo: 5, type: 'Shoulders & Core', dur: 45, band: 'MODERATE' },
          { daysAgo: 3, type: 'Back & Biceps', dur: 50, band: 'MODERATE' },
          { daysAgo: 1, type: 'Full Body Conditioning', dur: 45, band: 'MODERATE' },
        ],
      },
      {
        id: 'moderate',
        userId: personaModerateId,
        name: 'Pooja Mehta',
        age: 35,
        gender: 'Female',
        height: 165,
        weight: 64,
        goal: 'GENERAL_FITNESS',
        activityLevel: 'MODERATELY_ACTIVE',
        avgSteps: 6000,
        gymStatus: 'HOME_WORKOUT',
        workoutType: 'Yoga & Bodyweight',
        freq: 3,
        prefTime: 'MORNING',
        diet: 'VEG',
        sleep: 7.5,
        water: 2.5,
        limitations: null,
        goalTarget: 6200,
        // Day index 5 (5 days ago) has NULL steps/calories to test missing != 0 distinction
        stepsSeries: [6100, 5800, 6400, 5950, 6200, null, 6050, 5900, 6300, 6150, 5700, 6250, 6000, 6180],
        sleepSeries: [7.5, 7.2, 7.8, 7.5, 7.4, null, 7.6, 7.5, 7.3, 7.7, 7.5, 7.6, 7.4, 7.5],
        waterSeries: [2.5, 2.3, 2.6, 2.5, 2.4, 2.0, 2.5, 2.5, 2.7, 2.4, 2.5, 2.6, 2.5, 2.5],
        workouts: [
          { daysAgo: 12, type: 'Morning Yoga Flow', dur: 35, band: 'MODERATE' },
          { daysAgo: 8, type: 'Core & Pilates', dur: 30, band: 'MODERATE' },
          { daysAgo: 4, type: 'Brisk Park Walk', dur: 40, band: 'LIGHT' },
          { daysAgo: 2, type: 'Bodyweight Circuit', dur: 30, band: 'MODERATE' },
        ],
      },
      {
        id: 'low',
        userId: personaLowId,
        name: 'Suresh Kulkarni',
        age: 48,
        gender: 'Male',
        height: 168,
        weight: 78,
        goal: 'DAILY_ACTIVITY_IMPROVEMENT',
        activityLevel: 'SEDENTARY',
        avgSteps: 3800,
        gymStatus: 'NON_GYM',
        workoutType: 'Walking',
        freq: 1,
        prefTime: 'EVENING',
        diet: 'VEG',
        sleep: 7.0,
        water: 2.0,
        limitations: 'Mild knee stiffness on stairs',
        goalTarget: 4000,
        stepsSeries: [3500, 3900, 3700, 4100, 3600, 3850, 3400, null, 3950, 4050, 3750, 3650, 3900, 4100],
        sleepSeries: [6.8, 7.0, 6.5, 7.2, 7.0, 7.1, 6.8, 7.0, 7.0, 7.2, 6.9, 7.0, 7.1, 7.0],
        waterSeries: [1.8, 2.0, 1.9, 2.1, 2.0, 1.8, 2.0, 1.9, 2.0, 2.1, 2.0, 1.9, 2.0, 2.1],
        workouts: [
          { daysAgo: 10, type: 'Evening Neighborhood Walk', dur: 20, band: 'LIGHT' },
          { daysAgo: 3, type: 'Gentle Mobility & Walk', dur: 25, band: 'LIGHT' },
        ],
      },
      {
        id: 'intense',
        userId: personaIntenseId,
        name: 'Vikas Reddy',
        age: 27,
        gender: 'Male',
        height: 176,
        weight: 74,
        goal: 'STRENGTH_IMPROVEMENT',
        activityLevel: 'HIGHLY_ACTIVE',
        avgSteps: 8000,
        gymStatus: 'GYM_GOER',
        workoutType: 'Powerlifting & HIIT',
        freq: 6,
        prefTime: 'MORNING',
        diet: 'NON_VEG',
        sleep: 7.8,
        water: 3.5,
        limitations: null,
        goalTarget: 8000,
        stepsSeries: [8400, 8900, 9200, 8100, 8700, 9500, 8600, 8300, 9000, 8800, 9100, 9400, 9600, 9300],
        sleepSeries: [7.5, 7.8, 7.2, 8.0, 7.5, 7.0, 7.8, 7.5, 7.4, 7.6, 7.2, 7.0, 6.8, 7.1],
        waterSeries: [3.2, 3.5, 3.6, 3.4, 3.5, 3.7, 3.5, 3.3, 3.6, 3.5, 3.6, 3.8, 3.9, 3.8],
        // Consecutive intense workout days on daysAgo 3, 2, 1 (triggers recovery override)
        workouts: [
          { daysAgo: 12, type: 'Barbell Squat Session', dur: 60, band: 'HIGH' },
          { daysAgo: 9, type: 'HIIT Sprints', dur: 45, band: 'HIGH' },
          { daysAgo: 6, type: 'Bench & Overhead Press', dur: 55, band: 'MODERATE' },
          { daysAgo: 3, type: 'Heavy Squats & Legs', dur: 70, band: 'HIGH' },
          { daysAgo: 2, type: 'Heavy Deadlifts & Back', dur: 65, band: 'HIGH' },
          { daysAgo: 1, type: 'MetCon Conditioning', dur: 75, band: 'EXTREME' },
        ],
      },
    ];

    for (const p of personas) {
      await client.query(`
        INSERT INTO fitness_profiles (
          id, user_id, name, age, gender_optional, height, weight,
          fitness_goal, activity_level_input, average_daily_steps, gym_status,
          workout_type, workout_frequency, preferred_workout_time, dietary_preference,
          sleep_duration, water_intake, limitations_text, onboarding_completed, fitness_food_suggestions_enabled
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11,
          $12, $13, $14, $15,
          $16, $17, $18, true, true
        ) ON CONFLICT (user_id) DO NOTHING;
      `, [
        `fit-prof-${p.id}`, p.userId, p.name, p.age, p.gender, p.height, p.weight,
        p.goal, p.activityLevel, p.avgSteps, p.gymStatus,
        p.workoutType, p.freq, p.prefTime, p.diet,
        p.sleep, p.water, p.limitations,
      ]);

      await client.query(`
        INSERT INTO notification_preferences (
          id, user_id, inactivity_enabled, step_proximity_enabled, workout_reminder_enabled,
          hydration_enabled, recovery_enabled, quiet_hours_start, quiet_hours_end, daily_limit,
          fitness_food_suggestions_enabled
        ) VALUES ($1, $2, true, true, true, true, true, '22:00', '07:00', 3, true)
        ON CONFLICT (user_id) DO NOTHING;
      `, [`notif-pref-${p.id}`, p.userId]);

      await client.query(`
        INSERT INTO fitness_goals (
          id, user_id, goal_type, target_metric, target_value, start_date, status
        ) VALUES ($1, $2, $3, 'STEPS', $4, $5, 'ACTIVE')
        ON CONFLICT (id) DO NOTHING;
      `, [`fit-goal-${p.id}`, p.userId, p.goal, p.goalTarget, isoDateDaysAgo(14)]);

      // 14 days of daily_activity (daysAgo 14 down to 1)
      for (let i = 0; i < 14; i++) {
        const daysAgo = 14 - i;
        const dateStr = isoDateDaysAgo(daysAgo);
        const steps = p.stepsSeries[i];
        const sleepHrs = p.sleepSeries[i];
        const waterL = p.waterSeries[i];
        const calories = steps !== null ? Number((steps * 0.048).toFixed(2)) : null;
        const activeMin = steps !== null ? Math.round(steps / 140) : null;
        const distance = steps !== null ? Number((steps * 0.00072).toFixed(2)) : null;
        const matchedWorkout = p.workouts.find((w) => w.daysAgo === daysAgo);
        const workoutMins = steps !== null ? (matchedWorkout ? matchedWorkout.dur : 0) : null;

        await client.query(`
          INSERT INTO daily_activity (
            id, user_id, date, steps, calories_burned, active_minutes, distance,
            water_intake, sleep_hours, workout_minutes, source, is_reliable, notes
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'MANUAL', true, $11)
          ON CONFLICT DO NOTHING;
        `, [
          `act-${p.id}-${String(i + 1).padStart(2, '0')}`,
          p.userId,
          dateStr,
          steps,
          calories,
          activeMin,
          distance,
          waterL,
          sleepHrs,
          workoutMins,
          steps === null ? 'Rest/unlogged day' : `Seeded day ${i + 1} activity`,
        ]);
      }

      // Workout history records
      for (let wi = 0; wi < p.workouts.length; wi++) {
        const w = p.workouts[wi];
        await client.query(`
          INSERT INTO workout_history (
            id, user_id, date, workout_type, duration_minutes, intensity_band, completed, source, notes
          ) VALUES ($1, $2, $3, $4, $5, $6, true, 'MANUAL', $7)
          ON CONFLICT (id) DO NOTHING;
        `, [
          `wh-${p.id}-${String(wi + 1).padStart(2, '0')}`,
          p.userId,
          isoDateDaysAgo(w.daysAgo),
          w.type,
          w.dur,
          w.band,
          `${w.band} intensity ${w.type}`,
        ]);
      }

      // Snapshot, Recommendation, Progress, and Target History sample records (dated 1 day ago)
      const yesterday = isoDateDaysAgo(1);
      const snapId = `snap-${p.id}-01`;
      await client.query(`
        INSERT INTO fitness_input_snapshots (
          id, user_id, date, profile_version, activity_window, workout_window, data_status
        ) VALUES ($1, $2, $3, '1.0.0', '[]'::jsonb, '[]'::jsonb, 'confident')
        ON CONFLICT (id) DO NOTHING;
      `, [snapId, p.userId, yesterday]);

      await client.query(`
        INSERT INTO fitness_recommendations (
          id, user_id, date, recommendation_type, title, description, target, priority,
          completed, rationale, safety_level, input_snapshot_id, rule_version
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, 'HIGH',
          false, 'Seeded persona guidance', 'SAFE', $8, '1.0.0'
        ) ON CONFLICT DO NOTHING;
      `, [
        `rec-${p.id}-01`,
        p.userId,
        yesterday,
        p.id === 'intense' ? 'RECOVERY' : 'WALKING',
        p.id === 'intense' ? 'Active Recovery & Joint Mobility' : `Daily Movement Target: ${p.goalTarget} Steps`,
        p.id === 'intense'
          ? 'Prioritize gentle mobility after consecutive high-intensity sessions.'
          : `Progressive movement goal calibrated to ${p.avgSteps} baseline steps.`,
        p.id === 'intense' ? '20 mins gentle movement' : `${p.goalTarget} steps`,
        snapId,
      ]);

      const actualSteps = p.stepsSeries[13] ?? 0;
      const pct = Number(Math.min(100, (actualSteps / p.goalTarget) * 100).toFixed(2));
      await client.query(`
        INSERT INTO fitness_progress (
          id, user_id, date, metric, target_value, actual_value, completion_percent, baseline_value, adjustment_reason
        ) VALUES ($1, $2, $3, 'STEPS', $4, $5, $6, $7, 'Steady adherence to personalized baseline')
        ON CONFLICT (id) DO NOTHING;
      `, [`prog-${p.id}-01`, p.userId, yesterday, p.goalTarget, actualSteps, pct, p.avgSteps]);

      await client.query(`
        INSERT INTO fitness_target_history (
          id, user_id, metric, old_target, new_target, reason, rule_version, effective_date
        ) VALUES ($1, $2, 'STEPS', $3, $4, 'Initial calibrated target from onboarding and 14-day trend', '1.0.0', $5)
        ON CONFLICT (id) DO NOTHING;
      `, [`th-${p.id}-01`, p.userId, p.avgSteps, p.goalTarget, isoDateDaysAgo(7)]);
    }
  });

  console.log('Seed data successfully written.');
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
