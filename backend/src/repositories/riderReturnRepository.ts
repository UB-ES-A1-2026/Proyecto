// Tarea #770: devolución con rider (US-05.10, #733). Pedirla y cancelarla; US-10.05 (#734) añade
// aquí aceptarla, avanzar sus pasos y el cobro.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma } from '@prisma/client';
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
