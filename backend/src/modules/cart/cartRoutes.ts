import { Router } from 'express';
import { getCart, addToCart, updateCartItem, clearCart } from './cartController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate, requireRole(['CUSTOMER']));

router.get('/', getCart);
router.post('/items', addToCart);
router.put('/items/:itemId', updateCartItem);
router.delete('/clear', clearCart);

export default router;
