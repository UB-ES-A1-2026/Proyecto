// Seguimiento de la entrega (US-05.02, #288). Contrato en el issue.
// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 18/11/2026
import { notify } from './notificationService.js';
import { deliveryChanged } from './reservationNotices.js';
import type {
  DeliveryMode,
  DeliveryStatus,
  ReservationStatus,
} from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  checkDeliveryCode,
  findReservationForTracking,
  markDelivered,
  markReturned,
  moveDelivery,
  renewDeliveryCode,
} from '../repositories/deliveryTrackingRepository.js';
import { findActiveLockerUse } from '../repositories/lockerRepository.js';
import { hasConfirmedStatePhotos } from '../repositories/statePhotoRepository.js';
import { generateDeliveryCode, MAX_CODE_ATTEMPTS } from './deliveryCode.js';
import { quoteRiderFee } from './deliveryFee.js';
import { secureDepositBeforeHandover } from './depositService.js';
import { sendReservationEmail } from './emailService.js';
import { toLockerView, type LockerView } from './lockerView.js';
import { publish } from './realtimeService.js';
import { formatDateRange } from './reservationEmails.js';
import { todayInSpain } from './reservationService.js';

export const NOT_FOUND_MESSAGE = 'No hemos encontrado esta entrega.';
export const NOT_PARTICIPANT_MESSAGE =
  'Solo las personas de esta reserva y su rider pueden ver la entrega.';
export const NOT_RIDER_MESSAGE =
  'Solo el rider de esta entrega puede cambiar su estado.';
export const NOT_PAID_MESSAGE =
  'La entrega empieza cuando la reserva está pagada.';
export const NOT_NEXT_STEP_MESSAGE =
  'La entrega no puede pasar a ese estado: los estados van en orden.';
export const CODE_LOCKED_MESSAGE = `El código se ha bloqueado tras ${MAX_CODE_ATTEMPTS} intentos fallidos.`;
export const NOT_RENTER_MESSAGE =
  'Solo el arrendatario puede marcar este paso.';
export const RIDER_DELIVERY_MESSAGE =
  'Con rider, la entrega la marca el rider con tu código.';
// US-05.08 (#650): en punto de recogida se devuelve en el armario, que finaliza al recogerlo.
export const RETURN_IN_LOCKER_MESSAGE =
  'En un punto de recogida, el objeto se devuelve en el armario.';
export const NOT_IN_PROGRESS_MESSAGE =
  'Solo puedes marcar «He devuelto el objeto» con el alquiler en curso.';
export const NO_CODE_MESSAGE = 'Solo hay código de entrega con rider.';
export const ALREADY_DELIVERED_MESSAGE =
  'La entrega ya está hecha: el código ya no hace falta.';
// US-09.02 (#454): el objeto no sale de manos del propietario sin las fotos de su estado.
export const NO_STATE_PHOTOS_MESSAGE =
  'El propietario todavía no ha subido las fotos del estado.';
// Tarea #770 (US-05.10, #733): «He devuelto el objeto» con un rider de vuelta ya aceptado. También
// al cancelar la petición (riderReturnService).
export const RETURN_RIDER_ACCEPTED_MESSAGE =
  'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.';

// US-05.07 (#591): con el objeto dentro del armario, se saca con el código, no con «Ya tengo el objeto».
export const IN_LOCKER_MESSAGE =
  'El objeto está en el armario: ábrelo con tu código.';

// Bug #737: el objeto no se entrega antes del inicio, y la fianza se retiene antes de entregarlo.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function notStartedMessage(startDate: Date): string {
  return `El alquiler empieza ${formatDateRange(startDate, startDate)}: hasta ese día no se puede entregar el objeto.`;
}
export const DEPOSIT_NOT_HELD_MESSAGE =
  'No se ha podido retener la fianza, así que el objeto todavía no se puede entregar. Inténtalo de nuevo en unos minutos.';

