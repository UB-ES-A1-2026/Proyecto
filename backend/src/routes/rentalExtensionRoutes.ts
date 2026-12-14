// Tarea #778: ruta de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Router } from 'express';
import { createExtension } from '../controllers/rentalExtensionController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El arrendatario pide más días de un alquiler en curso (US-04.06, #65). Aceptarla o rechazarla
// (US-04.10, #590) irá en esta misma ruta.
export const rentalExtensionRoutes = Router();

rentalExtensionRoutes.post(
  '/reservas/:id/ampliacion',
  requireAuth,
  createExtension,
);
