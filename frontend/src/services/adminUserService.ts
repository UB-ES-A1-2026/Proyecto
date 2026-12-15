// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { apiRequest } from './apiClient';

// Usuarios que ve el admin en la sección «Usuarios» del panel (US-11.01, #470).
export type AdminUserStatus = 'active' | 'blocked';

export type AdminUser = {
  id: string;
  username: string;
  email: string;
  createdAt: string;
  status: AdminUserStatus;
  // La API dice en qué filas se puede bloquear: no al propio admin, ni a otros admins ni a quien ya
  // está bloqueado.
  canBlock: boolean;
};

export const SEARCH_MAX_LENGTH = 100;
export const BLOCK_REASON_MAX_LENGTH = 500;
// El mismo texto que devuelve la API (#486) cuando el motivo falta o es demasiado largo.
export const BLOCK_REASON_ERROR = 'Explica el motivo del bloqueo.';

// GET /api/admin/usuarios?busqueda= (contrato de #486): busca por nombre de usuario o correo.
// Sin búsqueda devuelve todos los usuarios.
export function getAdminUsers(token: string, search = ''): Promise<AdminUser[]> {
  const term = search.trim();
  const query = term ? `?busqueda=${encodeURIComponent(term)}` : '';
  return apiRequest<AdminUser[]>(`/admin/usuarios${query}`, { token });
}

// POST /api/admin/usuarios/:id/bloquear con { reason } (1 a 500 caracteres). La API cierra las
// sesiones del usuario; no se puede bloquear a uno mismo ni a otro admin.
export function blockAdminUser(token: string, id: string, reason: string): Promise<void> {
  return apiRequest<void>(`/admin/usuarios/${encodeURIComponent(id)}/bloquear`, {
    method: 'POST',
    token,
    body: { reason },
  });
}
