import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { DbClient, query, transaction } from '../../db/index.js';
import { config, isDemoModeAllowed, isDevOtpEchoAllowed } from '../../config/env.js';
import { sendNotification } from '../../services/notificationService.js';
import { dispatchOtp } from '../../services/otpDeliveryService.js';

const MAX_OTP_ATTEMPTS = 5;
const OTP_TTL_MINUTES = 10;
const REFRESH_TOKEN_TTL_DAYS = 30;

export const DEMO_USER_IDS = new Set([
  'u-admin-01',
  'u-support-01',
  'u-owner-01',
  'u-owner-02',
  'u-owner-03',
  'u-owner-04',
  'u-owner-hosur',
  'u-owner-chennai',
  'u-owner-coimbatore',
  'u-owner-madurai',
  'u-owner-salem',
  'u-owner-trichy',
  'u-delivery-01',
  'u-delivery-02',
  'u-customer-01',
  'u-customer-02',
  'u-persona-gym',
  'u-persona-moderate',
  'u-persona-low',
  'u-persona-intense',
]);

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(10, 'Valid 10+ digit phone number required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['CUSTOMER', 'RESTAURANT_OWNER', 'DELIVERY_PARTNER', 'ADMIN']).default('CUSTOMER'),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const otpPurposeSchema = z
  .enum(['LOGIN', 'REGISTER', 'PHONE_VERIFY', 'PASSWORD_RESET', 'DELIVERY_CONFIRM'])
  .default('LOGIN');

const sendOtpSchema = z
  .object({
    phone: z.string().min(10).optional(),
    email: z.string().email('Invalid email address').optional(),
    purpose: otpPurposeSchema.optional(),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'Either phone or email is required',
  });

const verifyOtpSchema = z
  .object({
    phone: z.string().min(10).optional(),
    email: z.string().email('Invalid email address').optional(),
    otp: z.string().length(6, 'OTP must be 6 digits'),
    purpose: otpPurposeSchema.optional(),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'Either phone or email is required',
  });

const refreshSchema = z.object({
  refreshToken: z.string().min(20, 'Valid refresh token is required'),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

function hashSecretValue(raw: string): string {
  return crypto.createHmac('sha256', config.jwtSecret).update(raw).digest('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8');
  const bBuf = Buffer.from(bHex, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function signAccessToken(user: { id: string; email: string; role: string; name: string }): string {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn as any }
  );
}

async function issueRefreshToken(client: DbClient, userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashSecretValue(rawToken);
  const id = 'rt-' + uuidv4().substring(0, 12);

  await client.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at, updated_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' days')::interval, NOW(), NOW())`,
    [id, userId, tokenHash, String(REFRESH_TOKEN_TTL_DAYS)]
  );

  return rawToken;
}

function isDevOtpEchoEnabled(): boolean {
  // Strictly off by default; requires ENABLE_DEV_OTP_ECHO=true AND NODE_ENV in development|test
  return isDevOtpEchoAllowed(process.env);
}

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const data = registerSchema.parse(req.body);
    const normalizedEmail = data.email.toLowerCase();

    const existing = await query(
      'SELECT id FROM users WHERE email = $1 OR phone = $2',
      [normalizedEmail, data.phone]
    );

    if (existing.rows.length > 0) {
      res.status(400).json({ success: false, message: 'User with this email or phone already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const userId = 'u-' + uuidv4().substring(0, 8);
    // Customers are verified directly; delivery partners and restaurants have verification/approval gates
    const isVerified = data.role === 'CUSTOMER';

    const refreshToken = await transaction(async (client) => {
      await client.query(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, is_verified, is_blocked)
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, false)`,
        [userId, data.name, normalizedEmail, data.phone, passwordHash, data.role, isVerified]
      );

      return issueRefreshToken(client, userId);
    });

    const token = signAccessToken({ id: userId, email: normalizedEmail, role: data.role, name: data.name });

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      refreshToken,
      user: {
        id: userId,
        name: data.name,
        email: normalizedEmail,
        phone: data.phone,
        role: data.role,
        isVerified,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const data = loginSchema.parse(req.body);

    const result = await query(
      'SELECT id, name, email, phone, password_hash, role, is_verified, is_blocked FROM users WHERE email = $1',
      [data.email.toLowerCase()]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    const user = result.rows[0];

    if (!isDemoModeAllowed(process.env) && DEMO_USER_IDS.has(user.id)) {
      res.status(403).json({
        success: false,
        message: 'Demo accounts are disabled in production.',
      });
      return;
    }

    if (user.is_blocked) {
      res.status(403).json({ success: false, message: 'Your account has been suspended by administration.' });
      return;
    }

    const isMatch = await bcrypt.compare(data.password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    const refreshToken = await transaction(async (client) => issueRefreshToken(client, user.id));
    const token = signAccessToken(user);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: user.is_verified,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function sendOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = sendOtpSchema.parse(req.body);
    const phone = parsed.phone?.trim();
    const email = parsed.email?.trim().toLowerCase();
    const purpose = parsed.purpose || 'LOGIN';
    const isEmailTarget = Boolean(email);
    const targetLabel = email || phone!;

    const generatedOtp = crypto.randomInt(100000, 1000000).toString();
    const hashSubject = isEmailTarget ? `email:${email}` : phone!;
    const codeHash = hashSecretValue(`${hashSubject}:${purpose}:${generatedOtp}`);
    const otpId = 'otp-' + uuidv4().substring(0, 12);

    const txOutcome = await transaction(async (client) => {
      const userRes = isEmailTarget
        ? await client.query<{ id: string; name: string; email: string; phone: string | null; is_blocked: boolean }>(
            'SELECT id, name, email, phone, is_blocked FROM users WHERE LOWER(email) = $1',
            [email]
          )
        : await client.query<{ id: string; name: string; email: string; phone: string | null; is_blocked: boolean }>(
            'SELECT id, name, email, phone, is_blocked FROM users WHERE phone = $1',
            [phone]
          );

      const foundUser = userRes.rows[0];
      if (isEmailTarget && !foundUser) {
        return { ok: false as const, status: 404, message: 'No account found for this email address.' };
      }

      // Invalidate any prior unused OTPs for this target and purpose
      if (isEmailTarget && foundUser) {
        await client.query(
          `UPDATE otp_codes
           SET used_at = NOW(), updated_at = NOW()
           WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
          [foundUser.id, purpose]
        );
      } else {
        await client.query(
          `UPDATE otp_codes
           SET used_at = NOW(), updated_at = NOW()
           WHERE phone = $1 AND purpose = $2 AND used_at IS NULL`,
          [phone, purpose]
        );
      }

      await client.query(
        `INSERT INTO otp_codes (id, user_id, phone, code_hash, purpose, expires_at, attempts, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' minutes')::interval, 0, NOW(), NOW())`,
        [
          otpId,
          foundUser ? foundUser.id : null,
          phone || foundUser?.phone || null,
          codeHash,
          purpose,
          String(OTP_TTL_MINUTES),
        ]
      );

      return {
        ok: true as const,
        userId: foundUser ? foundUser.id : null,
        email: email || foundUser?.email || null,
        phone: phone || foundUser?.phone || null,
        name: foundUser?.name || null,
      };
    });

    if (!txOutcome.ok) {
      res.status(txOutcome.status).json({ success: false, message: txOutcome.message });
      return;
    }

    const delivery = await dispatchOtp({
      otp: generatedOtp,
      purpose,
      ttlMinutes: OTP_TTL_MINUTES,
      email: txOutcome.email,
      phone: isEmailTarget ? null : txOutcome.phone,
      userName: txOutcome.name,
    });

    await sendNotification({
      userId: txOutcome.userId || targetLabel,
      title: 'SmartBite Verification Code',
      body: `Your verification code is valid for ${OTP_TTL_MINUTES} minutes.`,
      type: 'SYSTEM',
    });

    res.json({
      success: true,
      message: `OTP sent successfully to ${targetLabel}. Valid for ${OTP_TTL_MINUTES} minutes.`,
      channel: delivery.channel,
      deliveryProvider: delivery.provider,
      ...(isDevOtpEchoEnabled() ? { otp: generatedOtp } : {}),
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = verifyOtpSchema.parse(req.body);
    const phone = parsed.phone?.trim();
    const email = parsed.email?.trim().toLowerCase();
    const otp = parsed.otp;
    const purpose = parsed.purpose || 'LOGIN';
    const isEmailTarget = Boolean(email);
    const hashSubject = isEmailTarget ? `email:${email}` : phone!;
    const candidateHash = hashSecretValue(`${hashSubject}:${purpose}:${otp}`);

    const outcome = await transaction(async (client) => {
      let targetUserByEmail: {
        id: string;
        name: string;
        email: string;
        phone: string;
        role: string;
        is_verified: boolean;
        is_blocked: boolean;
      } | null = null;

      if (isEmailTarget) {
        const emailUserRes = await client.query<{
          id: string;
          name: string;
          email: string;
          phone: string;
          role: string;
          is_verified: boolean;
          is_blocked: boolean;
        }>(
          `SELECT id, name, email, phone, role, is_verified, is_blocked
           FROM users
           WHERE LOWER(email) = $1
           FOR UPDATE`,
          [email]
        );
        if (emailUserRes.rows.length === 0) {
          return { ok: false as const, status: 404, message: 'User with this email not found' };
        }
        targetUserByEmail = emailUserRes.rows[0];
      }

      const otpRes = isEmailTarget
        ? await client.query<{
            id: string;
            user_id: string | null;
            code_hash: string;
            expires_at: string;
            attempts: number;
            used_at: string | null;
          }>(
            `SELECT id, user_id, code_hash, expires_at, attempts, used_at
             FROM otp_codes
             WHERE user_id = $1 AND purpose = $2
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [targetUserByEmail!.id, purpose]
          )
        : await client.query<{
            id: string;
            user_id: string | null;
            code_hash: string;
            expires_at: string;
            attempts: number;
            used_at: string | null;
          }>(
            `SELECT id, user_id, code_hash, expires_at, attempts, used_at
             FROM otp_codes
             WHERE phone = $1 AND purpose = $2
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [phone, purpose]
          );

      if (otpRes.rows.length === 0) {
        return {
          ok: false as const,
          status: 400,
          message: isEmailTarget ? 'No OTP found for this email address.' : 'No OTP found for this phone number.',
        };
      }

      const otpRow = otpRes.rows[0];

      if (otpRow.used_at !== null) {
        return { ok: false as const, status: 400, message: 'This OTP has already been used.' };
      }

      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return { ok: false as const, status: 400, message: 'OTP has expired. Please request a new code.' };
      }

      if (otpRow.attempts >= MAX_OTP_ATTEMPTS) {
        return {
          ok: false as const,
          status: 429,
          message: 'Maximum OTP verification attempts exceeded. Please request a new code.',
        };
      }

      if (!timingSafeHexEqual(candidateHash, otpRow.code_hash)) {
        const nextAttempts = otpRow.attempts + 1;
        await client.query(
          `UPDATE otp_codes
           SET attempts = $1, updated_at = NOW()
           WHERE id = $2`,
          [nextAttempts, otpRow.id]
        );
        return {
          ok: false as const,
          status: nextAttempts >= MAX_OTP_ATTEMPTS ? 429 : 400,
          message:
            nextAttempts >= MAX_OTP_ATTEMPTS
              ? 'Maximum OTP verification attempts exceeded. Please request a new code.'
              : 'Invalid OTP entered.',
        };
      }

      const user = targetUserByEmail
        ? targetUserByEmail
        : (
            await client.query<{
              id: string;
              name: string;
              email: string;
              phone: string;
              role: string;
              is_verified: boolean;
              is_blocked: boolean;
            }>(
              `SELECT id, name, email, phone, role, is_verified, is_blocked
               FROM users
               WHERE phone = $1
               FOR UPDATE`,
              [phone]
            )
          ).rows[0];

      if (!user) {
        return { ok: false as const, status: 404, message: 'User with this phone not found' };
      }

      if (user.is_blocked) {
        return { ok: false as const, status: 403, message: 'Your account has been suspended by administration.' };
      }

      // Mark OTP as single-use consumed and verify user atomically
      await client.query(
        `UPDATE otp_codes
         SET used_at = NOW(), user_id = COALESCE(user_id, $1), updated_at = NOW()
         WHERE id = $2`,
        [user.id, otpRow.id]
      );

      await client.query(
        `UPDATE users
         SET is_verified = true, otp_code = NULL, otp_expires_at = NULL, updated_at = NOW()
         WHERE id = $1`,
        [user.id]
      );

      const refreshToken = await issueRefreshToken(client, user.id);
      const token = signAccessToken(user);

      return {
        ok: true as const,
        token,
        refreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          isVerified: true,
        },
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ success: false, message: outcome.message });
      return;
    }

    res.json({
      success: true,
      message: 'OTP verified successfully',
      token: outcome.token,
      refreshToken: outcome.refreshToken,
      user: outcome.user,
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshAccessToken(req: Request, res: Response, next: NextFunction) {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const tokenHash = hashSecretValue(refreshToken);

    const outcome = await transaction(async (client) => {
      const rtRes = await client.query<{
        id: string;
        user_id: string;
        expires_at: string;
        revoked_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, revoked_at
         FROM refresh_tokens
         WHERE token_hash = $1
         FOR UPDATE`,
        [tokenHash]
      );

      if (rtRes.rows.length === 0) {
        return { ok: false as const, status: 401, message: 'Invalid refresh token.' };
      }

      const rt = rtRes.rows[0];

      // Reuse detection: if an already-revoked token is replayed, revoke all active tokens for that user
      if (rt.revoked_at !== null) {
        await client.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW(), updated_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [rt.user_id]
        );
        return {
          ok: false as const,
          status: 401,
          message: 'Refresh token has already been revoked. Please log in again.',
        };
      }

      if (new Date(rt.expires_at).getTime() <= Date.now()) {
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [rt.id]
        );
        return { ok: false as const, status: 401, message: 'Refresh token has expired.' };
      }

      const userRes = await client.query<{
        id: string;
        name: string;
        email: string;
        phone: string;
        role: string;
        is_verified: boolean;
        is_blocked: boolean;
      }>(
        'SELECT id, name, email, phone, role, is_verified, is_blocked FROM users WHERE id = $1',
        [rt.user_id]
      );

      if (userRes.rows.length === 0) {
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [rt.id]
        );
        return { ok: false as const, status: 401, message: 'User account not found.' };
      }

      const user = userRes.rows[0];
      if (user.is_blocked) {
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [user.id]
        );
        return { ok: false as const, status: 403, message: 'Your account has been suspended by administration.' };
      }

      // Rotate: revoke current token and issue a fresh replacement
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [rt.id]
      );

      const nextRefreshToken = await issueRefreshToken(client, user.id);
      const nextAccessToken = signAccessToken(user);

      return {
        ok: true as const,
        token: nextAccessToken,
        refreshToken: nextRefreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          isVerified: user.is_verified,
        },
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ success: false, message: outcome.message });
      return;
    }

    res.json({
      success: true,
      message: 'Session refreshed successfully',
      token: outcome.token,
      refreshToken: outcome.refreshToken,
      user: outcome.user,
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const { refreshToken } = logoutSchema.parse(req.body || {});

    if (refreshToken) {
      const tokenHash = hashSecretValue(refreshToken);
      await query(
        `UPDATE refresh_tokens
         SET revoked_at = NOW(), updated_at = NOW()
         WHERE token_hash = $1 AND revoked_at IS NULL`,
        [tokenHash]
      );
    } else {
      let userId = req.user?.id;
      if (!userId && req.headers.authorization?.startsWith('Bearer ')) {
        try {
          const decoded = jwt.verify(req.headers.authorization.split(' ')[1], config.jwtSecret) as { id?: string };
          userId = decoded.id;
        } catch {
          // Ignore expired/invalid bearer on logout
        }
      }
      if (userId) {
        await query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW(), updated_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId]
        );
      }
    }

    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      'SELECT id, name, email, phone, role, is_verified, is_blocked, created_at FROM users WHERE id = $1',
      [req.user!.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User profile not found' });
      return;
    }

    res.json({
      success: true,
      user: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}
