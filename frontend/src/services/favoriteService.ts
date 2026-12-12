import { apiRequest } from './apiClient';

// Favoritos (US-02.06, #598), con el contrato de la sección «API» de #55.
// Generado con asistencia de IA (Claude) – pendiente de revisión

type FavoriteIdsResponse = { itemIds?: unknown };

// Ids de los objetos que la persona tiene en favoritos, del último guardado al primero.
export async function getFavoriteIds(token: string): Promise<string[]> {
  const data = await apiRequest<FavoriteIdsResponse | undefined>('/usuarios/me/favoritos/ids', {
    token,
  });
  const ids = data?.itemIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

// Idempotente: si ya estaba guardado, también responde 204.
export function saveFavorite(token: string, itemId: string): Promise<void> {
  return apiRequest<void>(`/objetos/${encodeURIComponent(itemId)}/favorito`, {
    method: 'PUT',
    token,
  });
}

// También responde 204 si no estaba guardado.
export function removeFavorite(token: string, itemId: string): Promise<void> {
  return apiRequest<void>(`/objetos/${encodeURIComponent(itemId)}/favorito`, {
    method: 'DELETE',
    token,
  });
}
