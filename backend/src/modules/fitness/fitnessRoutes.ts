import { NextFunction, Request, Response, Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';
import {
  getFitnessProfile,
  saveFitnessProfile,
  getFitnessPreferences,
  updateFitnessPreferences,
  getDailyActivity,
  recordDailyActivity,
  getActivityRange,
  getDailyRecommendationBriefing,
  completeRecommendation,
  getFitnessGoals,
  getStepTargetDetail,
  getWeeklyReport,
  getMonthlyReport,
  getFitnessFoodRecommendations,
  getRestaurantFoodRecommendations,
  toggleFitnessFoodPreference,
  logMealIntakeHandler,
  getMealIntakeLogsHandler,
  getMealIntakeForOrderHandler,
  getDataSources,
  getNotificationsHandler,
  markNotificationReadHandler,
} from './fitnessController.js';

const router = Router();

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

router.use(authenticate, requireRole(['CUSTOMER', 'ADMIN']));

// Profile & Preferences
router.get('/profile', authenticate, asyncHandler(getFitnessProfile));
router.post('/profile', authenticate, asyncHandler(saveFitnessProfile));
router.put('/profile', authenticate, asyncHandler(saveFitnessProfile));
router.get('/preferences', authenticate, asyncHandler(getFitnessPreferences));
router.put('/preferences', authenticate, asyncHandler(updateFitnessPreferences));

// Daily Activity
router.get('/activity', authenticate, asyncHandler(getDailyActivity));
router.post('/activity', authenticate, asyncHandler(recordDailyActivity));
router.put('/activity/:id', authenticate, asyncHandler(recordDailyActivity));
router.get('/activity/range', authenticate, asyncHandler(getActivityRange));

// Recommendations & Goals
router.get('/recommendations/daily', authenticate, asyncHandler(getDailyRecommendationBriefing));
router.post('/recommendations/:id/complete', authenticate, asyncHandler(completeRecommendation));
router.get('/goals', authenticate, asyncHandler(getFitnessGoals));
router.get('/step-target', authenticate, asyncHandler(getStepTargetDetail));

// Reports
router.get('/reports/weekly', authenticate, asyncHandler(getWeeklyReport));
router.get('/reports/monthly', authenticate, asyncHandler(getMonthlyReport));

// Food Integration & Post-Delivery Calorie Check-In
router.get('/food-recommendations', authenticate, asyncHandler(getFitnessFoodRecommendations));
router.get('/restaurants/:restaurantId/recommendations', authenticate, asyncHandler(getRestaurantFoodRecommendations));
router.put('/food-preference', authenticate, asyncHandler(toggleFitnessFoodPreference));
router.post('/meal-intake', authenticate, asyncHandler(logMealIntakeHandler));
router.get('/meal-intake', authenticate, asyncHandler(getMealIntakeLogsHandler));
router.get('/meal-intake/order/:orderId', authenticate, asyncHandler(getMealIntakeForOrderHandler));

// Data Source Readiness
router.get('/data-sources', authenticate, asyncHandler(getDataSources));

// Notifications
router.get('/notifications', authenticate, asyncHandler(getNotificationsHandler));
router.put('/notifications/:id/read', authenticate, asyncHandler(markNotificationReadHandler));

export default router;
