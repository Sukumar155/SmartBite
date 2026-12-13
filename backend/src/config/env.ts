import dotenv from 'dotenv';
dotenv.config();

const ALLOWED_DEV_TEST_ENVS = new Set(['development', 'test']);

export function isAllowedDevEnv(nodeEnv: string | undefined): boolean {
  return typeof nodeEnv === 'string' && ALLOWED_DEV_TEST_ENVS.has(nodeEnv);
}

export function isMockPaymentsAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ALLOW_MOCK_PAYMENTS === 'true' && isAllowedDevEnv(env.NODE_ENV);
}

export function isDevOtpEchoAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ENABLE_DEV_OTP_ECHO === 'true' && isAllowedDevEnv(env.NODE_ENV);
}

export function validateSecurityFlags(env: NodeJS.ProcessEnv = process.env): void {
  const nodeEnv = env.NODE_ENV;
  if (env.ALLOW_MOCK_PAYMENTS === 'true' && !isAllowedDevEnv(nodeEnv)) {
    throw new Error(
      `Refusing to start: ALLOW_MOCK_PAYMENTS=true is only permitted when NODE_ENV is "development" or "test" (got ${nodeEnv ?? 'unset'})`
    );
  }
  if (env.ENABLE_DEV_OTP_ECHO === 'true' && !isAllowedDevEnv(nodeEnv)) {
    throw new Error(
      `Refusing to start: ENABLE_DEV_OTP_ECHO=true is only permitted when NODE_ENV is "development" or "test" (got ${nodeEnv ?? 'unset'})`
    );
  }
}

export function normalizeDatabaseTarget(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    let host = parsed.hostname.toLowerCase();
    if (host === '127.0.0.1' || host === '::1' || host === '[::1]') {
      host = 'localhost';
    }
    const port = parsed.port || '5432';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/postgres';
    const schema = parsed.searchParams.get('schema') || 'public';
    return `${parsed.protocol}//${host}:${port}${pathname}?schema=${schema}`;
  } catch {
    return trimmed;
  }
}

export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.USE_PGLITE === 'true') {
    return '';
  }

  if (env.NODE_ENV === 'test') {
    const testUrl = (env.DATABASE_URL_TEST || '').trim();
    const devUrl = (env.DATABASE_URL || '').trim();

    if (!testUrl) {
      throw new Error(
        'Refusing to run tests: DATABASE_URL_TEST must be set when NODE_ENV=test (unless USE_PGLITE=true). Tests must not use DATABASE_URL.'
      );
    }

    if (devUrl && normalizeDatabaseTarget(testUrl) === normalizeDatabaseTarget(devUrl)) {
      throw new Error(
        'Refusing to run tests: DATABASE_URL_TEST points to the same database as DATABASE_URL. Use a separate test database.'
      );
    }

    return testUrl;
  }

  return (env.DATABASE_URL || '').trim();
}

validateSecurityFlags(process.env);
const resolvedDatabaseUrl = resolveDatabaseUrl(process.env);

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || '',
  databaseUrl: resolvedDatabaseUrl,
  pgliteDataDir:
    process.env.PGLITE_DATA_DIR || (process.env.NODE_ENV === 'test' ? 'data/pgdata_test' : 'data/pgdata'),
  jwtSecret: process.env.JWT_SECRET || 'smartbite-production-secret-key-32chars-min',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_samplekey123456',
    keySecret: process.env.RAZORPAY_KEY_SECRET || 'sample_secret_key_abcdef123456',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'webhook_secret_signature_verify_98765',
  },
  
  pricing: {
    baseDeliveryFee: parseFloat(process.env.BASE_DELIVERY_FEE || '30'),
    perKmDeliveryFee: parseFloat(process.env.PER_KM_DELIVERY_FEE || '10'),
    freeDeliveryThresholdKm: parseFloat(process.env.FREE_DELIVERY_THRESHOLD_KM || '3'),
    packagingFee: parseFloat(process.env.PACKAGING_FEE || '20'),
    gstPercent: parseFloat(process.env.GST_PERCENT || '5'),
    platformCommissionPercent: parseFloat(process.env.PLATFORM_COMMISSION_PERCENT || '15'),
    deliveryBasePayout: parseFloat(process.env.DELIVERY_BASE_PAYOUT || '40'),
    deliveryPerKmPayout: parseFloat(process.env.DELIVERY_PER_KM_PAYOUT || '12'),
  },
  
  mapsApiKey: process.env.GOOGLE_MAPS_API_KEY || 'mock_google_maps_key',
  fcmServerKey: process.env.FCM_SERVER_KEY || 'mock_fcm_key',
  enableMockNotifications: process.env.ENABLE_MOCK_NOTIFICATIONS !== 'false',
};
