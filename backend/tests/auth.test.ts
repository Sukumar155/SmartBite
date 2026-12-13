import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { config } from '../src/config/env';

jest.setTimeout(60000);

function hashForTest(raw: string): string {
  return crypto.createHmac('sha256', config.jwtSecret).update(raw).digest('hex');
}

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 60000);

describe('Batch 1 — Auth Hardening (otp_codes & refresh_tokens)', () => {
  const testPhone = '+919876543216'; // Rahul Sharma (seeded customer)

  beforeEach(() => {
    delete process.env.ENABLE_DEV_OTP_ECHO;
  });

  afterEach(async () => {
    delete process.env.ENABLE_DEV_OTP_ECHO;
    await query(`DELETE FROM otp_codes WHERE phone = $1`, [testPhone]);
    await query(`DELETE FROM refresh_tokens WHERE id = 'rt-test-expired'`);
  });

  it('1. sendOtp generates a random hashed OTP, never echoes by default, and rejects hardcoded 123456', async () => {
    const sendRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: testPhone });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.success).toBe(true);
    expect(sendRes.body.otp).toBeUndefined();

    const dbRow = await query<{ id: string; user_id: string; code_hash: string; attempts: number; used_at: string | null }>(
      `SELECT id, user_id, code_hash, attempts, used_at FROM otp_codes WHERE phone = $1 ORDER BY created_at DESC LIMIT 1`,
      [testPhone]
    );
    expect(dbRow.rows.length).toBe(1);
    expect(dbRow.rows[0].user_id).toBe('u-customer-01');
    expect(dbRow.rows[0].code_hash).toHaveLength(64);
    expect(dbRow.rows[0].code_hash).not.toBe('123456');
    expect(dbRow.rows[0].attempts).toBe(0);
    expect(dbRow.rows[0].used_at).toBeNull();

    // Hardcoded '123456' must fail (unless by 1-in-900,000 chance it matched, verify hash differs)
    if (dbRow.rows[0].code_hash !== hashForTest(`${testPhone}:LOGIN:123456`)) {
      const badVerify = await request(app)
        .post('/api/auth/verify-otp')
        .send({ phone: testPhone, otp: '123456' });
      expect(badVerify.status).toBe(400);
    }
  });

  it('2. Dev OTP echo is impossible in production even if ENABLE_DEV_OTP_ECHO=true', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevEcho = process.env.ENABLE_DEV_OTP_ECHO;
    const prevConfigEnv = config.nodeEnv;
    try {
      process.env.ENABLE_DEV_OTP_ECHO = 'true';
      process.env.NODE_ENV = 'production';
      (config as any).nodeEnv = 'production';

      const prodRes = await request(app)
        .post('/api/auth/send-otp')
        .send({ phone: testPhone });

      expect(prodRes.status).toBe(200);
      expect(prodRes.body.otp).toBeUndefined();
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevEcho === undefined) delete process.env.ENABLE_DEV_OTP_ECHO;
      else process.env.ENABLE_DEV_OTP_ECHO = prevEcho;
      (config as any).nodeEnv = prevConfigEnv;
    }
  });

  it('3. Valid OTP verifies once, issues refreshToken, and cannot be reused', async () => {
    const rawCode = '654321';
    await query(
      `INSERT INTO otp_codes (id, user_id, phone, code_hash, purpose, expires_at, attempts)
       VALUES ('otp-test-single', 'u-customer-01', $1, $2, 'LOGIN', NOW() + INTERVAL '10 minutes', 0)`,
      [testPhone, hashForTest(`${testPhone}:LOGIN:${rawCode}`)]
    );

    const okRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: testPhone, otp: rawCode });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.token).toBeDefined();
    expect(okRes.body.refreshToken).toBeDefined();

    // Reusing the same OTP must fail
    const reuseRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: testPhone, otp: rawCode });

    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.message).toMatch(/already been used/i);
  });

  it('4. Expired OTP is rejected', async () => {
    const rawCode = '778899';
    await query(
      `INSERT INTO otp_codes (id, user_id, phone, code_hash, purpose, expires_at, attempts)
       VALUES ('otp-test-expired', 'u-customer-01', $1, $2, 'LOGIN', NOW() - INTERVAL '1 minute', 0)`,
      [testPhone, hashForTest(`${testPhone}:LOGIN:${rawCode}`)]
    );

    const res = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: testPhone, otp: rawCode });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/expired/i);
  });

  it('5. Enforces OTP attempt limit and locks out after 5 invalid attempts', async () => {
    const rawCode = '246810';
    await query(
      `INSERT INTO otp_codes (id, user_id, phone, code_hash, purpose, expires_at, attempts)
       VALUES ('otp-test-attempts', 'u-customer-01', $1, $2, 'LOGIN', NOW() + INTERVAL '10 minutes', 0)`,
      [testPhone, hashForTest(`${testPhone}:LOGIN:${rawCode}`)]
    );

    for (let i = 0; i < 4; i++) {
      const bad = await request(app)
        .post('/api/auth/verify-otp')
        .send({ phone: testPhone, otp: '000000' });
      expect(bad.status).toBe(400);
    }

    const fifth = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: testPhone, otp: '000000' });
    expect(fifth.status).toBe(429);

    // Even the real code is now blocked by attempt limit
    const afterLockout = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: testPhone, otp: rawCode });
    expect(afterLockout.status).toBe(429);
  });

  it('6. Refresh tokens rotate on use, detect replay reuse, reject expiry, and revoke on logout', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });

    expect(loginRes.status).toBe(200);
    const rt1: string = loginRes.body.refreshToken;
    expect(rt1).toBeDefined();

    // Rotate rt1 -> rt2
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: rt1 });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.token).toBeDefined();
    const rt2: string = refreshRes.body.refreshToken;
    expect(rt2).toBeDefined();
    expect(rt2).not.toBe(rt1);

    // Replaying revoked rt1 triggers reuse detection and revokes rt2 as well
    const replayRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: rt1 });
    expect(replayRes.status).toBe(401);

    const rt2AfterReplay = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: rt2 });
    expect(rt2AfterReplay.status).toBe(401);

    // Fresh login -> logout revokes token
    const login2 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    const rt3: string = login2.body.refreshToken;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken: rt3 });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: rt3 });
    expect(afterLogout.status).toBe(401);

    // Expired refresh token is rejected
    const expiredRaw = crypto.randomBytes(48).toString('hex');
    await query(`DELETE FROM refresh_tokens WHERE id = 'rt-test-expired'`);
    await query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
       VALUES ('rt-test-expired', 'u-customer-01', $1, NOW() - INTERVAL '1 hour')`,
      [hashForTest(expiredRaw)]
    );
    const expiredRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: expiredRaw });
    expect(expiredRes.status).toBe(401);
  });
});
