// Ofrecer otra entrega cuando ningún rider acepta (US-05.04, #306, tarea #479). El propietario
// elige los modos que acepta en lugar del rider; el arrendatario elige uno en US-05.05 (#446).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import { AppError } from '../errors/appError.js';
import { findMyReservation } from '../repositories/myReservationsRepository.js';
import {
  findReservationForOffer,
  saveOffer,
} from '../repositories/noRiderRepository.js';
import { findReservationDetail } from '../repositories/reservationDecisionRepository.js';
import {
  NO_ADDRESS_MESSAGE,
  noRiderWindow,
  parseOfferedModes,
} from './noRider.js';
import {
  toReceivedReservation,
  type ReceivedReservation,
} from './myReservationsService.js';
import { notify } from './notificationService.js';
import { deliveryOffered } from './reservationNotices.js';

export const NOT_FOUND_MESSAGE = 'No hemos encontrado esta reserva.';
export const NOT_OWNER_MESSAGE =
  'Solo el propietario puede ofrecer otra entrega.';
export const RIDER_ACCEPTED_MESSAGE =
  'Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.';
export const ALREADY_OFFERED_MESSAGE =
  'Ya has ofrecido otra entrega. Espera a que el arrendatario elija.';
export const NOT_OFFERABLE_MESSAGE =
  'Esta solicitud ya no necesita otra entrega.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/reservas/:id/otra-entrega/ofrecer. Devuelve la solicitud como sale en «Recibidas».
export async function offerDelivery(
  userId: string,
  reservationId: string,
  body: unknown,
  now: Date = new Date(),
): Promise<ReceivedReservation> {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForOffer(reservationId)
    : null;
  if (!reservation) throw new AppError(404, NOT_FOUND_MESSAGE);
  if (reservation.item.ownerId !== userId) {
    throw new AppError(403, NOT_OWNER_MESSAGE);
  }

  const modes = parseOfferedModes(body);
  if (modes.includes('home') && !reservation.item.address?.trim()) {
    throw new AppError(400, NO_ADDRESS_MESSAGE, 'modes');
  }

  // Una sola sentencia condicional: si un rider acepta a la vez, solo uno de los dos gana.
  const saved = await saveOffer(reservationId, modes, noRiderWindow(now), now);
  if (!saved) throw await explainRefusal(reservationId);

  const detail = await findReservationDetail(reservationId);
  await notify(deliveryOffered(detail));
  return toReceivedReservation(
    userId,
    await findMyReservation(reservationId),
    now,
  );
}

// Por qué no se ha podido guardar: se vuelve a leer, porque lo que cuenta es el estado de ahora.
async function explainRefusal(reservationId: string): Promise<AppError> {
  const current = await findReservationForOffer(reservationId);
  if (current?.delivery?.riderId) {
    return new AppError(409, RIDER_ACCEPTED_MESSAGE);
  }
  if (current?.delivery?.offeredAt) {
    return new AppError(409, ALREADY_OFFERED_MESSAGE);
  }
  return new AppError(409, NOT_OFFERABLE_MESSAGE);
}
