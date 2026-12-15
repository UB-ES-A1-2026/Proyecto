// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
// Bug #753 («A convenir…» en mayúscula): generado con asistencia de IA – revisado por Max, 14/12/2026
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { FavoriteButton, FavoriteError } from '../components/FavoriteButton';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { OpenConversationButton } from '../components/OpenConversationButton';
import { RentalRequest } from '../components/RentalRequest';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { getItemDetail, type ItemDetail } from '../services/itemService';
import { categoryIcon } from '../utils/categoryIcons';
import { formatRiderSlots } from '../utils/delivery';
import { formatPrice } from '../utils/rental';
import { isRiderSession } from '../utils/rider';
import {
  deliveryDraftFrom,
  deliveryErrorsFrom,
  rentalDatesFrom,
  rentalDatesSearch,
} from '../utils/rentalDates';

type ItemDetailState =
  | { requestKey: string; status: 'success'; item: ItemDetail }
  | { requestKey: string; status: 'not-found' }
  | { requestKey: string; status: 'error'; message: string };

const AVAILABILITY: Record<ItemDetail['status'], { label: string; badge: string; icon: IconName }> =
  {
    published: { label: 'Disponible', badge: 'badge-success', icon: 'check_circle' },
    paused: {
      label: 'Pausado: no aparece en las búsquedas',
      badge: 'badge-warning',
      icon: 'pause',
    },
    withdrawn: { label: 'Retirado', badge: 'badge-neutral', icon: 'do_not_disturb_on' },
  };

// Mismos nombres que el paso «Entrega» de la solicitud (decisión 7 de #66, US-05.01).
const DELIVERY_METHODS = [
  { field: 'homeDelivery', label: 'Recoger en casa del propietario', icon: 'home' },
  { field: 'riderDelivery', label: 'Entrega por rider', icon: 'pedal_bike' },
  { field: 'pickupPointDelivery', label: 'Punto de recogida', icon: 'pin_drop' },
] as const;

