// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026
import { Router } from 'express';
import {
  getIncident,
  listIncidents,
  resolveIncident,
} from '../controllers/adminIncidentController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El admin ve y resuelve las incidencias (US-11.04, #457). Que sea admin lo comprueba el servicio
// (assertAdmin), no un middleware.
export const adminIncidentRoutes = Router();

adminIncidentRoutes.get('/admin/incidencias', requireAuth, listIncidents);
adminIncidentRoutes.get('/admin/incidencias/:id', requireAuth, getIncident);
adminIncidentRoutes.post(
  '/admin/incidencias/:id/resolver',
  requireAuth,
  resolveIncident,
);
