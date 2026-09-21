import { Router } from 'express';
import {
  getMarketplaceAnalytics,
  getAllUsers,
  toggleUserBlock,
  getAllRestaurantsAdmin,
  approveRestaurant,
  getAllPartnersAdmin,
  verifyPartnerAdmin,
  getAllOrdersAdmin,
  getAuditLogs,
} from './adminController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate);
router.use(requireRole(['ADMIN']));

router.get('/analytics', getMarketplaceAnalytics);
router.get('/users', getAllUsers);
router.put('/users/:id/block', toggleUserBlock);
router.get('/restaurants', getAllRestaurantsAdmin);
router.put('/restaurants/:id/approve', approveRestaurant);
router.get('/partners', getAllPartnersAdmin);
router.put('/partners/:id/verify', verifyPartnerAdmin);
router.get('/orders', getAllOrdersAdmin);
router.get('/audits', getAuditLogs);

export default router;
