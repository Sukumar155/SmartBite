import { Router } from 'express';
import {
  register,
  login,
  sendOtp,
  verifyOtp,
  refreshAccessToken,
  logout,
  getMe,
} from './authController.js';
import { authenticate } from '../../middleware/auth.js';
import { loginRateLimiter, otpRateLimiter, refreshRateLimiter } from '../../middleware/rateLimiters.js';

const router = Router();

router.post('/register', loginRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.post('/send-otp', otpRateLimiter, sendOtp);
router.post('/verify-otp', otpRateLimiter, verifyOtp);
router.post('/refresh', refreshRateLimiter, refreshAccessToken);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);

export default router;
