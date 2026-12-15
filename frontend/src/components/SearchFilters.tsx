// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 31/10/2026
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useReferenceList } from '../hooks/useReferenceList';
import { getCategories, type Category } from '../services/categoryService';
import { getNeighborhoods } from '../services/neighborhoodService';
import { FiltersPanel, type FilterFieldError } from './FiltersPanel';
import { Icon } from './Icon';
import {
  countActiveFilters,
  readFilters,
  writeFilters,
  type FilterKey,
  type SearchFilters as Filters,
} from './filterParams';

// Botón «Filtros», panel y filtros activos de la página de resultados (US-03.02, #118).
// Lee y escribe los filtros en la URL, y la página vuelve a pedir GET /api/objetos cuando cambian
// sus parámetros. En escritorio el panel siempre se ve a un lado de los resultados y el botón no
// sale; en móvil, el botón lo abre y lo cierra (lo decide el CSS).
// Bug #749 («Reintentar» si fallan las listas): generado con asistencia de IA – revisado por Max, 14/12/2026
// Bug #809: con la página en error, los avisos de las listas no compiten con el suyo. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
// Barrio de la lista y distancia (US-03.08, #629): generado con asistencia de IA (Claude) –
// revisado por Kai Oliveros, 13/12/2026.
const CATEGORIES_ERROR = 'No se han podido cargar las categorías.';
const NEIGHBORHOODS_ERROR = 'No se han podido cargar los barrios.';
// Listas vacías estables mientras cargan, para no cambiar de referencia en cada render.
const NO_CATEGORIES: Category[] = [];
const NO_NEIGHBORHOODS: string[] = [];

type SearchFiltersProps = {
  // Error 400 de la búsqueda con su campo, para enseñarlo debajo de ese campo del panel.
  serverError?: FilterFieldError | null;
  // Bug #809: la página enseña su vista de error (con la API caída fallan también las listas). Un
  // solo aviso y un solo «Reintentar»: los de las listas se esconden mientras tanto.
  hideListErrors?: boolean;
  // Cambia con cada «Reintentar» de la página: vuelve a pedir también las listas que fallaron.
  retryKey?: number;
};

