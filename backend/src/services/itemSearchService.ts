// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/11/2026
import {
  countItemsByNeighborhood,
  findItemSummaries,
  findSearchCandidates,
  searchItems as findItems,
  type ItemSearchCriteria,
} from '../repositories/itemSearchRepository.js';
import {
  listNeighborhoods,
  neighborhoodCentre,
  routeDistanceKm,
} from './neighborhoods.js';
import { listFirstPhotoUrls } from './photoService.js';

export const SEARCH_PAGE_SIZE = 20;

export interface ItemSummary {
  id: string;
  title: string;
  dailyPrice: string;
  neighborhood: string;
  category: { id: string; name: string };
  // URL de la primera foto, o null si no tiene.
  photo: string | null;
  // Km hasta el barrio elegido, con 1 decimal (US-03.08, #631); null si no se filtra por distancia.
  distanceKm: number | null;
}

export interface ItemSearchResult {
  items: ItemSummary[];
  page: number;
  pageSize: number;
  total: number;
}

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// La misma distancia que la tarifa del rider (centro a centro × 1,3), con 1 decimal (US-03.08).
function roundedDistance(from: string, to: string): number | undefined {
  const km = routeDistanceKm(from, to);
  return km === undefined ? undefined : Math.round(km * 10) / 10;
}

// Los barrios de la lista a maxDistanceKm o menos de `from` (el propio cuenta como 0), con su
// distancia. Quien llama ya ha comprobado que `from` es de la lista.
function neighborhoodsWithin(
  from: string,
  maxDistanceKm: number,
): Map<string, number> {
  const within = new Map<string, number>();
  for (const name of listNeighborhoods()) {
    const km = roundedDistance(from, name);
    if (km !== undefined && km <= maxDistanceKm) within.set(name, km);
  }
  return within;
}

type SearchCriteria = Omit<ItemSearchCriteria, 'neighborhoods'> & {
  maxDistanceKm?: number | undefined;
};

async function searchByDistance(
  criteria: SearchCriteria & { neighborhood: string; maxDistanceKm: number },
  page: number,
): Promise<ItemSearchResult> {
  const { maxDistanceKm, ...filters } = criteria;
  const distances = neighborhoodsWithin(filters.neighborhood, maxDistanceKm);
  const candidates = await findSearchCandidates({
    ...filters,
    neighborhoods: [...distances.keys()],
  });

  // Del más cercano al más lejano; si empatan, como la búsqueda de siempre.
  const distanceOf = (neighborhood: string) => distances.get(neighborhood) ?? 0;
  candidates.sort(
    (a, b) =>
      distanceOf(a.neighborhood) - distanceOf(b.neighborhood) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const start = (page - 1) * SEARCH_PAGE_SIZE;
  const pageIds = candidates
    .slice(start, start + SEARCH_PAGE_SIZE)
    .map(({ id }) => id);
  const summaries = new Map(
    (await findItemSummaries(pageIds)).map((item) => [item.id, item]),
  );
  const photos = await listFirstPhotoUrls(pageIds);

  return {
    items: pageIds.flatMap((id) => {
      const item = summaries.get(id);
      if (!item) return [];
      return [
        {
          id: item.id,
          title: item.title,
          dailyPrice: item.dailyPrice.toFixed(2),
          neighborhood: item.neighborhood,
          category: item.category,
          photo: photos.get(item.id) ?? null,
          distanceKm: distanceOf(item.neighborhood),
        },
      ];
    }),
    page,
    pageSize: SEARCH_PAGE_SIZE,
    total: candidates.length,
  };
}

export async function searchItems(
  criteria: SearchCriteria,
  page: number,
): Promise<ItemSearchResult> {
  const { maxDistanceKm, ...filters } = criteria;
  if (maxDistanceKm !== undefined && filters.neighborhood) {
    return searchByDistance(
      { ...filters, neighborhood: filters.neighborhood, maxDistanceKm },
      page,
    );
  }

  const { items, total } = await findItems(filters, {
    skip: (page - 1) * SEARCH_PAGE_SIZE,
    take: SEARCH_PAGE_SIZE,
  });

  const photos = await listFirstPhotoUrls(items.map((item) => item.id));

  return {
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      dailyPrice: item.dailyPrice.toFixed(2),
      neighborhood: item.neighborhood,
      category: item.category,
      photo: photos.get(item.id) ?? null,
      distanceKm: null,
    })),
    page,
    pageSize: SEARCH_PAGE_SIZE,
    total,
  };
}

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Mapa de «Buscar» (US-03.04, #667): un pin por barrio de la lista, en el centro del barrio (nunca
// datos del objeto), con cuántos objetos tiene.
export interface MapPin {
  neighborhood: string;
  lat: number;
  lng: number;
  count: number;
}

export interface SearchMap {
  pins: MapPin[];
  // Lo mismo que `total` de la búsqueda con esos filtros: suma de `count` + `unmapped`.
  total: number;
  // Objetos con un barrio escrito a mano que no está en la lista: no tienen pin.
  unmapped: number;
}

const SPANISH_COLLATOR = new Intl.Collator('es');

export async function getSearchMap(
  criteria: SearchCriteria,
): Promise<SearchMap> {
  const { maxDistanceKm, ...filters } = criteria;
  // Con distancia (US-03.08), los mismos barrios que la lista: así el mapa y la lista cuadran.
  const groups = await countItemsByNeighborhood(
    maxDistanceKm !== undefined && filters.neighborhood
      ? {
          ...filters,
          neighborhoods: [
            ...neighborhoodsWithin(filters.neighborhood, maxDistanceKm).keys(),
          ],
        }
      : filters,
  );
  const pins: MapPin[] = [];
  let unmapped = 0;

  for (const { neighborhood, count } of groups) {
    const centre = neighborhoodCentre(neighborhood);
    if (centre) {
      pins.push({ neighborhood, lat: centre.lat, lng: centre.lng, count });
    } else {
      unmapped += count;
    }
  }

  // De más a menos objetos y, si empatan, por nombre.
  pins.sort(
    (a, b) =>
      b.count - a.count ||
      SPANISH_COLLATOR.compare(a.neighborhood, b.neighborhood),
  );

  return {
    pins,
    total: pins.reduce((sum, { count }) => sum + count, 0) + unmapped,
    unmapped,
  };
}
