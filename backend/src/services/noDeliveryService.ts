// Bug #736: una reserva pagada cuyo inicio ya pasó sin entrega se cancela sola y se devuelve todo.
// No hay tarea programada (el backend duerme en Render): se hace al leer, cuando cualquiera de las
// dos partes abre la campana o «Mis solicitudes», como la cancelación de US-05.05.
// Bug #736: cancelación automática sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import {
  cancelWithoutDeliveryIfDue,
  findPaidWithoutDelivery,
} from '../repositories/noDeliveryRepository.js';
import { runGatewayCalls } from './cancellationService.js';
import { planUnchosenCancellation } from './deliveryChoice.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import { requestCancelledWithoutDelivery } from './reservationNotices.js';
import { todayInSpain } from './reservationService.js';

// Cancela las reservas pagadas del usuario (por rider o punto de recogida, nunca con recogida en
// casa: ver SELF_CANCELLING_MODES) cuyo inicio ya ha pasado sin que nadie entregara el objeto, les devuelve todo (alquiler, tarifa y fianza) sin la penalización de US-04.05 y avisa a
// las dos partes. De mejor esfuerzo: nunca lanza. Si la pasarela falla, esa reserva queda como
// estaba y la siguiente lectura lo reintenta.
export async function cancelPaidWithoutDelivery(
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  try {
    const today = new Date(`${todayInSpain(now)}T00:00:00.000Z`);
    for (const reservation of await findPaidWithoutDelivery(userId, today)) {
      try {
        const cancelled = await cancelWithoutDeliveryIfDue(
          reservation,
          today,
          planUnchosenCancellation,
          (plan) => runGatewayCalls(plan.gatewayCalls),
          now,
        );
        if (!cancelled) continue;
        // También al rider que había aceptado el trabajo y no lo recogió: su pantalla se recarga.
        const userIds = [reservation.renter.id, reservation.item.owner.id];
        if (reservation.delivery?.riderId) {
          userIds.push(reservation.delivery.riderId);
        }
        publish(userIds, 'entrega.estado', {
          reservationId: reservation.id,
          status: 'cancelled',
          at: now.toISOString(),
        });
        await notify(
          requestCancelledWithoutDelivery(
            reservation,
            cancelled.refundAmount.gt(0),
          ),
        );
      } catch (error) {
        console.error(
          'No se ha podido cancelar una reserva pagada sin entrega:',
          error instanceof Error ? error.message : 'error desconocido',
        );
      }
    }
  } catch (error) {
    console.error(
      'No se han podido comprobar las reservas pagadas sin entrega:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}
