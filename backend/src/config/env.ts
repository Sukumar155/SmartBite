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

validateSecurityFlags(process.env);

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || '',
  databaseUrl: process.env.USE_PGLITE === 'true' ? '' : (process.env.DATABASE_URL || ''),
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
