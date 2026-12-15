// Tarea #767: rutas. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Router } from 'express';
import {
  approveVerification,
  getVerification,
  listVerifications,
  rejectVerification,
} from '../controllers/adminVerificationController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El admin revisa las verificaciones de identidad (US-11.06, #586). Que sea admin lo comprueba el
// servicio (assertAdmin), no un middleware.
export const adminVerificationRoutes = Router();

adminVerificationRoutes.get(
  '/admin/verificaciones',
  requireAuth,
  listVerifications,
);
adminVerificationRoutes.get(
  '/admin/verificaciones/:id',
  requireAuth,
  getVerification,
);
adminVerificationRoutes.post(
  '/admin/verificaciones/:id/aprobar',
  requireAuth,
  approveVerification,
);
adminVerificationRoutes.post(
  '/admin/verificaciones/:id/rechazar',
  requireAuth,
  rejectVerification,
);
