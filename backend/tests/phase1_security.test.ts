import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { config, validateProductionSecrets } from '../src/config/env';
import { query } from '../src/db';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { errorHandler } from '../src/middleware/errorHandler';
import { resetRateLimiters } from '../src/middleware/rateLimiters';
import { buildSafeRequestLogEntry } from '../src/middleware/requestLogger';
import { redactSensitiveData, sanitizeUrlForLog } from '../src/utils/redact';

jest.setTimeout(30000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 30000);

describe('Phase 1 — Security, Validation, Ownership, Rate Limiting & Production Guards', () => {
  let rahulToken: string;
  let priyaToken: string;
  let spiceOwnerToken: string;
  let partnerToken: string;
  let unverifiedPartnerToken: string;
  let supportToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const [r1, r2, owner, dp1, dp2, sup, adm] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'priya@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'spice@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'rajesh@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'amit@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'support@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin@smartbite.com', password: 'Admin@123' }),
    ]);

    rahulToken = r1.body.token;
    priyaToken = r2.body.token;
    spiceOwnerToken = owner.body.token;
    partnerToken = dp1.body.token;
    unverifiedPartnerToken = dp2.body.token;
    supportToken = sup.body.token;
    adminToken = adm.body.token;
  });

  it('1. Enforces CORS allow-list and sets Helmet security headers', async () => {
    const okRes = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');

    expect(okRes.status).toBe(200);
    expect(okRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(okRes.headers['x-content-type-options']).toBe('nosniff');

    const badCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');

    expect(badCors.status).toBe(403);
    expect(badCors.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('2. Production startup refuses default/missing secrets and hides stack traces in production', () => {
    // Missing / default JWT_SECRET
    expect(() =>
      validateProductionSecrets({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@db.example.com:5432/smartbite',
        CORS_ORIGIN: 'https://smartbite.example.com',
        RAZORPAY_KEY_ID: 'rzp_live_realkey123',
        RAZORPAY_KEY_SECRET: 'real_secret_xyz_123456',
        RAZORPAY_WEBHOOK_SECRET: 'real_webhook_secret_xyz',
      })
    ).toThrow(/JWT_SECRET/);

    expect(() =>
      validateProductionSecrets({
        NODE_ENV: 'production',
        JWT_SECRET: 'smartbite-production-secret-key-32chars-min',
        DATABASE_URL: 'postgresql://u:p@db.example.com:5432/smartbite',
        CORS_ORIGIN: 'https://smartbite.example.com',
        RAZORPAY_KEY_ID: 'rzp_live_realkey123',
        RAZORPAY_KEY_SECRET: 'real_secret_xyz_123456',
        RAZORPAY_WEBHOOK_SECRET: 'real_webhook_secret_xyz',
      })
    ).toThrow(/JWT_SECRET/);

    // Wildcard or missing CORS_ORIGIN
    expect(() =>
      validateProductionSecrets({
        NODE_ENV: 'production',
        JWT_SECRET: 'a-very-strong-unique-production-secret-key-64chars-long',
        DATABASE_URL: 'postgresql://u:p@db.example.com:5432/smartbite',
        CORS_ORIGIN: '*',
        RAZORPAY_KEY_ID: 'rzp_live_realkey123',
        RAZORPAY_KEY_SECRET: 'real_secret_xyz_123456',
        RAZORPAY_WEBHOOK_SECRET: 'real_webhook_secret_xyz',
      })
    ).toThrow(/CORS_ORIGIN/);

    // Sample Razorpay keys refused in production
    expect(() =>
      validateProductionSecrets({
        NODE_ENV: 'production',
        JWT_SECRET: 'a-very-strong-unique-production-secret-key-64chars-long',
        DATABASE_URL: 'postgresql://u:p@db.example.com:5432/smartbite',
        CORS_ORIGIN: 'https://smartbite.example.com',
        RAZORPAY_KEY_ID: 'rzp_test_samplekey123456',
        RAZORPAY_KEY_SECRET: 'real_secret_xyz_123456',
        RAZORPAY_WEBHOOK_SECRET: 'real_webhook_secret_xyz',
      })
    ).toThrow(/Razorpay/);

    // Passes when real production config is supplied
    expect(() =>
      validateProductionSecrets({
        NODE_ENV: 'production',
        JWT_SECRET: 'a-very-strong-unique-production-secret-key-64chars-long',
        DATABASE_URL: 'postgresql://u:p@db.example.com:5432/smartbite',
        CORS_ORIGIN: 'https://smartbite.example.com',
        RAZORPAY_KEY_ID: 'rzp_test_custom_key_123',
        RAZORPAY_KEY_SECRET: 'custom_secret_key_999',
        RAZORPAY_WEBHOOK_SECRET: 'custom_webhook_secret_999',
      })
    ).not.toThrow();

    // Error handler omits stack trace & internal message in production
    const prevEnv = process.env.NODE_ENV;
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      process.env.NODE_ENV = 'production';
      const jsonMock = jest.fn();
      const statusMock = jest.fn(() => ({ json: jsonMock }));
      errorHandler(
        new Error('SELECT password_hash FROM users failed'),
        { method: 'GET', originalUrl: '/api/orders' } as any,
        { status: statusMock } as any,
        jest.fn()
      );
      expect(statusMock).toHaveBeenCalledWith(500);
      expect(jsonMock).toHaveBeenCalledWith({
        success: false,
        message: 'Internal Server Error',
      });
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      errSpy.mockRestore();
    }
  });

  it('3. Redacts passwords, tokens, OTPs, and fitness/health data in request and error logs', () => {
    const redacted = redactSensitiveData({
      password: 'Password@123',
      token: 'jwt-secret-value',
      refreshToken: 'rt-secret-value',
      otp: '987654',
      height: 175,
      weight: 72,
      steps: 8500,
      sleepHours: 7.5,
      limitationsText: 'knee soreness',
      authorization: 'Bearer header-token',
      safeOrderId: 'order-123',
    }) as Record<string, unknown>;

    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.refreshToken).toBe('[REDACTED]');
    expect(redacted.otp).toBe('[REDACTED]');
    expect(redacted.height).toBe('[REDACTED]');
    expect(redacted.weight).toBe('[REDACTED]');
    expect(redacted.steps).toBe('[REDACTED]');
    expect(redacted.sleepHours).toBe('[REDACTED]');
    expect(redacted.limitationsText).toBe('[REDACTED]');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.safeOrderId).toBe('order-123');

    expect(sanitizeUrlForLog('/api/auth/login?token=abc&otp=123456')).toBe(
      '/api/auth/login?token=%5BREDACTED%5D&otp=%5BREDACTED%5D'
    );
    expect(sanitizeUrlForLog('/api/fitness/activity?steps=5000&weight=70')).toBe('/api/fitness/activity');
    expect(buildSafeRequestLogEntry('POST', '/api/fitness/profile?weight=70', 200, 12.34)).toBe(
      'POST /api/fitness/profile 200 12.3 ms'
    );
  });

  it('4. Enforces Zod input validation across admin, restaurant, coupon, and delivery endpoints', async () => {
    const badBlock = await request(app)
      .put('/api/admin/users/u-customer-02/block')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isBlocked: 'not-a-boolean' });
    expect(badBlock.status).toBe(400);

    const badCoupon = await request(app)
      .put('/api/coupons/c-tasty20/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: 'yes' });
    expect(badCoupon.status).toBe(400);

    const badOnline = await request(app)
      .post('/api/restaurants/operator/toggle-online')
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ isOnline: 'true' });
    expect(badOnline.status).toBe(400);

    const badRestStatus = await request(app)
      .put('/api/restaurants/operator/orders/ord-01/status')
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'HACKED_STATE' });
    expect(badRestStatus.status).toBe(400);

    const badDelStatus = await request(app)
      .put('/api/delivery/orders/ord-01/status')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ status: 'DELIVERED_FAKE' });
    expect(badDelStatus.status).toBe(400);

    const badOnboard = await request(app)
      .post('/api/restaurants/operator/onboard')
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({
        name: 'Bad Coords Cafe',
        cuisineTypes: ['Cafe'],
        address: '123 Test St',
        city: 'Bengaluru',
        latitude: 199,
        longitude: 77,
      });
    expect(badOnboard.status).toBe(400);
  });

  it('5. Enforces strict role and ownership checks across customer, partner, restaurant, and payment routes', async () => {
    // Non-customer roles cannot access customer cart, order creation, review creation, or fitness profile
    for (const token of [spiceOwnerToken, partnerToken, supportToken]) {
      const cartRes = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
      expect(cartRes.status).toBe(403);

      const ordRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });
      expect(ordRes.status).toBe(403);

      const revRes = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${token}`)
        .send({ orderId: 'ord-01', restaurantRating: 5 });
      expect(revRes.status).toBe(403);
    }

    const dpFitness = await request(app)
      .get('/api/fitness/profile')
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(dpFitness.status).toBe(403);

    // Priya creates an unverified UPI order
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${priyaToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    const priyaOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ addressId: 'addr-priya-home', paymentMethod: 'UPI' });
    expect(priyaOrder.status).toBe(201);
    const priyaOrderId = priyaOrder.body.order.orderId;
    const priyaGwOrderId = priyaOrder.body.payment.gatewayOrderId;

    // Rahul cannot cancel Priya's order, and delivery partner cannot cancel via customer cancel route
    const rahulCancel = await request(app)
      .post(`/api/orders/${priyaOrderId}/cancel`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(rahulCancel.status).toBe(403);

    const dpCancel = await request(app)
      .post(`/api/orders/${priyaOrderId}/cancel`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ reason: 'Partner cancel attempt' });
    expect(dpCancel.status).toBe(403);

    // Rahul cannot call /api/payments/verify for Priya's gatewayOrderId even with a valid signature
    const gwPayId = `pay_cross_user_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', config.razorpay.keySecret)
      .update(`${priyaGwOrderId}|${gwPayId}`)
      .digest('hex');
    const crossVerify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ gatewayOrderId: priyaGwOrderId, gatewayPaymentId: gwPayId, gatewaySignature: validSig });
    expect(crossVerify.status).toBe(403);

    // Unverified delivery partner cannot inspect READY_FOR_PICKUP order detail
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    const rahulOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });
    const rahulOrderId = rahulOrder.body.order.orderId;
    await request(app)
      .put(`/api/restaurants/operator/orders/${rahulOrderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'PREPARING' });
    await request(app)
      .put(`/api/restaurants/operator/orders/${rahulOrderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'READY_FOR_PICKUP' });

    const unverifiedView = await request(app)
      .get(`/api/orders/${rahulOrderId}`)
      .set('Authorization', `Bearer ${unverifiedPartnerToken}`);
    expect(unverifiedView.status).toBe(403);

    // Verified partner CAN view READY_FOR_PICKUP order detail
    const verifiedView = await request(app)
      .get(`/api/orders/${rahulOrderId}`)
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(verifiedView.status).toBe(200);
  });

  it('6. Blocks demo seeding and seeded demo account logins in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';

      await expect(seedDatabase()).rejects.toThrow(/production/i);

      const demoCustLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'rahul@gmail.com', password: 'Password@123' });
      expect(demoCustLogin.status).toBe(403);

      const demoAdminLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@smartbite.com', password: 'Admin@123' });
      expect(demoAdminLogin.status).toBe(403);

      // Non-demo registered user can still log in under production
      const realEmail = `prod.real.${Date.now()}@example.com`;
      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Real User',
        email: realEmail,
        phone: `+9197000${Math.floor(10000 + Math.random() * 89999)}`,
        password: 'RealPassword@123',
        role: 'CUSTOMER',
      });
      expect(regRes.status).toBe(201);
      const realUserId = regRes.body.user.id;

      const realLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: realEmail, password: 'RealPassword@123' });
      expect(realLogin.status).toBe(200);

      // Cleanup synthetic user
      await query('DELETE FROM refresh_tokens WHERE user_id = $1', [realUserId]);
      await query('DELETE FROM users WHERE id = $1', [realUserId]);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });

  it('7. Enforces stricter login and OTP rate limits returning 429 when enabled', async () => {
    const prevEnable = process.env.ENABLE_RATE_LIMIT_IN_TESTS;
    const prevLoginMax = process.env.RATE_LIMIT_LOGIN_MAX;
    const prevOtpMax = process.env.RATE_LIMIT_OTP_MAX;

    try {
      resetRateLimiters();
      process.env.ENABLE_RATE_LIMIT_IN_TESTS = 'true';
      process.env.RATE_LIMIT_LOGIN_MAX = '2';
      process.env.RATE_LIMIT_OTP_MAX = '2';

      const l1 = await request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'wrong' });
      const l2 = await request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'wrong' });
      const l3 = await request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'wrong' });
      expect(l1.status).toBe(401);
      expect(l2.status).toBe(401);
      expect(l3.status).toBe(429);

      const o1 = await request(app).post('/api/auth/send-otp').send({ phone: '+919876543216' });
      const o2 = await request(app).post('/api/auth/send-otp').send({ phone: '+919876543216' });
      const o3 = await request(app).post('/api/auth/send-otp').send({ phone: '+919876543216' });
      expect(o1.status).toBe(200);
      expect(o2.status).toBe(200);
      expect(o3.status).toBe(429);
    } finally {
      resetRateLimiters();
      if (prevEnable === undefined) delete process.env.ENABLE_RATE_LIMIT_IN_TESTS;
      else process.env.ENABLE_RATE_LIMIT_IN_TESTS = prevEnable;
      if (prevLoginMax === undefined) delete process.env.RATE_LIMIT_LOGIN_MAX;
      else process.env.RATE_LIMIT_LOGIN_MAX = prevLoginMax;
      if (prevOtpMax === undefined) delete process.env.RATE_LIMIT_OTP_MAX;
      else process.env.RATE_LIMIT_OTP_MAX = prevOtpMax;
    }
  });
});
