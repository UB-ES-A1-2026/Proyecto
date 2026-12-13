// Armario del punto de recogida (US-05.03, #68 · tarea #646). Los cuatro no llevan cuerpo y
// devuelven el seguimiento completo. requireAuth garantiza que request.auth existe.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { RequestHandler } from 'express';
import * as lockerService from '../services/lockerService.js';
import type { DeliveryTracking } from '../services/deliveryTrackingService.js';

function handler(
  action: (userId: string, reservationId: string) => Promise<DeliveryTracking>,
): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const tracking = await action(request.auth!.userId, request.params.id);
    response.status(200).json(tracking);
  };
}

// POST /api/entregas/:id/taquilla
export const requestLocker = handler((userId, id) =>
  lockerService.requestLocker(userId, id),
);
// POST /api/entregas/:id/taquilla/depositada
export const confirmDeposited = handler((userId, id) =>
  lockerService.confirmDeposited(userId, id),
);
// DELETE /api/entregas/:id/taquilla
export const releaseLocker = handler((userId, id) =>
  lockerService.releaseLocker(userId, id),
);
// POST /api/entregas/:id/taquilla/recogida
export const withdrawFromLocker = handler((userId, id) =>
  lockerService.withdrawFromLocker(userId, id),
);
