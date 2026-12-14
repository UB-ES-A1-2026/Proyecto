// Armario del punto de recogida (US-05.03, #68 · tarea #646). Contrato en el comentario de Kai en #68.
// Vuelta (US-05.08, #592 · tarea #650): los mismos endpoints, con el cambio de Kai en #592.
// El tramo lo da el estado de la reserva: pagada es la ida (deja el propietario y recoge el
// arrendatario con «Ya tengo el objeto») y en curso, la vuelta (deja el arrendatario y recoge el
// propietario, que finaliza el alquiler). Dejarlo no cambia estados (ADR 0006).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Bug #738: en la vuelta, dejarlo sí finaliza el alquiler; el propietario lo saca después.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { LockerLeg } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  assignLocker,
  depositReturnAndFinish,
  findActiveLockerUse,
  markLockerDeposited,
  releaseLockerUse,
  withdrawLockerUse,
  withdrawReturnAndFinish,
  type ActiveLockerUse,
} from '../repositories/lockerRepository.js';
import { hasConfirmedStatePhotos } from '../repositories/statePhotoRepository.js';
import {
  getDeliveryTracking,
  loadTracking,
  NOT_NEXT_STEP_MESSAGE,
  NOT_PAID_MESSAGE,
  type DeliveryTracking,
} from './deliveryTrackingService.js';
import { sendReservationEmail } from './emailService.js';
import { isLockerUseLive, LOCKER_HOLD_MS } from './lockerView.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import {
  lockerCollected,
  lockerDeposited,
  lockerReturned,
} from './reservationNotices.js';

export const NOT_OWNER_MESSAGE =
  'Solo el propietario puede dejar el objeto en el armario.';
export const NOT_RENTER_MESSAGE =
  'Solo el arrendatario puede devolver el objeto en el armario.';
export const NOT_OWNER_WITHDRAW_MESSAGE =
  'Solo el propietario puede recoger el objeto del armario.';
export const NOT_PICKUP_POINT_MESSAGE =
  'El armario solo está en las entregas en un punto de recogida.';
export const NO_PHOTOS_MESSAGE =
  'Primero sube las fotos del estado del objeto.';
export const ALREADY_DEPOSITED_MESSAGE = 'El objeto ya está en el armario.';
export const CANNOT_CHANGE_MESSAGE =
  'El objeto ya está en el armario: ya no se puede cambiar.';
export const NO_LOCKER_MESSAGE =
  'Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra.';

export function noFreeLockerMessage(pickupPointName: string): string {
  return `No quedan taquillas libres en ${pickupPointName}. Inténtalo más tarde.`;
}

type Loaded = Awaited<ReturnType<typeof loadTracking>>;
type Leg = { leg: LockerLeg; loaded: Loaded };

// Lo común a pedir, dejar y soltar: la reserva existe y es del que llama (si no, 404 o 403); su
// estado dice el tramo, y quien llama tiene que ser quien deja el objeto en ese tramo; la entrega
// es en un punto de recogida.
async function loadForDepositor(
  userId: string,
  reservationId: string,
): Promise<Leg> {
  const loaded = await loadTracking(userId, reservationId);
  const { status } = loaded.reservation;
  let leg: LockerLeg;
  if (status === 'paid') {
    if (loaded.viewer !== 'owner') throw new AppError(403, NOT_OWNER_MESSAGE);
    leg = 'outbound';
  } else if (status === 'in_progress') {
    if (loaded.viewer !== 'renter') {
      throw new AppError(403, NOT_RENTER_MESSAGE);
    }
    leg = 'inbound';
  } else if (
    status === 'finished' &&
    loaded.viewer === 'renter' &&
    (await findActiveLockerUse(loaded.delivery.id, 'inbound'))?.depositedAt
  ) {
    // Bug #738: ya lo ha dejado y el alquiler ha acabado, pero el objeto sigue en la taquilla: se
    // contesta como en la vuelta («ya está en el armario»).
    leg = 'inbound';
  } else if (status === 'pending' || status === 'accepted') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  } else {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }
  if (loaded.mode !== 'pickup_point') {
    throw new AppError(409, NOT_PICKUP_POINT_MESSAGE);
  }
  return { leg, loaded };
}

// La taquilla guardada de la entrega en ese tramo, si sigue contando (vacía y sin caducar, o con el
// objeto).
async function findLiveUse(
  deliveryId: string,
  leg: LockerLeg,
  now: Date,
): Promise<ActiveLockerUse | null> {
  const use = await findActiveLockerUse(deliveryId, leg);
  return use && isLockerUseLive(use, now) ? use : null;
}

// Avisa en tiempo real a las dos personas para que su pantalla vuelva a pedir la entrega, como
// los cambios del seguimiento.
function publishChange(loaded: Loaded, status: string, at: Date): void {
  const { reservation } = loaded;
  publish([reservation.renterId, reservation.item.ownerId], 'entrega.estado', {
    reservationId: reservation.id,
    status,
    at: at.toISOString(),
  });
}

