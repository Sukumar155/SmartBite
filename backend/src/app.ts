import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';

import { parseCorsOrigins } from './config/env.js';
import { query } from './db/index.js';
import { apiRateLimiter } from './middleware/rateLimiters.js';
import { safeRequestLogger } from './middleware/requestLogger.js';
import authRoutes from './modules/auth/authRoutes.js';
import userRoutes from './modules/users/userRoutes.js';
import restaurantRoutes from './modules/restaurants/restaurantRoutes.js';
import cartRoutes from './modules/cart/cartRoutes.js';
import orderRoutes from './modules/orders/orderRoutes.js';
import deliveryRoutes from './modules/delivery/deliveryRoutes.js';
import paymentRoutes from './modules/payments/paymentRoutes.js';
import couponRoutes from './modules/coupons/couponRoutes.js';
import reviewRoutes from './modules/reviews/reviewRoutes.js';
import supportRoutes from './modules/support/supportRoutes.js';
import adminRoutes from './modules/admin/adminRoutes.js';
import fitnessRoutes from './modules/fitness/fitnessRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

// Security Headers
app.use(
  helmet({
    contentSecurityPolicy:
      process.env.NODE_ENV === 'production'
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'https:'],
              connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
              frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
            },
          }
        : false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Explicit CORS Allow-list
app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server / webhook / CLI requests without an Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      const allowedOrigins = parseCorsOrigins(process.env.CORS_ORIGIN, process.env.NODE_ENV);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      const err: any = new Error(`Origin '${origin}' is not allowed by CORS policy.`);
      err.statusCode = 403;
      callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-razorpay-signature', 'x-razorpay-event-id'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(safeRequestLogger);

// General API rate limit (excludes /api/health and /api/payments/webhook)
app.use('/api', apiRateLimiter);

// Health Check
app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({
      status: 'healthy',
      service: 'SmartBite API',
      database: 'connected',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      market: 'India-first (₹ INR)',
    });
  } catch {
    res.status(503).json({
      status: 'unhealthy',
      service: 'SmartBite API',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/fitness', fitnessRoutes);

// Static frontend serving if built
const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
const altDist = path.resolve(process.cwd(), 'frontend/dist');

if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
} else if (fs.existsSync(altDist)) {
  app.use(express.static(altDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(altDist, 'index.html'));
  });
} else {
  // 404 Catch-All for API
  app.use('/api/*', (req, res) => {
    res.status(404).json({ success: false, message: `Endpoint ${req.originalUrl} not found` });
  });
}

// Central Error Handler
app.use(errorHandler);

export default app;
