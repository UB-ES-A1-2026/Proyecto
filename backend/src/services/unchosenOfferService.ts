// Cancelación automática si el arrendatario no elige la otra entrega antes del inicio (US-05.05,
// #446, decisión de Marc del 02/12). No hay tarea programada (el backend duerme en Render): se
// hace al leer, cuando cualquiera de los dos abre la campana o «Mis solicitudes», igual que el aviso
// de «sin rider» (US-05.04). Lo reclama una sola petición: la cancelación es una transacción
// condicional sobre el estado de la reserva.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import {
  cancelUnchosenIfDue,
  findUnchosenOffers,
} from '../repositories/deliveryChoiceRepository.js';
import { runGatewayCalls } from './cancellationService.js';
import { planUnchosenCancellation } from './deliveryChoice.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import { deliveryNotChosen } from './reservationNotices.js';
import { todayInSpain } from './reservationService.js';

// Cancela las reservas del usuario con una otra entrega sin elegir cuyo inicio ya ha pasado, les
// devuelve todo (alquiler, tarifa y fianza) sin la penalización de US-04.05 y avisa a las dos
// partes. De mejor esfuerzo: nunca lanza. Si la pasarela falla, esa reserva queda como estaba y
// la siguiente lectura lo reintenta.
export async function cancelUnchosenOffers(
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  try {
    const today = new Date(`${todayInSpain(now)}T00:00:00.000Z`);
    for (const reservation of await findUnchosenOffers(userId, today)) {
      try {
        const cancelled = await cancelUnchosenIfDue(
          reservation,
          today,
          planUnchosenCancellation,
          (plan) => runGatewayCalls(plan.gatewayCalls),
        );
        if (!cancelled) continue;
        publish(
          [reservation.renter.id, reservation.item.owner.id],
          'entrega.estado',
          {
            reservationId: reservation.id,
            status: 'cancelled',
            at: now.toISOString(),
          },
        );
        await notify(
          deliveryNotChosen(reservation, cancelled.refundAmount.gt(0)),
        );
      } catch (error) {
        console.error(
          'No se ha podido cancelar una reserva sin entrega elegida:',
          error instanceof Error ? error.message : 'error desconocido',
        );
      }
    }
  } catch (error) {
    console.error(
      'No se han podido comprobar las entregas sin elegir:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}
