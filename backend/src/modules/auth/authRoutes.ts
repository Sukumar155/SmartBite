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

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/refresh', refreshAccessToken);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);

export default router;
