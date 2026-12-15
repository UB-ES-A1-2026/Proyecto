import { Router } from 'express';
import { markGood } from '../controllers/goodConditionController.js';
import { openIncident } from '../controllers/incidentController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Incidencias de un alquiler (US-09.01, #456). :id es el de la reserva.
export const incidentRoutes = Router();

incidentRoutes.post('/reservas/:id/incidencia', requireAuth, openIncident);
// «Ha vuelto en buen estado» (US-09.05, #477): la alternativa a abrir una incidencia.
incidentRoutes.post('/reservas/:id/buen-estado', requireAuth, markGood);
