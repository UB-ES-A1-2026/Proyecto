// Mapa de la búsqueda (US-03.04, #659). Generado con asistencia de IA (Claude) – pendiente de revisar
// por Kai.
import type { MapPin } from '../services/searchService';

// Centro de Barcelona: se ve así mientras no hay pins.
export const BARCELONA_CENTER: [number, number] = [41.3874, 2.1686];
export const DEFAULT_ZOOM = 12;
// Con un solo pin no se acerca tanto que parezca una dirección.
export const MAX_FIT_ZOOM = 14;

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
// Obligatoria según la política de teselas de OpenStreetMap: se ve siempre.
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// Teselas fallidas sin que haya cargado ninguna: el mapa no se puede usar.
export const TILE_ERRORS_BEFORE_GIVING_UP = 4;

export const MAP_ERROR_MESSAGE = 'No se ha podido cargar el mapa.';

export function countObjects(count: number): string {
  return `${count} ${count === 1 ? 'objeto' : 'objetos'}`;
}

export function pinLabel(pin: MapPin): string {
  return `${pin.neighborhood}: ${countObjects(pin.count)}`;
}

export function unmappedMessage(unmapped: number): string {
  return unmapped === 1
    ? '1 objeto no sale en el mapa porque su barrio no está en la lista.'
    : `${unmapped} objetos no salen en el mapa porque su barrio no está en la lista.`;
}

// La vista de «Buscar» va en la URL (?vista=mapa) para que los filtros sigan al cambiar.
export type SearchView = 'list' | 'map';

export function readView(params: URLSearchParams): SearchView {
  return params.get('vista') === 'mapa' ? 'map' : 'list';
}

export function writeView(params: URLSearchParams, view: SearchView): URLSearchParams {
  const next = new URLSearchParams(params);
  if (view === 'map') {
    next.set('vista', 'mapa');
    // El mapa no tiene páginas: al volver a la lista se empieza por la primera.
    next.delete('page');
  } else {
    next.delete('vista');
  }
  return next;
}