// Antes de que el objeto salga de manos del propietario («Ya tengo el objeto» en el domicilio o en
// el armario, «Recogida» con rider): ya es la fecha de inicio (en España) y la fianza está retenida
// o cobrada. Si sigue pendiente, se intenta retener ahora; si no se puede, 402.
async function assertHandoverAllowed(
  reservation: { id: string; startDate: Date },
  now: Date,
): Promise<void> {
  if (todayInSpain(now) < toIsoDate(reservation.startDate)) {
    throw new AppError(409, notStartedMessage(reservation.startDate));
  }
  if (!(await secureDepositBeforeHandover(reservation.id))) {
    throw new AppError(402, DEPOSIT_NOT_HELD_MESSAGE);
  }
}

async function assertStatePhotosConfirmed(
  reservationId: string,
): Promise<void> {
  if (!(await hasConfirmedStatePhotos(reservationId, 'delivery'))) {
    throw new AppError(409, NO_STATE_PHOTOS_MESSAGE);
  }
}

// «El código no es correcto. Te quedan 3 intentos.»
export function wrongCodeMessage(attemptsLeft: number): string {
  if (attemptsLeft === 0) return CODE_LOCKED_MESSAGE;
  const attempts = attemptsLeft === 1 ? 'intento' : 'intentos';
  return `El código no es correcto. Te queda${attemptsLeft === 1 ? '' : 'n'} ${attemptsLeft} ${attempts}.`;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Los pasos de cada modo, en orden (#67). Con rider, «pending» es antes de que un rider acepte
// el trabajo (US-10.01) y no sale en el seguimiento.
const RIDER_STEPS: readonly DeliveryStatus[] = [
  'assigned',
  'picked_up',
  'on_the_way',
  'delivered',
];
const DIRECT_STEPS: readonly DeliveryStatus[] = ['pending', 'delivered'];
// Tarea #770: la vuelta con rider sí enseña «pending» («Buscando rider»), con la hora de la petición.
const RETURN_STEPS: readonly DeliveryStatus[] = ['pending', ...RIDER_STEPS];

// Bug #735: el seguimiento solo existe con la reserva pagada o después, y cancelada (para sacar el
// objeto del armario). Son los estados que conoce el frontend (TrackingReservationStatus).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
const TRACKABLE_STATUSES: readonly ReservationStatus[] = [
  'paid',
  'in_progress',
  'finished',
  'cancelled',
];
// La dirección de recogida, solo con la reserva pagada, como en «Mis solicitudes» (US-05.01).
const ADDRESS_VISIBLE_STATUSES: readonly ReservationStatus[] = [
  'paid',
  'in_progress',
  'finished',
];

export type Viewer = 'renter' | 'owner' | 'rider';

// Tarea #770 (US-05.10, #733): lo que necesita el bloque «Devolver con un rider».
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export type ReturnRequest = { fee: string; pickupAddress: string };

// La devolución con rider ya pedida. `mine`: quien mira es su rider (US-10.05). `code`: solo al
// propietario, hasta que se entrega.
export type ReturnTrip = {
  status: DeliveryStatus;
  steps: { status: DeliveryStatus; at: Date | null }[];
  fee: string;
  requestedAt: Date;
  rider: { id: string; username: string } | null;
  mine: boolean;
  code: string | null;
};

export type DeliveryTracking = {
  reservationId: string;
  // Quién lo mira, para que el frontend sepa qué botones enseñar.
  role: Viewer;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  reservationStatus: ReservationStatus;
  mode: DeliveryMode;
  // Con rider: «HH:MM-HH:MM» o «asap» (lo antes posible), como en US-05.01. Sin rider: null.
  slot: string | null;
  renter: { id: string; username: string };
  owner: { id: string; username: string };
  // Sin rider, dónde recoger el objeto. Solo al arrendatario.
  pickupAddress: string | null;
  status: DeliveryStatus;
  steps: { status: DeliveryStatus; at: Date | null }[];
  returnedAt: Date | null;
  rider: { id: string; username: string } | null;
  deliveryCode: string | null;
  // Si el propietario ya ha confirmado las fotos de la entrega (US-09.02, #454). Lo ven las tres
  // personas: sin ellas, ni «Ya tengo el objeto» ni la recogida del rider funcionan.
  deliveryPhotosConfirmed: boolean;
  // La taquilla del armario del punto de recogida (US-05.03, #646). El propietario la ve desde que
  // la guarda hasta que se saca el objeto; el arrendatario, solo con el objeto dentro y la reserva
  // sin cancelar; el rider, nunca. null en el resto de casos.
  locker: LockerView | null;
  // Tarea #770: solo al arrendatario, con el alquiler en curso, entrega por rider y sin vuelta
  // pedida. Nunca viene a la vez que returnTrip.
  returnRequest: ReturnRequest | null;
  returnTrip: ReturnTrip | null;
};

type TrackedReservation = NonNullable<
  Awaited<ReturnType<typeof findReservationForTracking>>
>;
type TrackedDelivery = NonNullable<TrackedReservation['delivery']>;
type TrackedReturn = NonNullable<TrackedReservation['riderReturn']>;

// Hora en que la entrega llegó a cada estado. «pending» no tiene: es el estado inicial.
function stepTime(delivery: TrackedDelivery, status: DeliveryStatus) {
  return {
    pending: null,
    assigned: delivery.assignedAt,
    picked_up: delivery.pickedUpAt,
    on_the_way: delivery.onTheWayAt,
    delivered: delivery.deliveredAt,
  }[status];
}

// La reserva con su entrega y quién la mira. 404 si no existe o no tiene entrega (las
// anteriores a US-05.01), y 403 si no es de la reserva ni su rider.
export async function loadTracking(userId: string, reservationId: string) {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForTracking(reservationId)
    : null;
  const { delivery } = reservation ?? {};
  if (!reservation || !delivery || !reservation.deliveryMode) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }

  let viewer: Viewer;
  if (userId === reservation.renterId) viewer = 'renter';
  else if (userId === reservation.item.ownerId) viewer = 'owner';
  else if (delivery.riderId !== null && userId === delivery.riderId)
    viewer = 'rider';
  // Tarea #775 (US-10.05): el rider de la vuelta también la sigue, aunque no hiciera la ida. Solo
  // puede avanzar lo suyo: advanceDelivery mira el rider de la ida y advanceReturn el de la vuelta.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  else if (
    reservation.riderReturn?.riderId != null &&
    userId === reservation.riderReturn.riderId
  )
    viewer = 'rider';
  else throw new AppError(403, NOT_PARTICIPANT_MESSAGE);

  return {
    reservation,
    delivery,
    mode: reservation.deliveryMode,
    viewer,
    userId,
  };
}

