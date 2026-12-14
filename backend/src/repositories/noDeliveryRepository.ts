// Bug #736: cancelación automática de las reservas pagadas cuyo inicio pasó sin entrega. Mismo
// patrón que la de US-05.05 (deliveryChoiceRepository): se busca al leer y se cancela en una
// transacción condicional, así lo hace una sola petición.
// Bug #736: cancelación automática sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Prisma } from '@prisma/client';
import type { UnchosenPlan } from '../services/deliveryChoice.js';
import {
  isNoDeliveryDue,
  NOT_HANDED_OVER,
  SELF_CANCELLING_MODES,
  type NoDeliveryState,
} from '../services/noDelivery.js';
import { settleLockerUses } from './lockerRepository.js';
import { prisma } from './prisma.js';

// Mover dinero en la pasarela ocurre dentro de la transacción y puede tardar más que los 5 s de
// Prisma por defecto (igual que al cancelar, #308).
const TRANSACTION_TIMEOUT_MS = 20_000;

const noDeliverySelect = {
  id: true,
  itemId: true,
  renterId: true,
  status: true,
  deliveryMode: true,
  startDate: true,
  item: {
    select: {
      title: true,
      owner: { select: { id: true, username: true } },
    },
  },
  renter: { select: { id: true, username: true } },
  // Review de Max (#795): con rider «asignada», si hay fotos de la entrega confirmadas el objeto pudo
  // salir (isNoDeliveryDue). Se vuelve a leer con la reserva bloqueada, como el resto.
  statePhotos: {
    where: { phase: 'delivery', confirmedAt: { not: null } },
    select: { id: true },
    take: 1,
  },
  delivery: {
    select: {
      status: true,
      riderId: true,
      offeredAt: true,
      offeredModes: true,
      lockerUses: { select: { leg: true, depositedAt: true } },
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

export type ReservationWithoutDelivery = Prisma.ReservationGetPayload<{
  select: typeof noDeliverySelect;
}>;

// Las reservas pagadas del usuario (como arrendatario o propietario) cuyo inicio ya pasó con el
// objeto sin entregar, por rider o punto de recogida. `today` es medianoche UTC del día de España.
// El filtro fino (oferta sin elegir, objeto ya en el armario, rider asignado con las fotos de la
// entrega confirmadas) lo hace isNoDeliveryDue.
export async function findPaidWithoutDelivery(
  userId: string,
  today: Date,
): Promise<ReservationWithoutDelivery[]> {
  const candidates = await prisma.reservation.findMany({
    where: {
      status: 'paid',
      deliveryMode: { in: [...SELF_CANCELLING_MODES] },
      startDate: { lt: today },
      delivery: { status: { in: [...NOT_HANDED_OVER] } },
      OR: [{ renterId: userId }, { item: { ownerId: userId } }],
    },
    select: noDeliverySelect,
    orderBy: { id: 'asc' },
  });
  return candidates.filter((reservation) =>
    isNoDeliveryDue(reservation satisfies NoDeliveryState, today),
  );
}

// Cancela la reserva sin entrega. Bloquea el objeto y después la reserva (el mismo orden que al
// cancelar o elegir la entrega) y vuelve a decidir con la reserva bloqueada: quien llega después la
// encuentra ya cancelada y devuelve null. Si el propietario había guardado una taquilla vacía, se
// suelta. Si la pasarela lanza, se deshace todo y la siguiente lectura lo reintenta.
export function cancelWithoutDeliveryIfDue(
  target: { id: string; itemId: string },
  today: Date,
  plan: (reservation: ReservationWithoutDelivery) => UnchosenPlan,
  moveMoney: (plan: UnchosenPlan) => Promise<void>,
  at: Date,
): Promise<UnchosenPlan | null> {
  const { id, itemId } = target;

  return prisma.$transaction(
    async (transaction): Promise<UnchosenPlan | null> => {
      await transaction.$queryRaw`SELECT id FROM objeto WHERE id = ${itemId}::uuid FOR UPDATE`;
      await transaction.$queryRaw`SELECT id FROM reserva WHERE id = ${id}::uuid FOR UPDATE`;

      const current = await transaction.reservation.findUnique({
        where: { id },
        select: noDeliverySelect,
      });
      if (!current || !isNoDeliveryDue(current, today)) return null;

      const decided = plan(current);
      await transaction.reservation.update({
        where: { id },
        data: { status: 'cancelled' },
      });
      await settleLockerUses(transaction, id, at, { onlyEmpty: true });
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
