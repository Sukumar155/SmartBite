import { Router } from 'express';
import { verifyPayment, handleRazorpayWebhook, initiateRefund, getOrderRefunds } from './paymentController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.post('/verify', authenticate, requireRole(['CUSTOMER', 'ADMIN']), verifyPayment);
router.post('/webhook', handleRazorpayWebhook); // Webhook endpoint reached directly by Razorpay
router.post('/refund', authenticate, requireRole(['ADMIN']), initiateRefund);
router.get('/refunds/:orderId', authenticate, getOrderRefunds);

export default router;
