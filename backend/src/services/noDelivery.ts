// Bug #736: una reserva pagada cuyo inicio ya pasó sin que se entregara el objeto se quedaba
// «pagada» para siempre (no se puede cancelar con el inicio pasado, US-04.05). Funciones puras:
// cuándo se cancela sola. El dinero se mueve como en la cancelación automática de US-05.05: se
// devuelve todo, sin penalización (planUnchosenCancellation).
// Bug #736: cancelación automática sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DeliveryStatus, LockerLeg } from '@prisma/client';
import { hasPendingOffer, type ChoiceState } from './deliveryChoice.js';

// Estados de la entrega en los que el objeto aún no ha salido de manos del propietario: nadie lo
// ha recogido (con rider, «pendiente» o «asignada»; sin rider, «pendiente»).
export const NOT_HANDED_OVER: readonly DeliveryStatus[] = [
  'pending',
  'assigned',
];

export interface NoDeliveryState extends ChoiceState {
  delivery:
    | (NonNullable<ChoiceState['delivery']> & {
        // Los usos del armario en marcha (US-05.03): si el propietario ya ha dejado el objeto en la
        // taquilla de la ida, sí ha entregado, y el arrendatario aún puede sacarlo.
        lockerUses: { leg: LockerLeg; depositedAt: Date | null }[];
      })
    | null;
}

// ¿Se cancela sola? Pagada, con el inicio ya pasado (`today` es medianoche UTC del día de España:
// el propio día de inicio todavía se puede entregar) y con el objeto sin entregar. Las que tienen
// una otra entrega sin elegir las cancela US-05.05 (cancelUnchosenOffers), con su propio aviso.
export function isNoDeliveryDue(
  reservation: NoDeliveryState,
  today: Date,
): boolean {
  const { delivery } = reservation;
  return (
    reservation.status === 'paid' &&
    reservation.startDate < today &&
    delivery !== null &&
    NOT_HANDED_OVER.includes(delivery.status) &&
    !hasPendingOffer(reservation) &&
    !delivery.lockerUses.some(
      ({ leg, depositedAt }) => leg === 'outbound' && depositedAt !== null,
    )
  );
}
