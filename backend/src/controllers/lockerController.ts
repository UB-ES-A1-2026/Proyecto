// Armario del punto de recogida (US-05.03, #68 · tarea #646). Los cuatro no llevan cuerpo y
// devuelven el seguimiento completo. requireAuth garantiza que request.auth existe.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { RequestHandler } from 'express';
import * as lockerCodeService from '../services/lockerCodeService.js';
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

// Código del armario (US-05.07, #591 · tarea #668)
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

// POST /api/entregas/:id/taquilla/codigo
export const requestLockerCode: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response
    .status(200)
    .json(
      await lockerCodeService.requestLockerCode(
        request.auth!.userId,
        request.params.id,
      ),
    );
};

// GET /api/armarios (público)
export const listLockerPoints: RequestHandler = async (_request, response) => {
  response.status(200).json(await lockerCodeService.listLockerPoints());
};

// POST /api/armarios/:pickupPointId/abrir (público), con { code }. La IP es la del límite de
// intentos: detrás del proxy de Render, solo es la real con `trust proxy`.
export const openLocker: RequestHandler<{ pickupPointId: string }> = async (
  request,
  response,
) => {
  const body: unknown = request.body;
  const code =
    typeof body === 'object' && body !== null && 'code' in body
      ? body.code
      : undefined;
  response
    .status(200)
    .json(
      await lockerCodeService.openLocker(
        request.params.pickupPointId,
        code,
        request.ip ?? 'desconocida',
      ),
    );
};
