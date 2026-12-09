import { Router } from 'express';
import {
  getMyNotifications,
  markNotificationRead,
} from '../controllers/notificationController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

export const notificationRoutes = Router();

notificationRoutes.get('/notificaciones', requireAuth, getMyNotifications);
notificationRoutes.patch(
  '/notificaciones/:id/leida',
  requireAuth,
  markNotificationRead,
);
