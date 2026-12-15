// Notificaciones de la campana (US-06.03, #71; tarea #481), con la API de #466 (Alex).
// Generado con asistencia de IA (Claude) – pendiente de revisión
// Mejora #717: el tipo de cada aviso. Generado con asistencia de IA – revisado por Max, 13/12/2026
import { apiRequest } from './apiClient';

// Los de NotificationType en backend/prisma/schema.prisma. Si la API manda uno nuevo, la campana
// lo enseña igual, con un título genérico (utils/notifications.ts).
export type NotificationType =
  | 'request_received'
  | 'request_accepted'
  | 'request_rejected'
  | 'request_cancelled'
  | 'delivery_status'
  | 'rating_received'
  | 'incident_opened'
  | 'delivery_no_rider'
  | 'delivery_offered'
  | 'delivery_chosen'
  | 'delivery_not_chosen'
  | 'incident_resolved'
  | 'deposit_released'
  // Tarea #779: avisos de la ampliación (US-04.06 y US-04.10). Generado con asistencia de IA – revisado por Max, 14/12/2026
  | 'extension_requested'
  | 'extension_accepted'
  | 'extension_rejected'
  // Tarea #765: avisos de la verificación de identidad (US-01.5 y US-11.06). Generado con asistencia
  // de IA – revisado por Max, 14/12/2026
  | 'verification_requested'
  | 'verification_approved'
  | 'verification_rejected';

export type Notification = {
  id: string;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: string;
  // La pantalla a la que lleva: la calcula la API.
  link: string;
};

export type MyNotifications = {
  // De todas, no solo de las 50 que llegan en la lista.
  unreadCount: number;
  // De la más reciente a la más antigua.
  notifications: Notification[];
};

// GET /api/notificaciones
export function getMyNotifications(token: string): Promise<MyNotifications> {
  return apiRequest<MyNotifications>('/notificaciones', { token });
}

// PATCH /api/notificaciones/:id/leida
export function markNotificationRead(token: string, id: string): Promise<void> {
  return apiRequest<void>(`/notificaciones/${encodeURIComponent(id)}/leida`, {
    method: 'PATCH',
    token,
  });
}
