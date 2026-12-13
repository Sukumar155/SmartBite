import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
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
  toggleFitnessFoodPreference,
  getDataSources,
  getNotificationsHandler,
  markNotificationReadHandler,
} from './fitnessController.js';

const router = Router();

// Profile & Preferences
router.get('/profile', authenticate, getFitnessProfile);
router.post('/profile', authenticate, saveFitnessProfile);
router.put('/profile', authenticate, saveFitnessProfile);
router.get('/preferences', authenticate, getFitnessPreferences);
router.put('/preferences', authenticate, updateFitnessPreferences);

// Daily Activity
router.get('/activity', authenticate, getDailyActivity);
router.post('/activity', authenticate, recordDailyActivity);
router.put('/activity/:id', authenticate, recordDailyActivity);
router.get('/activity/range', authenticate, getActivityRange);

// Recommendations & Goals
router.get('/recommendations/daily', authenticate, getDailyRecommendationBriefing);
router.post('/recommendations/:id/complete', authenticate, completeRecommendation);
router.get('/goals', authenticate, getFitnessGoals);
router.get('/step-target', authenticate, getStepTargetDetail);

// Reports
router.get('/reports/weekly', authenticate, getWeeklyReport);
router.get('/reports/monthly', authenticate, getMonthlyReport);

// Food Integration
router.get('/food-recommendations', authenticate, getFitnessFoodRecommendations);
router.put('/food-preference', authenticate, toggleFitnessFoodPreference);

// Data Source Readiness
router.get('/data-sources', authenticate, getDataSources);

// Notifications
router.get('/notifications', authenticate, getNotificationsHandler);
router.put('/notifications/:id/read', authenticate, markNotificationReadHandler);

export default router;