// POST /api/entregas/:id/taquilla: guarda la taquilla libre de número más bajo del punto. Si ya
// tiene una en ese tramo, devuelve la misma.
export async function requestLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const { leg, loaded } = await loadForDepositor(userId, reservationId);
  const { delivery } = loaded;
  // Ida: la entrega aún no se ha hecho. Vuelta: el arrendatario tiene el objeto y no lo ha devuelto.
  const stepOk =
    leg === 'outbound'
      ? delivery.status === 'pending'
      : delivery.status === 'delivered' && delivery.returnedAt === null;
  if (!stepOk || !delivery.pickupPointId) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }
  // Las fotos son de la ida; la vuelta no las pide, como «He devuelto el objeto» (#592).
  if (
    leg === 'outbound' &&
    !(await hasConfirmedStatePhotos(reservationId, 'delivery'))
  ) {
    throw new AppError(409, NO_PHOTOS_MESSAGE);
  }
  if ((await findLiveUse(delivery.id, leg, now))?.depositedAt) {
    throw new AppError(409, ALREADY_DEPOSITED_MESSAGE);
  }

  const result = await assignLocker(
    delivery.id,
    delivery.pickupPointId,
    leg,
    now,
    new Date(now.getTime() + LOCKER_HOLD_MS),
  );
  if (result.kind === 'full') {
    throw new AppError(
      409,
      noFreeLockerMessage(delivery.pickupPoint?.name ?? 'el punto'),
    );
  }
  // Otra petición puede haberlo dejado justo entre la comprobación y la asignación.
  if (result.use.depositedAt) {
    throw new AppError(409, ALREADY_DEPOSITED_MESSAGE);
  }
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/taquilla/depositada: «Ya lo he dejado». En la ida avisa al arrendatario;
// en la vuelta, al propietario, con el correo de «ha devuelto tu objeto».
export async function confirmDeposited(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const { leg, loaded } = await loadForDepositor(userId, reservationId);
  const { reservation, delivery } = loaded;

  const use = await findLiveUse(delivery.id, leg, now);
  if (use?.depositedAt) throw new AppError(409, ALREADY_DEPOSITED_MESSAGE);
  if (!use) throw new AppError(409, NO_LOCKER_MESSAGE);
  // En la vuelta, dejarlo finaliza el alquiler (bug #738).
  const deposited =
    leg === 'inbound'
      ? await depositReturnAndFinish(use.id, reservation.id, now)
      : await markLockerDeposited(use.id, now);
  if (!deposited) {
    // Otra petición se ha adelantado o acaba de caducar: se explica según cómo ha quedado.
    const current = await findLiveUse(delivery.id, leg, now);
    throw new AppError(
      409,
      current?.depositedAt ? ALREADY_DEPOSITED_MESSAGE : NO_LOCKER_MESSAGE,
    );
  }

  // «in_locker», como en el contrato de #68: el objeto ya está en la taquilla de la ida y la entrega
  // sigue en su estado. En la vuelta, «finished»: el alquiler acaba al dejarlo (bug #738). El front
  // solo mira reservationId para recargar.
  publishChange(loaded, leg === 'inbound' ? 'finished' : 'in_locker', now);
  const pointName = use.locker.pickupPoint.name;
  if (leg === 'outbound') {
    await notify(lockerDeposited(reservation, pointName));
  } else {
    await notify(lockerReturned(reservation, pointName));
    await sendReservationEmail('returned', reservationId);
  }
  return getDeliveryTracking(userId, reservationId);
}

// DELETE /api/entregas/:id/taquilla: «Ya no lo dejaré en el armario», antes de dejar nada.
export async function releaseLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const { leg, loaded } = await loadForDepositor(userId, reservationId);
  const { delivery } = loaded;

  const use = await findLiveUse(delivery.id, leg, now);
  if (use?.depositedAt) throw new AppError(409, CANNOT_CHANGE_MESSAGE);
  if (!use) throw new AppError(409, NO_LOCKER_MESSAGE);
  if (!(await releaseLockerUse(use.id, now))) {
    const current = await findLiveUse(delivery.id, leg, now);
    throw new AppError(
      409,
      current?.depositedAt ? CANNOT_CHANGE_MESSAGE : NO_LOCKER_MESSAGE,
    );
  }
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/taquilla/recogida: el propietario saca el objeto. Con la reserva cancelada,
// el que dejó él en la ida. Con el alquiler en curso, el que devolvió el arrendatario: el alquiler
// pasa a «Finalizada», como con «He devuelto el objeto», y las 48 h y la fianza empiezan ahora.
export async function withdrawFromLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  const { reservation, delivery } = loaded;
  if (loaded.viewer !== 'owner') {
    throw new AppError(403, NOT_OWNER_WITHDRAW_MESSAGE);
  }
  if (loaded.mode !== 'pickup_point') {
    throw new AppError(409, NOT_PICKUP_POINT_MESSAGE);
  }

  if (reservation.status === 'cancelled') {
    const use = await findActiveLockerUse(delivery.id, 'outbound');
    if (!use?.depositedAt || !(await withdrawLockerUse(use.id, now))) {
      throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
    }
    publishChange(loaded, 'cancelled', now);
    return getDeliveryTracking(userId, reservationId);
  }

  // Bug #738: el alquiler ya acabó al dejarlo; sacarlo solo deja la taquilla libre.
  if (reservation.status === 'finished') {
    const use = await findActiveLockerUse(delivery.id, 'inbound');
    if (!use?.depositedAt || !(await withdrawLockerUse(use.id, now))) {
      throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
    }
    publishChange(loaded, 'finished', now);
    await notify(lockerCollected(reservation));
    return getDeliveryTracking(userId, reservationId);
  }

  // Objetos que se dejaron antes del bug #738, con el alquiler aún en curso.
  if (reservation.status === 'in_progress') {
    const use = await findActiveLockerUse(delivery.id, 'inbound');
    if (
      !use?.depositedAt ||
      !(await withdrawReturnAndFinish(use.id, reservationId, now))
    ) {
      throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
    }
    publishChange(loaded, 'finished', now);
    await notify(lockerCollected(reservation));
    return getDeliveryTracking(userId, reservationId);
  }

  throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
}
