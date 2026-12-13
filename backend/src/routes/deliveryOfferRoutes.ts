// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import { Router } from 'express';
import { offerDelivery } from '../controllers/deliveryOfferController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El propietario ofrece otra entrega cuando ningún rider acepta (US-05.04, #479).
export const deliveryOfferRoutes = Router();

deliveryOfferRoutes.post(
  '/reservas/:id/otra-entrega/ofrecer',
  requireAuth,
  offerDelivery,
);
