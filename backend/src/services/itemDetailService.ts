// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/11/2026
import { AppError } from '../errors/appError.js';
import { findItemDetailById } from '../repositories/itemDetailRepository.js';
import { toItemDetail, type ItemDetail } from './itemDetail.js';
import { listItemPhotos, userPhotoUrl } from './photoService.js';

export const ITEM_NOT_FOUND_MESSAGE = 'No hemos encontrado este objeto.';

// Ficha de un objeto (US-03.03, #119). Cualquiera ve los publicados; los pausados y retirados
// solo los ve su propietario. Para los demás es como si no existieran (404, no 403), para no
// revelar qué objetos hay.
export async function getItemDetail(
  itemId: string,
  viewerId: string | undefined,
): Promise<ItemDetail> {
  const item = await findItemDetailById(itemId);

  // El objeto de un usuario bloqueado deja de verse (US-11.01): 404, como si no existiera.
  if (
    !item ||
    item.owner.status === 'blocked' ||
    (item.status !== 'published' && item.ownerId !== viewerId)
  ) {
    throw new AppError(404, ITEM_NOT_FOUND_MESSAGE);
  }

  const photos = await listItemPhotos(item.id);

  return toItemDetail(
    item,
    photos.map(({ id, url }) => ({ id, url })),
    // La dirección exacta solo la ve el propietario (US-05.01, #281).
    item.ownerId === viewerId,
    await userPhotoUrl(item.owner.photoUrl),
  );
}
