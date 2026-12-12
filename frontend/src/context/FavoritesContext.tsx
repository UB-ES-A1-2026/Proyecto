import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ApiError } from '../services/apiClient';
import { getFavoriteIds, removeFavorite, saveFavorite } from '../services/favoriteService';
import { getMyItems } from '../services/itemService';
import { hasPendingFavorite, takePendingFavorite } from '../utils/pendingFavorite';
import { isRiderSession } from '../utils/rider';
import { FavoritesContext, SAVE_ERROR_MESSAGE } from './favoritesContextValue';
import { useAuth } from './useAuth';

// Favoritos de la sesión (US-02.06, #598). Se piden una vez, cuando hace falta el primer corazón:
// los ids guardados (GET /api/usuarios/me/favoritos/ids) y los objetos propios («Mis objetos»),
// que no llevan corazón. Guardar y quitar cambian el corazón al momento y lo deshacen si falla.
// Generado con asistencia de IA (Claude) – pendiente de revisión

type Loaded = {
  token: string;
  favorites: ReadonlySet<string>;
  own: ReadonlySet<string>;
};

type PageError = { path: string; message: string };

function withItem(set: ReadonlySet<string>, itemId: string, present: boolean): Set<string> {
  const next = new Set(set);
  if (present) next.add(itemId);
  else next.delete(itemId);
  return next;
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { session, clearSession } = useAuth();
  const { pathname } = useLocation();
  // Las cuentas de rider no tienen favoritos.
  const token = session && !isRiderSession(session) ? session.token : null;

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Se piden al montar el primer corazón, o al volver del login con un objeto pendiente.
  const [wanted, setWanted] = useState(hasPendingFavorite);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<PageError | null>(null);

  const current = loaded?.token === token ? loaded : null;
  const ready = current !== null;

  // Devuelve si se ha guardado o quitado de verdad: «Mis favoritos» (US-02.07) devuelve la tarjeta
  // a la lista si falla.
  const persist = useCallback(
    async (itemId: string, save: boolean): Promise<boolean> => {
      if (!token) return false;
      const setFavorite = (present: boolean) =>
        setLoaded((previous) =>
          previous?.token === token
            ? { ...previous, favorites: withItem(previous.favorites, itemId, present) }
            : previous,
        );

      setError(null);
      setBusy((previous) => withItem(previous, itemId, true));
      setFavorite(save);
      try {
        await (save ? saveFavorite(token, itemId) : removeFavorite(token, itemId));
        return true;
      } catch (requestError) {
        if (isUnauthorized(requestError)) {
          clearSession();
        } else {
          setFavorite(!save);
          setError({ path: pathname, message: SAVE_ERROR_MESSAGE });
        }
        return false;
      } finally {
        setBusy((previous) => withItem(previous, itemId, false));
      }
    },
    [token, pathname, clearSession],
  );

  useEffect(() => {
    if (!token || !wanted || ready) return;
    let ignore = false;

    Promise.all([
      getFavoriteIds(token),
      getMyItems(token)
        .then((items) => (Array.isArray(items) ? items.map((item) => item.id) : []))
        .catch(() => []),
    ])
      .then(([favoriteIds, ownIds]) => {
        if (ignore) return;
        const favorites = new Set(favoriteIds);
        const own = new Set(ownIds);
        setLoaded({ token, favorites, own });
        // Al volver de «Iniciar sesión», el objeto que se quiso guardar queda guardado
        // (criterio 3), salvo que sea suyo o ya lo tuviera.
        const pending = takePendingFavorite();
        if (pending !== null && !own.has(pending) && !favorites.has(pending)) {
          void persist(pending, true);
        }
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (isUnauthorized(requestError)) {
          clearSession();
          return;
        }
        // Sin conexión: los corazones salen vacíos y se puede seguir guardando.
        setLoaded({ token, favorites: new Set(), own: new Set() });
      });

    return () => {
      ignore = true;
    };
  }, [token, wanted, ready, clearSession, persist]);

  const requestLoad = useCallback(() => setWanted(true), []);

  const toggle = useCallback(
    (itemId: string) => {
      if (!current || busy.has(itemId)) return;
      void persist(itemId, !current.favorites.has(itemId));
    },
    [current, busy, persist],
  );

  // Quitar desde «Mis favoritos» (US-02.07): no hace falta haber cargado los corazones, porque la
  // lista ya dice que está guardado. Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
  const remove = useCallback((itemId: string) => persist(itemId, false), [persist]);

  const value = useMemo(
    () => ({
      ready,
      isFavorite: (itemId: string) => current?.favorites.has(itemId) ?? false,
      isOwn: (itemId: string) => current?.own.has(itemId) ?? false,
      requestLoad,
      toggle,
      remove,
      error: error?.path === pathname ? error.message : null,
    }),
    [ready, current, requestLoad, toggle, remove, error, pathname],
  );

  return <FavoritesContext value={value}>{children}</FavoritesContext>;
}