export function SearchFilters({
  serverError = null,
  hideListErrors = false,
  retryKey = 0,
}: SearchFiltersProps) {
  const panelId = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlFilters = readFilters(searchParams);
  const [open, setOpen] = useState(false);
  // Bug #749: si una lista falla, el panel ofrece «Reintentar» junto a su desplegable.
  const categoriesList = useReferenceList(getCategories, CATEGORIES_ERROR);
  const neighborhoodsList = useReferenceList(getNeighborhoods, NEIGHBORHOODS_ERROR);
  const categories = categoriesList.items ?? NO_CATEGORIES;
  const neighborhoods = neighborhoodsList.items ?? NO_NEIGHBORHOODS;
  // Bug #809: el «Reintentar» de la página también vale para las listas que fallaron (las que
  // cargaron no se vuelven a pedir). Se hace al pintar, como el resto de cambios que vienen de fuera.
  const [shownRetryKey, setShownRetryKey] = useState(retryKey);
  if (retryKey !== shownRetryKey) {
    setShownRetryKey(retryKey);
    if (categoriesList.error) categoriesList.retry();
    if (neighborhoodsList.error) neighborhoodsList.retry();
  }

  // Una categoría que no existe (URL antigua o escrita a mano) no cuenta como filtro: el
  // desplegable mostraría «Todas» y el chip no tendría nombre.
  const unknownCategory =
    urlFilters.categoryId !== undefined &&
    categories.length > 0 &&
    !categories.some((category) => category.id === urlFilters.categoryId);
  // Lo mismo con un barrio que no está en la lista (URL de antes de US-03.08, con texto libre): ni
  // él ni su distancia cuentan como filtro, y en cuanto llega la lista se quitan de la URL (efecto de
  // abajo) para que la búsqueda tampoco los mande a la API.
  const unknownNeighborhood =
    urlFilters.neighborhood !== undefined &&
    neighborhoods.length > 0 &&
    !neighborhoods.includes(urlFilters.neighborhood);
  const filters: Filters = { ...urlFilters };
  if (unknownCategory) filters.categoryId = undefined;
  if (unknownNeighborhood) {
    filters.neighborhood = undefined;
    filters.maxDistanceKm = undefined;
  }
  const activeCount = countActiveFilters(filters);
  useEffect(() => {
    if (!unknownNeighborhood) return;
    setSearchParams(
      (current) =>
        writeFilters(current, {
          ...readFilters(current),
          neighborhood: undefined,
          maxDistanceKm: undefined,
        }),
      { replace: true },
    );
  }, [unknownNeighborhood, setSearchParams]);

  function applyFilters(next: Filters) {
    // Se aplica solo al cambiar un filtro: el panel se queda abierto para seguir cambiándolos.
    setSearchParams((current) => writeFilters(current, next));
  }

  function clearFilters() {
    setSearchParams(writeFilters(searchParams, {}));
  }

  // El chip del barrio también lleva la distancia: su ✕ quita los dos.
  function removeFilter(key: FilterKey) {
    const next: Filters = { ...filters, [key]: undefined };
    if (key === 'neighborhood') next.maxDistanceKm = undefined;
    setSearchParams(writeFilters(searchParams, next));
  }

  const categoryName = categories.find((category) => category.id === filters.categoryId)?.name;
  const chips: { key: FilterKey; label: string }[] = [];
  if (filters.categoryId) chips.push({ key: 'categoryId', label: categoryName ?? 'Categoría' });
  if (filters.maxPrice) {
    const price = Number(filters.maxPrice).toLocaleString('es-ES');
    chips.push({ key: 'maxPrice', label: `Hasta ${price} €/día` });
  }
  if (filters.neighborhood) {
    chips.push({
      key: 'neighborhood',
      label: filters.maxDistanceKm
        ? `${filters.neighborhood} · hasta ${filters.maxDistanceKm} km`
        : filters.neighborhood,
    });
  }

  return (
    <div className="search-filters">
      <button
        type="button"
        className="button-secondary filters-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="tune" />
        {activeCount > 0 ? `Filtros (${activeCount})` : 'Filtros'}
      </button>

      <FiltersPanel
        id={panelId}
        open={open}
        categories={categories}
        categoriesError={hideListErrors ? null : categoriesList.error}
        onRetryCategories={categoriesList.retry}
        neighborhoods={neighborhoods}
        neighborhoodsError={hideListErrors ? null : neighborhoodsList.error}
        onRetryNeighborhoods={neighborhoodsList.retry}
        initialFilters={filters}
        serverError={serverError}
        onApply={applyFilters}
        onClear={clearFilters}
      />

      {chips.length > 0 && (
        <ul className="active-filters" aria-label="Filtros activos">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                className="filter-chip"
                aria-label={`Quitar filtro ${chip.label}`}
                onClick={() => removeFilter(chip.key)}
              >
                {chip.label} <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
          <li className="active-filters-clear">
            <button type="button" className="link-button" onClick={clearFilters}>
              Limpiar filtros
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

// Mensaje para la página de resultados cuando la búsqueda no da resultados por culpa
// de los filtros (pantalla 5 del wireframe). Si no hay filtros, no muestra nada y la
// página enseña su propio mensaje de «sin resultados» (#115).
export function NoResultsWithFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  if (countActiveFilters(readFilters(searchParams)) === 0) return null;

  return (
    <div role="status" className="card empty-state">
      <Icon name="filter_alt" />
      <p>No hay objetos que cumplan estos filtros.</p>
      <button
        type="button"
        className="link-button"
        onClick={() => setSearchParams(writeFilters(searchParams, {}))}
      >
        Limpiar filtros
      </button>
    </div>
  );
}
