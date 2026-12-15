// Tarea #770: pedir y cancelar un rider para devolver el objeto (US-05.10, #733). Contrato en el
// comentario «Contrato de la API» de #733; decisiones en la ADR 0009. No se cobra nada: la tarifa
// se cobra al entregar (US-10.05, #734), que añade aquí aceptar la vuelta y avanzar sus pasos.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #775 (US-10.05, #734): aceptar la vuelta como rider, avanzar sus pasos con el código del
// propietario, renovar ese código y, al entregarla, finalizar el alquiler y cobrar la tarifa.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DeliveryStatus, Prisma } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import { findJob } from '../repositories/riderJobRepository.js';
import {
  checkReturnCode,
  claimReturnJob,
  createReturn,
  deletePendingReturn,
  findRentalReference,
  findReturnJob,
  markReturnDeliveredAndFinish,
  moveReturn,
  renewReturnCode as saveNewReturnCode,
  saveReturnCharge,
} from '../repositories/riderReturnRepository.js';
import { generateDeliveryCode, MAX_CODE_ATTEMPTS } from './deliveryCode.js';
import {
  CODE_LOCKED_MESSAGE,
  getDeliveryTracking,
  loadTracking,
  NOT_RENTER_MESSAGE,
  RETURN_RIDER_ACCEPTED_MESSAGE,
  returnQuote,
  wrongCodeMessage,
  type DeliveryTracking,
} from './deliveryTrackingService.js';
import { sendReservationEmail } from './emailService.js';
import { notify } from './notificationService.js';
import { authorizeDeposit, toCents } from './paymentGateway.js';
import { publish } from './realtimeService.js';
import { returnTripChanged } from './reservationNotices.js';
import { toMyReturnJob, type MyJob } from './riderJob.js';
import {
  ALREADY_TAKEN_MESSAGE,
  assertApprovedRider,
  JOB_NOT_FOUND_MESSAGE,
} from './riderJobService.js';

export const NOT_RETURNABLE_MESSAGE =
  'Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider.';
export const ALREADY_REQUESTED_MESSAGE =
  'Ya has pedido un rider para devolver el objeto.';
export const NOTHING_TO_CANCEL_MESSAGE =
  'No has pedido ningún rider para devolver el objeto.';
// Tarea #775 (US-10.05).
export const NO_LONGER_NEEDED_MESSAGE =
  'El arrendatario ya no necesita esta devolución.';
export const NOT_RETURN_RIDER_MESSAGE =
  'Solo el rider de esta devolución puede cambiar su estado.';
export const RETURN_NOT_NEXT_STEP_MESSAGE =
  'La devolución no puede pasar a ese estado: los estados van en orden.';
export const ONLY_OWNER_CODE_MESSAGE =
  'Solo el propietario puede generar el código de devolución.';
export const NO_RETURN_MESSAGE = 'No hay ninguna devolución con rider pedida.';
export const RETURN_DONE_MESSAGE =
  'La devolución ya está hecha: el código ya no hace falta.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
