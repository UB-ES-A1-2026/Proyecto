import { Router } from 'express';
import {
  confirmDeposited,
  listLockerPoints,
  openLocker,
  releaseLocker,
  requestLocker,
  requestLockerCode,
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

// Código del armario (US-05.07, #591 · tarea #668). La pantalla del armario es pública: no pide
// sesión, el código es la llave.
lockerRoutes.post(
  '/entregas/:id/taquilla/codigo',
  requireAuth,
  requestLockerCode,
);
lockerRoutes.get('/armarios', listLockerPoints);
lockerRoutes.post('/armarios/:pickupPointId/abrir', openLocker);
