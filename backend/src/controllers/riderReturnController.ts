// Tarea #770: pedir y cancelar un rider para devolver el objeto (US-05.10, #733).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import * as riderReturnService from '../services/riderReturnService.js';

// POST /api/entregas/:id/vuelta. requireAuth garantiza que request.auth existe.
export const requestReturnRider: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const tracking = await riderReturnService.requestReturn(
    request.auth!.userId,
    request.params.id,
  );

  response.status(201).json(tracking);
};

// DELETE /api/entregas/:id/vuelta
export const cancelReturnRider: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const tracking = await riderReturnService.cancelReturn(
    request.auth!.userId,
    request.params.id,
  );

  response.status(200).json(tracking);
};
