// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import { Router } from 'express';
import {
  chooseDelivery,
  listChoicePickupPoints,
} from '../controllers/deliveryChoiceController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// El arrendatario elige la otra entrega que le ofrece el propietario (US-05.05, #480).
export const deliveryChoiceRoutes = Router();

deliveryChoiceRoutes.post(
  '/reservas/:id/otra-entrega/elegir',
  requireAuth,
  chooseDelivery,
);

deliveryChoiceRoutes.get(
  '/reservas/:id/otra-entrega/puntos',
  requireAuth,
  listChoicePickupPoints,
);
