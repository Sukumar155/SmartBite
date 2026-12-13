import { Router } from 'express';
import {
  listMenuTags,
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

// Public / Customer Discovery (static paths before /:id)
router.get('/tags', listMenuTags);
router.get('/discover', discoverRestaurants);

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

// Dynamic restaurant detail route last
router.get('/:id', getRestaurantDetail);

export default router;
