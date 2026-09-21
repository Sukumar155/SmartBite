import { Router } from 'express';
import {
  discoverRestaurants,
  getRestaurantDetail,
  getOperatorRestaurant,
  onboardRestaurant,
  toggleOnlineStatus,
  addCategory,
  addFoodItem,
  updateFoodItem,
  deleteFoodItem,
  getRestaurantOrders,
  updateOrderStatusByRestaurant,
  getRestaurantDashboardSummary,
} from './restaurantController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

// Public / Customer Discovery
router.get('/discover', discoverRestaurants);
router.get('/:id', getRestaurantDetail);

// Protected Restaurant Operator routes
router.get('/operator/me', authenticate, requireRole(['RESTAURANT_OWNER', 'ADMIN']), getOperatorRestaurant);
router.post('/operator/onboard', authenticate, requireRole(['RESTAURANT_OWNER']), onboardRestaurant);
router.post('/operator/toggle-online', authenticate, requireRole(['RESTAURANT_OWNER']), toggleOnlineStatus);
router.get('/operator/summary', authenticate, requireRole(['RESTAURANT_OWNER']), getRestaurantDashboardSummary);
router.get('/operator/orders', authenticate, requireRole(['RESTAURANT_OWNER']), getRestaurantOrders);
router.put('/operator/orders/:id/status', authenticate, requireRole(['RESTAURANT_OWNER']), updateOrderStatusByRestaurant);

// Menu CRUD
router.post('/operator/categories', authenticate, requireRole(['RESTAURANT_OWNER']), addCategory);
router.post('/operator/items', authenticate, requireRole(['RESTAURANT_OWNER']), addFoodItem);
router.put('/operator/items/:id', authenticate, requireRole(['RESTAURANT_OWNER']), updateFoodItem);
router.delete('/operator/items/:id', authenticate, requireRole(['RESTAURANT_OWNER']), deleteFoodItem);

export default router;
