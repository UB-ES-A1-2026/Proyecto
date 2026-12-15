// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 02/11/2026
import { findReservationsWithLockerToCollect } from '../repositories/lockerRepository.js';
import type {
  DeliveryMode,
  DepositStatus,
  IncidentStatus,
  IncidentType,
} from '@prisma/client';
import type { ReservationWithDetail } from '../repositories/detailIncludes.js';
import {
  findReceivedReservation,
  findReservationsByItemOwner,
  findReservationsByRenter,
} from '../repositories/myReservationsRepository.js';
import {
  releaseReturnedDeposits,
  settleDueDeposits,
} from './depositService.js';
import { canMarkGoodCondition } from './goodConditionService.js';
import { canOpenIncident, canRenterOpenIncident } from './incidentService.js';
import { expireOverdueReservations } from './reservationExpiry.js';
import {
  canRequestExtension,
  toExtensionView,
  type ExtensionView,
  type StoredExtension,
} from './rentalExtension.js';
import { expireOverdueExtensions } from './rentalExtensionExpiry.js';
import type { DeliveryViewer } from './deliveryView.js';
import { choiceRefusal } from './deliveryChoice.js';
import { cancelPaidWithoutDelivery } from './noDeliveryService.js';
import { isNoRider } from './noRider.js';
import { notifyOwnersWithoutRider } from './noRiderService.js';
import { toReservationDetail, type ReservationDetail } from './reservation.js';
import { todayInSpain } from './reservationService.js';
import { cancelUnchosenOffers } from './unchosenOfferService.js';

// Una valoración de este alquiler tal como sale en «Mis solicitudes».
export interface RatingSummary {
  score: number;
  comment: string | null;
  createdAt: Date;
}

// myRating: la que ha escrito el usuario (US-08.01, #295). receivedRating: la que le ha puesto
// la otra parte (US-08.02, #298). null si aún no existe.
export type MyReservation = ReservationDetail & {
  myRating: RatingSummary | null;
  receivedRating: RatingSummary | null;
  // La incidencia del alquiler, o null (US-09.01, #456).
  incident: {
    id: string;
    type: IncidentType;
    status: IncidentStatus;
    createdAt: Date;
  } | null;
  // Si quien mira puede pulsar «Abrir incidencia» ahora: el propietario, sin incidencia, con el
  // alquiler en curso o devuelto hace menos de 48 h y la fianza sin liberar.
  canOpenIncident: boolean;
  // Si quien mira puede pulsar «Ha vuelto en buen estado» ahora (US-09.05, #477): el propietario, con
  // el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.
  canMarkGoodCondition: boolean;
  // Estado de la fianza (null sin pago o sin fianza): «held» es «Retenida».
  depositStatus: DepositStatus | null;
  // Otra entrega que ofrece el propietario en lugar del rider (US-05.04, #306); null si no ha
  // ofrecido nada. El arrendatario elige uno con POST /reservas/:id/otra-entrega/elegir (US-05.05).
  deliveryOffer: DeliveryOffer | null;
  // Es el arrendatario, hay una oferta sin elegir y la reserva aún no ha empezado (US-05.05): enseña
  // «Elegir entrega».
  canChooseDelivery: boolean;
  // Tarea #778: ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // La última ampliación pedida (US-04.06, #65), en cualquier estado, o null si nunca se ha pedido.
  extension: ExtensionView | null;
  // Es el arrendatario, el alquiler está en curso, acaba hoy o después y no hay otra pendiente:
  // enseña «Pedir más días». Siempre false en «Recibidas».
  canRequestExtension: boolean;
};

export interface DeliveryOffer {
  modes: DeliveryMode[];
  offeredAt: Date;
  // Tarifa del rider devuelta al elegir (US-05.05), con 2 decimales; null si aún no se ha elegido o
  // no había nada que devolver.
  refundedDeliveryAmount: string | null;
}

// Solo en «Recibidas» (US-05.04): lo que necesita el propietario para ofrecer otra entrega.
export type ReceivedReservation = MyReservation & {
  // Aceptada o pagada, por rider, sin rider, sin oferta y a menos de 24 h del inicio.
  noRider: boolean;
  // Es el propietario y noRider: enseña «Ofrecer otra entrega».
  canOfferDelivery: boolean;
  // El objeto tiene dirección: «Recoger en casa del propietario» se puede marcar.
  canOfferHome: boolean;
  // Hay un objeto en el armario que el propietario tiene que sacar: una cancelada con el objeto ya
  // dentro (US-05.03, #646) o una en curso con el objeto ya devuelto en la taquilla (US-05.08,
  // #650). Así «Ver entrega» de las canceladas sale solo cuando hace falta.
  lockerToCollect: boolean;
};

export interface MyReservations {
  sent: MyReservation[];
  received: ReceivedReservation[];
}

export type ReservationWithRatings = ReservationWithDetail & {
  ratings: (RatingSummary & { authorId: string })[];
  incident: MyReservation['incident'];
  payment: { depositStatus: DepositStatus | null } | null;
  // La última ampliación (US-04.06): como mucho una.
  extensions: StoredExtension[];
};

// Sin authorId: quién la ha escrito ya se sabe por si es la propia o la recibida.
function toSummary(
  rating: (RatingSummary & { authorId: string }) | undefined,
): RatingSummary | null {
  if (!rating) return null;
  const { score, comment, createdAt } = rating;
  return { score, comment, createdAt };
}

