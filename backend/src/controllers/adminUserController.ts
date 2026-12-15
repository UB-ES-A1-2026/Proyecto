// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
import type { RequestHandler } from 'express';
import * as adminUserService from '../services/adminUserService.js';

// GET /api/admin/usuarios?busqueda= (US-11.01, #486). requireAuth garantiza request.auth.
export const listUsersForAdmin: RequestHandler = async (request, response) => {
  const users = await adminUserService.listUsersForAdmin(
    request.auth!.userId,
    request.query.busqueda,
  );

  response.status(200).json(users);
};

// POST /api/admin/usuarios/:id/bloquear con { reason } (US-11.01, #486).
export const blockUserAsAdmin: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const user = await adminUserService.blockUserAsAdmin(
    request.auth!.userId,
    request.params.id,
    request.body,
  );

  response.status(200).json(user);
};
