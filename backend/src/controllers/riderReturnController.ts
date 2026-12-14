// Tarea #770: pedir y cancelar un rider para devolver el objeto (US-05.10, #733).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #775: aceptar la vuelta, avanzar sus pasos y renovar su código (US-10.05, #734).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import { AppError } from '../errors/appError.js';
import * as riderReturnService from '../services/riderReturnService.js';

export const INVALID_STATUS_MESSAGE =
  'El campo "estado" no es correcto, revísalo.';
export const MISSING_RETURN_CODE_MESSAGE =
  'Escribe las 6 cifras del código de devolución.';

const RETURN_STATUSES = ['picked_up', 'on_the_way', 'delivered'] as const;
type ReturnStatus = (typeof RETURN_STATUSES)[number];

function isReturnStatus(value: unknown): value is ReturnStatus {
  return (RETURN_STATUSES as readonly unknown[]).includes(value);
}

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

// POST /api/trabajos/:id/vuelta/aceptar, sin cuerpo.
export const acceptReturnJob: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const job = await riderReturnService.acceptReturnJob(
    request.auth!.userId,
    request.params.id,
  );

  response.status(200).json({ job });
};

// POST /api/entregas/:id/vuelta/estado. Para «delivered», el código es obligatorio y son 6 cifras.
export const advanceReturn: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const { status, code } = (request.body ?? {}) as Record<string, unknown>;
  if (!isReturnStatus(status)) {
    throw new AppError(400, INVALID_STATUS_MESSAGE, 'status');
  }
  if (
    status === 'delivered' &&
    (typeof code !== 'string' || !/^[0-9]{6}$/.test(code))
  ) {
    throw new AppError(400, MISSING_RETURN_CODE_MESSAGE, 'code');
  }

  const tracking = await riderReturnService.advanceReturn(
    request.auth!.userId,
    request.params.id,
    { status, code: typeof code === 'string' ? code : undefined },
  );

  response.status(200).json(tracking);
};

// POST /api/entregas/:id/vuelta/codigo
export const renewReturnCode: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const tracking = await riderReturnService.renewReturnCode(
    request.auth!.userId,
    request.params.id,
  );

  response.status(200).json(tracking);
};
