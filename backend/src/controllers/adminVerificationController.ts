// Tarea #767: controlador. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import * as adminVerificationService from '../services/adminVerificationService.js';

// requireAuth garantiza request.auth en las cuatro (US-11.06, #586).

// GET /api/admin/verificaciones
export const listVerifications: RequestHandler = async (request, response) => {
  const verifications = await adminVerificationService.listVerifications(
    request.auth!.userId,
  );
  response.json({ verifications });
};

// GET /api/admin/verificaciones/:id
export const getVerification: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  // El detalle lleva la URL firmada de un documento de identidad: que no se guarde en ninguna caché.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  response.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  response.json(
    await adminVerificationService.getVerification(
      request.auth!.userId,
      request.params.id,
    ),
  );
};

// POST /api/admin/verificaciones/:id/aprobar
export const approveVerification: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(
    await adminVerificationService.approveVerification(
      request.auth!.userId,
      request.params.id,
    ),
  );
};

// POST /api/admin/verificaciones/:id/rechazar
export const rejectVerification: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(
    await adminVerificationService.rejectVerification(
      request.auth!.userId,
      request.params.id,
      request.body,
    ),
  );
};
