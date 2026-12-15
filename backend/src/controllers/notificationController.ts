// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { RequestHandler } from 'express';
import { notifyOwnersWithoutRider } from '../services/noRiderService.js';
import { cancelPaidWithoutDelivery } from '../services/noDeliveryService.js';
import { cancelUnchosenOffers } from '../services/unchosenOfferService.js';
import * as notificationService from '../services/notificationService.js';

// GET /api/notificaciones (US-06.03, #71). requireAuth garantiza que request.auth existe.
export const getMyNotifications: RequestHandler = async (request, response) => {
  // Antes de leer, el aviso de «sin rider» del propietario (US-05.04): no hay tarea programada.
  await notifyOwnersWithoutRider(request.auth!.userId);
  // Y la cancelación de lo que ninguno ha elegido a tiempo (US-05.05): tampoco hay tarea programada.
  await cancelUnchosenOffers(request.auth!.userId);
  // Bug #736: y las pagadas cuyo inicio pasó sin entrega. Generado con asistencia de IA – revisado
  // por Alex, 14/12/2026
  await cancelPaidWithoutDelivery(request.auth!.userId);
  const notifications = await notificationService.getMyNotifications(
    request.auth!.userId,
  );

  response.status(200).json(notifications);
};

// PATCH /api/notificaciones/:id/leida (US-06.03, #71).
export const markNotificationRead: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  await notificationService.markAsRead(request.auth!.userId, request.params.id);

  response.status(204).end();
};
