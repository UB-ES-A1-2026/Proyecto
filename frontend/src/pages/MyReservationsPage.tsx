// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
// Mejora #754: se actualiza sola con el canal de tiempo real. Generado con asistencia de IA – revisado por Max, 14/12/2026
// Tarea #779: «Pedir más días» (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Mejora #758: «No tienes solicitudes.» en «Enviadas». Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { CancelReservation } from '../components/CancelReservation';
import { DeliveryChoice } from '../components/DeliveryChoice';
import { DeliveryOffer } from '../components/DeliveryOffer';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { MarkGoodCondition } from '../components/MarkGoodCondition';
import { OpenIncident } from '../components/OpenIncident';
import { OpenConversationButton } from '../components/OpenConversationButton';
import { ReservationCard } from '../components/ReservationCard';
import { ReservationDecision } from '../components/ReservationDecision';
import { ExtensionDecision } from '../components/ExtensionDecision';
import { RequestExtension } from '../components/RequestExtension';
import { useAuth } from '../context/useAuth';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { useWideLayout } from '../hooks/useWideLayout';
import { ApiError } from '../services/apiClient';
import type { StreamEvent } from '../services/eventStreamService';
import { getDeliveryChoiceState } from '../utils/deliveryChoice';
import type { OpenedIncident } from '../services/incidentService';
import type { DecidedReservation } from '../services/reservationDecisionService';
import {
  getMyReservations,
  type MyReservations,
  type Reservation,
} from '../services/reservationService';
import { pendingCount, pendingNotice, sortReceived } from '../utils/receivedOrder';

// Qué avisos del canal cambian esta lista: una solicitud nueva o una respuesta llegan como
// `notificacion.nueva` (el backend avisa a las dos partes) y los cambios de la entrega, como
// `entrega.estado`. Por si se añaden, también cualquier `reserva.*`.
function affectsReservations(event: StreamEvent): boolean {
  return (
    event.type === 'notificacion.nueva' ||
    event.type === 'entrega.estado' ||
    event.type.startsWith('reserva.')
  );
}

type ReservationSectionProps = {
  headingId: string;
  title: string;
  icon: IconName;
  count: number;
  emptyMessage: string;
  // Aviso sobre la lista, como «Tienes 1 solicitud por responder.» (US-04.08).
  notice?: string | null;
  children: ReactNode;
};

// El contador va fuera del <h2> porque el título da nombre a la región.
function ReservationSection({
  headingId,
  title,
  icon,
  count,
  emptyMessage,
  notice,
  children,
}: ReservationSectionProps) {
  return (
    <section aria-labelledby={headingId} role="region">
      <div className="reservation-section-header">
        <h2 id={headingId}>{title}</h2>
        <span className="reservation-section-count">{count}</span>
      </div>
      {notice && <p className="reservation-pending-notice">{notice}</p>}
      {count > 0 ? (
        <div className="reservation-list stagger">{children}</div>
      ) : (
        <div className="empty-state card manage-empty">
          <Icon name={icon} />
          <p>{emptyMessage}</p>
        </div>
      )}
    </section>
  );
}

// Lista y detalle (decisión de Kai, 20/11): las dos listas a la izquierda y la solicitud elegida,
// entera, a la derecha. Al entrar se elige la primera. Generado con asistencia de IA (Claude).
// El detalle lleva las mismas acciones que la tarjeta desplegable (aceptar, rechazar y cancelar).
// La reserva que pide «Ver solicitud» de la conversación (US-06.01), en el estado de la navegación.
function linkedReservationId(state: unknown): string | null {
  return typeof state === 'object' && state !== null && 'reservationId' in state
    ? String(state.reservationId)
    : null;
}

