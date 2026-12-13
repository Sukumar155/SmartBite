import { Router } from 'express';
import {
  getAvailableFeed,
  getPartnerProfile,
  upsertPartnerProfile,
  acceptDelivery,
  updateDeliveryStatus,
  postLiveLocation,
  getPartnerEarnings,
} from './deliveryController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate);
router.use(requireRole(['DELIVERY_PARTNER', 'ADMIN']));

router.get('/feed', getAvailableFeed);
router.get('/profile', getPartnerProfile);
router.put('/profile', upsertPartnerProfile);
router.post('/accept/:assignmentId', acceptDelivery);
router.put('/orders/:orderId/status', updateDeliveryStatus);
router.post('/orders/:orderId/location', postLiveLocation);
router.get('/earnings', getPartnerEarnings);

export default router;
