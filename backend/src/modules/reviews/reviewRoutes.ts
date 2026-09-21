import { Router } from 'express';
import { createReview, getRestaurantReviews } from './reviewController.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

router.post('/', authenticate, createReview);
router.get('/restaurant/:restaurantId', getRestaurantReviews);

export default router;
