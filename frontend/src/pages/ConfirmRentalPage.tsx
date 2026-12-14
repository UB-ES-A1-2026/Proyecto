// Generado con asistencia de IA (Claude)
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { RentalCheckout } from '../components/RentalCheckout';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { getItemDetail, type ItemDetail } from '../services/itemService';
import { todayIso, validateRentalDates } from '../utils/rental';
import { deliverySelectionFrom, rentalDatesFrom, rentalDatesSearch } from '../utils/rentalDates';

type LoadState =
  | { requestKey: string; status: 'success'; item: ItemDetail }
  | { requestKey: string; status: 'not-found' }
  | { requestKey: string; status: 'error'; message: string };

// «Confirmar y pagar» (`/objetos/:id/solicitar?inicio=…&fin=…`, US-07.01): el resumen y el pago,
// en una página propia en lugar del panel de la ficha. Las fechas se eligen en la ficha.
// Mejora #756: esqueleto con la forma de la página (el pago a la izquierda y «Tu solicitud» a la
// derecha) en lugar de «Cargando el resumen…». Generado con asistencia de IA – revisado por Max, 14/12/2026.
function ConfirmRentalSkeleton() {
  return (
    <section className="confirm-rental" aria-busy="true">
      <span role="status" className="manage-visually-hidden">
        Cargando el resumen…
      </span>
      <div aria-hidden="true">
        <span className="skeleton confirm-skeleton-back" />
        <span className="skeleton confirm-skeleton-title" />
        <div className="checkout">
          <div className="card checkout-payment">
            <span className="skeleton manage-skeleton-title" />
            <span className="skeleton confirm-skeleton-field" />
            <span className="skeleton confirm-skeleton-field" />
            <span className="skeleton confirm-skeleton-button" />
          </div>
          <div className="card checkout-summary">
            <span className="skeleton manage-skeleton-title" />
            <span className="skeleton confirm-skeleton-item" />
            <span className="skeleton manage-skeleton-line" />
            <span className="skeleton manage-skeleton-line" />
            <span className="skeleton manage-skeleton-line" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function ConfirmRentalPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Confirmar y pagar');
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { session } = useAuth();
  const token = session?.token;
  const [result, setResult] = useState<LoadState | null>(null);
  // Bug #748: «Reintentar» y encabezado si no carga.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  // Cada «Reintentar» vuelve a pedir el objeto.
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([id, token, attempt]);

  const dates = rentalDatesFrom(searchParams);
  // La entrega elegida en la ficha (US-05.01). Sin ella (enlace copiado, pestaña nueva) se vuelve a
  // elegir en la ficha.
  const delivery = deliverySelectionFrom(location.state);
  const datesValid =
    dates !== null &&
    Object.keys(validateRentalDates(dates.startDate, dates.endDate, todayIso())).length === 0;
  const itemPath = `/objetos/${encodeURIComponent(id)}`;
  // La ficha con las fechas elegidas: «Volver», «Cambiar» y «Elegir otras fechas».
  const datesPath = dates ? `${itemPath}?${rentalDatesSearch(dates)}` : itemPath;

  const goToLogin = useCallback(() => {
    void navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
  }, [navigate, location.pathname, location.search]);

  useEffect(() => {
    if (!id || !datesValid) return;
    let ignore = false;

    getItemDetail(id, token)
      .then((item) => {
        if (!ignore) setResult({ requestKey, status: 'success', item });
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setResult({ requestKey, status: 'not-found' });
        } else {
          setResult({
            requestKey,
            status: 'error',
            message:
              requestError instanceof ApiError && requestError.status === 0
                ? requestError.message
                : 'No hemos podido cargar el objeto. Inténtalo de nuevo más tarde.',
          });
        }
      });

    return () => {
      ignore = true;
    };
  }, [id, token, requestKey, datesValid]);

  // Sin fechas válidas (enlace incompleto o fechas que ya han pasado) se eligen en la ficha.
  if (!id || !datesValid || !dates) return <Navigate to={itemPath} replace />;
  if (!delivery) return <Navigate to={datesPath} replace />;

  const current = result?.requestKey === requestKey ? result : null;

  if (current?.status === 'not-found') return <Navigate to={itemPath} replace />;

  if (current?.status === 'error') {
    return (
      <section className="confirm-rental">
        <LoadError
          title="Confirmar y pagar"
          message={current.message}
          onRetry={() => setAttempt((value) => value + 1)}
          back={{ to: datesPath, label: 'Volver al objeto' }}
        />
      </section>
    );
  }

  if (!current) return <ConfirmRentalSkeleton />;

  const { item } = current;
  // Un objeto propio o que ya no se puede alquilar: la ficha explica por qué.
  if (item.owner.id === session?.user.id || item.status !== 'published') {
    return <Navigate to={itemPath} replace />;
  }

  return (
    <section className="confirm-rental" aria-labelledby="confirm-rental-title">
      <Link to={datesPath} className="confirm-rental-back">
        <Icon name="chevron_left" size="1.25rem" />
        Volver a {item.title}
      </Link>
      <h1 id="confirm-rental-title" className="page-title">
        Confirmar y pagar
      </h1>
      <RentalCheckout
        item={{
          id: item.id,
          title: item.title,
          pricePerDay: Number(item.dailyPrice),
          photoUrl: item.photos[0]?.url,
          deposit: Number(item.deposit),
          ownerName: item.owner.username,
        }}
        startDate={dates.startDate}
        endDate={dates.endDate}
        datesPath={datesPath}
        delivery={delivery}
        // Pago al solicitar (US-07.01, #286): «Mis solicitudes» dice qué ha pasado con el dinero.
        onRequested={() =>
          void navigate('/mis-solicitudes', {
            state: {
              notice: `Solicitud enviada. Hemos bloqueado el importe hasta que ${item.owner.username} responda.`,
            },
          })
        }
        onSessionExpired={goToLogin}
      />
    </section>
  );
}
