// Notificaciones de la campana (US-06.03, #71, tarea S3-T7 #466). Las crean los services de las
// acciones que avisan (solicitar, aceptar, rechazar, cancelar, entrega, valorar) y, en el Sprint 3,
// las historias nuevas (US-05.04, US-05.05, US-09.01, US-09.05, US-11.04) y los correos de US-06.04.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { NotificationType } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  countUnreadNotifications,
  findLatestNotifications,
  insertNotifications,
  markNotificationRead,
} from '../repositories/notificationRepository.js';
import { publish } from './realtimeService.js';

// La campana enseña las más recientes; las antiguas no hacen falta para la demo ni para el uso.
export const MAX_NOTIFICATIONS = 50;

export const NOT_FOUND_MESSAGE = 'No existe esa notificación.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NotificationView {
  id: string;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: Date;
  reservationId: string | null;
  // La pantalla a la que lleva al pulsarla.
  link: string;
}

export interface MyNotifications {
  unreadCount: number;
  notifications: NotificationView[];
}

export interface NewNotification {
  userId: string;
  type: NotificationType;
  message: string;
  reservationId?: string | null;
}

interface StoredNotification {
  id: string;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: Date;
  reservationId: string | null;
  reservation: { renterId: string } | null;
}

// Lo que tiene que ver con la entrega va a «Ver entrega» (US-05.02); lo demás, a «Mis
// solicitudes», en la pestaña de quien la recibe y con la solicitud abierta.
function linkFor(userId: string, notification: StoredNotification): string {
  const { type, reservationId, reservation } = notification;
  // Tarea #764: los de la verificación de identidad no van de ninguna reserva (US-01.5 y US-11.06).
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  if (type === 'verification_requested') return '/admin/verificaciones';
  if (type === 'verification_approved' || type === 'verification_rejected') {
    return '/perfil';
  }
  if (!reservationId || !reservation) return '/mis-solicitudes';
  if (type === 'delivery_status') return `/entregas/${reservationId}`;
  const tab = reservation.renterId === userId ? 'enviadas' : 'recibidas';
  return `/mis-solicitudes?pestana=${tab}&solicitud=${reservationId}`;
}

function toView(
  userId: string,
  notification: StoredNotification,
): NotificationView {
  const { id, type, message, read, createdAt, reservationId } = notification;
  return {
    id,
    type,
    message,
    read,
    createdAt,
    reservationId,
    link: linkFor(userId, notification),
  };
}

// GET /api/notificaciones
export async function getMyNotifications(
  userId: string,
): Promise<MyNotifications> {
  const [notifications, unreadCount] = await Promise.all([
    findLatestNotifications(userId, MAX_NOTIFICATIONS),
    countUnreadNotifications(userId),
  ]);
  return {
    unreadCount,
    notifications: notifications.map((notification) =>
      toView(userId, notification),
    ),
  };
}

// PATCH /api/notificaciones/:id/leida. La de otro usuario es un 404, como si no existiera.
export async function markAsRead(userId: string, id: string): Promise<void> {
  if (!UUID_PATTERN.test(id) || !(await markNotificationRead(userId, id))) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'error desconocido';
}

// Guarda los avisos y los publica en el canal de tiempo real (ADR 0004) para que la campana
// cambie sin recargar. Devuelve si se han guardado (false = no se han podido guardar). Se llama DESPUÉS de guardar la acción y nunca la hace fallar: si algo va
// mal, se registra en el log y la acción sigue (el aviso es secundario).
export async function notify(
  notifications: NewNotification[],
): Promise<boolean> {
  if (notifications.length === 0) return true;
  let created: Awaited<ReturnType<typeof insertNotifications>>;
  try {
    created = await insertNotifications(
      notifications.map(({ userId, type, message, reservationId }) => ({
        userId,
        type,
        message,
        reservationId: reservationId ?? null,
      })),
    );
  } catch (error) {
    console.error(
      'No se han podido crear las notificaciones:',
      errorText(error),
    );
    return false;
  }

  // Ya están guardadas: si falla el aviso de uno, los demás lo reciben igual y lo ven al recargar.
  for (const { userId, ...notification } of created) {
    try {
      const unreadCount = await countUnreadNotifications(userId);
      publish([userId], 'notificacion.nueva', {
        unreadCount,
        notification: toView(userId, notification),
      });
    } catch (error) {
      console.error(
        'No se ha podido avisar en tiempo real de una notificación:',
        errorText(error),
      );
    }
  }
  return true;
}
