import { prisma } from '../../src/repositories/prisma.js';
import { todayInSpain } from '../../src/services/reservationService.js';

// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 02/11/2026

// Crea una reserva directamente en la BD de tests. Las fechas van en formato «AAAA-MM-DD».
export async function createTestReservation(
  itemId: string,
  renterId: string,
  overrides: Partial<{
    startDate: string;
    endDate: string;
    totalPrice: number;
    status:
      | 'pending'
      | 'accepted'
      | 'rejected'
      | 'cancelled'
      | 'paid'
      | 'in_progress'
      | 'finished';
  }> = {},
) {
  return prisma.reservation.create({
    data: {
      itemId,
      renterId,
      startDate: new Date(overrides.startDate ?? '2036-12-01'),
      endDate: new Date(overrides.endDate ?? '2036-12-03'),
      totalPrice: overrides.totalPrice ?? 15,
      status: overrides.status ?? 'pending',
    },
  });
}

// «AAAA-MM-DD» de dentro de `days` días en España. El objeto solo se entrega desde la fecha de
// inicio (bug #737): los tests que lo entregan empiezan hoy.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function dayInSpain(days = 0): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
