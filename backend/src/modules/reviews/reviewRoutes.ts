import { Router } from 'express';
import { createReview, getRestaurantReviews } from './reviewController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.post('/', authenticate, requireRole(['CUSTOMER']), createReview);
router.get('/restaurant/:restaurantId', getRestaurantReviews);

export default router;
