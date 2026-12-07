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