// Las fotos están apiladas para fundirse al cambiar; solo la activa se anuncia como imagen.
// Mejora #757: una foto que no carga (URL caducada o rota) enseña el hueco de «sin foto» y no la
// imagen rota, también en su miniatura. El hueco ocupa la caja de la galería, así que no salta la
// maquetación; width y height le dan a las fotos su proporción antes de cargar. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
function ItemGallery({
  title,
  photos,
  category,
}: Pick<ItemDetail, 'title' | 'photos' | 'category'>) {
  const [activeIndex, setActiveIndex] = useState(0);
  // Las fotos cuya imagen no ha cargado: la foto grande y la miniatura comparten dirección.
  const [brokenIds, setBrokenIds] = useState<string[]>([]);

  function markBroken(id: string) {
    setBrokenIds((current) => (current.includes(id) ? current : [...current, id]));
  }

  if (photos.length === 0) {
    return (
      <div className="item-gallery-empty">
        <Icon name={categoryIcon(category.name)} size="3rem" />
        <p>Este objeto no tiene fotos.</p>
      </div>
    );
  }

  const activeBroken = brokenIds.includes(photos[activeIndex]?.id ?? '');

  return (
    <>
      <div className="item-gallery-main">
        {photos.map((photo, index) =>
          brokenIds.includes(photo.id) ? null : (
            <img
              key={photo.id}
              className="item-gallery-photo"
              data-active={index === activeIndex}
              src={photo.url}
              width={1200}
              height={800}
              alt={index === activeIndex ? `Foto ${index + 1} de ${title}` : ''}
              onError={() => markBroken(photo.id)}
            />
          ),
        )}
        {activeBroken && (
          <div className="item-gallery-empty">
            <Icon name={categoryIcon(category.name)} size="3rem" />
            <p>No se ha podido cargar la foto.</p>
          </div>
        )}
      </div>
      {photos.length > 1 && (
        <ul className="item-gallery-thumbs">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                className="item-gallery-thumb"
                aria-label={`Ver foto ${index + 1}`}
                aria-pressed={index === activeIndex}
                onClick={() => setActiveIndex(index)}
              >
                {brokenIds.includes(photo.id) ? (
                  <span className="item-gallery-thumb-empty">
                    <Icon name={categoryIcon(category.name)} size="1.5rem" />
                  </span>
                ) : (
                  <img
                    src={photo.url}
                    width={160}
                    height={120}
                    alt=""
                    onError={() => markBroken(photo.id)}
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// Lo que se puede hacer en el panel según quién mira el anuncio (US-03.03 y US-04.01).
function RentalAction({ item }: { item: ItemDetail }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const itemPath = `/objetos/${encodeURIComponent(item.id)}`;
  // Al volver de «Confirmar y pagar», las fechas siguen elegidas: van en la dirección de la ficha.
  const initialDates = rentalDatesFrom(searchParams);
  // Y la entrega que se había elegido (en el historial, no en la dirección: lleva la dirección de
  // entrega de quien alquila).
  const location = useLocation();
  const initialDraft = deliveryDraftFrom(location.state);
  // US-05.06 (#587): con «Cambiar la entrega» desde «Confirmar y pagar», el error de la API.
  const initialDeliveryErrors = deliveryErrorsFrom(location.state);

  const goToLogin = useCallback(() => {
    navigate('/login', { state: { from: itemPath } });
  }, [navigate, itemPath]);

  if (session?.user.id === item.owner.id) {
    return (
      <p className="rental-panel-note">
        <Icon name="info" />
        Este anuncio es tuyo.
      </p>
    );
  }

  // El backend solo enseña estos objetos a su propietario y también rechaza la solicitud (404).
  if (item.status !== 'published') {
    return (
      <p className="rental-panel-note">
        <Icon name="do_not_disturb_on" />
        Este objeto no se puede alquilar ahora.
      </p>
    );
  }

  if (!session) {
    return (
      <>
        <button type="button" className="button-primary" onClick={goToLogin}>
          Alquilar
        </button>
        <p className="field-hint rental-panel-hint">Inicia sesión para elegir las fechas.</p>
      </>
    );
  }

  return (
    <RentalRequest
      key={item.id}
      item={{
        id: item.id,
        title: item.title,
        pricePerDay: Number(item.dailyPrice),
        neighborhood: item.neighborhood,
      }}
      initialDates={initialDates ?? undefined}
      initialDraft={initialDraft}
      initialDeliveryErrors={initialDeliveryErrors}
      // Las fechas se guardan en la dirección de la ficha y la entrega en el historial, para que
      // «Atrás» desde la página de pago vuelva con ellas, y se abre «Confirmar y pagar» (US-07.01).
      onContinue={({ delivery, draft, ...dates }) => {
        const search = `?${rentalDatesSearch(dates)}`;
        void navigate({ search }, { replace: true, state: { deliveryDraft: draft } });
        void navigate(`${itemPath}/solicitar${search}`, { state: { delivery } });
      }}
      onSessionExpired={goToLogin}
    />
  );
}

function ItemDetailSkeleton() {
  return (
    <div className="item-detail" role="status">
      <span className="item-visually-hidden">Cargando el objeto…</span>
      <div className="item-heading">
        <div className="skeleton item-skeleton-title" />
        <div className="skeleton item-skeleton-line" />
      </div>
      <div className="item-gallery">
        <div className="skeleton item-skeleton-gallery" />
      </div>
      <div className="card rental-panel">
        <div className="skeleton item-skeleton-title" />
        <div className="skeleton item-skeleton-line" />
        <div className="skeleton item-skeleton-button" />
      </div>
      <div className="item-info">
        <div>
          <div className="skeleton item-skeleton-line" />
          <div className="skeleton item-skeleton-line" />
          <div className="skeleton item-skeleton-line" />
        </div>
      </div>
    </div>
  );
}

export function ItemDetailPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const token = session?.token;
  const [result, setResult] = useState<ItemDetailState | null>(null);
  // Bug #748: «Reintentar» y encabezado si no carga.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  // Cada «Reintentar» vuelve a pedir el objeto.
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([id, token, attempt]);

  useEffect(() => {
    let ignore = false;

    if (!id) return;

    getItemDetail(id, token)
      .then((data) => {
        if (!ignore) setResult({ requestKey, status: 'success', item: data });
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setResult({ requestKey, status: 'not-found' });
        } else if (requestError instanceof ApiError && requestError.status === 0) {
          setResult({ requestKey, status: 'error', message: requestError.message });
        } else {
          setResult({
            requestKey,
            status: 'error',
            message: 'No hemos podido cargar el objeto. Inténtalo de nuevo más tarde.',
          });
        }
      });

    return () => {
      ignore = true;
    };
  }, [id, requestKey, token]);

  const currentResult = result?.requestKey === requestKey ? result : null;
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle(currentResult?.status === 'success' ? currentResult.item.title : 'Objeto');

  if (!id || currentResult?.status === 'not-found') {
    return (
      <section className="item-not-found empty-state">
        <Icon name="search_off" />
        <h1>No hemos encontrado este objeto</h1>
        <p>Puede que se haya retirado o que el enlace no sea correcto.</p>
        <Link to="/" className="button-secondary">
          Volver al inicio
        </Link>
      </section>
    );
  }

  if (!currentResult) {
    return <ItemDetailSkeleton />;
  }

  if (currentResult.status === 'error') {
    return (
      <LoadError
        title="Ficha del objeto"
        message={currentResult.message}
        onRetry={() => setAttempt((current) => current + 1)}
        back={{ to: '/', label: 'Volver al inicio' }}
      />
    );
  }

  const { item } = currentResult;
  const availability = AVAILABILITY[item.status];
  // Con rider, sus franjas juntando las seguidas (US-02.05, #613): «Entrega por rider: de 17:00 a 21:00».
  const deliveryMethods = DELIVERY_METHODS.filter(({ field }) => item[field]);

  return (
    <article className="item-detail stagger">
      <header className="item-heading">
        <FavoriteError />
        <div className="item-heading-title">
          <h1>{item.title}</h1>
          <FavoriteButton itemId={item.id} ownerId={item.owner.id} />
        </div>
        <div className="item-tags">
          <span className="item-neighborhood">
            <Icon name="location_on" />
            {item.neighborhood}
          </span>
          <span className="badge badge-neutral">
            <Icon name="category" />
            {item.category.name}
          </span>
        </div>
      </header>

      <div className="item-gallery">
        <ItemGallery
          key={item.id}
          title={item.title}
          photos={item.photos}
          category={item.category}
        />
      </div>

      <aside className="card rental-panel" aria-label="Alquiler de este objeto">
        <div className="rental-panel-summary">
          <p className="rental-panel-price">
            <span className="rental-panel-amount">{formatPrice(Number(item.dailyPrice))}</span> /
            día
          </p>
          <span className={`badge ${availability.badge} item-availability`}>
            <Icon name={availability.icon} />
            {availability.label}
          </span>
        </div>
        <p className="rental-panel-deposit">
          <Icon name="shield" />
          {Number(item.deposit) === 0
            ? 'Sin fianza'
            : `Fianza: ${formatPrice(Number(item.deposit))}`}
        </p>
        <div className="rental-panel-action">
          <RentalAction item={item} />
        </div>
      </aside>

      <div className="item-info">
        <section className="item-section">
          <h2>Descripción</h2>
          <p className="item-description">{item.description}</p>
        </section>

        <section className="item-section">
          <h2>Formas de entrega</h2>
          <ul className="item-delivery">
            {deliveryMethods.length > 0 ? (
              deliveryMethods.map((method) => (
                <li key={method.field}>
                  <Icon name={method.icon} />
                  <span>
                    {method.field === 'riderDelivery'
                      ? `${method.label}: ${formatRiderSlots(item.riderSlots)}`
                      : method.label}
                  </span>
                </li>
              ))
            ) : (
              <li>
                <Icon name="handshake" />
                <span>A convenir con el propietario</span>
              </li>
            )}
          </ul>
        </section>

        <section className="card item-owner" aria-label="Propietario">
          {/* Su foto de perfil, o su inicial si no tiene (US-03.05, wireframe pantalla 2). Generado
              con asistencia de IA (Claude), pendiente de revisión. */}
          <UserAvatar username={item.owner.username} photo={item.owner.photo} size={3} />
          <p>
            Publicado por{' '}
            <Link to={`/usuarios/${encodeURIComponent(item.owner.id)}`} className="item-owner-link">
              {item.owner.username}
            </Link>
            {/* Tarea #768: la insignia va DESPUÉS del enlace, para que el texto siga empezando por
                «Publicado por {usuario}» (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026 */}
            {item.owner.verified && (
              <>
                {' · '}
                <span className="badge badge-success">
                  <Icon name="verified" />
                  Verificado
                </span>
              </>
            )}
          </p>
          {/* «Enviar mensaje» (US-06.01, #525): no para su propietario, ni para una cuenta de rider,
              ni si el objeto ya no está publicado. Sin sesión lleva al login y vuelve aquí. */}
          {item.status === 'published' &&
            session?.user.id !== item.owner.id &&
            !isRiderSession(session) && (
              <OpenConversationButton
                target={{ itemId: item.id }}
                returnTo={`/objetos/${encodeURIComponent(item.id)}`}
                label={`Enviar mensaje a ${item.owner.username}`}
              />
            )}
        </section>
      </div>
    </article>
  );
}
