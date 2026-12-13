// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { RequestHandler } from 'express';
import * as adminWeeklyRentalsService from '../services/adminWeeklyRentalsService.js';

// GET /api/admin/resumen/semanas (US-11.07, #669). requireAuth garantiza request.auth.
export const getWeeklyRentals: RequestHandler = async (request, response) => {
  response.json(
    await adminWeeklyRentalsService.getWeeklyRentals(request.auth!.userId),
  );
};
