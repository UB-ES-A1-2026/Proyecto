// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
// Usuarios en el panel del admin: lista, búsqueda y bloqueo (US-11.01, #486).
import { AppError } from '../errors/appError.js';
import {
  blockUserByAdmin,
  findUsersForAdmin,
} from '../repositories/adminUserRepository.js';
import { findUserById } from '../repositories/userRepository.js';
import { assertAdmin } from './adminService.js';
import { revokeAllSessions } from './sessionService.js';

export const ADMIN_ONLY_USERS_MESSAGE =
  'Solo un admin puede gestionar usuarios.';
export const SEARCH_TOO_LONG_MESSAGE =
  'La búsqueda puede tener como máximo 100 caracteres.';
export const MISSING_BLOCK_REASON_MESSAGE = 'Explica el motivo del bloqueo.';
export const BLOCK_REASON_TOO_LONG_MESSAGE =
  'El motivo puede tener como máximo 500 caracteres.';
export const USER_NOT_FOUND_MESSAGE = 'No hemos encontrado este usuario.';
export const CANNOT_BLOCK_SELF_MESSAGE = 'No puedes bloquearte a ti mismo.';
export const CANNOT_BLOCK_ADMIN_MESSAGE = 'No se puede bloquear a otro admin.';
export const ALREADY_BLOCKED_MESSAGE = 'Este usuario ya está bloqueado.';

export const SEARCH_MAX_LENGTH = 100;
export const BLOCK_REASON_MAX_LENGTH = 500;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Una fila de la lista. canBlock dice si sale el botón «Bloquear»: ni uno mismo, ni otro admin,
// ni quien ya está bloqueado.
export interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  createdAt: Date;
  status: 'active' | 'blocked';
  canBlock: boolean;
}

interface UserForRow {
  id: string;
  username: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'blocked';
  createdAt: Date;
}

function toRow(user: UserForRow, adminId: string): AdminUserRow {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    createdAt: user.createdAt,
    status: user.status,
    canBlock:
      user.id !== adminId && user.role === 'user' && user.status === 'active',
  };
}

// Búsqueda opcional: recortada, en blanco = sin búsqueda, como mucho 100 caracteres.
export function parseSearch(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'string') {
    throw new AppError(400, SEARCH_TOO_LONG_MESSAGE, 'busqueda');
  }
  const search = raw.trim();
  if (search.length > SEARCH_MAX_LENGTH) {
    throw new AppError(400, SEARCH_TOO_LONG_MESSAGE, 'busqueda');
  }
  return search === '' ? null : search;
}

// Motivo obligatorio, recortado, de 1 a 500 caracteres.
export function parseBlockReason(body: unknown): string {
  const fields =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const reason = typeof fields.reason === 'string' ? fields.reason.trim() : '';

  if (reason === '') {
    throw new AppError(400, MISSING_BLOCK_REASON_MESSAGE, 'reason');
  }
  if (reason.length > BLOCK_REASON_MAX_LENGTH) {
    throw new AppError(400, BLOCK_REASON_TOO_LONG_MESSAGE, 'reason');
  }
  return reason;
}

export async function listUsersForAdmin(
  adminId: string,
  rawSearch: unknown,
): Promise<AdminUserRow[]> {
  await assertAdmin(adminId, ADMIN_ONLY_USERS_MESSAGE);
  const users = await findUsersForAdmin(parseSearch(rawSearch));
  return users.map((user) => toRow(user, adminId));
}

export async function blockUserAsAdmin(
  adminId: string,
  userId: string,
  body: unknown,
): Promise<AdminUserRow> {
  // El 403 va antes que cualquier validación.
  await assertAdmin(adminId, ADMIN_ONLY_USERS_MESSAGE);
  const reason = parseBlockReason(body);

  const user = UUID_PATTERN.test(userId) ? await findUserById(userId) : null;
  if (!user) {
    throw new AppError(404, USER_NOT_FOUND_MESSAGE);
  }
  if (user.id === adminId) {
    throw new AppError(403, CANNOT_BLOCK_SELF_MESSAGE);
  }
  if (user.role === 'admin') {
    throw new AppError(403, CANNOT_BLOCK_ADMIN_MESSAGE);
  }

  if (!(await blockUserByAdmin(user.id, { adminId, reason }))) {
    throw new AppError(409, ALREADY_BLOCKED_MESSAGE);
  }
  // Cierra sus sesiones abiertas. Aunque alguna se escapara (un login a la vez, o si esto falla),
  // findValidSession ya no la acepta: el usuario está bloqueado.
  await revokeAllSessions(user.id);

  return toRow({ ...user, status: 'blocked' }, adminId);
}
