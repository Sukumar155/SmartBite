import { Request } from 'express';
import { MemoryStore, rateLimit } from 'express-rate-limit';

const apiStore = new MemoryStore();
const loginStore = new MemoryStore();
const otpStore = new MemoryStore();
const refreshStore = new MemoryStore();

export function resetRateLimiters(): void {
  apiStore.resetAll();
  loginStore.resetAll();
  otpStore.resetAll();
  refreshStore.resetAll();
}

function isTestBypassed(req: Request): boolean {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== 'true') {
    return true;
  }
  return req.path === '/health' || req.path === '/payments/webhook';
}

function getNumericEnvLimit(envKey: string, prodDefault: number, devDefault: number): number {
  const override = process.env[envKey];
  if (override && !Number.isNaN(Number(override)) && Number(override) > 0) {
    return Number(override);
  }
  return process.env.NODE_ENV === 'production' ? prodDefault : devDefault;
}

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => getNumericEnvLimit('RATE_LIMIT_API_MAX', 300, 3000),
  standardHeaders: true,
  legacyHeaders: false,
  store: apiStore,
  skip: isTestBypassed,
  message: {
    success: false,
    message: 'Too many requests. Please slow down and try again shortly.',
  },
});

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => getNumericEnvLimit('RATE_LIMIT_LOGIN_MAX', 10, 120),
  standardHeaders: true,
  legacyHeaders: false,
  store: loginStore,
  skip: (req) =>
    process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== 'true'
      ? true
      : req.method !== 'POST',
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes before trying again.',
  },
});

export const otpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => getNumericEnvLimit('RATE_LIMIT_OTP_MAX', 5, 40),
  standardHeaders: true,
  legacyHeaders: false,
  store: otpStore,
  skip: (req) =>
    process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== 'true'
      ? true
      : req.method !== 'POST',
  message: {
    success: false,
    message: 'Too many OTP requests. Please wait before requesting or verifying another code.',
  },
});

export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => getNumericEnvLimit('RATE_LIMIT_REFRESH_MAX', 60, 500),
  standardHeaders: true,
  legacyHeaders: false,
  store: refreshStore,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== 'true',
  message: {
    success: false,
    message: 'Too many session refresh requests. Please log in again shortly.',
  },
});