function toDeliveryOffer(
  reservation: ReservationWithDetail,
): DeliveryOffer | null {
  const { delivery } = reservation;
  if (!delivery?.offeredAt) return null;
  return {
    modes: delivery.offeredModes,
    offeredAt: delivery.offeredAt,
    // Elegida (oferta y modo distinto de rider): la tarifa se conserva solo si se devolvió.
    refundedDeliveryAmount:
      reservation.deliveryMode !== 'rider' && delivery.fee
        ? delivery.fee.toFixed(2)
        : null,
  };
}

// El rol decide qué dirección de entrega se ve (US-05.01): la del arrendatario o la del propietario.
export function toMyReservation(
  userId: string,
  reservation: ReservationWithRatings,
  viewer: DeliveryViewer,
  now: Date = new Date(),
): MyReservation {
  const { ratings, incident } = reservation;
  const today = new Date(`${todayInSpain(now)}T00:00:00.000Z`);
  return {
    ...toReservationDetail(reservation, viewer),
    myRating: toSummary(ratings.find(({ authorId }) => authorId === userId)),
    receivedRating: toSummary(
      ratings.find(({ authorId }) => authorId !== userId),
    ),
    incident,
    // El propietario en «Recibidas» (US-09.01) y el arrendatario en «Enviadas» (US-09.04).
    canOpenIncident:
      viewer === 'owner'
        ? canOpenIncident(reservation, now)
        : reservation.renter.id === userId &&
          canRenterOpenIncident(reservation),
    canMarkGoodCondition:
      viewer === 'owner' && canMarkGoodCondition(reservation, now),
    depositStatus: reservation.payment?.depositStatus ?? null,
    deliveryOffer: toDeliveryOffer(reservation),
    canChooseDelivery:
      reservation.renter.id === userId &&
      choiceRefusal(reservation, today) === null,
    extension: reservation.extensions[0]
      ? toExtensionView(reservation.extensions[0])
      : null,
    canRequestExtension:
      viewer === 'renter' &&
      canRequestExtension(
        userId,
        { ...reservation, renterId: reservation.renter.id },
        now,
      ),
  };
}

// La solicitud como la ve su propietario en «Recibidas», con lo de US-05.04.
export function toReceivedReservation(
  userId: string,
  reservation: ReservationWithRatings,
  now: Date,
  lockerToCollect = false,
): ReceivedReservation {
  const noRider = isNoRider(reservation, now);
  return {
    ...toMyReservation(userId, reservation, 'owner', now),
    noRider,
    canOfferDelivery: noRider && reservation.item.owner.id === userId,
    canOfferHome: Boolean(reservation.item.address?.trim()),
    lockerToCollect,
  };
}

// «Mis solicitudes» (US-04.02, #123): las que he hecho y las que han recibido mis objetos.
export async function getMyReservations(
  userId: string,
  now: Date = new Date(),
): Promise<MyReservations> {
  // Antes de leer, se caducan las solicitudes vencidas de este usuario (#343).
  await expireOverdueReservations(userId, now);
  // Y sus ampliaciones vencidas (US-04.06, tarea #778), como arrendatario o como propietario.
  await expireOverdueExtensions(userId, now);
  // Cancelación de lo que nadie ha elegido a tiempo (US-05.05), antes de retener fianzas: así no se retiene ni se cobra la de una reserva que
  // se cancela enseguida: de mejor esfuerzo, nunca lanza.
  await cancelUnchosenOffers(userId, now);
  // Bug #736: y las pagadas cuyo inicio pasó sin entrega, también antes de retener fianzas. De mejor
  // esfuerzo, nunca lanza. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  await cancelPaidWithoutDelivery(userId, now);
  // Fianza el día antes de empezar (T10, #285): de mejor esfuerzo, no hace fallar la lectura.
  await settleDueDeposits(userId);
  // Y se libera la de las devueltas hace más de 48 h sin incidencia (US-09.01, #456).
  await releaseReturnedDeposits(userId, now);
  // Aviso de «sin rider» del propietario (US-05.04): de mejor esfuerzo, nunca lanza.
  await notifyOwnersWithoutRider(userId, now);

  const [sent, received] = await Promise.all([
    findReservationsByRenter(userId),
    findReservationsByItemOwner(userId),
  ]);
  const withLockerToCollect = await findReservationsWithLockerToCollect(
    received.map(({ id }) => id),
  );

  return {
    sent: sent.map((reservation) =>
      toMyReservation(userId, reservation, 'renter', now),
    ),
    received: received.map((reservation) =>
      toReceivedReservation(
        userId,
        reservation,
        now,
        withLockerToCollect.has(reservation.id),
      ),
    ),
  };
}

// Una solicitud recibida con la misma forma que en «Mis solicitudes», para devolverla actualizada
// después de una acción del propietario (US-09.05, #477). null si no es de un objeto suyo. Lleva
// también los campos de «Recibidas» de la US-05.04 (noRider, canOfferDelivery, canOfferHome), porque
// la tarjeta se sustituye por esta respuesta.
export async function getReceivedReservation(
  ownerId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<ReceivedReservation | null> {
  const reservation = await findReceivedReservation(ownerId, reservationId);
  if (!reservation) return null;
  const withLockerToCollect = await findReservationsWithLockerToCollect([
    reservation.id,
  ]);
  return toReceivedReservation(
    ownerId,
    reservation,
    now,
    withLockerToCollect.has(reservation.id),
  );
}
