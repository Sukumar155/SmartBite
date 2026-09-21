import { Router } from 'express';
import {
  createOrder,
  getCustomerOrders,
  getOrderDetail,
  cancelOrder,
  reorder,
} from './orderController.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.post('/', createOrder);
router.get('/', getCustomerOrders);
router.get('/:id', getOrderDetail);
router.post('/:id/cancel', cancelOrder);
router.post('/:id/reorder', reorder);

export default router;
