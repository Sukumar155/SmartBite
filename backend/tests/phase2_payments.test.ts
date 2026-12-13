import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import {
  createRazorpayOrder,
  processPaymentSuccessIdempotent,
  processRefund,
} from '../src/services/paymentService';

jest.setTimeout(30000);

function signWebhook(body: unknown): string {
  return crypto
    .createHmac('sha256', config.razorpay.webhookSecret)
    .update(JSON.stringify(body))
    .digest('hex');
}

function signPayment(gatewayOrderId: string, gatewayPaymentId: string): string {
  return crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(`${gatewayOrderId}|${gatewayPaymentId}`)
    .digest('hex');
}

describe('Phase 2 — Razorpay Payments, Webhook Integrity & Refunds', () => {
  let rahulToken: string;
  let spiceOwnerToken: string;

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const [custRes, restRes] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'spice@smartbite.com', password: 'Password@123' }),
    ]);

    rahulToken = custRes.body.token;
    spiceOwnerToken = restRes.body.token;
  });

  async function placeOrder(paymentMethod: 'UPI' | 'COD') {
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    expect(addRes.status).toBe(200);

    const ordRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod });
    expect(ordRes.status).toBe(201);
    return ordRes.body;
  }

  it('1. Rejects webhook with mismatched payment amount or currency without confirming order', async () => {
    const created = await placeOrder('UPI');
    const orderId = created.order.orderId;
    const gatewayOrderId = created.payment.gatewayOrderId;

    // Tampered amount (100 paise = ₹1 instead of full order amount)
    const badAmountPayload = {
      event: 'payment.captured',
      event_id: `evt_bad_amt_${orderId}`,
      payload: {
        payment: {
          entity: {
            id: `pay_bad_amt_${orderId}`,
            order_id: gatewayOrderId,
            amount: 100,
            currency: 'INR',
          },
        },
      },
    };
    const wh1 = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', signWebhook(badAmountPayload))
      .send(badAmountPayload);
    expect(wh1.status).toBe(200);
    expect(wh1.body.eventStatus).toBe('FAILED');

    const badCurrencyPayload = {
      event: 'payment.captured',
      event_id: `evt_bad_cur_${orderId}`,
      payload: {
        payment: {
          entity: {
            id: `pay_bad_cur_${orderId}`,
            order_id: gatewayOrderId,
            amount: Math.round(Number(created.order.totals.totalAmount) * 100),
            currency: 'USD',
          },
        },
      },
    };
    const wh2 = await request(app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', signWebhook(badCurrencyPayload))
      .send(badCurrencyPayload);
    expect(wh2.status).toBe(200);
    expect(wh2.body.eventStatus).toBe('FAILED');

    const ordCheck = await query<{ status: string; payment_status: string }>(
      'SELECT status, payment_status FROM orders WHERE id = $1',
      [orderId]
    );
    expect(ordCheck.rows[0].status).toBe('PLACED');
    expect(ordCheck.rows[0].payment_status).toBe('PENDING');
  });

  it('2. Restaurant rejection on a PAID online order triggers automatic refund & status history', async () => {
    const created = await placeOrder('UPI');
    const orderId = created.order.orderId;
    const gatewayOrderId = created.payment.gatewayOrderId;
    const gatewayPaymentId = `pay_paid_reject_${Date.now()}`;

    const verifyRes = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        gatewayOrderId,
        gatewayPaymentId,
        gatewaySignature: signPayment(gatewayOrderId, gatewayPaymentId),
      });
    expect(verifyRes.status).toBe(200);

    // Restaurant rejects confirmed & paid order
    const rejectRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'CANCELLED', reason: 'Kitchen out of ingredients' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.success).toBe(true);

    const ordRes = await query<{ status: string; payment_status: string }>(
      'SELECT status, payment_status FROM orders WHERE id = $1',
      [orderId]
    );
    expect(ordRes.rows[0].status).toBe('REFUNDED');
    expect(ordRes.rows[0].payment_status).toBe('REFUNDED');

    const refRes = await query<{ status: string; amount: string }>(
      'SELECT status, amount FROM refunds WHERE order_id = $1',
      [orderId]
    );
    expect(refRes.rows.length).toBe(1);
    expect(refRes.rows[0].status).toBe('COMPLETED');
    expect(Number(refRes.rows[0].amount)).toBeCloseTo(Number(created.order.totals.totalAmount), 2);

    const histRes = await query<{ to_status: string }>(
      'SELECT to_status FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC',
      [orderId]
    );
    const statuses = histRes.rows.map((r) => r.to_status);
    expect(statuses).toContain('REFUND_INITIATED');
    expect(statuses).toContain('REFUNDED');
  });

  it('3. Restaurant rejection on a COD order cancels without creating a refund', async () => {
    const created = await placeOrder('COD');
    const orderId = created.order.orderId;

    const rejectRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'CANCELLED', reason: 'Restaurant closed early' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.success).toBe(true);

    const ordRes = await query<{ status: string; payment_status: string }>(
      'SELECT status, payment_status FROM orders WHERE id = $1',
      [orderId]
    );
    expect(ordRes.rows[0].status).toBe('CANCELLED');
    expect(ordRes.rows[0].payment_status).toBe('PENDING');

    const refRes = await query('SELECT id FROM refunds WHERE order_id = $1', [orderId]);
    expect(refRes.rows.length).toBe(0);
  });

  it('4. Live Razorpay TEST mode calls orders, payment lookup, and refund endpoints (mocked fetch)', async () => {
    const created = await placeOrder('UPI');
    const orderId = created.order.orderId;
    const totalAmount = Number(created.order.totals.totalAmount);
    const totalPaise = Math.round(totalAmount * 100);

    const origNodeEnv = process.env.NODE_ENV;
    const origKeyId = config.razorpay.keyId;
    const origKeySecret = config.razorpay.keySecret;
    const origFetch = global.fetch;

    const payLiveId = `pay_live_${Date.now()}`;
    const fetchCalls: Array<{ url: string; method: string; body?: any }> = [];
    global.fetch = (async (input: any, init?: any) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const parsedBody = init?.body ? JSON.parse(init.body) : undefined;
      fetchCalls.push({ url, method, body: parsedBody });

      if (url.endsWith('/v1/orders')) {
        return new Response(
          JSON.stringify({ id: `order_live_${orderId}`, amount: totalPaise, currency: 'INR' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/v1/payments/') && method === 'GET') {
        return new Response(
          JSON.stringify({
            id: payLiveId,
            order_id: `order_live_${orderId}`,
            amount: totalPaise,
            currency: 'INR',
            status: 'captured',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/refund') && method === 'POST') {
        return new Response(
          JSON.stringify({ id: 'rfnd_live_123', amount: totalPaise, status: 'processed' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Unexpected mock fetch call', { status: 500 });
    }) as typeof fetch;

    try {
      process.env.NODE_ENV = 'development';
      config.razorpay.keyId = 'rzp_test_livekey999999';
      config.razorpay.keySecret = 'live_secret_999999';

      const gwOrder = await createRazorpayOrder({
        orderId,
        amount: totalAmount,
        currency: 'INR',
        customerEmail: 'rahul@gmail.com',
        customerPhone: '+919876543210',
      });
      expect(gwOrder.mode).toBe('razorpay');
      expect(gwOrder.gatewayOrderId).toBe(`order_live_${orderId}`);

      const sig = crypto
        .createHmac('sha256', config.razorpay.keySecret)
        .update(`${gwOrder.gatewayOrderId}|${payLiveId}`)
        .digest('hex');

      const verified = await processPaymentSuccessIdempotent(gwOrder.gatewayOrderId, payLiveId, sig);
      expect(verified.success).toBe(true);

      const refund = await processRefund(orderId, 'Live mode test refund', 'u-admin-01', 'ADMIN');
      expect(refund.success).toBe(true);

      const refRow = await query<{ gateway_refund_id: string }>(
        'SELECT gateway_refund_id FROM refunds WHERE order_id = $1',
        [orderId]
      );
      expect(refRow.rows[0].gateway_refund_id).toBe('rfnd_live_123');

      expect(fetchCalls.map((c) => `${c.method} ${c.url}`)).toEqual([
        'POST https://api.razorpay.com/v1/orders',
        `GET https://api.razorpay.com/v1/payments/${payLiveId}`,
        `POST https://api.razorpay.com/v1/payments/${payLiveId}/refund`,
      ]);
      expect(fetchCalls[0].body.amount).toBe(totalPaise);
      expect(fetchCalls[2].body.amount).toBe(totalPaise);
    } finally {
      process.env.NODE_ENV = origNodeEnv;
      config.razorpay.keyId = origKeyId;
      config.razorpay.keySecret = origKeySecret;
      global.fetch = origFetch;
    }
  });
});
