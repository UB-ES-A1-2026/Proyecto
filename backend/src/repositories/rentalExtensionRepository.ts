// Ampliación de un alquiler en curso (US-04.06 Pedir más días, #65; tarea S3-T102 #778): consultas y
// transacciones de la tabla `ampliacion`. Diseño en docs/modelo-datos.md.
// Tarea #778: repositorio de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Prisma, ReservationStatus } from '@prisma/client';
import { prisma } from './prisma.js';

// Lo que hace falta para validar una ampliación y calcular su importe. `extensions` solo trae la
// pendiente (como mucho hay una).
export function findReservationForExtension(id: string) {
  return prisma.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      itemId: true,
      renterId: true,
      status: true,
      endDate: true,
      totalPrice: true,
      item: { select: { dailyPrice: true, ownerId: true } },
      payment: { select: { rentalReference: true } },
      extensions: {
        where: { status: 'pending' },
        select: { id: true, status: true, expiresAt: true },
      },
    },
  });
}

export type ReservationForExtension = NonNullable<
  Awaited<ReturnType<typeof findReservationForExtension>>
>;

// Otra reserva del objeto que ocupa alguno de los días de más: del día siguiente a la fecha de fin
// actual (`from`) a la nueva (`to`), los dos incluidos.
function overlapWhere(
  data: { itemId: string; reservationId: string; from: Date; to: Date },
  occupyingStatuses: readonly ReservationStatus[],
): Prisma.ReservationWhereInput {
  return {
    itemId: data.itemId,
    id: { not: data.reservationId },
    status: { in: [...occupyingStatuses] },
    startDate: { lte: data.to },
    endDate: { gte: data.from },
  };
}

// Comprobación previa, sin bloquear el objeto: el 409 sale antes de tocar la tarjeta. Al guardar se
// vuelve a comprobar dentro de la transacción.
export async function hasExtensionOverlap(
  data: { itemId: string; reservationId: string; from: Date; to: Date },
  occupyingStatuses: readonly ReservationStatus[],
): Promise<boolean> {
  const overlapping = await prisma.reservation.findFirst({
    where: overlapWhere(data, occupyingStatuses),
    select: { id: true },
  });
  return overlapping !== null;
}

export type InsertExtensionResult =
  | { outcome: 'created'; id: string }
  | { outcome: 'not_in_progress' | 'pending_exists' | 'overlapping' };

