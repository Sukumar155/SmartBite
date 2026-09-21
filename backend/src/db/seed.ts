import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { query, transaction } from './index.js';
import { runMigrations } from './migrate.js';

export async function seedDatabase() {
  console.log('Seeding database with realistic initial marketplace data...');
  await runMigrations();

  const passwordHash = await bcrypt.hash('Password@123', 10);
  const adminHash = await bcrypt.hash('Admin@123', 10);

  await transaction(async (client) => {
    // 1. Create Users
    const adminId = 'u-admin-01';
    const restOwner1Id = 'u-owner-01';
    const restOwner2Id = 'u-owner-02';
    const restOwner3Id = 'u-owner-03';
    const delivery1Id = 'u-delivery-01';
    const delivery2Id = 'u-delivery-02';
    const customer1Id = 'u-customer-01';
    const customer2Id = 'u-customer-02';

    await client.query(`
      INSERT INTO users (id, name, email, phone, password_hash, role, is_verified, is_blocked)
      VALUES
        ($1, 'Marketplace Admin', 'admin@smartbite.com', '+919876543210', $2, 'ADMIN', true, false),
        ($3, 'Chef Sanjeev (Spice Junction)', 'spice@smartbite.com', '+919876543211', $4, 'RESTAURANT_OWNER', true, false),
        ($5, 'Harpreet Singh (Punjabi Rasoi)', 'punjabi@smartbite.com', '+919876543212', $4, 'RESTAURANT_OWNER', true, false),
        ($6, 'Venkatesh Iyer (Dosa House)', 'dosa@smartbite.com', '+919876543213', $4, 'RESTAURANT_OWNER', true, false),
        ($7, 'Rajesh Kumar (Verified Partner)', 'rajesh@smartbite.com', '+919876543214', $4, 'DELIVERY_PARTNER', true, false),
        ($8, 'Amit Sharma (Unverified Partner)', 'amit@smartbite.com', '+919876543215', $4, 'DELIVERY_PARTNER', false, false),
        ($9, 'Rahul Sharma (Customer)', 'rahul@gmail.com', '+919876543216', $4, 'CUSTOMER', true, false),
        ($10, 'Priya Patel (Customer)', 'priya@gmail.com', '+919876543217', $4, 'CUSTOMER', true, false)
      ON CONFLICT (id) DO NOTHING;
    `, [adminId, adminHash, restOwner1Id, passwordHash, restOwner2Id, restOwner3Id, delivery1Id, delivery2Id, customer1Id, customer2Id]);

    // 2. Customer Saved Addresses (Bangalore coordinates for demo)
    const addr1Id = 'addr-rahul-home';
    const addr2Id = 'addr-rahul-work';
    const addr3Id = 'addr-priya-home';

    await client.query(`
      INSERT INTO user_addresses (id, user_id, label, address_line1, address_line2, landmark, city, state, postal_code, latitude, longitude, is_default)
      VALUES
        ($1, $2, 'Home', 'Flat 402, Sunshine Heights', '12th Main, Indiranagar', 'Near Metro Station', 'Bengaluru', 'Karnataka', '560038', 12.9784, 77.6408, true),
        ($3, $2, 'Work', '4th Floor, Tech Hub Tower', 'Outer Ring Road, Bellandur', 'Opposite Ecospace', 'Bengaluru', 'Karnataka', '560103', 12.9279, 77.6836, false),
        ($4, $5, 'Home', 'Villa 12, Green Meadows', 'HSR Layout Sector 2', 'Near BDA Complex', 'Bengaluru', 'Karnataka', '560102', 12.9121, 77.6446, true)
      ON CONFLICT (id) DO NOTHING;
    `, [addr1Id, customer1Id, addr2Id, addr3Id, customer2Id]);

    // 3. Restaurants
    const rest1Id = 'rest-spice-junction';
    const rest2Id = 'rest-punjabi-rasoi';
    const rest3Id = 'rest-dosa-house';

    await client.query(`
      INSERT INTO restaurants (id, owner_id, name, description, cuisine_types, image_url, address, city, latitude, longitude, delivery_radius_km, is_approved, is_online, is_open, opening_time, closing_time, min_order_amount, avg_rating, rating_count)
      VALUES
        ($1, $2, 'Spice Junction & Biryani', 'Authentic Hyderabadi Biryani, Kebabs and Rich North Indian curries.', ARRAY['Biryani', 'North Indian', 'Mughlai'], 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&auto=format&fit=crop', '100 Feet Road, Indiranagar', 'Bengaluru', 12.9716, 77.6412, 12.0, true, true, true, '11:00', '23:30', 150.00, 4.6, 128),
        ($3, $4, 'Punjabi Rasoi', 'Homestyle creamy Paneer, Butter Chicken, and stuffed Amritsari Kulchas.', ARRAY['North Indian', 'Punjabi', 'Tandoor'], 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=600&auto=format&fit=crop', 'CMH Road, Indiranagar', 'Bengaluru', 12.9790, 77.6380, 10.0, true, true, true, '10:00', '23:00', 100.00, 4.4, 94),
        ($5, $6, 'Sri Dosa House', 'Crispy Ghee Podi Roast, Idlis, Vadas and filter coffee since 1985.', ARRAY['South Indian', 'Breakfast', 'Filter Coffee'], 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=600&auto=format&fit=crop', '12th Main, HAL 2nd Stage', 'Bengaluru', 12.9680, 77.6490, 8.0, true, true, true, '07:00', '22:00', 80.00, 4.8, 310)
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id, restOwner1Id, rest2Id, restOwner2Id, rest3Id, restOwner3Id]);

    // 4. Categories
    const cat1Id = 'cat-biryani';
    const cat2Id = 'cat-starters';
    const cat3Id = 'cat-punjabi-main';
    const cat4Id = 'cat-dosa-breakfast';

    await client.query(`
      INSERT INTO categories (id, restaurant_id, name, display_order, is_active)
      VALUES
        ($1, $2, 'Special Biryanis', 1, true),
        ($3, $2, 'Tandoori Starters', 2, true),
        ($4, $5, 'Curries & Breads', 1, true),
        ($6, $7, 'Signature Dosas & Tiffins', 1, true)
      ON CONFLICT (id) DO NOTHING;
    `, [cat1Id, rest1Id, cat2Id, cat3Id, rest2Id, cat4Id, rest3Id]);

    // 5. Food Items
    await client.query(`
      INSERT INTO food_items (id, restaurant_id, category_id, name, description, price, is_veg, is_available, image_url, preparation_time_minutes)
      VALUES
        ('food-01', $1, $2, 'Hyderabadi Chicken Dum Biryani', 'Slow-cooked fragrant basmati rice with succulent chicken pieces, fried onions and saffron.', 320.00, false, true, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500&auto=format&fit=crop', 25),
        ('food-02', $1, $2, 'Nawabi Paneer Dum Biryani', 'Marinated cottage cheese layered with aromatic spices and aged long grain basmati rice.', 280.00, true, true, 'https://images.unsplash.com/photo-1642821373181-696a54913e9a?w=500&auto=format&fit=crop', 20),
        ('food-03', $1, $3, 'Murgh Malai Tikka', 'Tender chicken morsels marinated in cheese, cream, cardamom and char-grilled in tandoor.', 340.00, false, true, 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=500&auto=format&fit=crop', 20),
        ('food-04', $4, $5, 'Butter Chicken & Butter Naan Combo', 'Rich tomato butter gravy with shredded tandoori chicken and two crisp garlic butter naans.', 360.00, false, true, 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=500&auto=format&fit=crop', 25),
        ('food-05', $4, $5, 'Dal Makhani Special', 'Black lentils slow cooked overnight on charcoal with butter and fresh cream.', 240.00, true, true, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=500&auto=format&fit=crop', 15),
        ('food-06', $6, $7, 'Ghee Butter Masala Dosa', 'Golden crispy rice crepe smeared with spiced red chutney, potato masala and topped with pure desi ghee.', 120.00, true, true, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=500&auto=format&fit=crop', 10),
        ('food-07', $6, $7, 'Button Ghee Sambar Idli (4 pcs)', 'Mini steamed rice cakes immersed in piping hot aromatic vegetable sambar and topped with ghee.', 90.00, true, true, 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=500&auto=format&fit=crop', 10)
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id, cat1Id, cat2Id, rest2Id, cat3Id, rest3Id, cat4Id]);

    // 6. Coupons
    await client.query(`
      INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount, max_discount_amount, valid_from, valid_to, usage_limit, times_used, restaurant_id, is_first_order_only, is_active)
      VALUES
        ('c-welcome50', 'WELCOME50', 'PERCENTAGE', 50.00, 199.00, 100.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 1000, 5, NULL, true, true),
        ('c-tasty20', 'TASTY20', 'PERCENTAGE', 20.00, 250.00, 120.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 500, 12, NULL, false, true),
        ('c-freedel', 'FREEDEL', 'FREE_DELIVERY', 30.00, 200.00, 50.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 500, 2, NULL, false, true),
        ('c-spice100', 'SPICE100', 'FLAT', 100.00, 400.00, 100.00, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', 200, 1, $1, false, true)
      ON CONFLICT (id) DO NOTHING;
    `, [rest1Id]);

    // 7. Initial Order with snapshots
    const sampleOrderId = 'order-demo-01';
    await client.query(`
      INSERT INTO orders (
        id, order_number, customer_id, restaurant_id, delivery_partner_id,
        delivery_address_snapshot, status, item_total, packaging_fee, delivery_fee,
        gst_amount, discount_amount, total_amount, coupon_id, payment_method, payment_status,
        special_instructions, estimated_delivery_minutes
      ) VALUES (
        $1, 'SB-2026-9001', $2, $3, $4,
        '{"label":"Home","address_line1":"Flat 402, Sunshine Heights","landmark":"Near Metro Station","city":"Bengaluru","postal_code":"560038","latitude":12.9784,"longitude":77.6408}'::jsonb,
        'OUT_FOR_DELIVERY', 320.00, 20.00, 30.00, 16.00, 50.00, 336.00, 'c-welcome50', 'UPI', 'PAID',
        'Please ring bell and leave at door', 30
      ) ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, customer1Id, rest1Id, delivery1Id]);

    await client.query(`
      INSERT INTO order_items (
        id, order_id, food_item_id, item_name_snapshot, item_price_snapshot, is_veg_snapshot, quantity, subtotal, special_instructions
      ) VALUES (
        'oi-01', $1, 'food-01', 'Hyderabadi Chicken Dum Biryani', 320.00, false, 1, 320.00, 'Extra salan and raita'
      ) ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId]);

    await client.query(`
      INSERT INTO payments (
        id, order_id, gateway, gateway_order_id, gateway_payment_id, gateway_signature, amount, currency, status, idempotency_key
      ) VALUES (
        'pay-01', $1, 'RAZORPAY', 'order_rzp_mock_12345', 'pay_rzp_mock_67890', 'mock_sig_valid_123', 336.00, 'INR', 'CAPTURED', 'idemp_order_demo_01'
      ) ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId]);

    await client.query(`
      INSERT INTO delivery_assignments (
        id, order_id, delivery_partner_id, status, estimated_earnings, pickup_time, distance_km
      ) VALUES (
        'da-01', $1, $2, 'ACCEPTED', 64.00, NOW() - INTERVAL '15 minutes', 2.8
      ) ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, delivery1Id]);

    await client.query(`
      INSERT INTO delivery_locations (
        id, order_id, delivery_partner_id, latitude, longitude, heading, speed
      ) VALUES (
        'dl-01', $1, $2, 12.9745, 77.6410, 45.0, 25.0
      ) ON CONFLICT (id) DO NOTHING;
    `, [sampleOrderId, delivery1Id]);

    // 8. Sample Support Ticket
    await client.query(`
      INSERT INTO support_tickets (
        id, ticket_number, customer_id, order_id, issue_type, subject, description, status, priority
      ) VALUES (
        'tkt-01', 'TKT-2026-001', $1, $2, 'ORDER_DELAYED', 'Delivery taking longer than expected', 'The order has been out for delivery for a bit, checking status.', 'OPEN', 'MEDIUM'
      ) ON CONFLICT (id) DO NOTHING;
    `, [customer1Id, sampleOrderId]);

    // 9. Sample Audit Event
    await client.query(`
      INSERT INTO audit_events (
        id, actor_id, actor_role, action, entity, entity_id, reason, metadata
      ) VALUES (
        'ae-01', $1, 'ADMIN', 'APPROVE_RESTAURANT', 'RESTAURANT', $2, 'Verified FSSAI license and bank details', '{"approved_at":"2026-09-15"}'::jsonb
      ) ON CONFLICT (id) DO NOTHING;
    `, [adminId, rest1Id]);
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
