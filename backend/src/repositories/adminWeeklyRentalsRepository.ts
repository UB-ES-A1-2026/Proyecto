// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { ReservationStatus } from '@prisma/client';
import { prisma } from './prisma.js';

// Alquileres por semana del Resumen (US-11.07, #669). Un alquiler es una reserva pagada, en curso o
// finalizada, igual que en las cifras de US-11.02: las pendientes, las aceptadas sin pagar, las
// rechazadas, las canceladas (aunque se pagaran) y las caducadas no cuentan.
const RENTAL_STATUSES: ReservationStatus[] = [
  'paid',
  'in_progress',
  'finished',
];

// Fecha de inicio de los alquileres que empiezan entre `from` y `to`, las dos incluidas.
// `fecha_inicio` es solo fecha: se compara con fechas a medianoche UTC, sin horas.
export function findRentalStartDates(from: Date, to: Date) {
  return prisma.reservation.findMany({
    where: {
      status: { in: RENTAL_STATUSES },
      startDate: { gte: from, lte: to },
    },
    select: { startDate: true },
  });
}
