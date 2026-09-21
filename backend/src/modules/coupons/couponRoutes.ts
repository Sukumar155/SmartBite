import { Router } from 'express';
import { listActiveCoupons, createCoupon, toggleCouponStatus } from './couponController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.get('/', listActiveCoupons);
router.post('/', authenticate, requireRole(['ADMIN']), createCoupon);
router.put('/:id/status', authenticate, requireRole(['ADMIN']), toggleCouponStatus);

export default router;
