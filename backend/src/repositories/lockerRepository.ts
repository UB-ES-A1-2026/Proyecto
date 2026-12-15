// Armario del punto de recogida (US-05.03, #68 · tarea #646). Contrato en el comentario de Kai en #68.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { LockerLeg, Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

const lockerUseSelect = {
  id: true,
  leg: true,
  assignedAt: true,
  expiresAt: true,
  depositedAt: true,
  locker: {
    select: {
      number: true,
      // El id va en la URL del QR (US-05.07, #591).
      pickupPoint: { select: { id: true, name: true, address: true } },
    },
  },
} satisfies Prisma.LockerUseSelect;

export type ActiveLockerUse = Prisma.LockerUseGetPayload<{
  select: typeof lockerUseSelect;
}>;

// El uso de la taquilla que la entrega tiene en marcha, o null. Sin `leg`, el de cualquier tramo
// (nunca hay dos a la vez: «Ya tengo el objeto» cierra el de la ida antes de que empiece la vuelta).
// Puede estar caducado: lo decide el service con la hora.
export function findActiveLockerUse(
  deliveryId: string,
  leg?: LockerLeg,
): Promise<ActiveLockerUse | null> {
  return prisma.lockerUse.findFirst({
    where: { deliveryId, active: true, ...(leg && { leg }) },
    orderBy: { assignedAt: 'desc' },
    select: lockerUseSelect,
  });
}

export type AssignResult =
  { kind: 'assigned'; use: ActiveLockerUse } | { kind: 'full' };