type Loaded = Awaited<ReturnType<typeof loadTracking>>;

// Tarea #770 (US-05.10): dónde recoge el rider la vuelta y cuánto cuesta. Es donde dejó la ida y la
// tarifa de la ida (con quoteRiderFee si no se guardó). null si no se puede pedir: sin rider en la
// ida, con el alquiler que no está en curso o sin la dirección de la ida.
export function returnQuote(loaded: Loaded): {
  pickupAddress: string;
  pickupNeighborhood: string;
  fee: string;
} | null {
  const { reservation, delivery, mode } = loaded;
  const { deliveryAddress, deliveryNeighborhood } = delivery;
  if (
    mode !== 'rider' ||
    reservation.status !== 'in_progress' ||
    !deliveryAddress ||
    !deliveryNeighborhood
  ) {
    return null;
  }
  return {
    pickupAddress: deliveryAddress,
    pickupNeighborhood: deliveryNeighborhood,
    fee:
      delivery.fee?.toFixed(2) ??
      quoteRiderFee(reservation.item.neighborhood, deliveryNeighborhood).fee,
  };
}

function returnStepTime(riderReturn: TrackedReturn, status: DeliveryStatus) {
  return {
    pending: riderReturn.requestedAt,
    assigned: riderReturn.assignedAt,
    picked_up: riderReturn.pickedUpAt,
    on_the_way: riderReturn.onTheWayAt,
    delivered: riderReturn.deliveredAt,
  }[status];
}

