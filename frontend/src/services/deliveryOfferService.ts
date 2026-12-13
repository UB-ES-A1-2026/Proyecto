// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 04/12/2026
// Ofrecer otra entrega cuando ningún rider acepta (US-05.04, #306, tarea #509). Contrato del
// backend en #479.
import { apiRequest } from './apiClient';
import type { Reservation } from './reservationService';

// Los modos que puede ofrecer el propietario en lugar del rider.
export type OfferableMode = 'home' | 'pickup_point';

// POST /api/reservas/:id/otra-entrega/ofrecer { modes }. Responde con la solicitud como sale en
// «Recibidas». Errores: 400 (sin modos, o «home» sin dirección; field «modes»), 403 (no es el
// propietario), 404 y 409 (un rider ya la aceptó, ya se ofreció o ya no hace falta).
export function offerDelivery(
  token: string,
  reservationId: string,
  modes: OfferableMode[],
): Promise<Reservation> {
  return apiRequest<Reservation>(
    `/reservas/${encodeURIComponent(reservationId)}/otra-entrega/ofrecer`,
    { method: 'POST', token, body: { modes } },
  );
}
