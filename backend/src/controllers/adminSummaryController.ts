// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { RequestHandler } from 'express';
import * as adminSummaryService from '../services/adminSummaryService.js';

// GET /api/admin/resumen (US-11.02, #636). requireAuth garantiza request.auth.
export const getSummary: RequestHandler = async (request, response) => {
  response.json(await adminSummaryService.getSummary(request.auth!.userId));
};
