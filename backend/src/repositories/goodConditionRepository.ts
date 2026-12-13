// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
import { prisma } from './prisma.js';

// Lo que hace falta para avisar al arrendatario de «Ha vuelto en buen estado» (US-09.05, #477):
// a quién, de qué objeto, quién lo dice y cómo ha quedado la fianza.
export function findGoodConditionNotice(reservationId: string) {
  return prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      renterId: true,
      item: { select: { title: true, owner: { select: { username: true } } } },
      payment: { select: { depositStatus: true } },
    },
  });
}