function ReservationsMasterDetail({
  reservations,
  renderActions,
  renderDeliveryOffer,
  justCancelledId,
  onSelect,
  requestedId,
}: {
  reservations: MyReservations;
  renderActions: (reservation: Reservation, role: 'sent' | 'received') => ReactNode;
  renderDeliveryOffer: (reservation: Reservation, role: 'sent' | 'received') => ReactNode;
  justCancelledId: string | null;
  // Al elegir otra, la que se acaba de cancelar deja de llevarse el foco si se vuelve a ella.
  onSelect: () => void;
  // La del aviso de la campana (US-06.03, #481): se elige esa en lugar de la primera.
  requestedId: string | null;
}) {
  // «Ver solicitud» de la conversación (US-06.01) llega con la reserva que hay que enseñar.
  const location = useLocation();
  const linkedId = linkedReservationId(location.state);
  const entries = [
    ...reservations.sent.map((reservation) => ({ reservation, role: 'sent' as const })),
    ...reservations.received.map((reservation) => ({ reservation, role: 'received' as const })),
  ];
  // Se fija al montar la del aviso o, si no hay, la primera (US-04.08): si la lista se reordena al
  // responder una, el detalle sigue en la misma solicitud en vez de saltar a la que pase a ser la primera.
  const [selectedId, setSelectedId] = useState<string | null>(
    () => requestedId ?? linkedId ?? entries[0]?.reservation.id ?? null,
  );
  function select(id: string) {
    setSelectedId(id);
    onSelect();
  }
  const selected = entries.find((entry) => entry.reservation.id === selectedId) ?? entries[0];

  return (
    <div className="reservation-master-detail">
      <div className="reservation-master-list">
        <ReservationSection
          headingId="sent-reservations-heading"
          title="Enviadas"
          icon="arrow_forward"
          count={reservations.sent.length}
          emptyMessage="No tienes solicitudes."
        >
          {reservations.sent.map((reservation) => (
            <ReservationCard
              key={reservation.id}
              reservation={reservation}
              role="sent"
              view="row"
              selected={reservation.id === selected?.reservation.id}
              onSelect={() => select(reservation.id)}
            />
          ))}
        </ReservationSection>
        <ReservationSection
          headingId="received-reservations-heading"
          title="Recibidas"
          icon="mail"
          count={reservations.received.length}
          emptyMessage="Todavía no has recibido solicitudes."
          notice={pendingNotice(pendingCount(reservations.received))}
        >
          {reservations.received.map((reservation) => (
            <ReservationCard
              key={reservation.id}
              reservation={reservation}
              role="received"
              view="row"
              selected={reservation.id === selected?.reservation.id}
              onSelect={() => select(reservation.id)}
            />
          ))}
        </ReservationSection>
      </div>
      {selected && (
        <section className="reservation-detail-pane" aria-label="Solicitud elegida">
          <ReservationCard
            key={selected.reservation.id}
            reservation={selected.reservation}
            role={selected.role}
            view="detail"
            justCancelled={selected.reservation.id === justCancelledId}
            deliveryOffer={renderDeliveryOffer(selected.reservation, selected.role)}
            hideTrackLink={
              selected.role === 'sent' && getDeliveryChoiceState(selected.reservation) === 'chosen'
            }
          >
            {renderActions(selected.reservation, selected.role)}
          </ReservationCard>
        </section>
      )}
    </div>
  );
}

