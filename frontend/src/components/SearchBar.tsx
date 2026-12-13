import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';

type SearchBarProps = {
  initialQuery?: string;
  // Búsqueda que se actualiza sola (US-03.01, mejora): con esta función, cada cambio del texto la
  // llama tras una espera, y el botón y Intro la llaman al momento. Sin ella (portada), «Buscar»
  // lleva a /buscar?q=….
  onQueryChange?: (query: string) => void;
};

// Espera entre teclas antes de buscar.
export const SEARCH_DEBOUNCE_MS = 300;

// Generado con asistencia de IA – revisado por Danyal, 31/10/2026. Búsqueda automática: generado con
// asistencia de IA (Claude) – pendiente de revisar por Kai.
export function SearchBar({ initialQuery = '', onQueryChange }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery);
  const [shownInitial, setShownInitial] = useState(initialQuery);
  const navigate = useNavigate();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestOnChange = useRef(onQueryChange);

  useEffect(() => {
    latestOnChange.current = onQueryChange;
  }, [onQueryChange]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Si la URL cambia por otro lado («Atrás»), el campo pasa a mostrar su texto. Lo que se ha escrito
  // y ya está en la URL no se toca (ni los espacios del final), para no perder el foco ni el cursor.
  if (initialQuery !== shownInitial) {
    setShownInitial(initialQuery);
    if (initialQuery !== query.trim()) setQuery(initialQuery);
  }

  function handleChange(value: string) {
    setQuery(value);
    if (!onQueryChange) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latestOnChange.current?.(value.trim()), SEARCH_DEBOUNCE_MS);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedQuery = query.trim();
    if (onQueryChange) {
      clearTimeout(timer.current);
      onQueryChange(trimmedQuery);
      return;
    }
    if (!trimmedQuery) return;

    navigate(`/buscar?q=${encodeURIComponent(trimmedQuery)}`);
  }

  return (
    <form className="search-bar" role="search" onSubmit={handleSubmit}>
      <div className="search-field">
        <label htmlFor="object-search">¿Qué quieres alquilar?</label>
        <input
          id="object-search"
          type="search"
          name="q"
          maxLength={100}
          placeholder="Por ejemplo, taladro"
          value={query}
          onChange={(event) => handleChange(event.target.value)}
        />
      </div>
      <button className="button-primary" type="submit">
        Buscar
      </button>
    </form>
  );
}
