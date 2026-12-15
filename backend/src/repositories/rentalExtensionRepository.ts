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
