// Notificaciones de la campana (US-06.03, #71).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { NotificationType } from '@prisma/client';
import { prisma } from './prisma.js';

const notificationSelect = {
  id: true,
  type: true,
  message: true,
  read: true,
  createdAt: true,
  reservationId: true,
  // Para saber si quien la recibe es el arrendatario o el propietario y llevarle a su pestaña.
  reservation: { select: { renterId: true } },
} as const;

export function insertNotifications(
  rows: {
    userId: string;
    type: NotificationType;
    message: string;
    reservationId: string | null;
  }[],
) {
  return prisma.notification.createManyAndReturn({
    data: rows,
    select: { ...notificationSelect, userId: true },
  });
}

export function findLatestNotifications(userId: string, take: number) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
    select: notificationSelect,
  });
}

export function countUnreadNotifications(userId: string) {
  return prisma.notification.count({ where: { userId, read: false } });
}

// Devuelve false si no existe o es de otro usuario: para quien la pide es lo mismo.
export async function markNotificationRead(
  userId: string,
  id: string,
): Promise<boolean> {
  const { count } = await prisma.notification.updateMany({
    where: { id, userId },
    data: { read: true },
  });
  return count > 0;
}
