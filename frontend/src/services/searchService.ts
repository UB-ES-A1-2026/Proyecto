import { apiRequest } from './apiClient';

export type SearchItem = {
  id: string;
  title: string;
  dailyPrice: string;
  neighborhood: string;
  category: {
    id: string;
    name: string;
  };
  photo: string | null;
  // Km desde el barrio elegido, de centro a centro de barrio × 1,3 (como la tarifa del rider), con
  // 1 decimal; null si no se ha filtrado por distancia (US-03.08, #629).
  distanceKm: number | null;
};

export type SearchResponse = {
  items: SearchItem[];
  page: number;
  pageSize: number;
  total: number;
};

export type SearchParams = {
  q?: string;
  page?: string;
  categoryId?: string;
  maxPrice?: string;
  neighborhood?: string;
  maxDistanceKm?: string;
};

function buildQuery(entries: [string, string | undefined][]): string {
  const query = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value.trim() !== '') query.set(key, value);
  }
  const search = query.toString();
  return search ? `?${search}` : '';
}

// Generado con asistencia de IA – revisado por Danyal, 31/10/2026
export function searchItems(params: SearchParams): Promise<SearchResponse> {
  const query = buildQuery([
    ['q', params.q],
    ['page', params.page],
    ['categoryId', params.categoryId],
    ['maxPrice', params.maxPrice],
    ['neighborhood', params.neighborhood],
    ['maxDistanceKm', params.maxDistanceKm],
  ]);
  return apiRequest<SearchResponse>(`/objetos${query}`);
}

// Mapa de la búsqueda (US-03.04, #659; contrato en #59). Un pin por barrio con resultados, en el
// centro del barrio, nunca en la dirección del propietario. Generado con asistencia de IA (Claude) –
// pendiente de revisar por Kai.
export type MapPin = {
  neighborhood: string;
  lat: number;
  lng: number;
  count: number;
};

export type MapResponse = {
  pins: MapPin[];
  total: number;
  // Objetos con un barrio escrito a mano que no está en la lista: no tienen pin.
  unmapped: number;
};

// GET /api/objetos/mapa: los mismos filtros que la búsqueda, sin página.
export function searchMap(params: Omit<SearchParams, 'page'>): Promise<MapResponse> {
  const query = buildQuery([
    ['q', params.q],
    ['categoryId', params.categoryId],
    ['maxPrice', params.maxPrice],
    ['neighborhood', params.neighborhood],
    ['maxDistanceKm', params.maxDistanceKm],
  ]);
  return apiRequest<MapResponse>(`/objetos/mapa${query}`);
}
