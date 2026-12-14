// Aceptar o rechazar una ampliación del alquiler (US-04.10, #590; tarea S3-T105 #781). El
// propietario responde a la ampliación pendiente que pidió el arrendatario (US-04.06, #65): al
// aceptar se cobra lo bloqueado y cambia la fecha de fin; al rechazar se libera. Contrato en el
// comentario «Contrato de la API» de #590.
// Tarea #781: aceptar y rechazar la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #781: rechazar y caducar con releaseOrRefund (cobro bien y commit fallido). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { AppError } from '../errors/appError.js';
import {
  acceptExtensionIfAvailable,
  findExtensionNotice,
  findReservationForExtensionDecision,
  rejectExtensionIfPending,
} from '../repositories/rentalExtensionRepository.js';
import {
  getReceivedReservation,
  type ReceivedReservation,
} from './myReservationsService.js';
import { notify } from './notificationService.js';
import { capture, releaseOrRefund } from './paymentGateway.js';
import { isExtensionOverdue } from './rentalExtension.js';
import { NOT_FOUND_MESSAGE } from './rentalExtensionService.js';
import { RELEASE_FAILED_MESSAGE } from './reservationDecisionService.js';
import { releaseHoldsBestEffort } from './reservationExpiry.js';
import {
  extensionAccepted,
  extensionRejected,
  requestRejected,
} from './reservationNotices.js';
import {
  NOT_AVAILABLE_MESSAGE,
  OCCUPYING_STATUSES,
} from './reservationService.js';

export const NOT_OWNER_MESSAGE =
  'Solo el propietario del objeto puede responder a esta ampliación.';
export const NO_PENDING_MESSAGE =
  'No hay ninguna ampliación pendiente en este alquiler.';
export const EXTENSION_EXPIRED_MESSAGE =
  'Esta ampliación ha caducado y ya no se puede aceptar.';
export const EXTENSION_CAPTURE_FAILED_MESSAGE =
  'No se ha podido cobrar la ampliación. Inténtalo de nuevo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Solo el mensaje: nunca la referencia del pago ni cabeceras.
function logGatewayError(action: string, error: unknown): void {
  console.error(
    `La pasarela no ha podido ${action} la ampliación:`,
    error instanceof Error ? error.message : 'error desconocido',
  );
}

// La reserva, si existe y el objeto es de quien responde. Nada más: si hay o no una pendiente se
// decide dentro de la transacción.
async function findOwnReservation(userId: string, reservationId: string) {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForExtensionDecision(reservationId)
    : null;
  if (!reservation) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  if (reservation.item.ownerId !== userId) {
    throw new AppError(403, NOT_OWNER_MESSAGE);
  }
  return reservation;
}

// La reserva con la forma de «Recibidas» (la tarjeta se sustituye por esta respuesta).
async function receivedReservation(
  ownerId: string,
  reservationId: string,
  now: Date,
): Promise<ReceivedReservation> {
  const reservation = await getReceivedReservation(ownerId, reservationId, now);
  if (!reservation) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  return reservation;
}

// POST /api/reservas/:id/ampliacion/aceptar.
export async function acceptExtension(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<ReceivedReservation> {
  const reservation = await findOwnReservation(userId, reservationId);

  const result = await acceptExtensionIfAvailable(
    reservation,
    OCCUPYING_STATUSES,
    (extension, current) => isExtensionOverdue(extension, current, now),
    now,
    async (reference) => {
      try {
        await capture(reference);
      } catch (error) {
        logGatewayError('cobrar', error);
        throw new AppError(502, EXTENSION_CAPTURE_FAILED_MESSAGE);
      }
    },
  );

  switch (result.outcome) {
    case 'not_pending':
      throw new AppError(409, NO_PENDING_MESSAGE);
    case 'overlapping':
      throw new AppError(409, NOT_AVAILABLE_MESSAGE, 'endDate');
    case 'expired':
      // La caducidad ya está confirmada: se suelta el bloqueo (de mejor esfuerzo) y no hay aviso. Si
      // un intento anterior lo cobró sin llegar a confirmarse, se reembolsa (tarea #781).
      await releaseHoldsBestEffort(result.releaseReferences, releaseOrRefund);
      throw new AppError(409, EXTENSION_EXPIRED_MESSAGE);
    case 'accepted':
      break;
  }

  // Ya confirmado: se sueltan los bloqueos de las solicitudes cerradas y se avisa.
  await releaseHoldsBestEffort(result.releaseReferences);
  const notice = await findExtensionNotice(reservationId);
  await notify([
    ...extensionAccepted(notice, result.newEndDate),
    ...requestRejected(result.rejected, notice.item.title),
  ]);

  return receivedReservation(userId, reservationId, now);
}

// POST /api/reservas/:id/ampliacion/rechazar.
export async function rejectExtension(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<ReceivedReservation> {
  await findOwnReservation(userId, reservationId);

  const rejected = await rejectExtensionIfPending(
    reservationId,
    now,
    async (reference) => {
      try {
        // Tarea #781: si se cobró al aceptar y falló el commit, se reembolsa en vez de soltar.
        await releaseOrRefund(reference);
      } catch (error) {
        logGatewayError('liberar', error);
        throw new AppError(502, RELEASE_FAILED_MESSAGE);
      }
    },
  );
  if (!rejected) {
    throw new AppError(409, NO_PENDING_MESSAGE);
  }

  await notify(extensionRejected(await findExtensionNotice(reservationId)));
  return receivedReservation(userId, reservationId, now);
}