// Guarda la ampliación si se puede. Bloquea la fila del objeto, como solicitar y aceptar (#125):
// así dos peticiones a la vez no dejan dos pendientes, y una reserva aceptada a la vez en esos días
// se tiene en cuenta. La reserva tiene que seguir en curso y con la misma fecha de fin.
export function insertExtensionIfAllowed(
  data: {
    reservationId: string;
    itemId: string;
    extensionId: string;
    previousEndDate: Date;
    newEndDate: Date;
    amount: Prisma.Decimal;
    paymentReference: string | null;
    expiresAt: Date;
    createdAt: Date;
    // Primer día de más: el siguiente a la fecha de fin actual.
    firstExtraDay: Date;
  },
  occupyingStatuses: readonly ReservationStatus[],
): Promise<InsertExtensionResult> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM objeto WHERE id = ${data.itemId}::uuid FOR UPDATE`;

    const reservation = await transaction.reservation.findUnique({
      where: { id: data.reservationId },
      select: { status: true, endDate: true },
    });
    if (
      reservation?.status !== 'in_progress' ||
      reservation.endDate.getTime() !== data.previousEndDate.getTime()
    ) {
      return { outcome: 'not_in_progress' };
    }

    const pending = await transaction.rentalExtension.findFirst({
      where: { reservationId: data.reservationId, status: 'pending' },
      select: { id: true },
    });
    if (pending) {
      return { outcome: 'pending_exists' };
    }

    const overlapping = await transaction.reservation.findFirst({
      where: overlapWhere(
        {
          itemId: data.itemId,
          reservationId: data.reservationId,
          from: data.firstExtraDay,
          to: data.newEndDate,
        },
        occupyingStatuses,
      ),
      select: { id: true },
    });
    if (overlapping) {
      return { outcome: 'overlapping' };
    }

    await transaction.rentalExtension.create({
      data: {
        id: data.extensionId,
        reservationId: data.reservationId,
        previousEndDate: data.previousEndDate,
        newEndDate: data.newEndDate,
        amount: data.amount,
        paymentReference: data.paymentReference,
        expiresAt: data.expiresAt,
        createdAt: data.createdAt,
      },
    });
    return { outcome: 'created', id: data.extensionId };
  });
}

// Con qué se decide si una pendiente está vencida (la misma regla que isExtensionOverdue).
export interface ExtensionExpiryLimits {
  now: Date;
  // Hoy en España, a medianoche UTC.
  today: Date;
}

// Pasa a «caducada» las pendientes vencidas de las reservas de `scope` (las de un usuario o una
// sola). Condicional: si otra petición la ha respondido a la vez, no la toca. Devuelve las
// referencias de los bloqueos que hay que soltar, ya confirmada la transacción.
export function expireOverdueExtensionsWhere(
  scope: Prisma.ReservationWhereInput,
  limits: ExtensionExpiryLimits,
): Promise<string[]> {
  return prisma.$transaction(async (transaction) => {
    const overdue = await transaction.rentalExtension.findMany({
      where: {
        status: 'pending',
        reservation: scope,
        OR: [
          { expiresAt: { lte: limits.now } },
          { reservation: { endDate: { lt: limits.today } } },
          { reservation: { status: { not: 'in_progress' } } },
        ],
      },
      select: { id: true, paymentReference: true },
      // Siempre en el mismo orden: así dos transacciones no se bloquean en cruz.
      orderBy: { id: 'asc' },
    });

    const references: string[] = [];
    for (const { id, paymentReference } of overdue) {
      const { count } = await transaction.rentalExtension.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'expired', respondedAt: limits.now },
      });
      if (count === 1 && paymentReference) {
        references.push(paymentReference);
      }
    }
    return references;
  });
}

// Lo mínimo para avisar al propietario: quién pide, de quién es el objeto y cuál.
export function findExtensionNotice(reservationId: string) {
  return prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
    select: {
      id: true,
      renter: { select: { id: true, username: true } },
      item: {
        select: {
          title: true,
          owner: { select: { id: true, username: true } },
        },
      },
    },
  });
}

// Tarea #781: aceptar y rechazar la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// US-04.10 Aceptar o rechazar una ampliación del alquiler (#590). Copia acceptIfAvailable y
// rejectIfPending de las solicitudes (reservationDecisionRepository).

// Cobrar o soltar en la pasarela ocurre dentro de la transacción y puede tardar más que los 5 s de
// Prisma por defecto (igual que al aceptar una solicitud).
const DECISION_TIMEOUT_MS = 20_000;

// Lo mínimo para comprobar quién responde: de quién es el objeto.
export function findReservationForExtensionDecision(id: string) {
  return prisma.reservation.findUnique({
    where: { id },
    select: { id: true, itemId: true, item: { select: { ownerId: true } } },
  });
}

export type AcceptExtensionOutcome =
  | {
      outcome: 'accepted';
      newEndDate: Date;
      releaseReferences: string[];
      // Solicitudes cerradas por solaparse con los días nuevos: su arrendatario recibe un aviso.
      rejected: { id: string; renterId: string }[];
    }
  | { outcome: 'expired'; releaseReferences: string[] }
  | { outcome: 'not_pending' | 'overlapping' };

// Para deshacer la transacción sin que sea un error: la reserva ha cambiado mientras tanto.
class ReservationChanged extends Error {}

// Acepta la pendiente de la reserva si se puede. Bloquea la fila del objeto, como al aceptar una
// solicitud: dos aceptaciones a la vez van una detrás de otra (la segunda ya no ve pendiente, así que
// solo hay un cobro). Si está vencida, se caduca y se confirma esa caducidad. `capture` cobra lo
// bloqueado y va lo último: si lanza, se deshace todo y la ampliación sigue pendiente.
export async function acceptExtensionIfAvailable(
  reservation: { id: string; itemId: string },
  occupyingStatuses: readonly ReservationStatus[],
  isOverdue: (
    extension: { status: 'pending'; expiresAt: Date },
    reservation: { status: ReservationStatus; endDate: Date },
  ) => boolean,
  now: Date,
  capture: (reference: string) => Promise<void>,
): Promise<AcceptExtensionOutcome> {
  const { id, itemId } = reservation;
  try {
    return await prisma.$transaction(
      async (transaction): Promise<AcceptExtensionOutcome> => {
        await transaction.$queryRaw`SELECT id FROM objeto WHERE id = ${itemId}::uuid FOR UPDATE`;

        const extension = await transaction.rentalExtension.findFirst({
          where: { reservationId: id, status: 'pending' },
          select: {
            id: true,
            previousEndDate: true,
            newEndDate: true,
            amount: true,
            paymentReference: true,
            expiresAt: true,
            reservation: { select: { status: true, endDate: true } },
          },
        });
        if (!extension) {
          return { outcome: 'not_pending' };
        }

        if (
          isOverdue(
            { status: 'pending', expiresAt: extension.expiresAt },
            extension.reservation,
          )
        ) {
          const { count } = await transaction.rentalExtension.updateMany({
            where: { id: extension.id, status: 'pending' },
            data: { status: 'expired', respondedAt: now },
          });
          if (count !== 1) {
            return { outcome: 'not_pending' };
          }
          return {
            outcome: 'expired',
            releaseReferences: extension.paymentReference
              ? [extension.paymentReference]
              : [],
          };
        }

        const firstExtraDay = new Date(
          extension.previousEndDate.getTime() + 24 * 60 * 60 * 1000,
        );
        const overlapping = await transaction.reservation.findFirst({
          where: overlapWhere(
            {
              itemId,
              reservationId: id,
              from: firstExtraDay,
              to: extension.newEndDate,
            },
            occupyingStatuses,
          ),
          select: { id: true },
        });
        if (overlapping) {
          return { outcome: 'overlapping' };
        }

        // Condicional: rechazar no bloquea el objeto y puede haber llegado justo antes.
        const accepted = await transaction.rentalExtension.updateMany({
          where: { id: extension.id, status: 'pending' },
          data: { status: 'accepted', respondedAt: now },
        });
        if (accepted.count !== 1) {
          return { outcome: 'not_pending' };
        }
        // La reserva tiene que seguir en curso y con la fecha de fin de cuando se pidió; si no, se
        // deshace también la ampliación aceptada.
        const updated = await transaction.reservation.updateMany({
          where: {
            id,
            status: 'in_progress',
            endDate: extension.previousEndDate,
          },
          data: {
            endDate: extension.newEndDate,
            totalPrice: { increment: extension.amount },
          },
        });
        if (updated.count !== 1) {
          throw new ReservationChanged();
        }

        // Las solicitudes pendientes de otras personas que tocan los días nuevos ya no pueden
        // aceptarse: se rechazan y se suelta su bloqueo, como al aceptar una solicitud.
        const competitors = await transaction.reservation.findMany({
          where: {
            itemId,
            id: { not: id },
            status: 'pending',
            startDate: { lte: extension.newEndDate },
            endDate: { gte: firstExtraDay },
          },
          select: {
            id: true,
            renterId: true,
            payment: { select: { rentalReference: true } },
          },
          // Mismo orden que al aceptar una solicitud: así dos transacciones no se bloquean en cruz.
          orderBy: { id: 'asc' },
        });
        const releaseReferences: string[] = [];
        const rejected: { id: string; renterId: string }[] = [];
        for (const competitor of competitors) {
          const closed = await transaction.reservation.updateMany({
            where: { id: competitor.id, status: 'pending' },
            data: { status: 'rejected' },
          });
          if (closed.count === 1) {
            await transaction.payment.updateMany({
              where: { reservationId: competitor.id, status: 'authorized' },
              data: { status: 'released' },
            });
            if (competitor.payment?.rentalReference) {
              releaseReferences.push(competitor.payment.rentalReference);
            }
            rejected.push({ id: competitor.id, renterId: competitor.renterId });
          }
        }

        // Lo último antes de confirmar: si el cobro falla, no queda nada a medias. Si cobra y falla
        // el commit, sigue pendiente con el importe cobrado; el reintento vuelve a cobrar y Stripe lo
        // trata como éxito (ya cobrado), así que nunca se cobra dos veces. Y si en vez de eso se
        // rechaza o caduca, se suelta con releaseOrRefund, que reembolsa lo ya cobrado (tarea #781,
        // ADR 0003 punto 8). Generado con asistencia de IA – revisado por Alex, 14/12/2026
        if (extension.paymentReference) {
          await capture(extension.paymentReference);
        }

        return {
          outcome: 'accepted',
          newEndDate: extension.newEndDate,
          releaseReferences,
          rejected,
        };
      },
      { timeout: DECISION_TIMEOUT_MS },
    );
  } catch (error) {
    if (error instanceof ReservationChanged) {
      return { outcome: 'not_pending' };
    }
    throw error;
  }
}

// Transición única: solo cambia si sigue pendiente, aunque lleguen dos peticiones a la vez. `release`
// suelta el bloqueo antes de confirmar: si lanza, se deshace todo y sigue pendiente. Una vencida se
// rechaza igual (el dinero acaba igual: liberado). Devuelve false si no había ninguna pendiente.
export function rejectExtensionIfPending(
  reservationId: string,
  now: Date,
  release: (reference: string) => Promise<void>,
): Promise<boolean> {
  return prisma.$transaction(
    async (transaction) => {
      const extension = await transaction.rentalExtension.findFirst({
        where: { reservationId, status: 'pending' },
        select: { id: true, paymentReference: true },
      });
      if (!extension) {
        return false;
      }
      const { count } = await transaction.rentalExtension.updateMany({
        where: { id: extension.id, status: 'pending' },
        data: { status: 'rejected', respondedAt: now },
      });
      if (count !== 1) {
        return false;
      }
      if (extension.paymentReference) {
        // Si se libera y luego falla el commit, el reintento vuelve a liberar: Stripe lo trata como
        // éxito (ya cancelado). `release` es releaseOrRefund: si se cobró al aceptar y falló el
        // commit, lo reembolsa (tarea #781).
        await release(extension.paymentReference);
      }
      return true;
    },
    { timeout: DECISION_TIMEOUT_MS },
  );
}
