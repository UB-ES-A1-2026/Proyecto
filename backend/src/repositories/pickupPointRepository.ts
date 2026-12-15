// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
import { prisma } from './prisma.js';

export function listPickupPoints() {
  return prisma.pickupPoint.findMany();
}

export function findPickupPointById(id: string) {
  return prisma.pickupPoint.findUnique({ where: { id } });
}

// Los puntos de recogida para elegir en la pantalla del armario (US-05.07, #591), por nombre.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
export function listPickupPointsByName() {
  return prisma.pickupPoint.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, address: true },
  });
}
