// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
import { Router } from 'express';
import {
  blockUserAsAdmin,
  listUsersForAdmin,
} from '../controllers/adminUserController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El admin busca y bloquea usuarios (US-11.01, #486). Que sea admin lo comprueba el servicio
// (assertAdmin).
export const adminUserRoutes = Router();

adminUserRoutes.get('/admin/usuarios', requireAuth, listUsersForAdmin);
adminUserRoutes.post(
  '/admin/usuarios/:id/bloquear',
  requireAuth,
  blockUserAsAdmin,
);
