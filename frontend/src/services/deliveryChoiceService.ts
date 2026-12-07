// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 07/12/2026
// Elegir la otra entrega que ofrece el propietario (US-05.05, #446, tarea #510). Contrato del
// backend en #480.
import { apiRequest } from './apiClient';
import type { Reservation } from './reservationService';

// Lo que se envía: el modo y, con «Punto de recogida», cuál.
export type DeliveryChoice = { mode: 'home' } | { mode: 'pickup_point'; pickupPointId: string };

// La solicitud como sale en «Enviadas» y lo que se ha devuelto del rider (texto con 2 decimales;
// «0.00» si no había tarifa que devolver).
export type ChosenReservation = Reservation & { refundedAmount: string };

// POST /api/reservas/:id/otra-entrega/elegir { mode, pickupPointId? }. Errores: 400 (field «mode»:
// sin modo o uno que el propietario no ofreció; field «pickupPointId»: sin punto), 403 (no es el
// arrendatario), 404, 409 (ya elegida, ya empezó o cancelada) y 502 (la pasarela no pudo devolver
// la tarifa del rider: no cambia nada y se puede reintentar).
export function chooseDelivery(
  token: string,
  reservationId: string,
  choice: DeliveryChoice,
): Promise<ChosenReservation> {
  return apiRequest<ChosenReservation>(
    `/reservas/${encodeURIComponent(reservationId)}/otra-entrega/elegir`,
    { method: 'POST', token, body: choice },
  );
}
