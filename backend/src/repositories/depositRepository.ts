// Pagos con la fianza pendiente de retener o cobrar (US-07.01, T10 #285).
// Generado con asistencia de IA (Claude) – revisado por Maxim Jaume, 17/11/2026
import { prisma } from './prisma.js';

// Pagos con la fianza «pendiente» de reservas pagadas del usuario (como arrendatario o propietario)
// que empiezan hasta la fecha dada (inclusive).
export function findPendingDeposits(userId: string, startsOnOrBefore: Date) {
  return prisma.payment.findMany({
    where: {
      depositStatus: 'pending',
      depositReference: null,
      rentalReference: { not: null },
      reservation: {
        status: { in: ['paid', 'in_progress'] },
        startDate: { lte: startsOnOrBefore },
        OR: [{ renterId: userId }, { item: { ownerId: userId } }],
      },
    },
    select: {
      id: true,
      depositAmount: true,
      rentalReference: true,
      reservation: { select: { startDate: true, endDate: true } },
    },
  });
}

// Guarda la referencia solo si nadie se ha adelantado (la fianza sigue pendiente).
export async function saveDeposit(
  paymentId: string,
  reference: string,
  status: 'held' | 'collected',
): Promise<boolean> {
  const { count } = await prisma.payment.updateMany({
    where: { id: paymentId, depositStatus: 'pending', depositReference: null },
    data: { depositReference: reference, depositStatus: status },
  });
  return count === 1;
}

// La referencia de la fianza que hay guardada ahora (null si no hay ninguna o el pago no existe).
export async function findDepositReference(
  paymentId: string,
): Promise<string | null> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { depositReference: true },
  });
  return payment?.depositReference ?? null;
}

// Reservas del usuario (como arrendatario o propietario) devueltas antes de `returnedBefore` cuya
// fianza sigue sin liberar y sin incidencia abierta (US-09.01, #456).
export async function findReturnedDepositsToRelease(
  userId: string,
  returnedBefore: Date,
): Promise<string[]> {
  const reservations = await prisma.reservation.findMany({
    where: {
      status: 'finished',
      OR: [{ renterId: userId }, { item: { ownerId: userId } }],
      delivery: { returnedAt: { not: null, lte: returnedBefore } },
      payment: { depositStatus: { in: ['pending', 'held', 'collected'] } },
      NOT: { incident: { status: 'open' } },
    },
    select: { id: true },
  });
  return reservations.map(({ id }) => id);
}

// El pago de una reserva con lo necesario para retener su fianza antes de entregar el objeto (bug
// #737). null si la reserva no tiene pago.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function findDepositForHandover(reservationId: string) {
  return prisma.payment.findUnique({
    where: { reservationId },
    select: {
      id: true,
      depositStatus: true,
      depositReference: true,
      depositAmount: true,
      rentalReference: true,
      reservation: { select: { startDate: true, endDate: true } },
    },
  });
}
