// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
import { Router } from 'express';
import {
  acceptJob,
  getEarnings,
  listAvailableJobs,
  listDoneJobs,
  listMyJobs,
} from '../controllers/riderJobController.js';
import { acceptReturnJob } from '../controllers/riderReturnController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Trabajos del rider (US-10.01, #292). :id es el de la reserva, como en /entregas/:id (US-05.02).
export const riderJobRoutes = Router();

riderJobRoutes.get('/trabajos', requireAuth, listAvailableJobs);
// Antes de cualquier ruta con «/trabajos/:id».
riderJobRoutes.get('/trabajos/mios', requireAuth, listMyJobs);
riderJobRoutes.get('/trabajos/hechos', requireAuth, listDoneJobs);
riderJobRoutes.get('/trabajos/ganancias', requireAuth, getEarnings);
riderJobRoutes.post('/trabajos/:id/aceptar', requireAuth, acceptJob);
// Tarea #775: aceptar la devolución con rider (US-10.05, #734). Generado con asistencia de IA – revisado por Alex, 14/12/2026
riderJobRoutes.post(
  '/trabajos/:id/vuelta/aceptar',
  requireAuth,
  acceptReturnJob,
);
