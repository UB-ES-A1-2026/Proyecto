// Valoraciones (US-08.01, #295).
// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 15/11/2026
import { Prisma, type RatingType } from '@prisma/client';
import { prisma } from './prisma.js';

// Lo que hace falta saber de un alquiler para decidir si se puede valorar.
export function findReservationForRating(id: string) {
  return prisma.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      renterId: true,
      // Para el aviso de la campana a quien valoran (US-06.03).
      renter: { select: { id: true, username: true } },
      item: {
        select: {
          ownerId: true,
          title: true,
          owner: { select: { id: true, username: true } },
        },
      },
    },
  });
}

// Guarda la valoración. Devuelve null si el autor ya había valorado este alquiler: lo impide la
// clave única (reserva_id, autor_id), así que también funciona con un doble clic.
export async function insertRating(data: {
  reservationId: string;
  authorId: string;
  ratedUserId: string;
  type: RatingType;
  score: number;
  comment: string | null;
}) {
  try {
    return await prisma.rating.create({
      data,
      select: {
        id: true,
        reservationId: true,
        type: true,
        score: true,
        comment: true,
        createdAt: true,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return null;
    }
    throw error;
  }
}
// Media y número de las valoraciones que ha recibido un usuario (US-08.02, #298): como
// propietario (las de tipo alquiler) y como arrendatario (las de tipo usuario). La media es
// null si no tiene ninguna.
export async function findRatingStats(ratedUserId: string) {
  const { _avg, _count } = await prisma.rating.aggregate({
    where: { ratedUserId },
    _avg: { score: true },
    _count: { _all: true },
  });

  return { average: _avg.score, count: _count._all };
}