// Guarda una taquilla para la entrega: la libre de número más bajo del punto. Si la entrega ya tiene
// una (sin caducar), devuelve esa. Bloquea la fila del punto, así dos peticiones del mismo punto van
// una detrás de otra y nunca se llevan la misma taquilla; los índices únicos lo garantizan igualmente.
// Antes suelta las asignaciones caducadas del punto: la caducidad se aplica aquí, sin tareas
// programadas, y la taquilla queda «liberada» a la hora en que caducó.
export function assignLocker(
  deliveryId: string,
  pickupPointId: string,
  leg: LockerLeg,
  now: Date,
  expiresAt: Date,
): Promise<AssignResult> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM punto_recogida WHERE id = ${pickupPointId}::uuid FOR UPDATE`;
    await transaction.$executeRaw`
      UPDATE uso_taquilla
      SET liberada_en = caduca_en, activa = NULL
      WHERE activa
        AND depositada_en IS NULL
        AND caduca_en <= ${now}
        AND (
          entrega_id = ${deliveryId}::uuid
          OR taquilla_id IN (SELECT id FROM taquilla WHERE punto_recogida_id = ${pickupPointId}::uuid)
        )`;

    const current = await transaction.lockerUse.findFirst({
      where: { deliveryId, leg, active: true },
      select: lockerUseSelect,
    });
    if (current) return { kind: 'assigned', use: current };

    const [free] = await transaction.$queryRaw<{ id: string }[]>`
      SELECT t.id
      FROM taquilla t
      WHERE t.punto_recogida_id = ${pickupPointId}::uuid
        AND NOT EXISTS (SELECT 1 FROM uso_taquilla u WHERE u.taquilla_id = t.id AND u.activa)
      ORDER BY t.numero
      LIMIT 1`;
    if (!free) return { kind: 'full' };

    const use = await transaction.lockerUse.create({
      data: {
        lockerId: free.id,
        deliveryId,
        leg,
        assignedAt: now,
        expiresAt,
      },
      select: lockerUseSelect,
    });
    return { kind: 'assigned', use };
  });
}

// «Ya lo he dejado». Solo si sigue guardada, sin caducar y vacía: con un doble clic o dos peticiones
// a la vez, la segunda no la encuentra y devuelve false.
export async function markLockerDeposited(
  useId: string,
  now: Date,
): Promise<boolean> {
  const { count } = await prisma.lockerUse.updateMany({
    where: {
      id: useId,
      active: true,
      depositedAt: null,
      expiresAt: { gt: now },
    },
    data: { depositedAt: now },
  });
  return count === 1;
}

// «Ya no lo dejaré en el armario»: suelta la taquilla, solo si sigue guardada y vacía.
export async function releaseLockerUse(
  useId: string,
  now: Date,
): Promise<boolean> {
  const { count } = await prisma.lockerUse.updateMany({
    where: {
      id: useId,
      active: true,
      depositedAt: null,
      expiresAt: { gt: now },
    },
    data: { releasedAt: now, active: null },
  });
  return count === 1;
}

// Saca el objeto de la taquilla (reserva cancelada con el objeto dentro).
export async function withdrawLockerUse(
  useId: string,
  now: Date,
): Promise<boolean> {
  const { count } = await prisma.lockerUse.updateMany({
    where: { id: useId, active: true, depositedAt: { not: null } },
    data: { withdrawnAt: now, active: null },
  });
  return count === 1;
}

// Para «Recibidas»: de esas reservas, las que tienen un objeto en el armario que el propietario
// tiene que sacar. En US-05.03, las canceladas con el objeto ya dentro de la taquilla de la ida; en
// US-05.08 (#650), las que tienen el objeto ya devuelto en la taquilla de la vuelta: finalizadas
// desde el bug #738 (en curso, las que se dejaron antes del arreglo).
export async function findReservationsWithLockerToCollect(
  reservationIds: string[],
): Promise<Set<string>> {
  if (reservationIds.length === 0) return new Set();
  const uses = await prisma.lockerUse.findMany({
    where: {
      active: true,
      depositedAt: { not: null },
      delivery: { reservationId: { in: reservationIds } },
      OR: [
        { leg: 'outbound', delivery: { reservation: { status: 'cancelled' } } },
        {
          leg: 'inbound',
          delivery: {
            reservation: { status: { in: ['in_progress', 'finished'] } },
          },
        },
      ],
    },
    select: { delivery: { select: { reservationId: true } } },
  });
  return new Set(uses.map(({ delivery }) => delivery.reservationId));
}

class LockerConflict extends Error {}

// Bug #738: el arrendatario deja el objeto en la taquilla de la vuelta («Ya lo he dejado») y eso
// cuenta como devuelto, como «He devuelto el objeto»: la reserva pasa a «Finalizada» y la entrega
// guarda la hora de la devolución, que es la del depósito; desde ahí cuentan las 48 h de la fianza.
// El propietario lo saca después con el código (withdrawReturnWithCode, tarea #679) sin cambiar
// ningún estado. Todo en la misma
// transacción; false, sin cambiar nada, si otra petición se ha adelantado o la taquilla ha caducado.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function depositReturnAndFinish(
  useId: string,
  reservationId: string,
  at: Date,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const use = await transaction.lockerUse.updateMany({
        where: {
          id: useId,
          leg: 'inbound',
          active: true,
          depositedAt: null,
          expiresAt: { gt: at },
        },
        data: { depositedAt: at },
      });
      const reservation = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'in_progress' },
        data: { status: 'finished' },
      });
      const delivery = await transaction.delivery.updateMany({
        where: { reservationId, status: 'delivered', returnedAt: null },
        data: { returnedAt: at },
      });
      if (use.count !== 1 || reservation.count !== 1 || delivery.count !== 1) {
        throw new LockerConflict();
      }
      return true;
    });
  } catch (error) {
    if (error instanceof LockerConflict) return false;
    throw error;
  }
}

// Cierra los usos en marcha de la entrega de una reserva dentro de otra transacción: lo que estaba
// dentro queda retirado y lo que solo estaba guardado, liberado. Con `onlyEmpty`, solo libera (al
// cancelar, el objeto que ya está dentro lo saca después el propietario).
export async function settleLockerUses(
  transaction: Prisma.TransactionClient,
  reservationId: string,
  at: Date,
  { onlyEmpty = false }: { onlyEmpty?: boolean } = {},
): Promise<void> {
  if (!onlyEmpty) {
    await transaction.lockerUse.updateMany({
      where: {
        delivery: { reservationId },
        active: true,
        depositedAt: { not: null },
      },
      data: { withdrawnAt: at, active: null },
    });
  }
  await transaction.lockerUse.updateMany({
    where: { delivery: { reservationId }, active: true, depositedAt: null },
    data: { releasedAt: at, active: null },
  });
}

// Código para abrir la taquilla (US-05.07, #591 · tarea #668)
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

// Guarda el hash del código nuevo y sustituye al anterior. Solo con el objeto dentro y sin sacar:
// false si ya no lo está.
export async function setLockerCode(
  useId: string,
  codeHash: string,
  codeExpiresAt: Date,
): Promise<boolean> {
  const { count } = await prisma.lockerUse.updateMany({
    where: {
      id: useId,
      active: true,
      depositedAt: { not: null },
      withdrawnAt: null,
    },
    data: { codeHash, codeExpiresAt },
  });
  return count === 1;
}

export type LockerUseWithCode = {
  id: string;
  leg: LockerLeg;
  codeHash: string;
  lockerNumber: number;
  reservationId: string;
};

// Los usos de las taquillas del punto que se pueden abrir ahora con un código: objeto dentro, código
// sin caducar y la reserva en el estado de su tramo (en la ida, pagada; en la vuelta, finalizada o,
// si se dejó antes del bug #738, en curso: tarea #679). Como mucho uno por taquilla.
export async function findLockerUsesWithCode(
  pickupPointId: string,
  now: Date,
): Promise<LockerUseWithCode[]> {
  const uses = await prisma.lockerUse.findMany({
    where: {
      active: true,
      depositedAt: { not: null },
      withdrawnAt: null,
      codeHash: { not: null },
      codeExpiresAt: { gt: now },
      locker: { pickupPointId },
      OR: [
        { leg: 'outbound', delivery: { reservation: { status: 'paid' } } },
        {
          leg: 'inbound',
          delivery: {
            reservation: { status: { in: ['in_progress', 'finished'] } },
          },
        },
      ],
    },
    select: {
      id: true,
      leg: true,
      codeHash: true,
      locker: { select: { number: true } },
      delivery: { select: { reservationId: true } },
    },
  });
  return uses.map((use) => ({
    id: use.id,
    leg: use.leg,
    codeHash: use.codeHash ?? '',
    lockerNumber: use.locker.number,
    reservationId: use.delivery.reservationId,
  }));
}

class LockerOpenConflict extends Error {}

// Abrir la taquilla de la ida con el código, todo en una transacción: el uso queda retirado y sin
// código, y la entrega pasa a «Entregada» y la reserva a «En curso», como con «Ya tengo el objeto».
// El UPDATE solo encuentra el uso si sigue sin retirar y con el código vigente: si llegan dos
// peticiones a la vez, solo una gana. false si ha perdido o la reserva ya no estaba pagada.
// Tarea #668 (revisión de seguridad): solo con el MISMO hash que se ha comprobado. Si entre la
// comprobación con bcrypt y el UPDATE se ha pedido un código nuevo (el hash cambia) o lo ha usado otra
// petición, el UPDATE no encuentra nada y el código viejo no abre.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function withdrawOutboundWithCode(
  useId: string,
  reservationId: string,
  at: Date,
  verifiedHash: string,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const use = await transaction.lockerUse.updateMany({
        where: {
          id: useId,
          leg: 'outbound',
          active: true,
          withdrawnAt: null,
          codeHash: verifiedHash,
          codeExpiresAt: { gt: at },
        },
        data: {
          withdrawnAt: at,
          active: null,
          codeHash: null,
          codeExpiresAt: null,
        },
      });
      if (use.count !== 1) return false;
      const delivery = await transaction.delivery.updateMany({
        where: { reservationId, status: 'pending' },
        data: { status: 'delivered', deliveredAt: at },
      });
      const reservation = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'paid' },
        data: { status: 'in_progress' },
      });
      if (delivery.count !== 1 || reservation.count !== 1) {
        // Deshace la retirada: la taquilla sigue con el objeto y el código.
        throw new LockerOpenConflict();
      }
      return true;
    });
  } catch (error) {
    if (error instanceof LockerOpenConflict) return false;
    throw error;
  }
}

// Abrir la taquilla de la vuelta con el código (US-05.09, #593 · tarea #679), en una transacción y
// con las mismas defensas que la ida: el UPDATE solo encuentra el uso de la vuelta si sigue dentro,
// con el MISMO hash comprobado y sin caducar, así que de dos peticiones a la vez solo gana una.
// Desde el bug #738 el alquiler ya está «Finalizada» desde el depósito: solo queda libre la
// taquilla y no cambia la hora de la devolución (las 48 h cuentan desde que se dejó). Si se dejó
// antes del arreglo (reserva aún en curso), finaliza ahora, como hacía la recogida de US-05.08.
// false, sin cambiar nada, si ha perdido o la reserva no está en ninguno de esos dos estados.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function withdrawReturnWithCode(
  useId: string,
  reservationId: string,
  at: Date,
  verifiedHash: string,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const use = await transaction.lockerUse.updateMany({
        where: {
          id: useId,
          leg: 'inbound',
          active: true,
          depositedAt: { not: null },
          withdrawnAt: null,
          codeHash: verifiedHash,
          codeExpiresAt: { gt: at },
        },
        data: {
          withdrawnAt: at,
          active: null,
          codeHash: null,
          codeExpiresAt: null,
        },
      });
      if (use.count !== 1) return false;
      const finishedNow = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'in_progress' },
        data: { status: 'finished' },
      });
      if (finishedNow.count === 1) {
        const delivery = await transaction.delivery.updateMany({
          where: { reservationId, status: 'delivered', returnedAt: null },
          data: { returnedAt: at },
        });
        if (delivery.count !== 1) throw new LockerOpenConflict();
      } else if (
        (await transaction.reservation.count({
          where: { id: reservationId, status: 'finished' },
        })) !== 1
      ) {
        // Deshace la retirada: la taquilla sigue con el objeto y el código.
        throw new LockerOpenConflict();
      }
      return true;
    });
  } catch (error) {
    if (error instanceof LockerOpenConflict) return false;
    throw error;
  }
}
