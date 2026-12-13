// Elegir la otra entrega que ofrece el propietario (US-05.05, #446, tarea #480). El arrendatario
// elige uno de los modos ofrecidos en US-05.04; se le devuelve la tarifa del rider.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import type { DeliveryMode } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  chooseIfPending,
  findReservationForChoice,
  type ReservationForChoice,
} from '../repositories/deliveryChoiceRepository.js';
import { findMyReservation } from '../repositories/myReservationsRepository.js';
import { findPickupPointById } from '../repositories/pickupPointRepository.js';
import { findReservationDetail } from '../repositories/reservationDecisionRepository.js';
import {
  choiceRefusal,
  MODE_NOT_OFFERED_MESSAGE,
  NO_PICKUP_POINT_MESSAGE,
  readChoiceBody,
  type ChoiceRefusal,
} from './deliveryChoice.js';
import {
  toMyReservation,
  type MyReservation,
} from './myReservationsService.js';
import {
  nearbyPickupPoints,
  type NearbyPickupPoint,
} from './itemDeliveryService.js';
import { notify } from './notificationService.js';
import { refund, toCents } from './paymentGateway.js';
import { deliveryChosen } from './reservationNotices.js';
import { todayInSpain } from './reservationService.js';

export const NOT_FOUND_MESSAGE = 'No hemos encontrado esta reserva.';
export const NOT_RENTER_MESSAGE =
  'Solo el arrendatario puede elegir la entrega de esta reserva.';
export const NO_OFFER_MESSAGE =
  'Esta reserva no tiene otra entrega pendiente de elegir.';
export const STARTED_MESSAGE =
  'Esta reserva ya ha empezado y no se puede cambiar la entrega.';
export const CANCELLED_MESSAGE =
  'Esta reserva está cancelada y ya no se puede elegir la entrega.';
export const NO_PICKUP_OFFER_MESSAGE =
  'El propietario no te ofrece un punto de recogida en esta reserva.';
export const REFUND_FAILED_MESSAGE =
  'No se ha podido devolver la entrega por rider. Inténtalo de nuevo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// La respuesta: la solicitud como sale en «Enviadas» y lo que se ha devuelto (texto con 2
// decimales, como el resto de importes de la API; «0.00» si no había tarifa que devolver).
export type DeliveryChoiceResult = MyReservation & { refundedAmount: string };

function refusalError(reason: ChoiceRefusal): AppError {
  switch (reason) {
    case 'started':
      return new AppError(409, STARTED_MESSAGE);
    case 'cancelled':
      return new AppError(409, CANCELLED_MESSAGE);
    case 'no_offer':
      return new AppError(409, NO_OFFER_MESSAGE);
  }
}

// La reserva de la que el arrendatario puede elegir la entrega: 404 si no existe, 403 si no es el
// arrendatario. El estado (409) lo comprueba cada llamada con `choiceRefusal`.
async function findChoosableReservation(
  userId: string,
  reservationId: string,
): Promise<ReservationForChoice> {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForChoice(reservationId)
    : null;
  if (!reservation) throw new AppError(404, NOT_FOUND_MESSAGE);
  if (reservation.renterId !== userId) {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  return reservation;
}

function todayOf(now: Date): Date {
  return new Date(`${todayInSpain(now)}T00:00:00.000Z`);
}

// GET /api/reservas/:id/otra-entrega/puntos: los puntos de recogida entre los que elegir, con la
// misma forma y orden que en US-05.01 (del más cercano al barrio del objeto al más lejano). Hace
// falta porque el propietario puede ofrecer «punto de recogida» aunque el objeto no lo tenga
// activado, y entonces GET /objetos/:id/entrega no devuelve ninguno.
export async function listChoicePickupPoints(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<{ pickupPoints: NearbyPickupPoint[] }> {
  const reservation = await findChoosableReservation(userId, reservationId);
  const refusal = choiceRefusal(reservation, todayOf(now));
  if (refusal) throw refusalError(refusal);
  if (!reservation.delivery?.offeredModes.includes('pickup_point')) {
    throw new AppError(409, NO_PICKUP_OFFER_MESSAGE);
  }
  return {
    pickupPoints: await nearbyPickupPoints(reservation.item.neighborhood),
  };
}

// POST /api/reservas/:id/otra-entrega/elegir
export async function chooseDelivery(
  userId: string,
  reservationId: string,
  body: unknown,
  now: Date = new Date(),
): Promise<DeliveryChoiceResult> {
  const reservation = await findChoosableReservation(userId, reservationId);

  const { mode, pickupPointId } = readChoiceBody(body);
  const today = todayOf(now);
  // El estado, antes que lo que se ha elegido: sin oferta no hay modos entre los que elegir.
  const refusal = choiceRefusal(reservation, today);
  if (refusal) throw refusalError(refusal);

  const offered = reservation.delivery?.offeredModes ?? [];
  if (mode !== 'home' && mode !== 'pickup_point') {
    throw new AppError(400, MODE_NOT_OFFERED_MESSAGE, 'mode');
  }
  if (!offered.includes(mode as DeliveryMode)) {
    throw new AppError(400, MODE_NOT_OFFERED_MESSAGE, 'mode');
  }
  let pointName: string | undefined;
  if (mode === 'pickup_point') {
    // Como al solicitar (US-05.01): el punto tiene que existir.
    const point =
      pickupPointId && UUID_PATTERN.test(pickupPointId)
        ? await findPickupPointById(pickupPointId)
        : null;
    if (!point) {
      throw new AppError(400, NO_PICKUP_POINT_MESSAGE, 'pickupPointId');
    }
    pointName = point.name;
  }

  const result = await chooseIfPending(
    reservation,
    { mode, pickupPointId: mode === 'pickup_point' ? pickupPointId : null },
    today,
    async (reference, amount) => {
      try {
        await refund(reference, toCents(amount), 'delivery_fee');
      } catch (error) {
        console.error(
          'La pasarela no ha podido devolver la tarifa del rider:',
          error instanceof Error ? error.message : 'error desconocido',
        );
        throw new AppError(502, REFUND_FAILED_MESSAGE);
      }
    },
  );
  if (result.outcome === 'refused') throw refusalError(result.reason);

  const detail = await findReservationDetail(reservationId);
  await notify(deliveryChosen(detail, mode, pointName));
  return {
    ...toMyReservation(
      userId,
      await findMyReservation(reservationId),
      'renter',
      now,
    ),
    refundedAmount: result.refundedAmount.toFixed(2),
  };
}