function toReturnTrip(
  riderReturn: TrackedReturn,
  viewer: Viewer,
  userId: string,
): ReturnTrip {
  return {
    status: riderReturn.status,
    steps: RETURN_STEPS.map((status) => ({
      status,
      at: returnStepTime(riderReturn, status),
    })),
    fee: riderReturn.fee.toFixed(2),
    requestedAt: riderReturn.requestedAt,
    rider: riderReturn.rider,
    mine: riderReturn.riderId !== null && riderReturn.riderId === userId,
    // El rider se lo pide al propietario al entregarle el objeto (US-10.05).
    code:
      viewer === 'owner' && riderReturn.status !== 'delivered'
        ? riderReturn.code
        : null,
  };
}

// «AAAA-MM-DD»: las fechas de la reserva son DATE.
function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toTracking(
  loaded: Loaded,
  deliveryPhotosConfirmed: boolean,
  locker: LockerView | null,
): DeliveryTracking {
  const { reservation, delivery, mode, viewer, userId } = loaded;
  const steps = mode === 'rider' ? RIDER_STEPS : DIRECT_STEPS;
  const isRenter = viewer === 'renter';
  // El código solo lo ve el arrendatario, con rider y mientras no se haya usado.
  const showsCode =
    isRenter && mode === 'rider' && delivery.status !== 'delivered';
  // La dirección del propietario o del punto solo la ve el arrendatario (como en US-05.01) y solo
  // con la reserva pagada: cancelada ya no hay nada que recoger (#735).
  const showsAddress =
    isRenter && ADDRESS_VISIBLE_STATUSES.includes(reservation.status);
  let pickupAddress: string | null = null;
  if (showsAddress && mode === 'home') {
    pickupAddress = reservation.item.address;
  } else if (showsAddress && mode === 'pickup_point' && delivery.pickupPoint) {
    pickupAddress = `${delivery.pickupPoint.name}, ${delivery.pickupPoint.address}`;
  }

  return {
    reservationId: reservation.id,
    role: viewer,
    item: { id: reservation.item.id, title: reservation.item.title },
    startDate: toIsoDate(reservation.startDate),
    endDate: toIsoDate(reservation.endDate),
    reservationStatus: reservation.status,
    mode,
    slot: mode === 'rider' ? (delivery.slot ?? 'asap') : null,
    renter: reservation.renter,
    owner: reservation.item.owner,
    pickupAddress,
    status: delivery.status,
    steps: steps.map((status) => ({ status, at: stepTime(delivery, status) })),
    returnedAt: delivery.returnedAt,
    rider: delivery.rider,
    deliveryCode: showsCode ? delivery.deliveryCode : null,
    deliveryPhotosConfirmed,
    locker,
    returnRequest:
      isRenter && !reservation.riderReturn ? returnRequestOf(loaded) : null,
    returnTrip: reservation.riderReturn
      ? toReturnTrip(reservation.riderReturn, viewer, userId)
      : null,
  };
}

function returnRequestOf(loaded: Loaded): ReturnRequest | null {
  const quote = returnQuote(loaded);
  return quote && { fee: quote.fee, pickupAddress: quote.pickupAddress };
}