// cliente que ha cambiado la vuelta y no la ida. Tarea #775: también al rider de la vuelta.
function publishReturnChange(
  loaded: Loaded,
  status: DeliveryStatus | 'cancelled',
  at: Date,
  returnRiderId: string | null = loaded.reservation.riderReturn?.riderId ??
    null,
): void {
  const { reservation, delivery } = loaded;
  const userIds = new Set([reservation.renterId, reservation.item.ownerId]);
  if (delivery.riderId) userIds.add(delivery.riderId);
  if (returnRiderId) userIds.add(returnRiderId);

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

// POST /api/trabajos/:id/vuelta/aceptar (:id es el de la reserva). Como acceptJob con la ida: un
// UPDATE condicional, y nunca el arrendatario ni el propietario (404, como si no existiera). 409 si
// otro rider se ha adelantado o el arrendatario ya no la necesita (la ha cancelado o ha marcado
// «He devuelto el objeto»).
export async function acceptReturnJob(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<MyJob> {
  await assertApprovedRider(userId);

  const job = UUID_PATTERN.test(reservationId)
    ? await findJob(reservationId)
    : null;
  if (
    !job ||
    job.deliveryMode !== 'rider' ||
    !job.delivery ||
    job.renterId === userId ||
    job.item.ownerId === userId
  ) {
    throw new AppError(404, JOB_NOT_FOUND_MESSAGE);
  }

  const claimed = await claimReturnJob(reservationId, userId, now);
  const current = await findReturnJob(reservationId);
  if (!claimed || !current) {
    // Aceptarla otra vez (un doble clic) no es un error: ya es suya.
    if (current?.riderId === userId) return toMyReturnJob(current);
    if (current?.riderId) throw new AppError(409, ALREADY_TAKEN_MESSAGE);
    throw new AppError(409, NO_LONGER_NEEDED_MESSAGE);
  }

  // Ya es suya: si avisar falla, se registra y la respuesta sigue siendo 200.
  try {
    const loaded = await loadTracking(userId, reservationId);
    publishReturnChange(loaded, 'assigned', now, userId);
    await notify(returnTripChanged(loaded.reservation, 'assigned'));
  } catch (error) {
    console.error('No se ha podido avisar de la vuelta aceptada', error);
  }
  return toMyReturnJob(current);
}

// La vuelta tiene que ser de quien la avanza: ni el arrendatario, ni el propietario, ni el rider de
// la ida si no la ha aceptado él (403). Quien no es de la reserva ya recibe 403 en loadTracking.
async function loadForReturnRider(
  userId: string,
  reservationId: string,
): Promise<Loaded> {
  const loaded = await loadTracking(userId, reservationId);
  if (
    loaded.viewer !== 'rider' ||
    loaded.reservation.riderReturn?.riderId !== userId
  ) {
    throw new AppError(403, NOT_RETURN_RIDER_MESSAGE);
  }
  return loaded;
}

const NEXT_RETURN_STEP: Partial<Record<DeliveryStatus, DeliveryStatus>> = {
  assigned: 'picked_up',
  picked_up: 'on_the_way',
  on_the_way: 'delivered',
};

// El cobro de la tarifa al arrendatario, con la tarjeta guardada del alquiler. De mejor esfuerzo,
// como la fianza: si falla o es de demo (sin pago con tarjeta), se registra en el log y
// `referencia_cobro` queda NULL; la entrega no falla, porque el objeto ya ha vuelto. La clave de
// idempotencia (return_fee_<pago>) evita cobrarla dos veces.
async function chargeReturnFee(
  reservationId: string,
  fee: Prisma.Decimal,
): Promise<void> {
  try {
    const rentalReference = await findRentalReference(reservationId);
    if (!rentalReference) {
      console.error(
        'Devolución con rider sin pago con tarjeta: no se cobra la tarifa',
        reservationId,
      );
      return;
    }
    const { reference } = await authorizeDeposit(
      rentalReference,
      toCents(fee),
      { capture: true, purpose: 'return_fee' },
    );
    await saveReturnCharge(reservationId, reference);
  } catch (error) {
    console.error(
      'No se ha podido cobrar la tarifa de la devolución:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}

// POST /api/entregas/:id/vuelta/estado: el rider de la vuelta la pasa al estado siguiente. Para
// «delivered» escribe el código que le da el propietario; entonces el alquiler finaliza.
export async function advanceReturn(
  userId: string,
  reservationId: string,
  input: { status: 'picked_up' | 'on_the_way' | 'delivered'; code?: string },
  now = new Date(),
): Promise<DeliveryTracking> {
  const { status } = input;
  const loaded = await loadForReturnRider(userId, reservationId);
  const riderReturn = loaded.reservation.riderReturn!;

  if (
    loaded.reservation.status !== 'in_progress' ||
    NEXT_RETURN_STEP[riderReturn.status] !== status
  ) {
    throw new AppError(409, RETURN_NOT_NEXT_STEP_MESSAGE);
  }

  let changed: boolean;
  if (status === 'delivered') {
    // Como la ida tras el bug #740: el código se compara en la BD con el contador al día.
    const checked = await checkReturnCode(
      reservationId,
      userId,
      input.code ?? '',
      MAX_CODE_ATTEMPTS,
    );
    if (!checked) {
      // Bloqueado, o otra petición la ha entregado justo antes.
      const current = await findReturnJob(reservationId);
      if (current?.status === 'on_the_way') {
        throw new AppError(409, CODE_LOCKED_MESSAGE, 'code');
      }
      throw new AppError(409, RETURN_NOT_NEXT_STEP_MESSAGE);
    }
    if (!checked.matches) {
      const attemptsLeft = MAX_CODE_ATTEMPTS - checked.attempts;
      throw new AppError(400, wrongCodeMessage(attemptsLeft), 'code');
    }
    changed = await markReturnDeliveredAndFinish(reservationId, userId, now);
  } else {
    changed = await moveReturn(
      reservationId,
      userId,
      riderReturn.status,
      status,
      now,
    );
  }
  // Si otra petición se ha adelantado, la vuelta ya no está en el estado que hemos leído.
  if (!changed) {
    throw new AppError(409, RETURN_NOT_NEXT_STEP_MESSAGE);
  }

  if (status === 'delivered') {
    await chargeReturnFee(reservationId, riderReturn.fee);
  }
  publishReturnChange(loaded, status, now);
  await notify(returnTripChanged(loaded.reservation, status));
  // El mismo correo que con «He devuelto el objeto»: al propietario, «te han devuelto el objeto».
  if (status === 'delivered') {
    await sendReservationEmail('returned', reservationId);
  }
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/vuelta/codigo: el propietario genera un código nuevo, por ejemplo cuando
// se ha bloqueado tras 5 intentos. El anterior deja de valer y el rider vuelve a tener 5 intentos.
export async function renewReturnCode(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  if (loaded.viewer !== 'owner') {
    throw new AppError(403, ONLY_OWNER_CODE_MESSAGE);
  }
  const { riderReturn } = loaded.reservation;
  if (!riderReturn) {
    throw new AppError(409, NO_RETURN_MESSAGE);
  }
  if (
    riderReturn.status === 'delivered' ||
    !(await saveNewReturnCode(reservationId, generateDeliveryCode()))
  ) {
    throw new AppError(409, RETURN_DONE_MESSAGE);
  }

  // El estado no cambia, pero el rider tiene que saber que puede volver a intentarlo.
  publishReturnChange(loaded, riderReturn.status, now);
  return getDeliveryTracking(userId, reservationId);
}
