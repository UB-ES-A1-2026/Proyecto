// «Ha vuelto en buen estado» (US-09.05, #460, tarea #477): el propietario libera la fianza sin esperar
// a las 48 h. Contrato en el issue y en docs/modelo-datos.md. Es la alternativa a abrir una
// incidencia (US-09.01): las dos bloquean la misma fila de `pago`, así que no se pueden cruzar.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 02/12/2026 (aviso: 08/12/2026)
import type { DepositStatus } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import { findGoodConditionNotice } from '../repositories/goodConditionRepository.js';
import { findReservationForIncident } from '../repositories/incidentRepository.js';
import { releaseFinishedDeposit } from './depositService.js';
import { canOpenIncident } from './incidentService.js';
import { notify } from './notificationService.js';
import { depositReleased } from './reservationNotices.js';

export const NOT_FOUND_MESSAGE = 'No hemos encontrado este alquiler.';
export const NOT_OWNER_MESSAGE =
  'Solo el propietario puede decir que el objeto ha vuelto en buen estado.';
export const NOT_POSSIBLE_MESSAGE =
  'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.';
export const RELEASE_FAILED_MESSAGE =
  'No se ha podido liberar la fianza. Inténtalo de nuevo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Una fianza que todavía se puede soltar o devolver. Sin fianza (null), ejecutada por daños o ya
// liberada, no hay nada que hacer.
const RELEASABLE: readonly (DepositStatus | null)[] = [
  'pending',
  'held',
  'collected',
];

// Si se puede pulsar «Ha vuelto en buen estado»: como abrir una incidencia, pero solo cuando el
// objeto ya se ha devuelto y hay una fianza que liberar.
export function canMarkGoodCondition(
  reservation: Parameters<typeof canOpenIncident>[0],
  now: Date,
): boolean {
  return (
    reservation.status === 'finished' &&
    RELEASABLE.includes(reservation.payment?.depositStatus ?? null) &&
    canOpenIncident(reservation, now)
  );
}

// POST /api/reservas/:id/buen-estado. Libera la fianza en este momento.
export async function markGoodCondition(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<void> {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForIncident(reservationId)
    : null;
  if (!reservation) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  if (reservation.item.ownerId !== userId) {
    throw new AppError(403, NOT_OWNER_MESSAGE);
  }
  if (!canMarkGoodCondition(reservation, now)) {
    throw new AppError(409, NOT_POSSIBLE_MESSAGE);
  }

  let released: boolean;
  try {
    released = await releaseFinishedDeposit(reservationId);
  } catch (error) {
    // La transacción se ha deshecho: la fianza sigue como estaba y se puede reintentar.
    console.error(
      'La pasarela no ha podido liberar la fianza:',
      error instanceof Error ? error.message : 'error desconocido',
    );
    throw new AppError(502, RELEASE_FAILED_MESSAGE);
  }
  // Otra petición se ha adelantado: ya está liberada o se acaba de abrir una incidencia.
  if (!released) {
    throw new AppError(409, NOT_POSSIBLE_MESSAGE);
  }

  // Aviso al arrendatario (US-06.03), después de liberar: si no se guarda, la fianza sigue liberada.
  await notifyRenter(reservationId);
}

// Se lee la fianza ya liberada: «devuelta» si estaba cobrada y se ha reembolsado, «liberada» si no.
async function notifyRenter(reservationId: string): Promise<void> {
  try {
    const notice = await findGoodConditionNotice(reservationId);
    if (notice) {
      const refunded = notice.payment?.depositStatus === 'returned';
      await notify(depositReleased(notice, refunded));
    }
  } catch (error) {
    console.error(
      'No se ha podido avisar al arrendatario de que la fianza está liberada:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}
