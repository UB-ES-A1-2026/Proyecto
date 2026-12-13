// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { Router } from 'express';
import { listMyPayments } from '../controllers/paymentHistoryController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

export const paymentHistoryRoutes = Router();

// «Mis pagos» (US-07.02, #666): lo que ha pagado como arrendatario.
paymentHistoryRoutes.get('/usuarios/me/pagos', requireAuth, listMyPayments);
