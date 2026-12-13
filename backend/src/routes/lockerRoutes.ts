import { Router } from 'express';
import {
  confirmDeposited,
  releaseLocker,
  requestLocker,
  withdrawFromLocker,
} from '../controllers/lockerController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Armario del punto de recogida (US-05.03, #646). :id es el de la reserva, como en el seguimiento.
export const lockerRoutes = Router();

lockerRoutes.post('/entregas/:id/taquilla', requireAuth, requestLocker);
lockerRoutes.delete('/entregas/:id/taquilla', requireAuth, releaseLocker);
lockerRoutes.post(
  '/entregas/:id/taquilla/depositada',
  requireAuth,
  confirmDeposited,
);
lockerRoutes.post(
  '/entregas/:id/taquilla/recogida',
  requireAuth,
  withdrawFromLocker,
);
