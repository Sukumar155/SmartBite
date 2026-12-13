import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { config } from '../src/config/env';

jest.setTimeout(60000);

function signWebhook(body: any): string {
  return crypto
    .createHmac('sha256', config.razorpay.webhookSecret)
    .update(JSON.stringify(body))
    .digest('hex');
}

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 60000);

describe('Batch 2 — Payments, Webhooks, Refunds & Concurrent Coupon Redemptions', () => {
  let rahulToken: string;
  let priyaToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const [r1, r2, r3] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'priya@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin@smartbite.com', password: 'Admin@123' }),
    ]);
    rahulToken = r1.body.token;
    priyaToken = r2.body.token;
    adminToken = r3.body.token;
  });

  it('1. Rejects webhook with invalid HMAC signature', async () => {
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', 'invalid_signature')
      .send({ event: 'payment.captured' });

    expect(res.status).toBe(400);
  });

  it('2. Processes valid webhook once, deduplicates duplicate gateway_event_id, and ignores out-of-order failure', async () => {
    // Create an online order as Priya
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${priyaToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    const ordRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ addressId: 'addr-priya-home', paymentMethod: 'UPI' });

    expect(ordRes.status).toBe(201);
    const orderId = ordRes.body.order.orderId;
    const gatewayOrderId = ordRes.body.payment.gatewayOrderId;

    const capturePayload = {
      event: 'payment.captured',
      event_id: `evt_cap_${orderId}`,
      payload: {
        payment: {
          entity: {
            id: `pay_gw_${orderId}`,
            order_id: gatewayOrderId,
          },
        },
      },
    };
    const captureSig = signWebhook(capturePayload);

    // First delivery
    const wh1 = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', captureSig)
      .send(capturePayload);
    expect(wh1.status).toBe(200);
    expect(wh1.body.duplicate).toBe(false);
    expect(wh1.body.eventStatus).toBe('PROCESSED');

    // Duplicate delivery of the exact same gateway_event_id
    const wh2 = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', captureSig)
      .send(capturePayload);
    expect(wh2.status).toBe(200);
    expect(wh2.body.duplicate).toBe(true);

    const evCount = await query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM payment_events WHERE gateway_event_id = $1`,
      [capturePayload.event_id]
    );
    expect(parseInt(evCount.rows[0].cnt, 10)).toBe(1);

    // Out-of-order late failure event must be IGNORED and never overwrite CAPTURED/PAID
    const failPayload = {
      event: 'payment.failed',
      event_id: `evt_fail_late_${orderId}`,
      payload: {
        payment: {
          entity: {
            id: `pay_gw_${orderId}`,
            order_id: gatewayOrderId,
            error_description: 'Delayed failure notification',
          },
        },
      },
    };
    const whFail = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', signWebhook(failPayload))
      .send(failPayload);

    expect(whFail.status).toBe(200);
    expect(whFail.body.eventStatus).toBe('IGNORED');

    const orderCheck = await query<{ status: string; payment_status: string }>(
      `SELECT status, payment_status FROM orders WHERE id = $1`,
      [orderId]
    );
    expect(orderCheck.rows[0].status).toBe('CONFIRMED');
    expect(orderCheck.rows[0].payment_status).toBe('PAID');

    // Refund creates refunds row & enforces ownership on GET /api/payments/refunds/:orderId
    const refundRes = await request(app)
      .post('/api/payments/refund')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderId, reason: 'Batch 2 test refund' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.refundId).toBeDefined();

    // Owner Priya can view her refund
    const priyaRefunds = await request(app)
      .get(`/api/payments/refunds/${orderId}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaRefunds.status).toBe(200);
    expect(priyaRefunds.body.refunds.length).toBe(1);

    // Rahul cannot view Priya's refund -> 403
    const rahulRefunds = await request(app)
      .get(`/api/payments/refunds/${orderId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(rahulRefunds.status).toBe(403);
  });

  it('3. Enforces coupon limits atomically under concurrent orders via coupon_redemptions', async () => {
    const code = 'CONCURRENT1';
    const couponId = 'c-concurrent-test';
    await query(`DELETE FROM coupon_redemptions WHERE coupon_id = $1`, [couponId]);
    await query(`UPDATE orders SET coupon_id = NULL WHERE coupon_id = $1`, [couponId]);
    await query(`DELETE FROM coupons WHERE id = $1`, [couponId]);

    await query(
      `INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount, usage_limit, per_user_limit, times_used, is_active, status)
       VALUES ($1, $2, 'FLAT', 50.00, 100.00, 1, 1, 0, true, 'ACTIVE')`,
      [couponId, code]
    );

    // Prepare carts for both Rahul and Priya
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${priyaToken}`);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    // Fire two concurrent orders racing for the single-use coupon
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${rahulToken}`)
        .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD', couponCode: code }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${priyaToken}`)
        .send({ addressId: 'addr-priya-home', paymentMethod: 'COD', couponCode: code }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const redemptionsRes = await query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE coupon_id = $1`,
      [couponId]
    );
    expect(parseInt(redemptionsRes.rows[0].cnt, 10)).toBe(1);

    // Test per_user_limit = 1 with global usage_limit = 5
    const perUserCode = 'ONCEPERUSER';
    const perUserCouponId = 'c-peruser-test';
    await query(`DELETE FROM coupon_redemptions WHERE coupon_id = $1`, [perUserCouponId]);
    await query(`UPDATE orders SET coupon_id = NULL WHERE coupon_id = $1`, [perUserCouponId]);
    await query(`DELETE FROM coupons WHERE id = $1`, [perUserCouponId]);

    await query(
      `INSERT INTO coupons (id, code, discount_type, discount_value, min_order_amount, usage_limit, per_user_limit, times_used, is_active, status)
       VALUES ($1, $2, 'FLAT', 40.00, 100.00, 5, 1, 0, true, 'ACTIVE')`,
      [perUserCouponId, perUserCode]
    );

    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    const firstOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD', couponCode: perUserCode });
    expect(firstOrder.status).toBe(201);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    const secondOrderSameUser = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD', couponCode: perUserCode });
    expect(secondOrderSameUser.status).toBe(409);
  });
});
