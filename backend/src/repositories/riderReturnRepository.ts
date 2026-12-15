// Tarea #770: devolución con rider (US-05.10, #733). Pedirla y cancelarla; US-10.05 (#734) añade
// aquí aceptarla, avanzar sus pasos y el cobro.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma, type DeliveryStatus } from '@prisma/client';
import { prisma } from './prisma.js';

export type NewRiderReturn = {
  reservationId: string;
  pickupAddress: string;
  pickupNeighborhood: string;
  fee: string;
  code: string;
  requestedAt: Date;
};

export type CreateReturnResult = 'created' | 'not_in_progress' | 'duplicate';

// Crea la petición «Buscando rider». Lee la reserva «En curso» con FOR SHARE: si a la vez el
// arrendatario marca «He devuelto el objeto», uno espera al otro y nunca queda una petición en un
// alquiler finalizado. El UNIQUE de reserva_id para la segunda petición, también con un doble clic.
export async function createReturn(
  data: NewRiderReturn,
): Promise<CreateReturnResult> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const inProgress = await transaction.$queryRaw<{ id: string }[]>`
        SELECT id FROM "reserva"
        WHERE id = ${data.reservationId}::uuid AND estado = 'en_curso'
        FOR SHARE`;
      if (inProgress.length === 0) return 'not_in_progress' as const;
      await transaction.riderReturn.create({ data });
      return 'created' as const;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return 'duplicate';
    }
    throw error;
  }
}

// «Ya no necesito rider»: borra la petición solo si ningún rider la ha aceptado. Si uno la acepta a
// la vez, el bloqueo de la fila ordena las dos y la que llega tarde no cambia nada (false).
export async function deletePendingReturn(
  reservationId: string,
): Promise<boolean> {
  const { count } = await prisma.riderReturn.deleteMany({
    where: { reservationId, status: 'pending', riderId: null },
  });
  return count === 1;
}

// Tarea #775 (US-10.05, #734): la vuelta como trabajo del rider. Aceptarla, avanzar sus pasos, el
// código del propietario y la transacción final. Generado con asistencia de IA – revisado por Alex, 14/12/2026

// Lo que necesita cada vuelta en las listas del rider: la dirección de recogida es la del
// arrendatario (`direccion_recogida`) y la de entrega, la del objeto.
const returnJobSelect = {
  reservationId: true,
  status: true,
  riderId: true,
  fee: true,
  pickupAddress: true,
  pickupNeighborhood: true,
  requestedAt: true,
  deliveredAt: true,
  reservation: {
    select: {
      renterId: true,
      item: {
        select: {
          id: true,
          title: true,
          ownerId: true,
          neighborhood: true,
          address: true,
        },
      },
    },
  },
} satisfies Prisma.RiderReturnSelect;

export type ReturnJobRecord = Prisma.RiderReturnGetPayload<{
  select: typeof returnJobSelect;
}>;

// Vueltas que busca rider: sin rider, con el alquiler en curso y nunca las del propio rider (su
// objeto o su reserva). No se filtran por fecha: son «ahora».
export function findAvailableReturnJobs(
  riderId: string,
): Promise<ReturnJobRecord[]> {
  return prisma.riderReturn.findMany({
    where: {
      status: 'pending',
      riderId: null,
      reservation: {
        status: 'in_progress',
        renterId: { not: riderId },
        item: { ownerId: { not: riderId } },
      },
    },
    select: returnJobSelect,
  });
}

// Las vueltas que el rider ha aceptado y aún no ha entregado.
export function findReturnJobsOfRider(
  riderId: string,
): Promise<ReturnJobRecord[]> {
  return prisma.riderReturn.findMany({
    where: {
      riderId,
      status: { not: 'delivered' },
      reservation: { status: 'in_progress' },
    },
    select: returnJobSelect,
  });
}

// Las vueltas que el rider ya ha entregado, para «Hechas» y las ganancias.
export function findDeliveredReturnJobsOfRider(
  riderId: string,
): Promise<ReturnJobRecord[]> {
  return prisma.riderReturn.findMany({
    where: { riderId, status: 'delivered' },
    select: returnJobSelect,
  });
}

export function findReturnJob(
  reservationId: string,
): Promise<ReturnJobRecord | null> {
  return prisma.riderReturn.findUnique({
    where: { reservationId },
    select: returnJobSelect,
  });
}

