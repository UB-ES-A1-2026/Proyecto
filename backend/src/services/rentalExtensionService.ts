// Pedir más días de un alquiler en curso (US-04.06, #65; tarea S3-T102 #778). El arrendatario elige
// la nueva fecha de fin y se bloquea el importe, sin cobrarlo, con la tarjeta guardada del alquiler
// (fuera de sesión, como la fianza: ADR 0003). El propietario la acepta o la rechaza en US-04.10.
// Contrato en el comentario «Contrato de la API» de #65.
// Tarea #778: pedir la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { randomUUID } from 'node:crypto';
import { AppError } from '../errors/appError.js';
import { findMyReservation } from '../repositories/myReservationsRepository.js';
import {
  findExtensionNotice,
  findReservationForExtension,
  hasExtensionOverlap,
  insertExtensionIfAllowed,
  type InsertExtensionResult,
} from '../repositories/rentalExtensionRepository.js';
import {
  toMyReservation,
  type MyReservation,
} from './myReservationsService.js';
import { notify } from './notificationService.js';
import {
  authorizeExtension,
  PaymentDeclinedError,
  PaymentGatewayError,
  release,
  toCents,
} from './paymentGateway.js';
import {
  EXTENSION_RESPONSE_WINDOW_MS,
  extensionAmount,
  extraDays,
  spanishToday,
} from './rentalExtension.js';
import { expireOverdueExtensionOf } from './rentalExtensionExpiry.js';
import { extensionRequested } from './reservationNotices.js';
import {
  MAX_TOTAL_PRICE,
  NOT_AVAILABLE_MESSAGE,
  OCCUPYING_STATUSES,
  RENTAL_TOO_LONG_MESSAGE,
} from './reservationService.js';

export const NOT_FOUND_MESSAGE = 'No hemos encontrado este alquiler.';
export const NOT_RENTER_MESSAGE =
  'Solo quien tiene alquilado el objeto puede pedir más días.';
export const INVALID_END_DATE_MESSAGE = 'Elige la nueva fecha de fin.';
export const NOT_LATER_MESSAGE =
  'La nueva fecha de fin tiene que ser posterior a la actual.';
export const NOT_IN_PROGRESS_MESSAGE =
  'Solo se pueden pedir más días de un alquiler en curso.';
export const ALREADY_PENDING_MESSAGE =
  'Ya has pedido más días para este alquiler.';
// El mismo para un rechazo del banco (402) y para la pasarela caída (502), como pide la historia.
export const HOLD_FAILED_MESSAGE =
  'No se ha podido bloquear el importe. Inténtalo de nuevo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
// Límite razonable aunque el importe quepa en la BD (un objeto barato y una fecha muy lejana): la nueva
// fecha de fin, como mucho a un año de hoy, lo mismo que deja consultar la demanda (US-04.07).
export const MAX_EXTENSION_HORIZON_DAYS = 365;

// La nueva fecha de fin, como medianoche UTC (así guarda Prisma las columnas DATE). Solo fechas
// reales en «AAAA-MM-DD»: rechaza, por ejemplo, 2026-02-30.
function readEndDate(body: unknown): Date {
  const { endDate } = (body ?? {}) as Record<string, unknown>;
  if (typeof endDate === 'string' && DATE_PATTERN.test(endDate)) {
    const date = new Date(`${endDate}T00:00:00.000Z`);
    if (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().startsWith(endDate)
    ) {
      return date;
    }
  }
  throw new AppError(400, INVALID_END_DATE_MESSAGE, 'endDate');
}

function outcomeError(
  outcome: Exclude<InsertExtensionResult['outcome'], 'created'>,
): AppError {
  switch (outcome) {
    case 'not_in_progress':
      return new AppError(409, NOT_IN_PROGRESS_MESSAGE);
    case 'pending_exists':
      return new AppError(409, ALREADY_PENDING_MESSAGE);
    case 'overlapping':
      return new AppError(409, NOT_AVAILABLE_MESSAGE, 'endDate');
  }
}

// Bloquea el importe con la tarjeta del alquiler. Sin referencia de pasarela (datos de demo o
// antiguos), la ampliación se guarda sin bloqueo, igual que esas reservas no tienen pago real.
async function holdAmount(
  rentalReference: string | null,
  amountCents: number,
  extensionId: string,
): Promise<string | null> {
  if (!rentalReference) return null;
  try {
    const { reference } = await authorizeExtension(
      rentalReference,
      amountCents,
      extensionId,
    );
    return reference;
  } catch (error) {
    // Solo se registra el mensaje, nunca referencias ni cabeceras.
    if (error instanceof PaymentDeclinedError) {
      throw new AppError(402, HOLD_FAILED_MESSAGE);
    }
    if (error instanceof PaymentGatewayError) {
      console.error(
        'Fallo de la pasarela al bloquear la ampliación:',
        error.message,
      );
      throw new AppError(502, HOLD_FAILED_MESSAGE);
    }
    throw error;
  }
}

