// Tarea #770: pedir y cancelar un rider para devolver el objeto (US-05.10, #733). Contrato en el
// comentario «Contrato de la API» de #733; decisiones en la ADR 0009. No se cobra nada: la tarifa
// se cobra al entregar (US-10.05, #734), que añade aquí aceptar la vuelta y avanzar sus pasos.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { AppError } from '../errors/appError.js';
import {
  createReturn,
  deletePendingReturn,
} from '../repositories/riderReturnRepository.js';
import { generateDeliveryCode } from './deliveryCode.js';
import {
  getDeliveryTracking,
  loadTracking,
  NOT_RENTER_MESSAGE,
  RETURN_RIDER_ACCEPTED_MESSAGE,
  returnQuote,
  type DeliveryTracking,
} from './deliveryTrackingService.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import { returnTripChanged } from './reservationNotices.js';

export const NOT_RETURNABLE_MESSAGE =
  'Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider.';
export const ALREADY_REQUESTED_MESSAGE =
  'Ya has pedido un rider para devolver el objeto.';
export const NOTHING_TO_CANCEL_MESSAGE =
  'No has pedido ningún rider para devolver el objeto.';

type Loaded = Awaited<ReturnType<typeof loadTracking>>;

// Solo el arrendatario pide o cancela la vuelta (403 para el propietario y el rider de la ida).
async function loadForRenter(
  userId: string,
  reservationId: string,
): Promise<Loaded> {
  const loaded = await loadTracking(userId, reservationId);
  if (loaded.viewer !== 'renter') {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  return loaded;
}

// Avisa en tiempo real a todos los que pueden ver el seguimiento, después de guardar. `leg` dice al
// cliente que ha cambiado la vuelta y no la ida.
function publishReturnChange(
  loaded: Loaded,
  status: 'pending' | 'cancelled',
  at: Date,
): void {
  const { reservation, delivery } = loaded;
  const userIds = new Set([reservation.renterId, reservation.item.ownerId]);
  if (delivery.riderId) userIds.add(delivery.riderId);

  publish([...userIds], 'entrega.estado', {
    reservationId: reservation.id,
    status,
    at: at.toISOString(),
    leg: 'return',
  });
}

// POST /api/entregas/:id/vuelta: «Pedir un rider». Crea la petición «Buscando rider» con un código
// nuevo, que solo verá el propietario.
export async function requestReturn(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForRenter(userId, reservationId);
  const quote = returnQuote(loaded);
  if (!quote) {
    throw new AppError(409, NOT_RETURNABLE_MESSAGE);
  }
  if (loaded.reservation.riderReturn) {
    throw new AppError(409, ALREADY_REQUESTED_MESSAGE);
  }

  const result = await createReturn({
    reservationId,
    ...quote,
    code: generateDeliveryCode(),
    requestedAt: now,
  });
  if (result === 'duplicate') {
    throw new AppError(409, ALREADY_REQUESTED_MESSAGE);
  }
  if (result === 'not_in_progress') {
    throw new AppError(409, NOT_RETURNABLE_MESSAGE);
  }

  publishReturnChange(loaded, 'pending', now);
  await notify(returnTripChanged(loaded.reservation, 'requested'));
  return getDeliveryTracking(userId, reservationId);
}

// DELETE /api/entregas/:id/vuelta: «Ya no necesito rider». Solo mientras ningún rider la ha
// aceptado; se borra, así que se puede volver a pedir.
export async function cancelReturn(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForRenter(userId, reservationId);
  const { riderReturn } = loaded.reservation;
  if (!riderReturn) {
    throw new AppError(409, NOTHING_TO_CANCEL_MESSAGE);
  }
  if (riderReturn.riderId) {
    throw new AppError(409, RETURN_RIDER_ACCEPTED_MESSAGE);
  }

  if (!(await deletePendingReturn(reservationId))) {
    // Otra petición se ha adelantado: un rider la ha aceptado o ya estaba cancelada.
    const current = await loadTracking(userId, reservationId);
    throw new AppError(
      409,
      current.reservation.riderReturn
        ? RETURN_RIDER_ACCEPTED_MESSAGE
        : NOTHING_TO_CANCEL_MESSAGE,
    );
  }

  publishReturnChange(loaded, 'cancelled', now);
  await notify(returnTripChanged(loaded.reservation, 'cancelled'));
  return getDeliveryTracking(userId, reservationId);
}
