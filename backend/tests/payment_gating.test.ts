import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import { query } from '../src/db';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

jest.setTimeout(30000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 30000);

describe('Issue 1 — Kitchen Queue & Delivery Payment Verification Guards', () => {
  let rahulToken: string;
  let spiceOwnerToken: string;
  let partnerToken: string;

  beforeAll(async () => {
    const [cust, rest, partner] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'spice@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'rajesh@smartbite.com', password: 'Password@123' }),
    ]);

    rahulToken = cust.body.token;
    spiceOwnerToken = rest.body.token;
    partnerToken = partner.body.token;
  });

  async function addSpiceItemToCart() {
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    expect(addRes.status).toBe(200);
  }

  it('1. Unverified UPI and CARD orders do not appear in restaurant queue or move to PREPARING/CONFIRMED', async () => {
    // A. Create unverified UPI order
    await addSpiceItemToCart();
    const upiOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'UPI' });
    expect(upiOrderRes.status).toBe(201);
    const upiOrderId = upiOrderRes.body.order.orderId;
    expect(upiOrderRes.body.order.status).toBe('PLACED');

    // B. Create unverified CARD order
    await addSpiceItemToCart();
    const cardOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'CARD' });
    expect(cardOrderRes.status).toBe(201);
    const cardOrderId = cardOrderRes.body.order.orderId;
    expect(cardOrderRes.body.order.status).toBe('PLACED');

    // Neither appears in restaurant queue
    const queueRes = await request(app)
      .get('/api/restaurants/operator/orders')
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(queueRes.status).toBe(200);
    const queueIds = queueRes.body.orders.map((o: any) => o.id);
    expect(queueIds).not.toContain(upiOrderId);
    expect(queueIds).not.toContain(cardOrderId);

    // Restaurant cannot move either to PREPARING or CONFIRMED while unpaid
    for (const orderId of [upiOrderId, cardOrderId]) {
      const prepRes = await request(app)
        .put(`/api/restaurants/operator/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ status: 'PREPARING' });
      expect(prepRes.status).toBe(409);

      const confRes = await request(app)
        .put(`/api/restaurants/operator/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ status: 'CONFIRMED' });
      expect(confRes.status).toBe(409);
    }

    // Delivery partner cannot accept unverified order's assignment
    const daRes = await query<{ id: string }>(
      `SELECT id FROM delivery_assignments WHERE order_id = $1`,
      [upiOrderId]
    );
    expect(daRes.rows.length).toBe(1);
    const acceptUnpaidRes = await request(app)
      .post(`/api/delivery/accept/${daRes.rows[0].id}`)
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(acceptUnpaidRes.status).toBe(409);
  });

  it('2. Verified online order appears in restaurant queue after payment verification and moves to PREPARING', async () => {
    await addSpiceItemToCart();
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'UPI' });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order.orderId;
    const gatewayOrderId = orderRes.body.payment.gatewayOrderId;

    // Hidden before verification
    const beforeQueue = await request(app)
      .get('/api/restaurants/operator/orders')
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(beforeQueue.body.orders.map((o: any) => o.id)).not.toContain(orderId);

    // Verify payment with valid HMAC signature
    const gatewayPaymentId = `pay_verified_${Date.now()}`;
    const signature = crypto
      .createHmac('sha256', config.razorpay.keySecret)
      .update(`${gatewayOrderId}|${gatewayPaymentId}`)
      .digest('hex');

    const verifyRes = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        gatewayOrderId,
        gatewayPaymentId,
        gatewaySignature: signature,
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);

    // Now visible in restaurant queue as CONFIRMED + PAID
    const afterQueue = await request(app)
      .get('/api/restaurants/operator/orders')
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    const found = afterQueue.body.orders.find((o: any) => o.id === orderId);
    expect(found).toBeDefined();
    expect(found.status).toBe('CONFIRMED');
    expect(found.payment_status).toBe('PAID');

    // Moves to PREPARING cleanly
    const prepRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'PREPARING' });
    expect(prepRes.status).toBe(200);
  });

  it('3. COD orders appear immediately in restaurant queue and move to PREPARING', async () => {
    await addSpiceItemToCart();
    const codRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });
    expect(codRes.status).toBe(201);
    const codOrderId = codRes.body.order.orderId;
    expect(codRes.body.order.status).toBe('CONFIRMED');

    const queueRes = await request(app)
      .get('/api/restaurants/operator/orders')
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    const found = queueRes.body.orders.find((o: any) => o.id === codOrderId);
    expect(found).toBeDefined();
    expect(found.payment_method).toBe('COD');
    expect(found.status).toBe('CONFIRMED');

    const prepRes = await request(app)
      .put(`/api/restaurants/operator/orders/${codOrderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'PREPARING' });
    expect(prepRes.status).toBe(200);
  });
});
