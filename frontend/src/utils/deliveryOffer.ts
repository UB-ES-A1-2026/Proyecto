// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 04/12/2026
import type { Reservation } from '../services/reservationService';

// En qué punto de «otra entrega» (US-05.04, #509) está una solicitud recibida, según lo que envía
// GET /api/usuarios/me/reservas. null: la solicitud es normal y no lleva nada de esto.
//  - notice: sin rider, sin oferta y dentro de las 24 h (`canOfferDelivery`): aviso y botón.
//  - waiting: el propietario ofreció (`deliveryOffer`) y la entrega sigue siendo «rider» hasta que
//    el arrendatario elija.
//  - chosen: hay oferta y la entrega ya es uno de los modos ofrecidos (el arrendatario eligió).
//  - not_chosen: cancelada sola, `cancellationReason` «delivery_not_chosen».
export type DeliveryOfferState = 'notice' | 'waiting' | 'chosen' | 'not_chosen';

const OFFER_STATUSES = ['accepted', 'paid'];

export function getDeliveryOfferState(reservation: Reservation): DeliveryOfferState | null {
  if (reservation.status === 'cancelled') {
    return reservation.cancellationReason === 'delivery_not_chosen' ? 'not_chosen' : null;
  }
  if (!OFFER_STATUSES.includes(reservation.status)) return null;

  const { deliveryOffer, delivery } = reservation;
  if (deliveryOffer && delivery) {
    if (delivery.mode === 'rider') return 'waiting';
    return deliveryOffer.modes.includes(delivery.mode as 'home' | 'pickup_point') ? 'chosen' : null;
  }
  return reservation.canOfferDelivery ? 'notice' : null;
}