// Si la ampliación no se llega a guardar, se suelta el bloqueo: nunca queda dinero bloqueado sin su
// fila. Si la pasarela no responde, el bloqueo caduca solo; no tapa el error original.
async function releaseQuietly(reference: string | null): Promise<void> {
  if (!reference) return;
  try {
    await release(reference);
  } catch (error) {
    console.error(
      'No se ha podido soltar el bloqueo de la ampliación:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}

// POST /api/reservas/:id/ampliacion. Devuelve la reserva con la forma de «Enviadas».
export async function requestExtension(
  userId: string,
  reservationId: string,
  body: unknown,
  now: Date = new Date(),
): Promise<MyReservation> {
  if (!UUID_PATTERN.test(reservationId)) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  const existing = await findReservationForExtension(reservationId);
  if (!existing) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  if (existing.renterId !== userId) {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  const newEndDate = readEndDate(body);

  // 1. La pendiente vencida de esta reserva se caduca antes de nada (y se suelta su bloqueo).
  let reservation = existing;
  if (existing.extensions.length > 0) {
    await expireOverdueExtensionOf(reservationId, now);
    reservation =
      (await findReservationForExtension(reservationId)) ?? existing;
  }

  // 2. Validaciones, antes de tocar la tarjeta.
  if (
    reservation.status !== 'in_progress' ||
    reservation.endDate.getTime() < spanishToday(now).getTime()
  ) {
    throw new AppError(409, NOT_IN_PROGRESS_MESSAGE);
  }
  if (reservation.extensions.length > 0) {
    throw new AppError(409, ALREADY_PENDING_MESSAGE);
  }
  const previousEndDate = reservation.endDate;
  if (newEndDate.getTime() <= previousEndDate.getTime()) {
    throw new AppError(400, NOT_LATER_MESSAGE, 'endDate');
  }
  const amount = extensionAmount(
    reservation.item.dailyPrice,
    extraDays(previousEndDate, newEndDate),
  );
  const latestEndDate =
    spanishToday(now).getTime() + MAX_EXTENSION_HORIZON_DAYS * MS_PER_DAY;
  if (
    newEndDate.getTime() > latestEndDate ||
    reservation.totalPrice.plus(amount).greaterThan(MAX_TOTAL_PRICE)
  ) {
    throw new AppError(400, RENTAL_TOO_LONG_MESSAGE, 'endDate');
  }

  // 3. Solape con otras reservas que ocupan, sin bloquear el objeto: el 409 sale antes del bloqueo.
  const firstExtraDay = new Date(previousEndDate.getTime() + MS_PER_DAY);
  const overlapData = {
    itemId: reservation.itemId,
    reservationId,
    from: firstExtraDay,
    to: newEndDate,
  };
  if (await hasExtensionOverlap(overlapData, OCCUPYING_STATUSES)) {
    throw new AppError(409, NOT_AVAILABLE_MESSAGE, 'endDate');
  }

  // 4. Se bloquea el importe con el id de la ampliación (su clave de idempotencia en Stripe).
  const extensionId = randomUUID();
  const reference = await holdAmount(
    reservation.payment?.rentalReference ?? null,
    toCents(amount),
    extensionId,
  );

  // 5. Se guarda con el objeto bloqueado, volviendo a comprobarlo todo.
  let result: InsertExtensionResult;
  try {
    result = await insertExtensionIfAllowed(
      {
        reservationId,
        itemId: reservation.itemId,
        extensionId,
        previousEndDate,
        newEndDate,
        amount,
        paymentReference: reference,
        expiresAt: new Date(now.getTime() + EXTENSION_RESPONSE_WINDOW_MS),
        createdAt: now,
        firstExtraDay,
      },
      OCCUPYING_STATUSES,
    );
  } catch (error) {
    await releaseQuietly(reference);
    throw error;
  }
  if (result.outcome !== 'created') {
    await releaseQuietly(reference);
    throw outcomeError(result.outcome);
  }

  // 6. Aviso al propietario (nunca hace fallar la petición) y la tarjeta actualizada.
  await notify(
    extensionRequested(await findExtensionNotice(reservationId), newEndDate),
  );
  return toMyReservation(
    userId,
    await findMyReservation(reservationId),
    'renter',
    now,
  );
}
