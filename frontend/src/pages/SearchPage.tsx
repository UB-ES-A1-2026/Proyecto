import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { FavoriteError } from '../components/FavoriteButton';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import {
  countActiveFilters,
  FILTER_KEYS,
  readFilters,
  type FilterKey,
} from '../components/filterParams';
import type { FilterFieldError } from '../components/FiltersPanel';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { ItemCard, ItemGridSkeleton } from '../components/ItemCard';
import { NoResultsWithFilters, SearchFilters } from '../components/SearchFilters';
import { SearchBar } from '../components/SearchBar';
import { SearchMapView } from '../components/SearchMapView';
import { readView, writeView, type SearchView } from '../utils/searchMap';
import { ApiError } from '../services/apiClient';
import { searchItems, type SearchParams, type SearchResponse } from '../services/searchService';

// Generado con asistencia de IA – revisado por Danyal, 31/10/2026. Vista «Mapa» (US-03.04, #659):
// generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
export function SearchPage() {
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const urlParams = new URLSearchParams(location.search);
  const q = urlParams.get('q') ?? '';
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle(q ? `«${q}»` : 'Buscar objetos');
  const pageParam = urlParams.get('page') ?? '';
  const filters = readFilters(urlParams);
  const categoryId = filters.categoryId ?? '';
  const maxPrice = filters.maxPrice ?? '';
  const neighborhood = filters.neighborhood ?? '';
  const maxDistanceKm = filters.maxDistanceKm ?? '';
  const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
  // «?q=» vacío viene de limpiar los filtros sin texto: se muestran todos los objetos.
  const hasCriteria = urlParams.has('q') || countActiveFilters(filters) > 0;
  // «Lista» o «Mapa» (US-03.04, #659): en la URL, para que los filtros sigan al cambiar de vista.
  const view = readView(urlParams);
  // Lo que cambia los resultados (sin la vista ni la página): con esto se recarga el mapa.
  const criteriaParams = new URLSearchParams({
    q,
    categoryId,
    maxPrice,
    neighborhood,
    maxDistanceKm,
  });
  const criteriaKey = criteriaParams.toString();

  const [result, setResult] = useState<{ search: string; data: SearchResponse } | null>(null);
  // Bug #748: «Reintentar» y encabezado si no carga.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  // Cada «Reintentar» vuelve a pedir los resultados.
  const [attempt, setAttempt] = useState(0);
  const [errorState, setErrorState] = useState<{
    search: string;
    message: string;
    field?: FilterKey;
  } | null>(null);

  useEffect(() => {
    if (!hasCriteria || view === 'map') return;

    let ignore = false;
    const currentSearch = location.search;
    const params: SearchParams = {
      q: q || undefined,
      page: pageParam || undefined,
      categoryId: categoryId || undefined,
      maxPrice: maxPrice || undefined,
      neighborhood: neighborhood || undefined,
      maxDistanceKm: maxDistanceKm || undefined,
    };

    searchItems(params)
      .then((data) => {
        if (!ignore) setResult({ search: currentSearch, data });
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        const known =
          requestError instanceof ApiError &&
          (requestError.status === 0 || requestError.status === 400);
        setErrorState({
          search: currentSearch,
          message: known
            ? requestError.message
            : 'No hemos podido cargar los resultados. Inténtalo de nuevo más tarde.',
          // Un 400 de un filtro (p. ej. «Elige un barrio para filtrar por distancia.») se enseña
          // también debajo de su campo del panel (US-03.08, #629).
          field: known ? filterField(requestError.field) : undefined,
        });
      });

    return () => {
      ignore = true;
    };
  }, [
    location.search,
    hasCriteria,
    view,
    q,
    pageParam,
    categoryId,
    maxPrice,
    neighborhood,
    maxDistanceKm,
    attempt,
  ]);

  const response = result?.search === location.search ? result.data : null;
  const currentError = errorState?.search === location.search ? errorState : null;
  const error = currentError?.message ?? null;
  // Mismo objeto mientras no llegue otro error: el panel lo usa para saber si es un 400 nuevo.
  const fieldError = useMemo<FilterFieldError | null>(
    () =>
      currentError?.field !== undefined
        ? { field: currentError.field, message: currentError.message }
        : null,
    [currentError],
  );
  const loading = hasCriteria && !response && !error;

  // Búsqueda automática: el texto va a la URL con replace (no llena el historial). Sin texto se quita
  // «q»: sin filtros vuelve la pantalla de ayuda y con filtros siguen sus resultados. La página
  // vuelve a la primera. Los filtros y la vista se mantienen.
  function changeQuery(next: string) {
    if (next === q) return;
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next) params.set('q', next);
        else params.delete('q');
        params.delete('page');
        return params;
      },
      { replace: true },
    );
  }

  function changeView(next: SearchView) {
    if (next === view) return;
    setSearchParams((current) => writeView(current, next));
  }

  // Si hay filtros, la causa son ellos: se ofrece quitarlos (US-03.02, #118). Igual en el mapa.
  const emptyNotice =
    countActiveFilters(filters) > 0 ? (
      <NoResultsWithFilters />
    ) : (
      <div className="card empty-state">
        <Icon name="search_off" />
        <p>
          {q
            ? `No hemos encontrado ningún objeto para «${q}».`
            : 'No hemos encontrado ningún objeto.'}
        </p>
      </div>
    );

  function navigateToPage(nextPage: number) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('page', String(nextPage));
      return next;
    });
  }

  const pageCount =
    response && response.pageSize > 0 ? Math.ceil(response.total / response.pageSize) : 1;

  return (
    <section className="search-page">
      <SearchBar initialQuery={q} onQueryChange={changeQuery} />

      <div className="search-layout">
        {/* Bug #809: si la búsqueda no carga, un solo aviso y un solo «Reintentar» (el de la
            vista de error), que vuelve a pedir también las listas del panel. Generado con
            asistencia de IA – revisado por Max, 14/12/2026. */}
        <SearchFilters
          serverError={fieldError}
          hideListErrors={error !== null}
          retryKey={attempt}
        />

        <div className="search-content">
          {!hasCriteria ? (
            <>
              <h1 className="page-title">Buscar objetos</h1>
              <div className="card empty-state">
                <Icon name="search" />
                <p>Escribe qué quieres alquilar y pulsa «Buscar».</p>
              </div>
            </>
          ) : (
            <>
              <h1 className="page-title">{q ? `Resultados para «${q}»` : 'Resultados'}</h1>
              <div className="filter-chips search-view-toggle" role="group" aria-label="Vista">
                <button
                  type="button"
                  className="filter-chip"
                  aria-pressed={view === 'list'}
                  onClick={() => changeView('list')}
                >
                  Lista
                </button>
                <button
                  type="button"
                  className="filter-chip"
                  aria-pressed={view === 'map'}
                  onClick={() => changeView('map')}
                >
                  Mapa
                </button>
              </div>
              {view === 'map' ? (
                <SearchMapView
                  key={criteriaKey}
                  criteria={{
                    q: q || undefined,
                    categoryId: categoryId || undefined,
                    maxPrice: maxPrice || undefined,
                    neighborhood: neighborhood || undefined,
                    maxDistanceKm: maxDistanceKm || undefined,
                  }}
                  searchKey={criteriaKey}
                  emptyNotice={emptyNotice}
                  onShowList={() => changeView('list')}
                />
              ) : loading ? (
                <>
                  <p role="status" className="page-subtitle">
                    Buscando…
                  </p>
                  <ItemGridSkeleton count={6} />
                </>
              ) : error ? (
                <LoadError
                  message={error}
                  onRetry={() => {
                    setErrorState(null);
                    setAttempt((current) => current + 1);
                  }}
                />
              ) : response && response.items.length === 0 ? (
                emptyNotice
              ) : response ? (
                <>
                  <p className="page-subtitle">
                    {response.total}{' '}
                    {response.total === 1 ? 'objeto encontrado' : 'objetos encontrados'}
                  </p>
                  <FavoriteError />
                  <ul className="search-results item-grid stagger">
                    {response.items.map((item) => (
                      <ItemCard item={item} key={item.id} />
                    ))}
                  </ul>
                  {response.total > response.pageSize && (
                    <nav aria-label="Paginación de resultados" className="search-pagination">
                      <button
                        className="button-secondary"
                        type="button"
                        disabled={page <= 1}
                        onClick={() => navigateToPage(page - 1)}
                      >
                        <Icon name="chevron_left" />
                        Anterior
                      </button>
                      <span className="search-pagination-status">
                        Página {page} de {pageCount}
                      </span>
                      <button
                        className="button-secondary"
                        type="button"
                        disabled={page >= pageCount}
                        onClick={() => navigateToPage(page + 1)}
                      >
                        Siguiente
                        <Icon name="chevron_right" />
                      </button>
                    </nav>
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function filterField(field: string | undefined): FilterKey | undefined {
  return FILTER_KEYS.find((key) => key === field);
}
