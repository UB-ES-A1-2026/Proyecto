// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import type { RequestHandler } from 'express';
import * as deliveryOfferService from '../services/deliveryOfferService.js';

// POST /api/reservas/:id/otra-entrega/ofrecer (US-05.04, #306). requireAuth garantiza request.auth.
export const offerDelivery: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const reservation = await deliveryOfferService.offerDelivery(
    request.auth!.userId,
    request.params.id,
    request.body,
  );

  response.status(200).json(reservation);
};
