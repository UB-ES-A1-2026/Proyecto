// Guardar un objeto en favoritos (US-02.06, #597). Contrato en la sección «API» de #55.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import { AppError } from '../errors/appError.js';
import {
  findItemForFavorite,
  itemExists,
  listFavoriteItemIds,
  removeFavorite,
  saveFavorite,
} from '../repositories/favoriteRepository.js';
import { findRiderFlags } from '../repositories/riderRepository.js';

export const ITEM_NOT_FOUND_MESSAGE = 'No hemos encontrado este objeto.';
export const RIDER_NOT_ALLOWED_MESSAGE =
  'Las cuentas de rider no pueden guardar favoritos.';
export const OWN_ITEM_MESSAGE =
  'No puedes guardar tus propios objetos en favoritos.';

// Se puede guardar un objeto publicado o pausado (su ficha se sigue viendo), pero no uno retirado
// ni el de un usuario bloqueado: para quien lo pide, esos objetos ya no existen (404).
export async function addFavorite(
  userId: string,
  itemId: string,
): Promise<void> {
  const flags = await findRiderFlags(userId);

  if (flags?.isRider) {
    throw new AppError(403, RIDER_NOT_ALLOWED_MESSAGE);
  }

  const item = await findItemForFavorite(itemId);

  if (!item || item.status === 'withdrawn' || item.owner.status !== 'active') {
    throw new AppError(404, ITEM_NOT_FOUND_MESSAGE);
  }

  if (item.ownerId === userId) {
    throw new AppError(403, OWN_ITEM_MESSAGE);
  }

  await saveFavorite(userId, itemId);
}

// Quitar siempre se puede, aunque el objeto ya esté retirado o no estuviera guardado.
export async function deleteFavorite(
  userId: string,
  itemId: string,
): Promise<void> {
  if (!(await itemExists(itemId))) {
    throw new AppError(404, ITEM_NOT_FOUND_MESSAGE);
  }

  await removeFavorite(userId, itemId);
}

export function listFavoriteIds(userId: string): Promise<string[]> {
  return listFavoriteItemIds(userId);
}
