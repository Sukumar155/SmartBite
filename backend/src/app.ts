import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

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

// Security & Utility Middlewares
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'SmartBite API',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    market: 'India-first (₹ INR)',
  });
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
