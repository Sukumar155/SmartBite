const SENSITIVE_KEY_PATTERN =
  /^(password|password_hash|passwordhash|token|refreshtoken|refresh_token|accesstoken|access_token|authorization|cookie|set-cookie|otp|code|code_hash|secret|keysecret|key_secret|webhooksecret|webhook_secret|gatewaysignature|gateway_signature|x-razorpay-signature|height|weight|age|gender|genderoptional|gender_optional|steps|averagedailysteps|average_daily_steps|caloriesburned|calories_burned|activeminutes|active_minutes|waterintake|water_intake|sleephours|sleep_hours|sleepduration|sleep_duration|workoutminutes|workout_minutes|limitationstext|limitations_text|fitnessgoal|fitness_goal|activitylevelinput|activity_level_input|fitnessprofile|dailyactivity|recentactivity|recentworkouts)$/i;

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'refreshtoken',
  'refresh_token',
  'password',
  'otp',
  'secret',
  'key',
  'authorization',
]);

export function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    // Do not log fitness query/health parameters
    if (parsed.pathname.startsWith('/api/fitness')) {
      return parsed.pathname;
    }
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    const qs = parsed.searchParams.toString();
    return qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
  } catch {
    return rawUrl.split('?')[0];
  }
}

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    if (/^Bearer\s+\S+/i.test(value)) {
      return 'Bearer [REDACTED]';
    }
    if (value.length > 300) {
      return `${value.slice(0, 120)}...[TRUNCATED]`;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: value.message,
        ...(typeof (value as any).statusCode === 'number' ? { statusCode: (value as any).statusCode } : {}),
      };
    }

    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return result;
  }

  return value;
}
