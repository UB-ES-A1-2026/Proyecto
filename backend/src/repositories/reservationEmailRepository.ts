// Datos de una reserva para sus correos (US-06.04, #472): solo lo que cabe en el correo.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { prisma } from './prisma.js';

export function findReservationForEmail(reservationId: string) {
  return prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      item: {
        select: {
          title: true,
          owner: { select: { username: true, email: true } },
        },
      },
      renter: { select: { username: true, email: true } },
    },
  });
}
