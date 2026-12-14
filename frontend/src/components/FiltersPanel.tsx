// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 31/10/2026
// Bug #749 («Reintentar» si fallan las listas): generado con asistencia de IA – revisado por Max, 14/12/2026
// «Barrio» como lista y «Distancia» (US-03.08, #629; wireframe US-03.08-distancia): generado con
// asistencia de IA (Claude) – revisado por Kai Oliveros, 13/12/2026.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Category } from '../services/categoryService';
import {
  DISTANCE_OPTIONS,
  DISTANCE_WITHOUT_NEIGHBORHOOD_ERROR,
  isValidMaxPrice,
  MAX_PRICE_ERROR,
  normalizeMaxPrice,
  type FilterKey,
  type SearchFilters,
} from './filterParams';
import { Icon } from './Icon';
import { ListLoadError } from './ListLoadError';

// Error 400 de GET /api/objetos con el campo que lo causa: se enseña debajo de ese campo.
export type FilterFieldError = { field: FilterKey; message: string };

type FiltersPanelProps = {
  id?: string;
  open: boolean;
  categories: Category[];
  categoriesError?: string | null;
  onRetryCategories?: () => void;
  neighborhoods: string[];
  neighborhoodsError?: string | null;
  onRetryNeighborhoods?: () => void;
  initialFilters: SearchFilters;
  serverError?: FilterFieldError | null;
  onApply: (filters: SearchFilters) => void;
  onClear: () => void;
};

// Espera del precio máximo antes de aplicarlo, mientras se escribe.
export const PRICE_DEBOUNCE_MS = 300;

