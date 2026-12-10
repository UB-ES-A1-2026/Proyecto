// Notificaciones de la campana (US-06.03, #71; tarea #481), con la API de #466 (Alex).
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { apiRequest } from './apiClient';

export type Notification = {
  id: string;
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
