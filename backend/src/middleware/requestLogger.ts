import { Request, Response, NextFunction } from 'express';
import { redactSensitiveData, sanitizeUrlForLog } from '../utils/redact.js';

export function buildSafeRequestLogEntry(
  method: string,
  originalUrl: string,
  statusCode: number,
  durationMs: number
): string {
  const safePath = sanitizeUrlForLog(originalUrl);
  return `${method} ${safePath} ${statusCode} ${durationMs.toFixed(1)} ms`;
}

export function safeRequestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedNs = process.hrtime.bigint() - start;
    const durationMs = Number(elapsedNs) / 1_000_000;
    const entry = buildSafeRequestLogEntry(req.method, req.originalUrl, res.statusCode, durationMs);
    if (process.env.NODE_ENV !== 'test' || process.env.ENABLE_SAFE_REQUEST_LOG_IN_TESTS === 'true') {
      console.log(entry);
    }
  });

  // Ensure any accidental debug inspection of req metadata never exposes secrets or fitness metrics
  res.locals.redactedBodyPreview = undefined;
  void redactSensitiveData;

  next();
}
