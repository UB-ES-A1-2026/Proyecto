// Elegir la otra entrega (US-05.05, #446, tarea #480) y cancelación automática si no se elige.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import { Prisma, type DeliveryMode } from '@prisma/client';
import {
  choiceRefusal,
  isUnchosenDue,
  type ChoiceRefusal,
  type ChoiceSnapshot,
  type UnchosenPlan,
} from '../services/deliveryChoice.js';
import { prisma } from './prisma.js';

// Mover dinero en la pasarela ocurre dentro de la transacción y puede tardar más que los 5 s de
// Prisma por defecto (igual que al cancelar, #308).
const TRANSACTION_TIMEOUT_MS = 20_000;

const choiceSelect = {
  id: true,
  itemId: true,
  renterId: true,
  status: true,
  deliveryMode: true,
  startDate: true,
  item: {
    select: {
      title: true,
      neighborhood: true,
      owner: { select: { id: true, username: true } },
    },
  },
  renter: { select: { id: true, username: true } },
  delivery: {
    select: {
      status: true,
      riderId: true,
      offeredAt: true,
      offeredModes: true,
    },
  },
  payment: {
    select: {
      status: true,
      rentalAmount: true,
      deliveryAmount: true,
      depositStatus: true,
      rentalReference: true,
      depositReference: true,
    },
  },
} satisfies Prisma.ReservationSelect;

export type ReservationForChoice = Prisma.ReservationGetPayload<{
  select: typeof choiceSelect;
}>;

export function findReservationForChoice(
  id: string,
): Promise<ReservationForChoice | null> {
  return prisma.reservation.findUnique({
    where: { id },
    select: choiceSelect,
  });
}

// Lo que se guarda al elegir: el modo y, con punto de recogida, cuál.
export interface ChosenDelivery {
  mode: Extract<DeliveryMode, 'home' | 'pickup_point'>;
  pickupPointId: string | null;
}

export type ChoiceResult =
  | { outcome: 'chosen'; refundedAmount: Prisma.Decimal }
  | { outcome: 'refused'; reason: ChoiceRefusal };

// Elige en una sola transacción. Bloquea el objeto y después la reserva (el mismo orden que al
// cancelar), así elegir y la cancelación automática a la vez van una detrás de otra: la segunda ya
// ve el cambio. Con la reserva bloqueada se vuelve a decidir; si ya no se puede, no se toca nada.
// Se conserva la oferta (`modos_ofrecidos` y `oferta_en`): con el modo ya distinto de rider, «oferta y
// modo ≠ rider» significa «ya elegida», y así el propietario ve qué ha elegido el arrendatario.
// `refundFee` devuelve la tarifa del rider en la pasarela justo antes de confirmar: si lanza, se
// deshace todo y la reserva no cambia.
export function chooseIfPending(
  target: { id: string; itemId: string },
  chosen: ChosenDelivery,
  today: Date,
  refundFee: (reference: string, amount: Prisma.Decimal) => Promise<void>,
): Promise<ChoiceResult> {
  const { id, itemId } = target;

  return prisma.$transaction(
    async (transaction): Promise<ChoiceResult> => {
      await transaction.$queryRaw`SELECT id FROM objeto WHERE id = ${itemId}::uuid FOR UPDATE`;
      await transaction.$queryRaw`SELECT id FROM reserva WHERE id = ${id}::uuid FOR UPDATE`;

      const current = await transaction.reservation.findUnique({
        where: { id },
        select: choiceSelect,
      });
      const reason = current ? choiceRefusal(current, today) : 'no_offer';
      if (!current || reason) {
        return { outcome: 'refused', reason: reason ?? 'no_offer' };
      }

      await transaction.reservation.update({
        where: { id },
        data: { deliveryMode: chosen.mode },
      });
      const { payment } = current;
      const fee = payment?.deliveryAmount;
      const refunds = Boolean(
        payment && fee && payment.status === 'paid' && fee.gt(0),
      );
      await transaction.delivery.update({
        where: { reservationId: id },
        data: {
          pickupPointId: chosen.pickupPointId,
          slot: null,
          deliveryAddress: null,
          deliveryNeighborhood: null,
          // Con la tarifa devuelta se conserva (solo se ve en la oferta, nunca como tarifa de la
          // entrega): así «Mis solicitudes» sabe cuánto se devolvió también al recargar.
          fee: refunds ? undefined : null,
          deliveryCode: null,
          codeAttempts: 0,
        },
      });

      if (payment && fee && refunds) {
        await transaction.payment.update({
          where: { reservationId: id },
          data: { deliveryAmount: 0 },
        });
        if (payment.rentalReference) {
          await refundFee(payment.rentalReference, fee);
        }
        return { outcome: 'chosen', refundedAmount: fee };
      }
      return { outcome: 'chosen', refundedAmount: new Prisma.Decimal(0) };
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

// Las reservas del usuario (como arrendatario o propietario) con una oferta sin elegir cuyo inicio
// ya ha pasado. `today` es medianoche UTC del día de España.
export function findUnchosenOffers(
  userId: string,
  today: Date,
): Promise<ReservationForChoice[]> {
  return prisma.reservation.findMany({
    where: {
      status: { in: ['accepted', 'paid'] },
      deliveryMode: 'rider',
      startDate: { lt: today },
      delivery: { riderId: null, offeredAt: { not: null }, status: 'pending' },
      OR: [{ renterId: userId }, { item: { ownerId: userId } }],
    },
    select: choiceSelect,
    orderBy: { id: 'asc' },
  });
}

// Cancela la reserva sin elegir, con la misma transacción bloqueada que `chooseIfPending`. La
// propia condición (el estado sigue siendo aceptada o pagada y con la oferta) es la marca que hace
// que lo haga una sola petición: quien llega después encuentra la reserva ya cancelada y devuelve
// null. Si la pasarela lanza, se deshace todo y la siguiente lectura lo reintenta.
export function cancelUnchosenIfDue(
  target: { id: string; itemId: string },
  today: Date,
  plan: (reservation: ChoiceSnapshot) => UnchosenPlan,
  moveMoney: (plan: UnchosenPlan) => Promise<void>,
): Promise<UnchosenPlan | null> {
  const { id, itemId } = target;

  return prisma.$transaction(
    async (transaction): Promise<UnchosenPlan | null> => {
      await transaction.$queryRaw`SELECT id FROM objeto WHERE id = ${itemId}::uuid FOR UPDATE`;
      await transaction.$queryRaw`SELECT id FROM reserva WHERE id = ${id}::uuid FOR UPDATE`;

      const current = await transaction.reservation.findUnique({
        where: { id },
        select: choiceSelect,
      });
      if (!current || !isUnchosenDue(current, today)) return null;

      const decided = plan(current);
      await transaction.reservation.update({
        where: { id },
        data: {
          status: 'cancelled',
          cancellationReason: 'delivery_not_chosen',
        },
      });
      if (current.payment && (decided.paymentStatus || decided.depositStatus)) {
        await transaction.payment.update({
          where: { reservationId: id },
          data: {
            status: decided.paymentStatus,
            depositStatus: decided.depositStatus,
          },
        });
      }

      await moveMoney(decided);
      return decided;
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}
