// Seguimiento de la entrega (US-05.02, #288).
// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 18/11/2026
import { settleLockerUses } from './lockerRepository.js';
import { prisma } from './prisma.js';
import type { DeliveryStatus } from '@prisma/client';

// La reserva con su entrega y lo necesario para decidir quién puede verla y qué puede hacer:
// el arrendatario, el propietario del objeto y el rider de la entrega.
export function findReservationForTracking(reservationId: string) {
  return prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      status: true,
      renterId: true,
      deliveryMode: true,
      startDate: true,
      endDate: true,
      // Para las fotos de la devolución (US-09.03): con la fianza ya resuelta no se suben más.
      payment: { select: { depositStatus: true } },
      renter: { select: { id: true, username: true } },
      item: {
        select: {
          id: true,
          title: true,
          ownerId: true,
          address: true,
          // Tarea #770: para la tarifa de la vuelta si la ida no la guardó (US-05.10).
          neighborhood: true,
          owner: { select: { id: true, username: true } },
        },
      },
      delivery: {
        select: {
          // Para el armario (US-05.03, #646).
          id: true,
          pickupPointId: true,
          status: true,
          slot: true,
          pickupPoint: { select: { name: true, address: true } },
          riderId: true,
          deliveryCode: true,
          codeAttempts: true,
          assignedAt: true,
          pickedUpAt: true,
          onTheWayAt: true,
          deliveredAt: true,
          returnedAt: true,
          rider: { select: { id: true, username: true } },
          // Tarea #770: la vuelta con rider sale de donde llegó la ida (US-05.10).
          deliveryAddress: true,
          deliveryNeighborhood: true,
          fee: true,
        },
      },
      // Tarea #770: la devolución con rider, si se ha pedido (US-05.10, #733).
      riderReturn: {
        select: {
          status: true,
          riderId: true,
          fee: true,
          code: true,
          requestedAt: true,
          assignedAt: true,
          pickedUpAt: true,
          onTheWayAt: true,
          deliveredAt: true,
          rider: { select: { id: true, username: true } },
        },
      },
    },
  });
}

class DeliveryConflict extends Error {}

// Hora de cada estado del rider antes de la entrega.
const RIDER_STEP_TIME = {
  picked_up: 'pickedUpAt',
  on_the_way: 'onTheWayAt',
} as const;

// Pasa la entrega de `from` a `to` y guarda la hora. Solo cambia si sigue en `from`: con un doble
// clic o dos peticiones a la vez, la segunda no encuentra la entrega en `from` y devuelve false.
// Bug #739: tampoco si la reserva ya no está pagada. El UPDATE de la entrega espera a una
// cancelación en marcha (bloquea la entrega con FOR UPDATE) y, después, la reserva se vuelve a leer
// en otra sentencia, ya con la cancelación confirmada: si está cancelada, se deshace y false.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function moveDelivery(
  reservationId: string,
  from: DeliveryStatus,
  to: keyof typeof RIDER_STEP_TIME,
  at: Date,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const { count } = await transaction.delivery.updateMany({
        where: { reservationId, status: from },
        data: { status: to, [RIDER_STEP_TIME[to]]: at },
      });
      const stillPaid = await transaction.reservation.count({
        where: { id: reservationId, status: 'paid' },
      });
      if (count !== 1 || stillPaid !== 1) {
        // Deshace lo que se haya cambiado dentro de la transacción.
        throw new DeliveryConflict();
      }
      return true;
    });
  } catch (error) {
    if (error instanceof DeliveryConflict) return false;
    throw error;
  }
}

// Bug #740: comprueba el código y, si no es el bueno, cuenta el intento en una sola sentencia.
// Con varias peticiones a la vez, cada UPDATE espera a que acabe el anterior sobre la misma fila y
// vuelve a mirar `intentos_codigo` ya actualizado: así nunca se comparan más de `maxAttempts`
// códigos, aunque lleguen cientos a la vez. null si ya estaba bloqueado (no se compara nada);
// `attempts`, los intentos fallidos después de este.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function checkDeliveryCode(
  reservationId: string,
  code: string,
  maxAttempts: number,
): Promise<{ matches: boolean; attempts: number } | null> {
  const rows = await prisma.$queryRaw<{ matches: boolean; attempts: number }[]>`
    UPDATE entrega
    SET intentos_codigo = CASE
      WHEN codigo_entrega = ${code} THEN intentos_codigo
      ELSE intentos_codigo + 1
    END
    WHERE reserva_id = ${reservationId}::uuid AND intentos_codigo < ${maxAttempts}
    RETURNING COALESCE(codigo_entrega = ${code}, false) AS matches,
      intentos_codigo::int AS attempts`;
  return rows[0] ?? null;
}

// Con el código correcto: la entrega pasa a «Entregada» y la reserva a «En curso», las dos en la
// misma transacción. Devuelve false, sin cambiar nada, si otra petición se ha adelantado.
export async function markDelivered(
  reservationId: string,
  from: DeliveryStatus,
  at: Date,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const delivery = await transaction.delivery.updateMany({
        where: { reservationId, status: from },
        data: { status: 'delivered', deliveredAt: at },
      });
      const reservation = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'paid' },
        data: { status: 'in_progress' },
      });
      if (delivery.count !== 1 || reservation.count !== 1) {
        // Deshace lo que se haya cambiado dentro de la transacción.
        throw new DeliveryConflict();
      }
      // Con punto de recogida, la taquilla queda libre: si el objeto estaba dentro, el arrendatario
      // lo ha sacado; si solo estaba guardada, ya no hace falta (US-05.03, #646).
      await settleLockerUses(transaction, reservationId, at);
      return true;
    });
  } catch (error) {
    if (error instanceof DeliveryConflict) return false;
    throw error;
  }
}

