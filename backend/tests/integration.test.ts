import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

jest.setTimeout(30000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 30000);

describe('SmartBite API End-to-End & Role Security Integration Tests', () => {
  let customerToken: string;
  let restaurantToken: string;
  let partnerToken: string;
  let adminToken: string;

  it('1. Should authenticate users across all roles and generate valid JWTs', async () => {
    // Customer login
    const custRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    expect(custRes.status).toBe(200);
    expect(custRes.body.token).toBeDefined();
    customerToken = custRes.body.token;

    // Restaurant Owner login
    const restRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'spice@smartbite.com', password: 'Password@123' });
    expect(restRes.status).toBe(200);
    restaurantToken = restRes.body.token;

    // Delivery Partner login
    const delRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rajesh@smartbite.com', password: 'Password@123' });
    expect(delRes.status).toBe(200);
    partnerToken = delRes.body.token;

    // Admin login
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@smartbite.com', password: 'Admin@123' });
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.token;
  });

  it('2. Role-Based Security: Customer MUST NOT access Admin or Delivery endpoints', async () => {
    // Customer tries to access admin analytics -> Expect 403 Forbidden
    const adminAccessRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(adminAccessRes.status).toBe(403);

    // Customer tries to access delivery partner feed -> Expect 403 Forbidden
    const deliveryAccessRes = await request(app)
      .get('/api/delivery/feed')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(deliveryAccessRes.status).toBe(403);
  });

  it('3. Discovery: Customers can discover approved & serviceable restaurants', async () => {
    const res = await request(app)
      .get('/api/restaurants/discover?lat=12.9784&lng=77.6408');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.restaurants.length).toBeGreaterThan(0);
    const firstRest = res.body.restaurants[0];
    expect(firstRest.distanceKm).toBeDefined();
    expect(firstRest.isCurrentlyOrderable).toBe(true);
  });

  it('4. Cart: Single-restaurant enforcement & server-side totals calculation', async () => {
    // Clear cart first for pristine state
    await request(app)
      .delete('/api/cart/clear')
      .set('Authorization', `Bearer ${customerToken}`);

    // Add item from Spice Junction
    const addRes1 = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'rest-spice-junction',
        foodItemId: 'food-01',
        quantity: 2,
      });
    expect(addRes1.status).toBe(200);

    // Get Cart - Check backend computed totals
    const cartRes = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(cartRes.status).toBe(200);
    expect(cartRes.body.totals.itemTotal).toBe(640); // 2 * 320 = 640
    expect(cartRes.body.totals.totalAmount).toBeGreaterThan(640);

    // Attempt to add item from a different restaurant (Dosa House) -> Expect 409 Conflict
    const conflictRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'rest-dosa-house',
        foodItemId: 'food-06',
        quantity: 1,
        replaceExisting: false,
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.conflict).toBe(true);
  });

  it('5. Order Placement: Authoritative pricing, atomic coupon, and Razorpay initiation', async () => {
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        addressId: 'addr-rahul-home',
        paymentMethod: 'UPI',
        couponCode: 'TASTY20',
        specialInstructions: 'Contactless delivery please',
      });

    expect(orderRes.status).toBe(201);
    expect(orderRes.body.success).toBe(true);
    expect(orderRes.body.order.orderNumber).toBeDefined();
    expect(orderRes.body.order.totals.discountAmount).toBe(120); // TASTY20 20% on 640 capped at 120
    expect(orderRes.body.payment).toBeDefined();
    expect(orderRes.body.payment.gatewayOrderId).toBeDefined();
  });

  it('6. Payment Verification: Valid signature confirms order', async () => {
    const gatewayOrderId = 'order_rzp_mock_12345';
    const gatewayPaymentId = 'pay_rzp_mock_67890';
    const validSignature = crypto
      .createHmac('sha256', config.razorpay.keySecret)
      .update(`${gatewayOrderId}|${gatewayPaymentId}`)
      .digest('hex');

    const verifyRes = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        gatewayOrderId,
        gatewayPaymentId,
        gatewaySignature: validSignature,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
  });

  it('7. Admin Governance & Analytics Dashboard', async () => {
    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.metrics.total_orders).toBeDefined();
    expect(analyticsRes.body.topRestaurants.length).toBeGreaterThan(0);
  });
});
