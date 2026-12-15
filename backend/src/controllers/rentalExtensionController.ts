// Pedir más días de un alquiler en curso (US-04.06, #65). :id es el de la reserva.
// Tarea #778: controlador de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import {
  acceptExtension,
  rejectExtension,
} from '../services/rentalExtensionDecisionService.js';
import { requestExtension } from '../services/rentalExtensionService.js';

// POST /api/reservas/:id/ampliacion con { endDate }. Responde con la reserva ya actualizada, con la
// misma forma que en «Enviadas». requireAuth garantiza que request.auth existe.
export const createExtension: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const reservation = await requestExtension(
    request.auth!.userId,
    request.params.id,
    request.body,
  );

  response.status(201).json(reservation);
};

// Tarea #781: aceptar y rechazar la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// POST /api/reservas/:id/ampliacion/aceptar y /rechazar (US-04.10, #590), sin cuerpo. Solo el
// propietario. Responden con la reserva con la misma forma que en «Recibidas».
export const acceptExtensionHandler: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(await acceptExtension(request.auth!.userId, request.params.id));
};

export const rejectExtensionHandler: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(await rejectExtension(request.auth!.userId, request.params.id));
};
