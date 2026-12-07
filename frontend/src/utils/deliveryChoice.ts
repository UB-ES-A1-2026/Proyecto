// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 07/12/2026
import type { OfferableMode } from '../services/deliveryOfferService';
import type { Reservation, ReservationStatus } from '../services/reservationService';

// En qué punto de «otra entrega» (US-05.05, #510) está una solicitud enviada, según lo que envía
// GET /api/usuarios/me/reservas. null: la solicitud es normal y no lleva nada de esto.
//  - choose: hay oferta del propietario sin elegir (`canChooseDelivery`).
//  - chosen: hay oferta y la entrega ya es uno de los modos ofrecidos (no «rider»).
//  - not_chosen: cancelada sola, `cancellationReason` «delivery_not_chosen».
export type DeliveryChoiceState = 'choose' | 'chosen' | 'not_chosen';

const CHOSEN_STATUSES: ReservationStatus[] = ['accepted', 'paid'];

// «Ver entrega» (US-05.02): solo con el alquiler pagado, en curso o finalizado.
export const TRACKABLE_STATUSES: ReservationStatus[] = ['paid', 'in_progress', 'finished'];

export function getDeliveryChoiceState(reservation: Reservation): DeliveryChoiceState | null {
  if (reservation.status === 'cancelled') {
    return reservation.cancellationReason === 'delivery_not_chosen' ? 'not_chosen' : null;
  }
  if (reservation.canChooseDelivery && reservation.deliveryOffer) return 'choose';
  if (!CHOSEN_STATUSES.includes(reservation.status)) return null;

  const { deliveryOffer, delivery } = reservation;
  if (!deliveryOffer || !delivery || delivery.mode === 'rider') return null;
  return deliveryOffer.modes.includes(delivery.mode as OfferableMode) ? 'chosen' : null;
}
