// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import type { RequestHandler } from 'express';
import * as deliveryChoiceService from '../services/deliveryChoiceService.js';

// POST /api/reservas/:id/otra-entrega/elegir (US-05.05, #446). requireAuth garantiza request.auth.
export const chooseDelivery: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const result = await deliveryChoiceService.chooseDelivery(
    request.auth!.userId,
    request.params.id,
    request.body,
  );

  response.status(200).json(result);
};

// GET /api/reservas/:id/otra-entrega/puntos (US-05.05, #480): los puntos de recogida entre los que
// elegir, aunque el objeto no tenga activado ese modo.
export const listChoicePickupPoints: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const points = await deliveryChoiceService.listChoicePickupPoints(
    request.auth!.userId,
    request.params.id,
  );

  response.status(200).json(points);
};
