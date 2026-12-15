// Incidencias de un alquiler (US-09.01, #76, tarea #456).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 28/11/2026
import type { DepositStatus, IncidentType } from '@prisma/client';
import { prisma } from './prisma.js';

// Lo necesario para decidir si el usuario puede abrir una incidencia en esta reserva.
export function findReservationForIncident(reservationId: string) {
  return prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      status: true,
      renterId: true,
      // Su nombre es para el aviso al propietario cuando la abre el arrendatario (US-09.04).
      renter: { select: { username: true } },
      // El título y el nombre del propietario son para el aviso al arrendatario.
      item: {
        select: {
          ownerId: true,
          title: true,
          owner: { select: { username: true } },
        },
      },
      delivery: { select: { returnedAt: true } },
      incident: { select: { id: true } },
      payment: { select: { depositStatus: true } },
    },
  });
}

// Si la fianza ya se ha liberado o devuelto: ya no queda nada que retener con una incidencia.
export function isDepositReleased(
  status: DepositStatus | null | undefined,
): boolean {
  return status === 'released' || status === 'returned';
}

export class DepositAlreadyReleased extends Error {}

// Crea la incidencia. Bloquea antes el pago, como releaseDeposit: si la fianza se está liberando a
// la vez, espera, y si ya se ha liberado no la abre (lanza DepositAlreadyReleased). Una segunda
// incidencia en la misma reserva choca con el índice único (P2002).
export function createIncident(data: {
  reservationId: string;
  openedById: string;
  type: IncidentType;
  description: string;
}) {
  return prisma.$transaction(async (transaction) => {
    await transaction.$executeRaw`SELECT id FROM "pago" WHERE "reserva_id" = ${data.reservationId}::uuid FOR UPDATE`;
    const payment = await transaction.payment.findUnique({
      where: { reservationId: data.reservationId },
      select: { depositStatus: true },
    });
    if (isDepositReleased(payment?.depositStatus)) {
      throw new DepositAlreadyReleased();
    }
    return transaction.incident.create({ data });
  });
}
