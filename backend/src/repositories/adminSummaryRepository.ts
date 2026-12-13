// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { ReservationStatus } from '@prisma/client';
import { prisma } from './prisma.js';

// Cifras del Resumen del panel (US-11.02, #636). Un alquiler es una reserva pagada, en curso o
// finalizada: las pendientes, las aceptadas sin pagar del flujo antiguo, las rechazadas, las
// canceladas (aunque se pagaran) y las caducadas no cuentan.
export const RENTAL_STATUSES: ReservationStatus[] = [
  'paid',
  'in_progress',
  'finished',
];

export async function summarizeRentals() {
  const [rentals, inProgress] = await prisma.$transaction([
    prisma.reservation.aggregate({
      where: { status: { in: RENTAL_STATUSES } },
      _count: { _all: true },
      _sum: { totalPrice: true },
    }),
    prisma.reservation.count({ where: { status: 'in_progress' } }),
  ]);

  return {
    rentals: rentals._count._all,
    rentalsInProgress: inProgress,
    // Solo el alquiler: la tarifa de entrega, la fianza y los reembolsos van en otras tablas.
    rentalVolume: rentals._sum.totalPrice,
  };
}
