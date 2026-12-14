// Bug #749: carga de listas de referencia (categorías, barrios) con «Reintentar». Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useCallback, useEffect, useState } from 'react';

type ReferenceList<T> = {
  // `null` mientras carga o si ha fallado.
  items: T[] | null;
  error: string | null;
  // Vuelve a pedir la lista: borra el error y queda cargando hasta que responda la API.
  retry: () => void;
};

// Pide una lista al montar la pantalla. Si falla, guarda `errorMessage` y deja `retry` para volver a
// intentarlo sin recargar la página. `load` tiene que ser estable (una función del módulo de servicios).
export function useReferenceList<T>(
  load: () => Promise<T[]>,
  errorMessage: string,
): ReferenceList<T> {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    load()
      .then((result) => {
        if (!ignore) setItems(result);
      })
      .catch(() => {
        if (!ignore) setError(errorMessage);
      });
    return () => {
      ignore = true;
    };
  }, [load, errorMessage, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  return { items, error, retry };
}
