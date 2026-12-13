import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { redactSensitiveData } from '../utils/redact.js';
import { sanitizeUrlForLog } from '../utils/redact.js';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const safeLog = redactSensitiveData({
    method: req.method,
    path: sanitizeUrlForLog(req.originalUrl),
    error: err,
  });
  console.error('[Error Occurred]:', JSON.stringify(safeLog));

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const statusCode =
    typeof err.statusCode === 'number'
      ? err.statusCode
      : err.message && String(err.message).toLowerCase().includes('not found')
        ? 404
        : 500;

  const clientMessage =
    isProd && statusCode >= 500 ? 'Internal Server Error' : err.message || 'Internal Server Error';

  res.status(statusCode).json({
    success: false,
    message: clientMessage,
    ...(process.env.NODE_ENV === 'development' && !isProd && { stack: err.stack }),
  });
}
