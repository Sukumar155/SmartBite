import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { sendNotification } from '../src/services/notificationService';
import {
  OtpChannelAdapter,
  resetSmsOtpAdapter,
  setEmailTransportOverrideForTests,
  setSmsOtpAdapter,
} from '../src/services/otpDeliveryService';

jest.setTimeout(30000);

describe('Phase 3 — Email OTP, Pluggable SMS & Firebase FCM Notifications', () => {
  let rahulToken: string;

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    rahulToken = loginRes.body.token;
  });

  afterEach(() => {
    setEmailTransportOverrideForTests(null);
    resetSmsOtpAdapter();
  });

  it('1. Sends and verifies Email OTP through Nodemailer adapter (mocked transport)', async () => {
    const sentEmails: Array<{ to: string; subject: string; text: string; html: string }> = [];
    setEmailTransportOverrideForTests({
      sendMail: async (mail: any) => {
        sentEmails.push({
          to: mail.to,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
        return { messageId: 'mock-msg-1' };
      },
    } as any);

    const sendRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ email: 'rahul@gmail.com', purpose: 'LOGIN' });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.success).toBe(true);
    expect(sendRes.body.channel).toBe('email');
    expect(sendRes.body.deliveryProvider).toBe('nodemailer');
    expect(sentEmails.length).toBe(1);
    expect(sentEmails[0].to).toBe('rahul@gmail.com');

    // Extract 6-digit OTP from rendered email body
    const otpMatch = sentEmails[0].text.match(/\b(\d{6})\b/);
    expect(otpMatch).not.toBeNull();
    const emailedOtp = otpMatch![1];

    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: 'rahul@gmail.com', otp: emailedOtp, purpose: 'LOGIN' });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.token).toBeDefined();
    expect(verifyRes.body.refreshToken).toBeDefined();
    expect(verifyRes.body.user.email).toBe('rahul@gmail.com');

    // Unknown email returns 404 cleanly
    const unknownRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ email: 'nobody-here@smartbite.test' });
    expect(unknownRes.status).toBe(404);
  });

  it('2. Supports pluggable SMS adapter for phone OTP without breaking mock default', async () => {
    const smsCalls: string[] = [];
    const customSms: OtpChannelAdapter = {
      name: 'custom_test_sms',
      isConfigured: () => true,
      sendOtp: async (req) => {
        smsCalls.push(`${req.phone}:${req.otp}`);
        return { channel: 'sms', delivered: true, provider: 'custom_test_sms' };
      },
    };
    setSmsOtpAdapter(customSms);

    const sendRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '+919876543210', purpose: 'LOGIN' });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.channel).toBe('sms');
    expect(sendRes.body.deliveryProvider).toBe('custom_test_sms');
    expect(smsCalls.length).toBe(1);

    const otp = smsCalls[0].split(':')[1];
    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '+919876543210', otp, purpose: 'LOGIN' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.token).toBeDefined();
  });

  it('3. Dispatches live Firebase FCM push to registered tokens and deactivates stale tokens (mocked fetch)', async () => {
    const validToken = `fcm_tok_valid_${Date.now()}`;
    const staleToken = `fcm_tok_stale_${Date.now()}`;

    await request(app)
      .post('/api/users/device-tokens')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ token: validToken, platform: 'WEB' });
    await request(app)
      .post('/api/users/device-tokens')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ token: staleToken, platform: 'ANDROID' });

    const origFetch = global.fetch;
    const origAllowTestFcm = process.env.ALLOW_TEST_FCM_MOCK;
    const origFcmKey = config.fcmServerKey;
    const origMockFlag = config.enableMockNotifications;

    const fcmCalls: Array<{ url: string; body: any }> = [];
    global.fetch = (async (url: any, init?: any) => {
      const parsed = JSON.parse(init.body);
      fcmCalls.push({ url: String(url), body: parsed });
      const results = (parsed.registration_ids as string[]).map((tok) =>
        tok === staleToken ? { error: 'NotRegistered' } : { message_id: `msg_${tok}` }
      );
      return new Response(JSON.stringify({ success: results.length - 1, failure: 1, results }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      process.env.ALLOW_TEST_FCM_MOCK = 'true';
      config.fcmServerKey = 'test_live_fcm_server_key';
      config.enableMockNotifications = false;

      const ok = await sendNotification({
        userId: 'u-customer-01',
        title: 'FCM Test Title',
        body: 'FCM Test Body',
        type: 'SYSTEM',
      });
      expect(ok).toBe(true);
      expect(fcmCalls.length).toBe(1);
      expect(fcmCalls[0].url).toBe('https://fcm.googleapis.com/fcm/send');

      const staleCheck = await query<{ is_active: boolean }>(
        'SELECT is_active FROM device_tokens WHERE token = $1',
        [staleToken]
      );
      expect(staleCheck.rows[0].is_active).toBe(false);

      const validCheck = await query<{ is_active: boolean }>(
        'SELECT is_active FROM device_tokens WHERE token = $1',
        [validToken]
      );
      expect(validCheck.rows[0].is_active).toBe(true);
    } finally {
      global.fetch = origFetch;
      if (origAllowTestFcm === undefined) {
        delete process.env.ALLOW_TEST_FCM_MOCK;
      } else {
        process.env.ALLOW_TEST_FCM_MOCK = origAllowTestFcm;
      }
      config.fcmServerKey = origFcmKey;
      config.enableMockNotifications = origMockFlag;
      await query('DELETE FROM device_tokens WHERE token = ANY($1::text[])', [[validToken, staleToken]]);
    }
  });

  it('4. FCM outage or HTTP 500 never rolls back or fails an order placement', async () => {
    const devToken = `fcm_outage_${Date.now()}`;
    await request(app)
      .post('/api/users/device-tokens')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ token: devToken, platform: 'WEB' });

    const origFetch = global.fetch;
    const origAllowTestFcm = process.env.ALLOW_TEST_FCM_MOCK;
    const origFcmKey = config.fcmServerKey;
    const origMockFlag = config.enableMockNotifications;

    global.fetch = (async () => new Response('FCM Unavailable', { status: 500 })) as typeof fetch;

    try {
      process.env.ALLOW_TEST_FCM_MOCK = 'true';
      config.fcmServerKey = 'test_live_fcm_server_key';
      config.enableMockNotifications = false;

      await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
      await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${rahulToken}`)
        .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

      const ordRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${rahulToken}`)
        .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });

      expect(ordRes.status).toBe(201);
      expect(ordRes.body.success).toBe(true);
    } finally {
      global.fetch = origFetch;
      if (origAllowTestFcm === undefined) {
        delete process.env.ALLOW_TEST_FCM_MOCK;
      } else {
        process.env.ALLOW_TEST_FCM_MOCK = origAllowTestFcm;
      }
      config.fcmServerKey = origFcmKey;
      config.enableMockNotifications = origMockFlag;
      await query('DELETE FROM device_tokens WHERE token = $1', [devToken]);
    }
  });
});