export function MyReservationsPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Mis solicitudes');
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [reservations, setReservations] = useState<MyReservations | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bug #748: «Reintentar» y encabezado si no carga.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  // Cada «Reintentar» vuelve a pedir la lista.
  const [attempt, setAttempt] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const wide = useWideLayout();
  // «?solicitud=<id>»: se llega desde un aviso de la campana (US-06.03, #481). Cada vez que se pulsa
  // uno se vuelve a pedir la lista y se abre esa solicitud, aunque ya se estuviera aquí.
  // Generado con asistencia de IA (Claude) – pendiente de revisión
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get('solicitud');
  const visit = requestedId === null ? '' : `${requestedId}-${location.key}`;
  // Aviso que deja otra pantalla al volver aquí, como «Solicitud enviada.» (US-07.01, #286).
  const [notice] = useState<string | null>(() => {
    const state: unknown = location.state;
    return typeof state === 'object' && state !== null && 'notice' in state
      ? String(state.notice)
      : null;
  });

  // Se borra del historial para que no vuelva a salir al recargar la página.
  useEffect(() => {
    if (notice) void navigate('.', { replace: true, state: null });
  }, [notice, navigate]);

  // «Recibidas» ordenadas al pintar (US-04.08): al responder una, baja sola a su grupo.
  const ordered = useMemo(
    () => reservations && { ...reservations, received: sortReceived(reservations.received) },
    [reservations],
  );
  // En la lista estrecha, esa misma tarjeta sale desplegada.
  const [linkedId] = useState<string | null>(() => linkedReservationId(location.state));

  // La última que se ha cancelado aquí: su tarjeta lleva el foco al texto de la cancelación.
  const [justCancelledId, setJustCancelledId] = useState<string | null>(null);

  // Cada recarga lleva un número: solo vale la última, y un cambio hecho aquí (cancelar, ofrecer…)
  // descarta las que estaban en vuelo para que no devuelvan la tarjeta a como estaba.
  const refreshSeq = useRef(0);

  useEffect(() => {
    if (!token) return;
    let ignore = false;

    getMyReservations(token)
      .then((data) => {
        if (ignore) return;
        setReservations(data);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (requestError instanceof ApiError && requestError.status === 0) {
          setError(requestError.message);
        } else {
          setError('No hemos podido cargar tus solicitudes. Inténtalo de nuevo más tarde.');
        }
      });

    return () => {
      ignore = true;
    };
  }, [token, clearSession, visit, attempt]);

  // Al responder a una solicitud, su tarjeta toma enseguida lo que devuelve la API (estado, fianza,
  // entrega…), mezclado con lo que ya tenía: la respuesta no trae valoraciones, incidencia ni «otra
  // entrega». Después se vuelve a pedir la lista, que sí trae todo: al aceptar, la API rechaza sola
  // las pendientes que se solapan (bug #747).
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  function handleDecided(updated: DecidedReservation) {
    setReservations(
      (current) =>
        current && {
          ...current,
          received: current.received.map((reservation) =>
            reservation.id === updated.id ? { ...reservation, ...updated } : reservation,
          ),
        },
    );
    refreshReservations();
  }

  // Al cancelar (US-04.05, #309), la tarjeta pasa a «Cancelada» con la compensación, sin volver a
  // pedir la lista.
  function handleCancelled(updated: Reservation) {
    refreshSeq.current += 1;
    setJustCancelledId(updated.id);
    const replace = (list: Reservation[]) =>
      list.map((reservation) => (reservation.id === updated.id ? updated : reservation));
    setReservations(
      (current) => current && { sent: replace(current.sent), received: replace(current.received) },
    );
  }

  // Al abrir una incidencia (US-09.01, #468), la solicitud pasa a «Incidencia abierta» sin esperar a
  // la lista; después se vuelve a pedir para traer el estado real de la fianza. Vale para las
  // recibidas (propietario) y para las enviadas (arrendatario, US-09.04, #449).
  function handleIncidentOpened(reservationId: string, opened: OpenedIncident) {
    const incident = {
      id: opened.id,
      type: opened.type,
      status: opened.status,
      createdAt: opened.createdAt,
    };
    const withIncident = (list: Reservation[]) =>
      list.map((reservation) =>
        reservation.id === reservationId
          ? {
              ...reservation,
              incident,
              canOpenIncident: false,
              canMarkGoodCondition: false,
            }
          : reservation,
      );
    setReservations(
      (current) =>
        current && { sent: withIncident(current.sent), received: withIncident(current.received) },
    );
    refreshReservations();
  }

  // Al marcar que ha vuelto en buen estado (US-09.05, #469), la tarjeta pasa a la solicitud que
  // devuelve la API: fianza «Liberada» y sin los dos botones.
  function handleGoodCondition(updated: Reservation) {
    refreshSeq.current += 1;
    setReservations(
      (current) =>
        current && {
          ...current,
          received: current.received.map((reservation) =>
            reservation.id === updated.id ? { ...reservation, ...updated } : reservation,
          ),
        },
    );
  }

  // Si falla, la tarjeta se queda como estaba: el aviso ya explica lo que ha pasado.
  // Sin volver al esqueleto: la lista se cambia en el sitio, así que se conservan la solicitud
  // elegida y el scroll. Mejora #754.
  function refreshReservations() {
    if (!token) return;
    refreshSeq.current += 1;
    const seq = refreshSeq.current;
    getMyReservations(token)
      .then((data) => {
        if (seq !== refreshSeq.current) return;
        setReservations(data);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof ApiError && requestError.status === 401) clearSession();
      });
  }

  // Una solicitud nueva o un cambio de estado aparecen sin recargar (mejora #754). Lo ocurrido
  // durante un corte del canal no llega por él: al reconectar se vuelve a pedir. La primera
  // apertura no hace falta, la lista ya se pidió al entrar.
  const connectedBefore = useRef(false);
  useLiveRefresh({
    token,
    refresh: refreshReservations,
    isRelevant: affectsReservations,
    onUnauthorized: clearSession,
    onConnect: () => {
      if (connectedBefore.current) refreshReservations();
      connectedBefore.current = true;
    },
  });

  // Ofrecer otra entrega (US-05.04, #509): al enviar, la solicitud pasa a «Esperando…» con lo que
  // responde la API, sin volver a pedir la lista.
  function handleOffered(updated: Reservation) {
    refreshSeq.current += 1;
    setReservations(
      (current) =>
        current && {
          ...current,
          received: current.received.map((reservation) =>
            reservation.id === updated.id ? { ...reservation, ...updated } : reservation,
          ),
        },
    );
  }

  // Elegir otra entrega (US-05.05, #510): al confirmar, la solicitud pasa al resumen con lo que
  // responde la API, sin volver a pedir la lista. Igual al pedir más días (US-04.06, #65): la
  // tarjeta enseña la ampliación pendiente y ya no lleva el botón.
  function replaceSent(updated: Reservation) {
    // Descarta una recarga en vuelo (mejora #754): llegaría con la solicitud de antes.
    refreshSeq.current += 1;
    setReservations(
      (current) =>
        current && {
          ...current,
          sent: current.sent.map((reservation) =>
            reservation.id === updated.id ? { ...reservation, ...updated } : reservation,
          ),
        },
    );
  }

  // La línea de tiempo y los avisos de «otra entrega»: el propietario ofrece en «Recibidas» y el
  // arrendatario elige en «Enviadas».
  function renderDeliveryOffer(reservation: Reservation, role: 'sent' | 'received') {
    if (role === 'sent') {
      return (
        <DeliveryChoice
          reservation={reservation}
          onChosen={replaceSent}
          onOutdated={refreshReservations}
        />
      );
    }
    return (
      <DeliveryOffer
        reservation={reservation}
        onOffered={handleOffered}
        onOutdated={refreshReservations}
      />
    );
  }

  // Las acciones de una solicitud, iguales en la tarjeta desplegable y en el detalle de la vista
  // ancha: aceptar y rechazar en las recibidas, abrir una incidencia en las dos (US-09.01 y
  // US-09.04), decir que ha vuelto en buen estado (US-09.05) en las recibidas y cancelar en las dos
  // (US-04.05).
  function renderActions(reservation: Reservation, role: 'sent' | 'received') {
    const other = role === 'sent' ? reservation.owner.username : reservation.renter.username;
    return (
      <>
        {/* «Enviar mensaje» a la otra persona de la reserva (US-06.01, #525): las dos partes. */}
        <div className="reservation-message">
          <OpenConversationButton
            target={{ reservationId: reservation.id }}
            returnTo="/mis-solicitudes"
            label={`Enviar mensaje a ${other}`}
          />
        </div>
        {role === 'received' && (
          <ReservationDecision
            reservationId={reservation.id}
            status={reservation.status}
            onDecided={handleDecided}
            onOutdated={refreshReservations}
          />
        )}
        {/* Aceptar o rechazar la ampliación pendiente (US-04.10, #590). */}
        {role === 'received' && (
          <ExtensionDecision
            reservation={reservation}
            onDecided={handleOffered}
            onOutdated={refreshReservations}
          />
        )}
        <div className="incident-actions">
          {/* «Pedir más días» en el alquiler en curso de «Enviadas» (US-04.06, #65). */}
          <RequestExtension
            reservation={reservation}
            role={role}
            onRequested={replaceSent}
            onOutdated={refreshReservations}
          />
          <OpenIncident
            reservation={reservation}
            role={role}
            onOpened={handleIncidentOpened}
            onOutdated={refreshReservations}
          />
          <MarkGoodCondition
            reservation={reservation}
            role={role}
            onMarked={handleGoodCondition}
            onOutdated={refreshReservations}
          />
        </div>
        <CancelReservation
          reservation={reservation}
          role={role}
          onCancelled={handleCancelled}
          onOutdated={refreshReservations}
        />
      </>
    );
  }

  return (
    <section className="my-reservations">
      <div className="page-header">
        <div>
          <h1 className="page-title">Mis solicitudes</h1>
          <p className="page-subtitle">
            Sigue las que has enviado y responde a las que has recibido.
          </p>
        </div>
      </div>
      {notice && (
        <p role="status" className="form-success manage-notice">
          <Icon name="check_circle" />
          {notice}
        </p>
      )}
      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            setError(null);
            setAttempt((current) => current + 1);
          }}
        />
      ) : ordered && wide ? (
        <ReservationsMasterDetail
          key={visit}
          requestedId={requestedId}
          reservations={ordered}
          renderActions={renderActions}
          renderDeliveryOffer={renderDeliveryOffer}
          justCancelledId={justCancelledId}
          onSelect={() => setJustCancelledId(null)}
        />
      ) : ordered ? (
        <div className="reservation-sections">
          <ReservationSection
            headingId="sent-reservations-heading"
            title="Enviadas"
            icon="arrow_forward"
            count={ordered.sent.length}
            emptyMessage="No tienes solicitudes."
          >
            {ordered.sent.map((reservation) => (
              <ReservationCard
                key={`${reservation.id}${reservation.id === requestedId ? visit : ''}`}
                reservation={reservation}
                role="sent"
                requested={reservation.id === requestedId}
                justCancelled={reservation.id === justCancelledId}
                deliveryOffer={renderDeliveryOffer(reservation, 'sent')}
                hideTrackLink={getDeliveryChoiceState(reservation) === 'chosen'}
                defaultExpanded={reservation.id === linkedId}
              >
                {renderActions(reservation, 'sent')}
              </ReservationCard>
            ))}
          </ReservationSection>
          <ReservationSection
            headingId="received-reservations-heading"
            title="Recibidas"
            icon="mail"
            count={ordered.received.length}
            emptyMessage="Todavía no has recibido solicitudes."
            notice={pendingNotice(pendingCount(ordered.received))}
          >
            {ordered.received.map((reservation) => (
              <ReservationCard
                key={`${reservation.id}${reservation.id === requestedId ? visit : ''}`}
                reservation={reservation}
                role="received"
                requested={reservation.id === requestedId}
                justCancelled={reservation.id === justCancelledId}
                deliveryOffer={renderDeliveryOffer(reservation, 'received')}
                defaultExpanded={reservation.id === linkedId}
              >
                {renderActions(reservation, 'received')}
              </ReservationCard>
            ))}
          </ReservationSection>
        </div>
      ) : (
        <>
          <p role="status" className="manage-visually-hidden">
            Cargando tus solicitudes…
          </p>
          <div className="reservation-sections" aria-hidden="true">
            {[0, 1].map((column) => (
              <div key={column} className="reservation-list">
                <div className="skeleton manage-skeleton-title" />
                {[0, 1, 2].map((placeholder) => (
                  <div key={placeholder} className="skeleton reservation-skeleton" />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
