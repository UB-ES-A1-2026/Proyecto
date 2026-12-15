import { Router } from 'express';
import {
  advanceDelivery,
  confirmReceived,
  confirmReturned,
  getDeliveryTracking,
  renewCode,
} from '../controllers/deliveryTrackingController.js';
import {
  advanceReturn,
  cancelReturnRider,
  renewReturnCode,
  requestReturnRider,
} from '../controllers/riderReturnController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Seguimiento de la entrega (US-05.02, #288). :id es el de la reserva, como en US-10.01.
export const deliveryTrackingRoutes = Router();

deliveryTrackingRoutes.get('/entregas/:id', requireAuth, getDeliveryTracking);
deliveryTrackingRoutes.post(
  '/entregas/:id/estado',
  requireAuth,
  advanceDelivery,
);
deliveryTrackingRoutes.post(
  '/entregas/:id/recibida',
  requireAuth,
  confirmReceived,
);
deliveryTrackingRoutes.post(
  '/entregas/:id/devuelta',
  requireAuth,
  confirmReturned,
);
deliveryTrackingRoutes.post('/entregas/:id/codigo', requireAuth, renewCode);
// Tarea #770: devolver el objeto con un rider (US-05.10, #733). Generado con asistencia de IA – revisado por Alex, 14/12/2026
deliveryTrackingRoutes.post(
  '/entregas/:id/vuelta',
  requireAuth,
  requestReturnRider,
);
deliveryTrackingRoutes.delete(
  '/entregas/:id/vuelta',
  requireAuth,
  cancelReturnRider,
);
// Tarea #775: el rider de la vuelta la avanza y el propietario renueva su código (US-10.05, #734).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
deliveryTrackingRoutes.post(
  '/entregas/:id/vuelta/estado',
  requireAuth,
  advanceReturn,
);
deliveryTrackingRoutes.post(
  '/entregas/:id/vuelta/codigo',
  requireAuth,
  renewReturnCode,
);
