// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { Router } from 'express';
import { getSummary } from '../controllers/adminSummaryController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Cifras del Resumen del panel (US-11.02, #636). Que sea admin lo comprueba el servicio
// (assertAdmin), como en el resto del panel.
export const adminSummaryRoutes = Router();

adminSummaryRoutes.get('/admin/resumen', requireAuth, getSummary);