// Formulario del panel de filtros (US-03.02, #118; wireframe US-03.02-filtrar-objetos).
// No sabe nada de la URL: recibe los filtros actuales y avisa al aplicar o limpiar. Los filtros se
// aplican solos al cambiarlos (el precio, tras una espera); sin botón «Aplicar filtros». Mejora de
// la búsqueda automática: generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
export function FiltersPanel({
  id,
  open,
  categories,
  categoriesError,
  onRetryCategories,
  neighborhoods,
  neighborhoodsError,
  onRetryNeighborhoods,
  initialFilters,
  serverError,
  onApply,
  onClear,
}: FiltersPanelProps) {
  const fieldId = useId();
  const neighborhoodRef = useRef<HTMLSelectElement>(null);
  const [categoryId, setCategoryId] = useState(initialFilters.categoryId ?? '');
  const [maxPrice, setMaxPrice] = useState(initialFilters.maxPrice ?? '');
  const [neighborhood, setNeighborhood] = useState(initialFilters.neighborhood ?? '');
  const [maxDistanceKm, setMaxDistanceKm] = useState(initialFilters.maxDistanceKm ?? '');
  const [maxPriceError, setMaxPriceError] = useState(false);
  const [neighborhoodError, setNeighborhoodError] = useState(false);
  // El error de la API deja de verse en cuanto se cambia su campo. Se guarda el error ocultado (no el
  // campo): si llega otro 400, aunque sea del mismo campo, es otro objeto y vuelve a verse.
  const [hiddenServerError, setHiddenServerError] = useState<FilterFieldError | null>(null);

  // Si cambian los filtros de la URL (chips, «Atrás»), el panel pasa a mostrar los nuevos. El panel
  // no se vuelve a montar para no perder el foco, y si solo cambia la búsqueda no se pierde lo escrito.
  const filtersKey = JSON.stringify(initialFilters);
  const [shownFiltersKey, setShownFiltersKey] = useState(filtersKey);
  if (filtersKey !== shownFiltersKey) {
    setShownFiltersKey(filtersKey);
    setCategoryId(initialFilters.categoryId ?? '');
    // El precio que se acaba de aplicar se escribe tal cual está en la URL («1,5» → «1.5»): si es el
    // mismo, no se toca para no mover el cursor mientras se escribe.
    setMaxPrice((current) =>
      isValidMaxPrice(current) && normalizeMaxPrice(current) === (initialFilters.maxPrice ?? '')
        ? current
        : (initialFilters.maxPrice ?? ''),
    );
    setNeighborhood(initialFilters.neighborhood ?? '');
    setMaxDistanceKm(initialFilters.maxDistanceKm ?? '');
    setMaxPriceError(false);
    setNeighborhoodError(false);
  }

  const priceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ values: { categoryId, maxPrice, neighborhood, maxDistanceKm }, onApply });
  useEffect(() => {
    latest.current = { values: { categoryId, maxPrice, neighborhood, maxDistanceKm }, onApply };
  });
  useEffect(() => () => clearTimeout(priceTimer.current), []);

  function serverMessage(field: FilterKey): string | null {
    return serverError?.field === field && hiddenServerError !== serverError
      ? serverError.message
      : null;
  }

  function hideServerError(field: FilterKey) {
    if (serverError?.field === field) setHiddenServerError(serverError);
  }

  // Mientras la lista no ha llegado (o si no se ha podido cargar), el barrio de la URL sale como
  // opción: lo que se ve es lo que se manda al aplicar. Si la lista llega y no está, SearchFilters lo
  // quita de la URL.
  const neighborhoodOptions =
    neighborhood && !neighborhoods.includes(neighborhood)
      ? [neighborhood, ...neighborhoods]
      : neighborhoods;

  const categoryMessage = serverMessage('categoryId');
  const priceMessage = maxPriceError ? MAX_PRICE_ERROR : serverMessage('maxPrice');
  const neighborhoodMessage = neighborhoodError
    ? DISTANCE_WITHOUT_NEIGHBORHOOD_ERROR
    : serverMessage('neighborhood');
  const distanceMessage = serverMessage('maxDistanceKm');

  // Valida y aplica. Si algo no es válido, enseña el error y no aplica nada.
  function apply(values: Record<FilterKey, string>) {
    if (!isValidMaxPrice(values.maxPrice)) {
      setMaxPriceError(true);
      return;
    }
    // Criterio 4 de US-03.08: una distancia sin barrio no se aplica.
    if (values.maxDistanceKm && !values.neighborhood) {
      setNeighborhoodError(true);
      return;
    }
    setMaxPriceError(false);
    setNeighborhoodError(false);
    latest.current.onApply({ ...values, maxPrice: normalizeMaxPrice(values.maxPrice) });
  }

  // Un cambio de desplegable se aplica al momento, con lo que haya en el precio.
  function applyChange(change: Partial<Record<FilterKey, string>>) {
    clearTimeout(priceTimer.current);
    apply({ ...latest.current.values, ...change });
  }

  // El precio espera a que se deje de escribir.
  function schedulePrice(value: string) {
    clearTimeout(priceTimer.current);
    priceTimer.current = setTimeout(
      () => apply({ ...latest.current.values, maxPrice: value }),
      PRICE_DEBOUNCE_MS,
    );
  }

  // Intro en el precio lo aplica sin esperar.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyChange({});
  }

  function handleClear() {
    setCategoryId('');
    setMaxPrice('');
    setNeighborhood('');
    setMaxDistanceKm('');
    setMaxPriceError(false);
    setNeighborhoodError(false);
    clearTimeout(priceTimer.current);
    onClear();
  }

  return (
    <form
      id={id}
      className="card filters-panel"
      data-open={open}
      aria-label="Filtros"
      noValidate
      onSubmit={handleSubmit}
    >
      <p className="filters-title">
        <Icon name="tune" />
        Filtros
      </p>
      <div className="filters-fields">
        <div className="form-field">
          <label htmlFor={`${fieldId}-categoria`}>Categoría</label>
          <select
            id={`${fieldId}-categoria`}
            value={categoryId}
            aria-invalid={categoryMessage !== null}
            aria-describedby={categoryMessage ? `${fieldId}-categoria-error` : undefined}
            onChange={(event) => {
              setCategoryId(event.target.value);
              hideServerError('categoryId');
              applyChange({ categoryId: event.target.value });
            }}
          >
            <option value="">Todas</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {categoriesError && onRetryCategories && (
            <ListLoadError message={categoriesError} onRetry={onRetryCategories} />
          )}
          {categoryMessage && (
            // Los errores de la API ya se anuncian en el aviso de la página: aquí, sin role="alert".
            <p id={`${fieldId}-categoria-error`} className="field-error">
              {categoryMessage}
            </p>
          )}
        </div>

        <div className="form-field">
          <label htmlFor={`${fieldId}-precio`}>Precio máximo (€/día)</label>
          <input
            id={`${fieldId}-precio`}
            inputMode="decimal"
            value={maxPrice}
            aria-invalid={priceMessage !== null}
            aria-describedby={priceMessage ? `${fieldId}-precio-error` : undefined}
            onChange={(event) => {
              setMaxPrice(event.target.value);
              setMaxPriceError(false);
              hideServerError('maxPrice');
              schedulePrice(event.target.value);
            }}
          />
          {priceMessage && (
            <p
              id={`${fieldId}-precio-error`}
              className="field-error"
              role={maxPriceError ? 'alert' : undefined}
            >
              {priceMessage}
            </p>
          )}
        </div>

        <div className="form-field">
          <label htmlFor={`${fieldId}-barrio`}>Barrio</label>
          <select
            ref={neighborhoodRef}
            id={`${fieldId}-barrio`}
            value={neighborhood}
            aria-invalid={neighborhoodMessage !== null}
            aria-describedby={neighborhoodMessage ? `${fieldId}-barrio-error` : undefined}
            onChange={(event) => {
              setNeighborhood(event.target.value);
              setNeighborhoodError(false);
              hideServerError('neighborhood');
              applyChange({ neighborhood: event.target.value });
            }}
          >
            <option value="">Todos</option>
            {neighborhoodOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {neighborhoodsError && onRetryNeighborhoods && (
            <ListLoadError message={neighborhoodsError} onRetry={onRetryNeighborhoods} />
          )}
          {neighborhoodMessage && (
            <p
              id={`${fieldId}-barrio-error`}
              className="field-error"
              role={neighborhoodError ? 'alert' : undefined}
            >
              {neighborhoodMessage}
            </p>
          )}
        </div>

        <div className="form-field">
          <label htmlFor={`${fieldId}-distancia`}>Distancia</label>
          <select
            id={`${fieldId}-distancia`}
            value={maxDistanceKm}
            aria-invalid={distanceMessage !== null}
            aria-describedby={distanceMessage ? `${fieldId}-distancia-error` : undefined}
            onChange={(event) => {
              setMaxDistanceKm(event.target.value);
              setNeighborhoodError(false);
              hideServerError('maxDistanceKm');
              if (event.target.value && !neighborhood) neighborhoodRef.current?.focus();
              applyChange({ maxDistanceKm: event.target.value });
            }}
          >
            <option value="">Solo este barrio</option>
            {DISTANCE_OPTIONS.map((km) => (
              <option key={km} value={km}>
                Hasta {km} km
              </option>
            ))}
          </select>
          {distanceMessage && (
            <p id={`${fieldId}-distancia-error`} className="field-error">
              {distanceMessage}
            </p>
          )}
        </div>
      </div>

      <div className="filters-actions">
        <button type="button" className="button-quiet" onClick={handleClear}>
          Limpiar filtros
        </button>
      </div>
    </form>
  );
}