// Asigna la vuelta al rider si sigue sin rider, como claimJob con la ida: un único UPDATE
// condicional, y dos riders a la vez nunca se la llevan los dos. Lee la reserva «En curso» con FOR
// SHARE: «He devuelto el objeto» (markReturned) bloquea la reserva antes de borrar la petición, así
// que una de las dos espera a la otra. Si el arrendatario la cancela a la vez, la fila ya no está.
// Ni el arrendatario ni el propietario pueden aceptarla, tampoco aquí.
export async function claimReturnJob(
  reservationId: string,
  riderId: string,
  now: Date,
): Promise<boolean> {
  const claimed = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE devolucion_rider
    SET rider_id = ${riderId}::uuid, estado = 'asignada', asignada_en = ${now}
    WHERE reserva_id = ${reservationId}::uuid
      AND rider_id IS NULL
      AND estado = 'pendiente'
      AND EXISTS (
        SELECT 1
        FROM reserva
        JOIN objeto ON objeto.id = reserva.objeto_id
        WHERE reserva.id = devolucion_rider.reserva_id
          AND reserva.estado = 'en_curso'
          AND reserva.arrendatario_id <> ${riderId}::uuid
          AND objeto.propietario_id <> ${riderId}::uuid
        FOR SHARE OF reserva
      )
    RETURNING id`;

  return claimed.length === 1;
}

// Hora de cada paso del rider antes de entregarla.
const RETURN_STEP_TIME = {
  picked_up: 'pickedUpAt',
  on_the_way: 'onTheWayAt',
} as const;

// Pasa la vuelta de `from` a `to` solo si sigue en `from` y es de este rider: con un doble clic, la
// segunda petición no cambia nada y devuelve false.
export async function moveReturn(
  reservationId: string,
  riderId: string,
  from: DeliveryStatus,
  to: keyof typeof RETURN_STEP_TIME,
  at: Date,
): Promise<boolean> {
  const { count } = await prisma.riderReturn.updateMany({
    where: { reservationId, riderId, status: from },
    data: { status: to, [RETURN_STEP_TIME[to]]: at },
  });
  return count === 1;
}

// Comprueba el código del propietario y cuenta el intento fallido en una sola sentencia, como la ida
// tras el bug #740: con muchas peticiones a la vez nunca se comparan más de `maxAttempts` códigos.
// null si ya estaba bloqueado (o la vuelta no es de este rider o no va de camino).
export async function checkReturnCode(
  reservationId: string,
  riderId: string,
  code: string,
  maxAttempts: number,
): Promise<{ matches: boolean; attempts: number } | null> {
  const rows = await prisma.$queryRaw<{ matches: boolean; attempts: number }[]>`
    UPDATE devolucion_rider
    SET intentos_codigo = CASE
      WHEN codigo = ${code} THEN intentos_codigo
      ELSE intentos_codigo + 1
    END
    WHERE reserva_id = ${reservationId}::uuid
      AND rider_id = ${riderId}::uuid
      AND estado = 'en_camino'
      AND intentos_codigo < ${maxAttempts}
    RETURNING COALESCE(codigo = ${code}, false) AS matches,
      intentos_codigo::int AS attempts`;
  return rows[0] ?? null;
}

// Código nuevo del propietario: sustituye al anterior y vuelve a dar los intentos. Solo si la
// vuelta aún no se ha entregado.
export async function renewReturnCode(
  reservationId: string,
  code: string,
): Promise<boolean> {
  const { count } = await prisma.riderReturn.updateMany({
    where: { reservationId, status: { not: 'delivered' } },
    data: { code, codeAttempts: 0 },
  });
  return count === 1;
}

class ReturnConflict extends Error {}

// «Devuelta»: la vuelta pasa a «Entregada», la reserva de «En curso» a «Finalizada» y la entrega
// guarda `devuelta_en`, todo en la misma transacción. Es lo mismo que «He devuelto el objeto»
// (markReturned): `devuelta_en` es lo que miran la fianza a las 48 h, las incidencias y las fotos
// de la devolución. En el mismo orden que markReturned (primero la reserva) para que nunca se
// esperen la una a la otra. Si alguna cuenta no es 1, deshace y devuelve false.
export async function markReturnDeliveredAndFinish(
  reservationId: string,
  riderId: string,
  at: Date,
): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const reservation = await transaction.reservation.updateMany({
        where: { id: reservationId, status: 'in_progress' },
        data: { status: 'finished' },
      });
      const delivery = await transaction.delivery.updateMany({
        where: { reservationId, status: 'delivered', returnedAt: null },
        data: { returnedAt: at },
      });
      const riderReturn = await transaction.riderReturn.updateMany({
        where: { reservationId, riderId, status: 'on_the_way' },
        data: { status: 'delivered', deliveredAt: at },
      });
      if (
        reservation.count !== 1 ||
        delivery.count !== 1 ||
        riderReturn.count !== 1
      ) {
        throw new ReturnConflict();
      }
      return true;
    });
  } catch (error) {
    if (error instanceof ReturnConflict) return false;
    throw error;
  }
}

// La referencia del pago del alquiler, con la tarjeta guardada para cobrar la tarifa. null si es de
// demo (sin pago) o no hay.
export async function findRentalReference(
  reservationId: string,
): Promise<string | null> {
  const payment = await prisma.payment.findUnique({
    where: { reservationId },
    select: { rentalReference: true },
  });
  return payment?.rentalReference ?? null;
}

// Guarda el cobro de la tarifa, solo la primera vez.
export async function saveReturnCharge(
  reservationId: string,
  reference: string,
): Promise<boolean> {
  const { count } = await prisma.riderReturn.updateMany({
    where: { reservationId, status: 'delivered', chargeReference: null },
    data: { chargeReference: reference },
  });
  return count === 1;
}
