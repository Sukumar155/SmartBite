import { Router } from 'express';
import {
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  getFavorites,
  addFavorite,
  removeFavorite,
  getNotifications,
  markNotificationRead,
  getDeviceTokens,
  registerDeviceToken,
  deleteDeviceToken,
} from './userController.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

router.use(authenticate);

// Addresses
router.get('/addresses', getAddresses);
router.post('/addresses', addAddress);
router.put('/addresses/:id', updateAddress);
router.put('/addresses/:id/default', setDefaultAddress);
router.patch('/addresses/:id/default', setDefaultAddress);
router.delete('/addresses/:id', deleteAddress);

// Favorites
router.get('/favorites', getFavorites);
router.post('/favorites', addFavorite);
router.delete('/favorites/:id', removeFavorite);

// Notifications & Device Tokens
router.get('/notifications', getNotifications);
router.put('/notifications/:id/read', markNotificationRead);
router.get('/device-tokens', getDeviceTokens);
router.post('/device-tokens', registerDeviceToken);
router.delete('/device-tokens/:id', deleteDeviceToken);

export default router;
