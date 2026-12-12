import { apiRequest } from './apiClient';
import type { SearchItem } from './searchService';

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

// Un favorito de «Mis favoritos» (US-02.07): la tarjeta de la búsqueda, más si está pausado y
// cuándo se guardó. Los retirados no llegan nunca.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
export type FavoriteItem = SearchItem & {
  status: 'published' | 'paused';
  savedAt: string;
};

type FavoritesResponse = { items?: unknown };

// GET /api/usuarios/me/favoritos (contrato de la sección «API» de #588): del último guardado al
// primero, tal como los ordena la API.
export async function getFavorites(token: string): Promise<FavoriteItem[]> {
  const data = await apiRequest<FavoritesResponse | undefined>('/usuarios/me/favoritos', {
    token,
  });
  return Array.isArray(data?.items) ? (data.items as FavoriteItem[]) : [];
}
