import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { FavoriteError, HeartButton } from '../components/FavoriteButton';
import { Icon } from '../components/Icon';
import { ItemCard, ItemGridSkeleton } from '../components/ItemCard';
import { useAuth } from '../context/useAuth';
import { useFavorites } from '../context/useFavorites';
import { ApiError } from '../services/apiClient';
import { getFavorites, type FavoriteItem } from '../services/favoriteService';

// «Mis favoritos» (US-02.07, #588): los objetos que la persona ha guardado con el corazón
// (US-02.06), del último guardado al primero. Se llega desde «Mi perfil». Quitar uno lo saca de la
// lista al momento; si falla, vuelve a su sitio con el aviso de US-02.06.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026

const LOAD_ERROR_MESSAGE = 'No hemos podido cargar tus favoritos. Inténtalo de nuevo más tarde.';
const EMPTY_MESSAGE =
  'Todavía no tienes favoritos. Pulsa el corazón de un objeto para guardarlo aquí.';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; items: FavoriteItem[] };

export function MyFavoritesPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Mis favoritos');
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const { remove } = useFavorites();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  // Cada «Reintentar» vuelve a pedir la lista.
  const [attempt, setAttempt] = useState(0);
  // Los que se están quitando o ya se han quitado: salen de la lista sin esperar a la API.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  // Texto para el lector de pantalla al quitar uno: la tarjeta, y con ella el foco, ya no está.
  const [announcement, setAnnouncement] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!token) return;
    let ignore = false;

    getFavorites(token)
      .then((items) => {
        if (!ignore) setState({ status: 'success', items });
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (requestError instanceof ApiError && requestError.status === 0) {
          setState({ status: 'error', message: requestError.message });
        } else {
          setState({ status: 'error', message: LOAD_ERROR_MESSAGE });
        }
      });

    return () => {
      ignore = true;
    };
  }, [token, clearSession, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((current) => current + 1);
  }

  async function handleRemove(item: FavoriteItem) {
    if (removed.has(item.id)) return;
    setRemoved((current) => new Set(current).add(item.id));
    setAnnouncement(`Se ha quitado «${item.title}» de tus favoritos.`);
    // Sin mover la página: en el móvil, la persona sigue donde estaba en la lista.
    titleRef.current?.focus({ preventScroll: true });

    const ok = await remove(item.id);
    if (!ok) {
      // Vuelve a su sitio: el orden sale de la lista que dio la API.
      setRemoved((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
      setAnnouncement('');
    }
  }

  const visible =
    state.status === 'success' ? state.items.filter((item) => !removed.has(item.id)) : [];

  return (
    <section className="my-favorites">
      <div className="page-header">
        <div>
          <h1 className="page-title" ref={titleRef} tabIndex={-1}>
            Mis favoritos
          </h1>
          <p className="page-subtitle">Los objetos que has guardado, del último al primero.</p>
        </div>
      </div>

      <p role="status" className="manage-visually-hidden">
        {state.status === 'loading' ? 'Cargando tus favoritos…' : announcement}
      </p>
      <FavoriteError />

      {state.status === 'loading' ? (
        <ItemGridSkeleton count={4} />
      ) : state.status === 'error' ? (
        <div className="my-favorites-error">
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {state.message}
          </p>
          <button type="button" className="button-secondary" onClick={retry}>
            Reintentar
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state card">
          <Icon name="favorite" />
          <p>{EMPTY_MESSAGE}</p>
          <Link to="/buscar" className="button-secondary my-favorites-search">
            Buscar objetos
          </Link>
        </div>
      ) : (
        <ul className="item-grid stagger">
          {visible.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              paused={item.status === 'paused'}
              heart={
                <HeartButton
                  saved
                  className="item-card-favorite"
                  onClick={() => void handleRemove(item)}
                />
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
