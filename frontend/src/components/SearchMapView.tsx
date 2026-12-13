// Vista «Mapa» de «Buscar» (US-03.04, #659), según el wireframe docs/wireframes/US-03.04-mapa/ y el
// contrato de #59. Un pin por barrio con resultados; al pulsar uno (o su botón de la lista de
// barrios) salen debajo las tarjetas de ese barrio. Generado con asistencia de IA (Claude) –
// pendiente de revisar por Kai.
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../services/apiClient';
import {
  searchItems,
  searchMap,
  type MapResponse,
  type SearchItem,
  type SearchParams,
} from '../services/searchService';
import { countObjects, MAP_ERROR_MESSAGE, pinLabel, unmappedMessage } from '../utils/searchMap';
import { FavoriteError } from './FavoriteButton';
import { ItemCard, ItemGridSkeleton } from './ItemCard';

// Si no se puede descargar el código del mapa (sin conexión), el mismo aviso que si falla la API.
function MapUnavailable() {
  return (
    <p role="alert" className="form-error search-map-loading">
      {MAP_ERROR_MESSAGE}
    </p>
  );
}

const SearchMap = lazy(() => import('./SearchMap').catch(() => ({ default: MapUnavailable })));

type Criteria = Omit<SearchParams, 'page'>;

type SearchMapViewProps = {
  criteria: Criteria;
  // Cambia con cada búsqueda o filtro nuevos: entonces se recarga todo y se olvida el barrio.
  searchKey: string;
  // El aviso de «sin resultados», el mismo que en la lista.
  emptyNotice: ReactNode;
  onShowList: () => void;
};

type Cards = {
  neighborhood: string;
  items: SearchItem[];
  total: number;
  page: number;
  pageSize: number;
};

function mapErrorMessage(error: unknown): string {
  // Un filtro mal escrito en la URL: la API explica cuál, como en la lista.
  if (error instanceof ApiError && error.status === 400) return error.message;
  return MAP_ERROR_MESSAGE;
}

