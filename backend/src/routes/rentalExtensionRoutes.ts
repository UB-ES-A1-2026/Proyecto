// Tarea #778: ruta de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Router } from 'express';
import {
  acceptExtensionHandler,
  createExtension,
  rejectExtensionHandler,
} from '../controllers/rentalExtensionController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El arrendatario pide más días de un alquiler en curso (US-04.06, #65) y el propietario la acepta o
// la rechaza (US-04.10, #590).
export const rentalExtensionRoutes = Router();

rentalExtensionRoutes.post(
  '/reservas/:id/ampliacion',
  requireAuth,
  createExtension,
);

// Tarea #781: rutas de la respuesta del propietario. Generado con asistencia de IA – revisado por Alex, 14/12/2026
rentalExtensionRoutes.post(
  '/reservas/:id/ampliacion/aceptar',
  requireAuth,
  acceptExtensionHandler,
);
rentalExtensionRoutes.post(
  '/reservas/:id/ampliacion/rechazar',
  requireAuth,
  rejectExtensionHandler,
);
