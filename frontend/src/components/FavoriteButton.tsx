import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/useAuth';
import { useFavorites } from '../context/useFavorites';
import { rememberPendingFavorite } from '../utils/pendingFavorite';
import { isRiderSession } from '../utils/rider';
import { Icon } from './Icon';

// Corazón de favoritos (US-02.06, #598) de las tarjetas y de la ficha. No sale en los objetos
// propios ni a los riders. Sin sesión lleva a «Iniciar sesión» y el objeto se guarda al volver.
// Generado con asistencia de IA (Claude) – pendiente de revisión

type FavoriteButtonProps = {
  itemId: string;
  // En la ficha ya se sabe de quién es; en las tarjetas sale de «Mis objetos».
  ownerId?: string;
  className?: string;
};

export function FavoriteButton({ itemId, ownerId, className }: FavoriteButtonProps) {
  const { session } = useAuth();
  const { ready, isFavorite, isOwn, requestLoad, toggle } = useFavorites();
  const navigate = useNavigate();
  const location = useLocation();
  const rider = isRiderSession(session);
  const signedIn = session !== null;

  useEffect(() => {
    if (signedIn && !rider) requestLoad();
  }, [signedIn, rider, requestLoad]);

  if (rider) return null;

  if (!session) {
    return (
      <HeartButton
        saved={false}
        className={className}
        onClick={() => {
          rememberPendingFavorite(itemId);
          void navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
        }}
      />
    );
  }

  // Hasta saber cuáles son suyos y cuáles tiene guardados, no se pinta: así no parpadea.
  if (ownerId === session.user.id || !ready || isOwn(itemId)) return null;

  return (
    <HeartButton saved={isFavorite(itemId)} className={className} onClick={() => toggle(itemId)} />
  );
}

type HeartButtonProps = {
  saved: boolean;
  className?: string;
  onClick: () => void;
};

// También lo usa «Mis favoritos» (US-02.07), donde todos están guardados.
export function HeartButton({ saved, className, onClick }: HeartButtonProps) {
  const label = saved ? 'Quitar de favoritos' : 'Guardar en favoritos';
  const classes = ['favorite-button', saved && 'favorite-button-saved', className]
    .filter(Boolean)
    .join(' ');

  return (
    <button type="button" className={classes} aria-label={label} title={label} onClick={onClick}>
      <Icon name={saved ? 'favorite_fill' : 'favorite'} />
    </button>
  );
}

// Aviso de fallo al guardar o quitar, encima de los resultados o del título de la ficha.
export function FavoriteError() {
  const { error } = useFavorites();
  if (!error) return null;
  return (
    <p role="alert" className="form-error manage-notice favorite-error">
      {error}
    </p>
  );
}
