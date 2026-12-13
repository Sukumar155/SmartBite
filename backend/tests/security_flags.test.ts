import request from 'supertest';
import app from '../src/app';
import {
  isDevOtpEchoAllowed,
  isMockPaymentsAllowed,
  validateSecurityFlags,
} from '../src/config/env';
import { startServer } from '../src/index';
import * as migrateModule from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { verifyRazorpaySignature, verifyWebhookSignature } from '../src/services/paymentService';

jest.setTimeout(30000);

beforeAll(async () => {
  await migrateModule.runMigrations();
  await seedDatabase();
}, 30000);

describe('Security Flags & Dev Shortcut Enforcement', () => {
  it('1. Startup guard refuses ALLOW_MOCK_PAYMENTS=true when NODE_ENV is unset, staging, or production', () => {
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true' })).toThrow(/ALLOW_MOCK_PAYMENTS/);
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true', NODE_ENV: '' })).toThrow(/ALLOW_MOCK_PAYMENTS/);
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true', NODE_ENV: 'staging' })).toThrow(/ALLOW_MOCK_PAYMENTS/);
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true', NODE_ENV: 'production' })).toThrow(/ALLOW_MOCK_PAYMENTS/);

    // Allowed ONLY in development or test
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true', NODE_ENV: 'development' })).not.toThrow();
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'true', NODE_ENV: 'test' })).not.toThrow();

    // Allowed when disabled/unset regardless of NODE_ENV
    expect(() => validateSecurityFlags({ NODE_ENV: 'staging' })).not.toThrow();
    expect(() => validateSecurityFlags({ ALLOW_MOCK_PAYMENTS: 'false', NODE_ENV: 'production' })).not.toThrow();
    expect(() => validateSecurityFlags({})).not.toThrow();
  });

  it('2. Startup guard refuses ENABLE_DEV_OTP_ECHO=true when NODE_ENV is unset, staging, or production', () => {
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true' })).toThrow(/ENABLE_DEV_OTP_ECHO/);
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true', NODE_ENV: '' })).toThrow(/ENABLE_DEV_OTP_ECHO/);
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true', NODE_ENV: 'staging' })).toThrow(/ENABLE_DEV_OTP_ECHO/);
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true', NODE_ENV: 'production' })).toThrow(/ENABLE_DEV_OTP_ECHO/);

    // Allowed ONLY in development or test
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true', NODE_ENV: 'development' })).not.toThrow();
    expect(() => validateSecurityFlags({ ENABLE_DEV_OTP_ECHO: 'true', NODE_ENV: 'test' })).not.toThrow();
  });

  it('3. startServer refuses to start (exits non-zero before migrations) when unsafe flags are set outside dev/test', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevMock = process.env.ALLOW_MOCK_PAYMENTS;
    const prevEcho = process.env.ENABLE_DEV_OTP_ECHO;

    const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const migrateSpy = jest.spyOn(migrateModule, 'runMigrations');

    try {
      // Case A: NODE_ENV unset + ALLOW_MOCK_PAYMENTS=true
      delete process.env.NODE_ENV;
      process.env.ALLOW_MOCK_PAYMENTS = 'true';
      delete process.env.ENABLE_DEV_OTP_ECHO;
      await startServer();
      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(migrateSpy).not.toHaveBeenCalled();

      // Case B: NODE_ENV=staging + ENABLE_DEV_OTP_ECHO=true
      exitSpy.mockClear();
      migrateSpy.mockClear();
      process.env.NODE_ENV = 'staging';
      delete process.env.ALLOW_MOCK_PAYMENTS;
      process.env.ENABLE_DEV_OTP_ECHO = 'true';
      await startServer();
      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(migrateSpy).not.toHaveBeenCalled();
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevMock === undefined) delete process.env.ALLOW_MOCK_PAYMENTS;
      else process.env.ALLOW_MOCK_PAYMENTS = prevMock;
      if (prevEcho === undefined) delete process.env.ENABLE_DEV_OTP_ECHO;
      else process.env.ENABLE_DEV_OTP_ECHO = prevEcho;
      exitSpy.mockRestore();
      errSpy.mockRestore();
      migrateSpy.mockRestore();
    }
  });

  it('4. Mock payment signatures and webhooks are disabled by default and require ALLOW_MOCK_PAYMENTS=true AND dev/test', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevMock = process.env.ALLOW_MOCK_PAYMENTS;

    try {
      // Login customer to hit /api/payments/verify
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'rahul@gmail.com', password: 'Password@123' });
      const token = loginRes.body.token;

      // Default in test env (ALLOW_MOCK_PAYMENTS unset): disabled
      delete process.env.ALLOW_MOCK_PAYMENTS;
      process.env.NODE_ENV = 'test';
      expect(isMockPaymentsAllowed(process.env)).toBe(false);
      expect(verifyRazorpaySignature('order_1', 'pay_1', 'mock_sig_valid_123')).toBe(false);
      expect(verifyWebhookSignature('{"event":"payment.captured"}', 'mock_webhook_sig_123')).toBe(false);

      const verifyDenied = await request(app)
        .post('/api/payments/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({
          gatewayOrderId: 'order_nonexistent_1',
          gatewayPaymentId: 'pay_mock_1',
          gatewaySignature: 'mock_sig_valid_123',
        });
      expect(verifyDenied.status).toBe(400);

      const webhookDenied = await request(app)
        .post('/api/payments/webhook')
        .set('x-razorpay-signature', 'mock_webhook_sig_123')
        .send({ event: 'payment.captured', id: 'evt_flag_off_1', payload: {} });
      expect(webhookDenied.status).toBe(400);

      // Even if ALLOW_MOCK_PAYMENTS=true, NODE_ENV unset or staging must STILL reject
      process.env.ALLOW_MOCK_PAYMENTS = 'true';
      delete process.env.NODE_ENV;
      expect(isMockPaymentsAllowed(process.env)).toBe(false);
      expect(verifyRazorpaySignature('order_1', 'pay_1', 'mock_sig_valid_123')).toBe(false);

      process.env.NODE_ENV = 'staging';
      expect(isMockPaymentsAllowed(process.env)).toBe(false);
      expect(verifyWebhookSignature('{}', 'mock_webhook_sig_123')).toBe(false);

      // Works ONLY when ALLOW_MOCK_PAYMENTS=true AND NODE_ENV is development or test
      process.env.NODE_ENV = 'development';
      expect(isMockPaymentsAllowed(process.env)).toBe(true);
      expect(verifyRazorpaySignature('order_1', 'pay_1', 'mock_sig_valid_123')).toBe(true);
      expect(verifyWebhookSignature('{}', 'mock_webhook_sig_123')).toBe(true);

      process.env.NODE_ENV = 'test';
      expect(isMockPaymentsAllowed(process.env)).toBe(true);
      expect(verifyRazorpaySignature('order_1', 'pay_1', 'mock_sig_valid_123')).toBe(true);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevMock === undefined) delete process.env.ALLOW_MOCK_PAYMENTS;
      else process.env.ALLOW_MOCK_PAYMENTS = prevMock;
    }
  });

  it('5. Dev OTP echo is disabled by default and never echoes when NODE_ENV is unset, staging, or production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevEcho = process.env.ENABLE_DEV_OTP_ECHO;
    const phone = '+919876543210';

    try {
      // Disabled by default
      delete process.env.ENABLE_DEV_OTP_ECHO;
      process.env.NODE_ENV = 'test';
      expect(isDevOtpEchoAllowed(process.env)).toBe(false);
      const defaultRes = await request(app).post('/api/auth/send-otp').send({ phone });
      expect(defaultRes.status).toBe(200);
      expect(defaultRes.body.otp).toBeUndefined();

      // Suppressed when NODE_ENV is unset or staging even if flag=true
      process.env.ENABLE_DEV_OTP_ECHO = 'true';
      delete process.env.NODE_ENV;
      expect(isDevOtpEchoAllowed(process.env)).toBe(false);
      const unsetRes = await request(app).post('/api/auth/send-otp').send({ phone });
      expect(unsetRes.status).toBe(200);
      expect(unsetRes.body.otp).toBeUndefined();

      process.env.NODE_ENV = 'staging';
      expect(isDevOtpEchoAllowed(process.env)).toBe(false);
      const stagingRes = await request(app).post('/api/auth/send-otp').send({ phone });
      expect(stagingRes.status).toBe(200);
      expect(stagingRes.body.otp).toBeUndefined();

      // Echoes ONLY when ENABLE_DEV_OTP_ECHO=true AND NODE_ENV is development or test
      process.env.NODE_ENV = 'development';
      expect(isDevOtpEchoAllowed(process.env)).toBe(true);
      const devRes = await request(app).post('/api/auth/send-otp').send({ phone });
      expect(devRes.status).toBe(200);
      expect(devRes.body.otp).toMatch(/^\d{6}$/);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevEcho === undefined) delete process.env.ENABLE_DEV_OTP_ECHO;
      else process.env.ENABLE_DEV_OTP_ECHO = prevEcho;
    }
  });
});