export function SearchMapView({
  criteria,
  searchKey,
  emptyNotice,
  onShowList,
}: SearchMapViewProps) {
  const [mapState, setMapState] = useState<{ key: string; data: MapResponse } | null>(null);
  const [mapError, setMapError] = useState<{ key: string; message: string } | null>(null);
  const [selection, setSelection] = useState<{
    key: string;
    neighborhood: string;
    attempt: number;
  } | null>(null);
  const [cards, setCards] = useState<{ key: string; data: Cards } | null>(null);
  const [cardsError, setCardsError] = useState<{ key: string; message: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const cardsTitle = useRef<HTMLHeadingElement>(null);
  const { q, categoryId, maxPrice, neighborhood, maxDistanceKm } = criteria;

  useEffect(() => {
    let ignore = false;
    searchMap({ q, categoryId, maxPrice, neighborhood, maxDistanceKm })
      .then((data) => {
        if (!ignore) setMapState({ key: searchKey, data });
      })
      .catch((error: unknown) => {
        if (!ignore) setMapError({ key: searchKey, message: mapErrorMessage(error) });
      });
    return () => {
      ignore = true;
    };
  }, [searchKey, q, categoryId, maxPrice, neighborhood, maxDistanceKm]);

  const current = selection?.key === searchKey ? selection : null;
  const selected = current?.neighborhood ?? null;
  const selectionKey = current ? `${searchKey}#${current.neighborhood}#${current.attempt}` : null;

  // Las tarjetas del barrio elegido: GET /api/objetos con los mismos filtros y ese barrio.
  useEffect(() => {
    if (!selected || !selectionKey) return undefined;
    let ignore = false;
    searchItems({ q, categoryId, maxPrice, neighborhood: selected })
      .then((data) => {
        if (ignore) return;
        setCards({
          key: selectionKey,
          data: {
            neighborhood: selected,
            items: data.items,
            total: data.total,
            page: data.page,
            pageSize: data.pageSize,
          },
        });
      })
      .catch(() => {
        if (!ignore) {
          setCardsError({
            key: selectionKey,
            message: 'No hemos podido cargar los objetos de este barrio. Inténtalo de nuevo.',
          });
        }
      });
    return () => {
      ignore = true;
    };
  }, [selected, selectionKey, q, categoryId, maxPrice]);

  const data = mapState?.key === searchKey ? mapState.data : null;
  const error = mapError?.key === searchKey ? mapError.message : null;
  const currentCards = cards?.key === selectionKey ? cards.data : null;
  const currentCardsError = cardsError?.key === selectionKey ? cardsError.message : null;

  function select(name: string) {
    // Volver a pulsar el mismo barrio después de un error lo vuelve a intentar.
    const retry = name === selected && currentCardsError !== null;
    setSelection({
      key: searchKey,
      neighborhood: name,
      attempt: retry && current ? current.attempt + 1 : 0,
    });
    // El título del barrio recibe el foco: en el móvil, la página baja hasta las tarjetas.
    requestAnimationFrame(() => cardsTitle.current?.focus());
  }

  async function loadMore() {
    if (!currentCards || !selectionKey || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await searchItems({
        q,
        categoryId,
        maxPrice,
        neighborhood: currentCards.neighborhood,
        page: String(currentCards.page + 1),
      });
      setCards({
        key: selectionKey,
        data: {
          ...currentCards,
          items: [...currentCards.items, ...next.items],
          total: next.total,
          page: next.page,
        },
      });
    } catch {
      setCardsError({
        key: selectionKey,
        message: 'No hemos podido cargar más objetos. Inténtalo de nuevo.',
      });
    } finally {
      setLoadingMore(false);
    }
  }

  if (error) {
    return (
      <div className="search-map-error">
        <p role="alert" className="form-error">
          {error}
        </p>
        <button type="button" className="button-secondary" onClick={onShowList}>
          Ver la lista
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <p role="status" className="page-subtitle">
        Cargando el mapa…
      </p>
    );
  }

  const tilesFailed = () => setMapError({ key: searchKey, message: MAP_ERROR_MESSAGE });

  return (
    <>
      {data.total === 0 ? (
        emptyNotice
      ) : (
        <p className="page-subtitle">
          {data.total} {data.total === 1 ? 'objeto encontrado' : 'objetos encontrados'}
        </p>
      )}
      <div className="search-map card">
        <Suspense
          fallback={
            <p role="status" className="search-map-loading">
              Cargando el mapa…
            </p>
          }
        >
          <SearchMap
            pins={data.pins}
            selected={selected}
            onSelect={select}
            onTilesError={tilesFailed}
          />
        </Suspense>
      </div>
      {data.pins.length > 0 && (
        <div className="search-map-neighborhoods">
          <h2 className="search-map-heading">Barrios con resultados</h2>
          <div className="filter-chips" role="group" aria-label="Barrios con resultados">
            {data.pins.map((pin) => (
              <button
                key={pin.neighborhood}
                type="button"
                className="filter-chip"
                aria-pressed={pin.neighborhood === selected}
                aria-label={pinLabel(pin)}
                onClick={() => select(pin.neighborhood)}
              >
                {pin.neighborhood} · {pin.count}
              </button>
            ))}
          </div>
        </div>
      )}
      {data.unmapped > 0 && <p className="field-hint">{unmappedMessage(data.unmapped)}</p>}
      {selected && (
        <section className="search-map-cards" aria-labelledby="search-map-cards-title">
          <h2
            id="search-map-cards-title"
            className="search-map-heading"
            ref={cardsTitle}
            tabIndex={-1}
          >
            {selected}
            {currentCards ? ` · ${countObjects(currentCards.total)}` : ''}
          </h2>
          {currentCardsError ? (
            <p role="alert" className="form-error">
              {currentCardsError}
            </p>
          ) : null}
          {!currentCards ? (
            !currentCardsError && (
              <>
                <p role="status" className="page-subtitle">
                  Buscando…
                </p>
                <ItemGridSkeleton count={3} />
              </>
            )
          ) : (
            <>
              <FavoriteError />
              <ul className="search-results item-grid">
                {currentCards.items.map((item) => (
                  <ItemCard item={item} key={item.id} headingLevel="h3" />
                ))}
              </ul>
              {currentCards.items.length < currentCards.total && (
                <button
                  type="button"
                  className="button-secondary search-map-more"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                >
                  {loadingMore ? 'Cargando…' : 'Ver más'}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
