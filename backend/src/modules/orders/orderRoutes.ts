import { Router } from 'express';
import {
  createOrder,
  getCustomerOrders,
  getOrderDetail,
  cancelOrder,
  reorder,
} from './orderController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate);

router.post('/', requireRole(['CUSTOMER']), createOrder);
router.get('/', requireRole(['CUSTOMER']), getCustomerOrders);
router.get('/:id', getOrderDetail);
router.post('/:id/cancel', requireRole(['CUSTOMER', 'ADMIN']), cancelOrder);
router.post('/:id/reorder', requireRole(['CUSTOMER']), reorder);

export default router;