// La fianza que hay que soltar (retenida) o devolver (cobrada) (#402).
export type DepositToSettle = {
  reference: string;
  action: 'release' | 'refund';
};

// Stripe va dentro de la transacción (un reembolso son hasta 3 llamadas): los 5 s por defecto de
// Prisma no bastan, como en reservationDecisionRepository.
const TRANSACTION_TIMEOUT_MS = 20_000;

// «He devuelto el objeto»: la reserva pasa de «En curso» a «Finalizada» y la entrega guarda la
// hora de la devolución, las dos en la misma transacción. false si ya no estaba en curso.
// La fianza ya no se libera aquí (US-09.01, #456): se queda 48 h por si el propietario abre una
// incidencia, y la libera releaseDeposit (depositService.releaseReturnedDeposits).
// Tarea #770 (US-05.10): si había pedido un rider para devolverlo y ninguno lo ha aceptado, la
// petición se borra en la misma transacción; si ya lo ha aceptado uno, no cambia nada y devuelve
// 'rider_accepted' (lo marcará el rider al entregarlo). Generado con asistencia de IA – revisado por Alex, 14/12/2026
export type MarkReturnedResult =
  'returned' | 'not_in_progress' | 'rider_accepted';

class RiderAcceptedConflict extends Error {}

export async function markReturned(
  reservationId: string,
  at: Date,
): Promise<MarkReturnedResult> {
  try {
    return await prisma.$transaction(async (transaction) => {
      // Primero la reserva: su bloqueo hace esperar a quien pide la vuelta o la acepta a la vez
      // (los dos leen la reserva «En curso» con FOR SHARE).
      const reservation = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'in_progress' },
        data: { status: 'finished' },
      });
      const delivery = await transaction.delivery.updateMany({
        where: { reservationId, status: 'delivered', returnedAt: null },
        data: { returnedAt: at },
      });
      if (reservation.count !== 1 || delivery.count !== 1) {
        throw new DeliveryConflict();
      }
      await transaction.riderReturn.deleteMany({
        where: { reservationId, status: 'pending', riderId: null },
      });
      if (
        (await transaction.riderReturn.count({ where: { reservationId } })) > 0
      ) {
        throw new RiderAcceptedConflict();
      }
      return 'returned' as const;
    });
  } catch (error) {
    if (error instanceof DeliveryConflict) return 'not_in_progress';
    if (error instanceof RiderAcceptedConflict) return 'rider_accepted';
    throw error;
  }
}

// Libera la fianza de una reserva finalizada (#402, US-09.01): retenida → liberada; cobrada →
// devuelta; pendiente (no se llegó a retener) → liberada. Una ejecutada por daños, ya liberada o
// con una incidencia abierta no se toca. Stripe se llama dentro de la transacción: si falla, no
// cambia nada y se reintenta en la siguiente lectura. Devuelve si la ha liberado.
export async function releaseDeposit(
  reservationId: string,
  settleDeposit: (deposit: DepositToSettle) => Promise<void>,
): Promise<boolean> {
  return prisma.$transaction(
    async (transaction) => {
      // Bloquea el pago: abrir una incidencia a la vez (incidentRepository) espera a que acabe.
      await transaction.$executeRaw`SELECT id FROM "pago" WHERE "reserva_id" = ${reservationId}::uuid FOR UPDATE`;
      const openIncident = await transaction.incident.count({
        where: { reservationId, status: 'open' },
      });
      if (openIncident > 0) return false;

      // Si la retención del día antes (settleDueDeposits) la guarda justo entre la lectura y el
      // cambio, el cambio no encuentra la fila: se vuelve a leer una vez con el estado nuevo.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const payment = await transaction.payment.findUnique({
          where: { reservationId },
          select: { depositStatus: true, depositReference: true },
        });
        const status = payment?.depositStatus;
        if (
          status !== 'held' &&
          status !== 'collected' &&
          status !== 'pending'
        ) {
          return false;
        }
        const { count } = await transaction.payment.updateMany({
          where: { reservationId, depositStatus: status },
          data: {
            depositStatus: status === 'collected' ? 'returned' : 'released',
          },
        });
        if (count !== 1) continue;
        if (status !== 'pending' && payment?.depositReference) {
          await settleDeposit({
            reference: payment.depositReference,
            action: status === 'collected' ? 'refund' : 'release',
          });
        }
        return true;
      }
      return false;
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

// Código nuevo (US-05.02, #288): sustituye al anterior y vuelve a dar los 5 intentos. Solo si la
// entrega aún no se ha hecho. Devuelve false si ya estaba entregada.
export async function renewDeliveryCode(
  reservationId: string,
  code: string,
): Promise<boolean> {
  const { count } = await prisma.delivery.updateMany({
    where: { reservationId, status: { not: 'delivered' } },
    data: { deliveryCode: code, codeAttempts: 0 },
  });
  return count === 1;
}
