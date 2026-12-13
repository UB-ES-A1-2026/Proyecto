// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { Router } from 'express';
import { getWeeklyRentals } from '../controllers/adminWeeklyRentalsController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// «Alquileres por semana» del Resumen del panel (US-11.07, #669). Que sea admin lo comprueba el
// servicio (assertAdmin), como en el resto del panel.
export const adminWeeklyRentalsRoutes = Router();

adminWeeklyRentalsRoutes.get(
  '/admin/resumen/semanas',
  requireAuth,
  getWeeklyRentals,
);