// GET /api/entregas/:id
export async function getDeliveryTracking(
  userId: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  // Antes de pagar (o rechazada o caducada) todavía no hay entrega que seguir (#735).
  if (!TRACKABLE_STATUSES.includes(loaded.reservation.status)) {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  const lockerUse = await findActiveLockerUse(loaded.delivery.id);
  return toTracking(
    loaded,
    await hasConfirmedStatePhotos(reservationId, 'delivery'),
    toLockerView(
      lockerUse,
      loaded.viewer,
      loaded.reservation.status,
      new Date(),
    ),
  );
}

// El estado siguiente de cada uno con rider (#67): no se puede saltar ni volver atrás.
const NEXT_RIDER_STEP: Partial<Record<DeliveryStatus, DeliveryStatus>> = {
  assigned: 'picked_up',
  picked_up: 'on_the_way',
  on_the_way: 'delivered',
};

// Avisa en tiempo real a las personas de la reserva y a su rider (US-05.02, #67: «sin recargar»).
// Va después de guardar el cambio y nunca lleva el código: el cliente vuelve a pedir el GET.
function notifyChange(
  loaded: Awaited<ReturnType<typeof loadTracking>>,
  status: DeliveryStatus | 'finished',
  at: Date,
): void {
  const { reservation, delivery } = loaded;
  const userIds = [reservation.renterId, reservation.item.ownerId];
  if (delivery.riderId) userIds.push(delivery.riderId);

  publish(userIds, 'entrega.estado', {
    reservationId: reservation.id,
    status,
    at: at.toISOString(),
  });
}

// POST /api/entregas/:id/estado: el rider pasa la entrega al estado que indica, que tiene que ser
// el siguiente. Para «delivered» introduce el código que le enseña el arrendatario.
export async function advanceDelivery(
  userId: string,
  reservationId: string,
  input: { status: 'picked_up' | 'on_the_way' | 'delivered'; code?: string },
  now = new Date(),
): Promise<DeliveryTracking> {
  const { status } = input;
  const loaded = await loadTracking(userId, reservationId);
  const { reservation, delivery, mode, viewer } = loaded;

  // Tarea #775: el rider de la vuelta también es «rider», pero la ida no es suya.
  if (mode !== 'rider' || viewer !== 'rider' || delivery.riderId !== userId) {
    throw new AppError(403, NOT_RIDER_MESSAGE);
  }
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  if (NEXT_RIDER_STEP[delivery.status] !== status) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }

  // El rider recoge el objeto del propietario: antes tienen que estar sus fotos (US-09.02), ser el
  // día de inicio y estar retenida la fianza (bug #737).
  if (status === 'picked_up') {
    await assertStatePhotosConfirmed(reservationId);
    await assertHandoverAllowed(reservation, now);
  }

  let changed: boolean;
  if (status === 'delivered') {
    // Bug #740: el código se compara en la BD, con el contador al día, y nunca con lo leído antes:
    // otras peticiones a la vez pueden haberlo bloqueado mientras tanto.
    // Generado con asistencia de IA – revisado por Alex, 14/12/2026
    const checked = await checkDeliveryCode(
      reservationId,
      input.code ?? '',
      MAX_CODE_ATTEMPTS,
    );
    if (!checked) throw new AppError(409, CODE_LOCKED_MESSAGE, 'code');
    if (!checked.matches) {
      const attemptsLeft = MAX_CODE_ATTEMPTS - checked.attempts;
      throw new AppError(400, wrongCodeMessage(attemptsLeft), 'code');
    }
    changed = await markDelivered(reservationId, delivery.status, now);
  } else {
    changed = await moveDelivery(reservationId, delivery.status, status, now);
  }

  // Si otra petición se ha adelantado, la entrega ya no está en el estado que hemos leído.
  if (!changed) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }
  notifyChange(loaded, status, now);
  await notify(deliveryChanged(loaded.reservation, status));
  // Con rider, el arrendatario nunca pulsa «Ya tengo el objeto»: es el rider quien entrega, y el
  // propietario recibe el mismo correo de «ya tiene tu objeto» (#472).
  if (status === 'delivered') {
    await sendReservationEmail('received', reservationId);
  }
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/recibida: «Ya tengo el objeto». Con domicilio o punto de recogida, el
// arrendatario marca la entrega y la reserva pasa a «En curso» (#67).
export async function confirmReceived(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  const { reservation, delivery, mode, viewer } = loaded;

  if (viewer !== 'renter') {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  if (mode === 'rider') {
    throw new AppError(409, RIDER_DELIVERY_MESSAGE);
  }
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  // Con la taquilla solo guardada, sigue igual: «Ya tengo el objeto» la libera (#646).
  if (
    mode === 'pickup_point' &&
    (await findActiveLockerUse(delivery.id))?.depositedAt
  ) {
    throw new AppError(409, IN_LOCKER_MESSAGE);
  }
  if (delivery.status === 'pending') {
    await assertStatePhotosConfirmed(reservationId);
    // Bug #737: no antes del inicio y con la fianza retenida.
    await assertHandoverAllowed(reservation, now);
  }
  if (
    delivery.status !== 'pending' ||
    !(await markDelivered(reservationId, 'pending', now))
  ) {
    throw new AppError(409, NOT_NEXT_STEP_MESSAGE);
  }

  notifyChange(loaded, 'delivered', now);
  await notify(deliveryChanged(loaded.reservation, 'received'));
  await sendReservationEmail('received', reservationId);
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/devuelta: «He devuelto el objeto». La reserva pasa a «Finalizada» y las
// dos personas ya pueden valorarla (US-08.01 y US-08.02). La fianza se libera 48 h después, o
// antes si el propietario dice que ha vuelto bien (US-09.01, #456).
export async function confirmReturned(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  const { reservation, mode, viewer } = loaded;

  if (viewer !== 'renter') {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  if (mode === 'pickup_point') {
    throw new AppError(409, RETURN_IN_LOCKER_MESSAGE);
  }
  if (reservation.status !== 'in_progress') {
    throw new AppError(409, NOT_IN_PROGRESS_MESSAGE);
  }
  // Tarea #770 (US-05.10): con un rider de vuelta aceptado, lo marca él al entregar. Si aún nadie
  // la ha aceptado, markReturned borra la petición en la misma transacción.
  if (reservation.riderReturn?.riderId) {
    throw new AppError(409, RETURN_RIDER_ACCEPTED_MESSAGE);
  }
  const result = await markReturned(reservationId, now);
  if (result === 'rider_accepted') {
    throw new AppError(409, RETURN_RIDER_ACCEPTED_MESSAGE);
  }
  if (result !== 'returned') {
    throw new AppError(409, NOT_IN_PROGRESS_MESSAGE);
  }

  notifyChange(loaded, 'finished', now);
  await notify(deliveryChanged(loaded.reservation, 'returned'));
  await sendReservationEmail('returned', reservationId);
  return getDeliveryTracking(userId, reservationId);
}

// POST /api/entregas/:id/codigo: el arrendatario genera un código nuevo, por ejemplo cuando se ha
// bloqueado tras 5 intentos. El anterior deja de valer y el rider vuelve a tener 5 intentos.
export async function renewCode(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<DeliveryTracking> {
  const loaded = await loadTracking(userId, reservationId);
  const { reservation, delivery, mode, viewer } = loaded;

  if (viewer !== 'renter') {
    throw new AppError(403, NOT_RENTER_MESSAGE);
  }
  if (mode !== 'rider') {
    throw new AppError(409, NO_CODE_MESSAGE);
  }
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  if (
    delivery.status === 'delivered' ||
    !(await renewDeliveryCode(reservationId, generateDeliveryCode()))
  ) {
    throw new AppError(409, ALREADY_DELIVERED_MESSAGE);
  }

  // El estado no cambia, pero el rider tiene que saber que puede volver a intentarlo.
  notifyChange(loaded, delivery.status, now);
  return getDeliveryTracking(userId, reservationId);
}
