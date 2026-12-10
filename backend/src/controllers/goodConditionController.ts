// «Ha vuelto en buen estado» (US-09.05, #477). :id es el de la reserva.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 02/12/2026
import type { RequestHandler } from 'express';
import { markGoodCondition } from '../services/goodConditionService.js';
import { getReceivedReservation } from '../services/myReservationsService.js';

// POST /api/reservas/:id/buen-estado, sin cuerpo. Responde con la solicitud ya actualizada, con la
// misma forma que en «Mis solicitudes». requireAuth garantiza que request.auth existe.
export const markGood: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const { userId } = request.auth!;
  await markGoodCondition(userId, request.params.id);
  response
    .status(200)
    .json(await getReceivedReservation(userId, request.params.id));
};
