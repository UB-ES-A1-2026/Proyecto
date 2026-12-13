// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { RequestHandler } from 'express';
import { getPaymentHistory } from '../services/paymentHistoryService.js';

// GET /api/usuarios/me/pagos (US-07.02, #666). requireAuth garantiza que request.auth existe.
export const listMyPayments: RequestHandler = async (request, response) => {
  response.status(200).json(await getPaymentHistory(request.auth!.userId));
};
