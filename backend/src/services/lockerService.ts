// Armario del punto de recogida (US-05.03, #68 · tarea #646). Contrato en el comentario de Kai en #68.
// Dejar el objeto no cambia estados: la entrega sigue pendiente y la reserva pagada (ADR 0006). El
// arrendatario lo recoge con «Ya tengo el objeto», que libera la taquilla.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { AppError } from '../errors/appError.js';
import {
  assignLocker,
  findActiveLockerUse,
  markLockerDeposited,
  releaseLockerUse,
  withdrawLockerUse,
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
import { isLockerUseLive, LOCKER_HOLD_MS } from './lockerView.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import { lockerDeposited } from './reservationNotices.js';

export const NOT_OWNER_MESSAGE =
  'Solo el propietario puede dejar el objeto en el armario.';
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

// Lo común a los cuatro endpoints: la reserva existe, es del que llama (si no, 404 o 403) y es
// suya como propietario, con entrega en un punto de recogida.
async function loadForOwner(
  userId: string,
  reservationId: string,
): Promise<Loaded> {
  const loaded = await loadTracking(userId, reservationId);
  if (loaded.viewer !== 'owner') {
    throw new AppError(403, NOT_OWNER_MESSAGE);
  }
  if (loaded.mode !== 'pickup_point') {
    throw new AppError(409, NOT_PICKUP_POINT_MESSAGE);
  }
  return loaded;
}

// La taquilla guardada de la entrega, si sigue contando (vacía y sin caducar, o con el objeto).
async function findLiveUse(
  deliveryId: string,
  now: Date,
): Promise<ActiveLockerUse | null> {
  const use = await findActiveLockerUse(deliveryId);
  return use && isLockerUseLive(use, now) ? use : null;
}

// Avisa en tiempo real a las dos personas para que su pantalla vuelva a pedir la entrega, como
// los cambios del seguimiento. El estado de la entrega no cambia.
function publishChange(loaded: Loaded, at: Date): void {
  const { reservation, delivery } = loaded;
  publish([reservation.renterId, reservation.item.ownerId], 'entrega.estado', {
    reservationId: reservation.id,
    status: delivery.status,
    at: at.toISOString(),
  });
}

// POST /api/entregas/:id/taquilla: guarda la taquilla libre de número más bajo del punto. Si ya
// tiene una, devuelve la misma.
export async function requestLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForOwner(userId, reservationId);
  const { reservation, delivery } = loaded;
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  if (delivery.status !== 'pending' || !delivery.pickupPointId) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }
  if (!(await hasConfirmedStatePhotos(reservationId, 'delivery'))) {
    throw new AppError(409, NO_PHOTOS_MESSAGE);
  }
  if ((await findLiveUse(delivery.id, now))?.depositedAt) {
    throw new AppError(409, ALREADY_DEPOSITED_MESSAGE);
  }

  const result = await assignLocker(
    delivery.id,
    delivery.pickupPointId,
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

// POST /api/entregas/:id/taquilla/depositada: «Ya lo he dejado». Avisa al arrendatario.
export async function confirmDeposited(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForOwner(userId, reservationId);
  const { reservation, delivery } = loaded;
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }

  const use = await findLiveUse(delivery.id, now);
  if (use?.depositedAt) throw new AppError(409, ALREADY_DEPOSITED_MESSAGE);
  if (!use) throw new AppError(409, NO_LOCKER_MESSAGE);
  if (!(await markLockerDeposited(use.id, now))) {
    // Otra petición se ha adelantado o acaba de caducar: se explica según cómo ha quedado.
    const current = await findLiveUse(delivery.id, now);
    throw new AppError(
      409,
      current?.depositedAt ? ALREADY_DEPOSITED_MESSAGE : NO_LOCKER_MESSAGE,
    );
  }

  publishChange(loaded, now);
  await notify(lockerDeposited(reservation, use.locker.pickupPoint.name));
  return getDeliveryTracking(userId, reservationId);
}

// DELETE /api/entregas/:id/taquilla: «Ya no lo dejaré en el armario», antes de dejar nada.
export async function releaseLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForOwner(userId, reservationId);
  const { delivery } = loaded;

  const use = await findLiveUse(delivery.id, now);
  if (use?.depositedAt) throw new AppError(409, CANNOT_CHANGE_MESSAGE);
  if (!use) throw new AppError(409, NO_LOCKER_MESSAGE);
  if (!(await releaseLockerUse(use.id, now))) {
    const current = await findLiveUse(delivery.id, now);
    throw new AppError(
      409,
      current?.depositedAt ? CANNOT_CHANGE_MESSAGE : NO_LOCKER_MESSAGE,
    );
  }
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/taquilla/recogida: el propietario saca el objeto de una reserva cancelada
// con el objeto dentro.
export async function withdrawFromLocker(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadForOwner(userId, reservationId);
  const { reservation, delivery } = loaded;
  if (reservation.status !== 'cancelled') {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }

  const use = await findActiveLockerUse(delivery.id);
  if (!use?.depositedAt || !(await withdrawLockerUse(use.id, now))) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }

  publishChange(loaded, now);
  return getDeliveryTracking(userId, reservationId);
}
