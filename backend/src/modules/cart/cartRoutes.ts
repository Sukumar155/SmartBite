import { Router } from 'express';
import { getCart, addToCart, updateCartItem, clearCart } from './cartController.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', getCart);
router.post('/items', addToCart);
router.put('/items/:itemId', updateCartItem);
router.delete('/clear', clearCart);

export default router;
