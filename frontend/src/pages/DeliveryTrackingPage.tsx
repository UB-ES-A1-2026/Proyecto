// Generado con asistencia de IA (Claude)
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { LockerPanel } from '../components/LockerPanel';
import { Modal } from '../components/Modal';
import { ReturnRiderPanel } from '../components/ReturnRiderPanel';
import { StepList } from '../components/StepList';
import { StatePhotos } from '../components/StatePhotos';
import { useAuth } from '../context/useAuth';
import { useLiveRefresh, type LiveStatus } from '../hooks/useLiveRefresh';
import { ApiError } from '../services/apiClient';
import {
  advanceDelivery,
  advanceReturn,
  cancelReturnRider,
  confirmItemReceived,
  getDeliveryTracking,
  renewReturnCode,
  requestNewDeliveryCode,
  requestReturnRider,
  returnItem,
  type DeliveryTracking,
  type RiderStep,
} from '../services/deliveryTrackingService';
import type { StreamEvent } from '../services/eventStreamService';
import { NO_STATE_PHOTOS_MESSAGE } from '../services/statePhotoService';
import {
  buildSteps,
  describeMode,
  formatDateRange,
  formatDeliveryCode,
  isDelivered,
  isReturnOpen,
  isReturnedToLocker,
  lockerView,
  nextRiderStep,
  RESERVATION_STATUS_LABELS,
  RETURN_CANCELLED_MESSAGE,
  RETURN_IN_LOCKER_MESSAGE,
  RETURN_REQUESTED_MESSAGE,
  RETURN_TRIP_CONFLICTS,
  isNotStartedMessage,
  STEP_LABELS,
} from '../utils/deliveryTracking';
import { isRiderSession } from '../utils/rider';
import '../styles/tracking.css';

// Textos validados por Marc en el wireframe de US-05.02 (13/11).
const NOT_FOUND_MESSAGE = 'No hemos encontrado esta entrega.';
const OUTDATED_MESSAGE =
  'Este paso ya no está disponible: el estado ha cambiado. Te enseñamos el actual.';
const CODE_FORMAT_MESSAGE = 'Escribe las 6 cifras del código de entrega.';
// El código de la devolución usa el mismo aviso al renovarse (US-10.05, tarea #776).
const NEW_CODE_MESSAGE = 'Hemos generado un código nuevo. El anterior ya no vale.';

type LoadState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  // returnOpen: si aún se pueden subir las fotos de la devolución (US-09.03, #498).
  | { status: 'success'; tracking: DeliveryTracking; returnOpen: boolean };

function loaded(tracking: DeliveryTracking): LoadState {
  return { status: 'success', tracking, returnOpen: isReturnOpen(tracking, Date.now()) };
}

type RenterAction = 'received' | 'returned';

const RENTER_DIALOGS: Record<
  RenterAction,
  { title: string; question: string; result: string; confirm: string }
> = {
  received: {
    title: 'Ya tengo el objeto',
    question: '¿Ya tienes el objeto? No se puede deshacer',
    result: 'En curso',
    confirm: 'Sí, ya lo tengo',
  },
  returned: {
    title: 'He devuelto el objeto',
    question: '¿Has devuelto el objeto? No se puede deshacer',
    result: 'Finalizada',
    confirm: 'Sí, lo he devuelto',
  },
};

function LiveIndicator({ status }: { status: LiveStatus }) {
  if (status === 'connecting') return null;
  return (
    <p className={`tracking-live is-${status}`}>
      {status === 'live'
        ? '● Actualizado al momento'
        : '○ Sin conexión en tiempo real: se actualiza cada 5 s'}
    </p>
  );
}

// Seguimiento de una entrega y del alquiler (US-05.02, #67): solo una lista de estados con su
// fecha y hora, sin mapa. Lo ven el arrendatario, el propietario y el rider de la reserva; cada uno
// con sus botones. Los cambios llegan solos por el canal de tiempo real (#289).
// Mejora #756: esqueleto con la forma de la página (volver, título, datos y los pasos) en lugar de
// «Cargando la entrega…». Generado con asistencia de IA – revisado por Max, 14/12/2026.
function TrackingSkeleton() {
  return (
    <section className="tracking" aria-busy="true">
      <span role="status" className="manage-visually-hidden">
        Cargando la entrega…
      </span>
      <div aria-hidden="true">
        <span className="skeleton tracking-skeleton-back" />
        <span className="skeleton tracking-skeleton-title" />
        <span className="skeleton tracking-skeleton-facts" />
        <div className="card tracking-card">
          {[0, 1, 2, 3].map((index) => (
            <span key={index} className="skeleton tracking-skeleton-step" />
          ))}
          <span className="skeleton tracking-skeleton-action" />
        </div>
      </div>
    </section>
  );
}

export function DeliveryTrackingPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Seguimiento de la entrega');
  const { id = '' } = useParams();
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // El rider acaba de marcar «Entregada»: se le enseña la confirmación (mejora #712).
  // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
  const [riderDelivered, setRiderDelivered] = useState(false);
  const [renewingCode, setRenewingCode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dialog, setDialog] = useState<RenterAction | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  // Solo vale la última respuesta: si se piden dos recargas seguidas, la antigua se ignora.
  const lastRequest = useRef(0);
  // Tras una acción del armario con aviso, el foco va al aviso: el botón pulsado ya no está
  // (US-05.03, #641). Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
  const successRef = useRef<HTMLParagraphElement>(null);
  const [focusSuccess, setFocusSuccess] = useState(0);

  const load = useCallback(() => {
    if (!token) return;
    const request = ++lastRequest.current;
    getDeliveryTracking(token, id)
      .then((tracking) => {
        if (request === lastRequest.current) setState(loaded(tracking));
      })
      .catch((requestError: unknown) => {
        if (request !== lastRequest.current) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (
          requestError instanceof ApiError &&
          (requestError.status === 404 || requestError.status === 403)
        ) {
          // No existe o no es tuya: el mismo mensaje en los dos casos.
          setState({ status: 'not-found' });
        } else if (
          requestError instanceof ApiError &&
          (requestError.status === 0 || requestError.status === 409)
        ) {
          // 409: la reserva aún no está pagada y no hay entrega que seguir (bug #735). Generado con
          // asistencia de IA – revisado por Alex, 14/12/2026
          setState({ status: 'error', message: requestError.message });
        } else {
          setState({
            status: 'error',
            message: 'No hemos podido cargar la entrega. Inténtalo de nuevo más tarde.',
          });
        }
      });
  }, [token, id, clearSession]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (focusSuccess) successRef.current?.focus();
  }, [focusSuccess]);

  const isRelevant = useCallback(
    (event: StreamEvent) =>
      event.type === 'entrega.estado' &&
      typeof event.data === 'object' &&
      event.data !== null &&
      'reservationId' in event.data &&
      event.data.reservationId === id,
    [id],
  );

  const tracking = state.status === 'success' ? state.tracking : null;
  const returnOpen = state.status === 'success' && state.returnOpen;
  const liveStatus = useLiveRefresh({
    token,
    refresh: load,
    isRelevant,
    onUnauthorized: clearSession,
    // Cancelado ya no puede cambiar nada. Finalizado, solo las fotos de la devolución, en su plazo.
    enabled:
      (tracking?.reservationStatus !== 'finished' || returnOpen) &&
      tracking?.reservationStatus !== 'cancelled',
  });

  async function runAction(
    action: () => Promise<DeliveryTracking>,
    successMessage?: string,
    onDone?: () => void,
  ) {
    if (submitting) return;
    setSubmitting(true);
    setNotice(null);
    setSuccess(null);
    setActionError(null);
    try {
      const updated = await action();
      lastRequest.current += 1;
      setState(loaded(updated));
      setCode('');
      setCodeError(null);
      if (successMessage) setSuccess(successMessage);
      onDone?.();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return;
      }
      // Los errores del código van en su campo, también el bloqueo tras 5 intentos (409 con
      // field "code"): si no, el rider vería «Este paso ya no está disponible».
      if (requestError instanceof ApiError && requestError.field === 'code') {
        setCodeError(requestError.message);
      } else if (
        requestError instanceof ApiError &&
        requestError.status === 409 &&
        (requestError.message === NO_STATE_PHOTOS_MESSAGE ||
          requestError.message === RETURN_IN_LOCKER_MESSAGE ||
          RETURN_TRIP_CONFLICTS.includes(requestError.message) ||
          isNotStartedMessage(requestError.message))
      ) {
        // Faltan las fotos del estado (US-09.02), o en un punto de recogida se devuelve en el armario
        // (US-05.08, #647; generado con asistencia de IA (Claude) – pendiente de revisar por Kai): se
        // dice eso, no que el paso ya no está disponible. Lo mismo antes de la fecha de inicio
        // (bug #737; generado con asistencia de IA – revisado por Alex, 14/12/2026) y con los 409 de
        // la devolución con rider (US-05.10, tarea #771; generado con asistencia de IA – revisado por
        // Max, 14/12/2026): un rider ya la ha aceptado, ya estaba pedida o el alquiler ya no la admite.
        setActionError(requestError.message);
        load();
      } else if (requestError instanceof ApiError && requestError.status === 409) {
        // Alguien ya ha cambiado el estado (otra pestaña, doble clic): se enseña el actual.
        setNotice(OUTDATED_MESSAGE);
        load();
      } else if (requestError instanceof ApiError) {
        setActionError(requestError.message);
      } else {
        setActionError('Ha ocurrido un error inesperado.');
      }
    } finally {
      setSubmitting(false);
      setRenewingCode(false);
      setDialog(null);
    }
  }

  // Lo que ha hecho el bloque del armario (US-05.03, #641): se pinta como el resto de acciones.
  // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
  function clearMessages() {
    setNotice(null);
    setSuccess(null);
    setActionError(null);
  }

  function applyLockerUpdate(updated: DeliveryTracking, message: string | null) {
    lastRequest.current += 1;
    setState(loaded(updated));
    if (message) {
      setSuccess(message);
      setFocusSuccess((count) => count + 1);
    }
  }

  function markOutdated() {
    setNotice(OUTDATED_MESSAGE);
    load();
  }

  if (state.status === 'loading') return <TrackingSkeleton />;

  if (state.status === 'not-found' || state.status === 'error') {
    // Bug #748: «Reintentar» y encabezado si no carga.
    // Generado con asistencia de IA – revisado por Max, 14/12/2026.
    // Un rider no tiene «Mis solicitudes» (RenterOnlyRoute lo mandaría al inicio): vuelve a sus
    // trabajos. Lo que no existe no se arregla volviendo a pedirlo: sin «Reintentar».
    return (
      <section className="tracking">
        <LoadError
          title="Entrega"
          message={state.status === 'not-found' ? NOT_FOUND_MESSAGE : state.message}
          onRetry={
            state.status === 'error'
              ? () => {
                  setState({ status: 'loading' });
                  load();
                }
              : undefined
          }
          back={
            isRiderSession(session)
              ? { to: '/trabajos/mios', label: 'Volver a Mis trabajos' }
              : { to: '/mis-solicitudes', label: 'Volver a Mis solicitudes' }
          }
        />
      </section>
    );
  }

  const current = state.tracking;
  const steps = buildSteps(current);
  const delivered = isDelivered(current);
  const isRenter = current.role === 'renter';
  const riderStep = current.role === 'rider' ? nextRiderStep(current.deliveryStatus) : null;
  // Las fotos del estado son obligatorias (US-09.02, #464): sin ellas no se entrega ni se recoge.
  const waitingPhotos = !current.deliveryPhotosConfirmed;
  const riderWaiting = riderStep === 'picked_up' && waitingPhotos;
  // Tarea #776 (US-10.05): el rider de la vuelta ve solo los pasos de la devolución (los de la ida
  // ya están hechos) y el propietario, además, a quién se la lleva.
  const isReturnRider = current.role === 'rider' && current.returnTrip?.mine === true;
  // Con el objeto en la taquilla, el arrendatario lo saca con el código (US-05.07, #591; tarea #660):
  // «Ya tengo el objeto» no sale. Generado con asistencia de IA – revisado por Max, 14/12/2026
  const lockerCode = lockerView(current) === 'code';
  const facts = [
    formatDateRange(current.startDate, current.endDate),
    describeMode(current),
    ...(isRenter ? [] : [`Arrendatario: ${current.renter.username}`]),
    ...(isReturnRider ? [`Propietario: ${current.owner.username}`] : []),
    `Alquiler: ${RESERVATION_STATUS_LABELS[current.reservationStatus]}`,
  ];

  // Cancelada con la entrega por hacer (US-04.05, #406): ni pasos ni botones, para nadie.
  if (current.reservationStatus === 'cancelled') {
    return (
      <section className="tracking" aria-labelledby="tracking-title">
        {current.role !== 'rider' && (
          <Link
            to="/mis-solicitudes"
            className="tracking-back"
            aria-label="Volver a Mis solicitudes"
          >
            <Icon name="chevron_left" size="1.25rem" />
            Mis solicitudes
          </Link>
        )}
        <h1 id="tracking-title" className="page-title">
          Entrega de {current.item.title}
        </h1>
        <p className="page-subtitle">{facts.join(' · ')}</p>
        <div className="card tracking-card">
          {notice && (
            <p role="alert" className="form-error manage-notice">
              <Icon name="error" />
              {notice}
            </p>
          )}
          {success && (
            <p role="status" className="form-success manage-notice" ref={successRef} tabIndex={-1}>
              <Icon name="check_circle" />
              {success}
            </p>
          )}
          <p role="status" className="manage-notice">
            <Icon name="do_not_disturb_on" />
            Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.
          </p>
          {/* Con el objeto aún en el armario, el propietario lo recoge (US-05.03, #641). */}
          {token && (
            <LockerPanel
              tracking={current}
              token={token}
              onStart={clearMessages}
              onUpdated={applyLockerUpdate}
              onOutdated={markOutdated}
              onReload={load}
              onUnauthorized={clearSession}
            />
          )}
        </div>
      </section>
    );
  }

  // Confirmación tras entregar, solo para el rider y solo en el momento de entregar (mejora #712).
  // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
  if (riderDelivered && current.role === 'rider') {
    return (
      <section className="tracking" aria-labelledby="tracking-title">
        <div className="card tracking-delivered" role="status">
          <h1
            id="tracking-title"
            className="page-title"
            tabIndex={-1}
            ref={(heading) => heading?.focus()}
          >
            <Icon name="check_circle" />{' '}
            {isReturnRider ? 'Objeto devuelto correctamente' : 'Objeto entregado correctamente'}
          </h1>
          <p>
            {isReturnRider
              ? `${current.item.title} · devuelto a ${current.owner.username}`
              : `${current.item.title} · entregado a ${current.renter.username}`}
          </p>
          <Link to="/trabajos" className="button-primary tracking-action">
            Volver a mis trabajos
          </Link>
        </div>
      </section>
    );
  }

  function handleRiderSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !riderStep) return;
    if (riderStep !== 'delivered') {
      void runAction(() => advanceDelivery(token, id, riderStep));
      return;
    }
    const digits = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(digits)) {
      setCodeError(CODE_FORMAT_MESSAGE);
      return;
    }
    void runAction(
      () => advanceDelivery(token, id, 'delivered', digits),
      undefined,
      () => setRiderDelivered(true),
    );
  }

  function confirmRenterAction(action: RenterAction) {
    if (!token) return;
    void runAction(() =>
      action === 'received' ? confirmItemReceived(token, id) : returnItem(token, id),
    );
  }

  // Si el código se bloquea tras 5 intentos, el arrendatario pide otro (POST …/codigo, T13).
  function renewCode() {
    if (!token) return;
    setRenewingCode(true);
    void runAction(() => requestNewDeliveryCode(token, id), NEW_CODE_MESSAGE);
  }

  // Devolución con rider (US-05.10, tarea #771): el aviso de éxito se lleva el foco, porque el botón
  // pulsado ya no está. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  function requestReturn() {
    if (!token) return Promise.resolve();
    return runAction(
      () => requestReturnRider(token, id),
      RETURN_REQUESTED_MESSAGE,
      () => setFocusSuccess((count) => count + 1),
    );
  }

  function cancelReturn() {
    if (!token) return Promise.resolve();
    return runAction(
      () => cancelReturnRider(token, id),
      RETURN_CANCELLED_MESSAGE,
      () => setFocusSuccess((count) => count + 1),
    );
  }

  // Devolución con rider, lado del rider y del propietario (US-10.05, tarea #776). Generado con
  // asistencia de IA – revisado por Max, 14/12/2026.
  function advanceReturnStep(step: RiderStep, digits?: string) {
    if (!token) return Promise.resolve();
    return runAction(
      () => advanceReturn(token, id, step, digits),
      undefined,
      step === 'delivered' ? () => setRiderDelivered(true) : undefined,
    );
  }

  function renewReturn() {
    if (!token) return Promise.resolve();
    return runAction(
      () => renewReturnCode(token, id),
      NEW_CODE_MESSAGE,
      () => setFocusSuccess((count) => count + 1),
    );
  }

  const dialogTexts = dialog ? RENTER_DIALOGS[dialog] : null;
  // Con la vuelta pedida, «He devuelto el objeto» va dentro de su bloque (y desaparece cuando un rider
  // la acepta); con la vuelta por pedir, pasa a secundario para que el principal sea «Pedir un rider».
  const returnTripPending = current.returnTrip?.status === 'pending';

  return (
    <section className="tracking" aria-labelledby="tracking-title">
      {current.role !== 'rider' && (
        <Link to="/mis-solicitudes" className="tracking-back" aria-label="Volver a Mis solicitudes">
          <Icon name="chevron_left" size="1.25rem" />
          Mis solicitudes
        </Link>
      )}
      <h1 id="tracking-title" className="page-title">
        Entrega de {current.item.title}
      </h1>
      <p className="page-subtitle">{facts.join(' · ')}</p>

      <div className="card tracking-card">
        {notice && (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {notice}
          </p>
        )}
        {actionError && (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {actionError}
          </p>
        )}
        {success && (
          <p role="status" className="form-success manage-notice" ref={successRef} tabIndex={-1}>
            <Icon name="check_circle" />
            {success}
          </p>
        )}

        {!isReturnRider && <StepList steps={steps} />}

        {current.role !== 'rider' && (
          <StatePhotos tracking={current} returnOpen={returnOpen} onConfirmed={load} />
        )}

        {/* Ya recogido en un punto de recogida (US-05.07, pantalla 9 del wireframe): hasta cuándo lo
            tiene. Tarea #660: generado con asistencia de IA – revisado por Max, 14/12/2026 */}
        {isRenter &&
          current.reservationStatus === 'in_progress' &&
          current.mode === 'pickup_point' &&
          !isReturnedToLocker(current) && (
            <p className="tracking-address">
              <Icon name="task_alt" />
              <span>
                Ya tienes el objeto. Devuélvelo el{' '}
                {formatDateRange(current.endDate, current.endDate)}.
              </span>
            </p>
          )}

        {/* Armario del punto de recogida: la ida es del propietario (US-05.03, #641) y la vuelta, de
            quien alquila hasta que lo deja y del propietario para recogerlo (US-05.08, #647). */}
        {token && (
          <LockerPanel
            tracking={current}
            token={token}
            onStart={clearMessages}
            onUpdated={applyLockerUpdate}
            onOutdated={markOutdated}
            onReload={load}
            onUnauthorized={clearSession}
          />
        )}

        {/* Devolución con rider (US-05.10, #733): el bloque del arrendatario y los pasos de la vuelta. */}
        <ReturnRiderPanel
          tracking={current}
          submitting={submitting}
          onRequest={requestReturn}
          onCancel={cancelReturn}
          onReturned={() => setDialog('returned')}
          onAdvance={advanceReturnStep}
          onRenewCode={renewReturn}
          codeError={codeError}
          onCodeChange={() => setCodeError(null)}
        />

        {/* El código solo lo ve el arrendatario y solo hasta que el rider lo usa (#67). */}
        {isRenter && current.mode === 'rider' && current.deliveryCode && !delivered && (
          <p className="tracking-code">
            Tu código de entrega: <strong>{formatDeliveryCode(current.deliveryCode)}</strong>.
            Enséñaselo al rider cuando te dé el objeto.
          </p>
        )}
        {isRenter && current.mode === 'rider' && current.deliveryCode && !delivered && (
          <>
            <p className="field-hint">¿El rider te dice que el código se ha bloqueado?</p>
            <button
              type="button"
              className="button-secondary tracking-action"
              disabled={submitting}
              onClick={renewCode}
            >
              {renewingCode ? 'Generando…' : 'Generar un código nuevo'}
            </button>
          </>
        )}

        {isRenter && current.mode !== 'rider' && !delivered && !lockerCode && (
          <>
            {current.pickupAddress && (
              <p className="tracking-address">
                <Icon name="location_on" />
                <span>Recógela en: {current.pickupAddress}</span>
              </p>
            )}
            {waitingPhotos && (
              <p className="tracking-waiting">
                <Icon name="photo_camera" />
                <span>
                  {current.owner.username} todavía no ha subido las fotos del estado. Cuando las
                  confirme, podrás marcar que ya tienes el objeto.
                </span>
              </p>
            )}
            <button
              type="button"
              className="button-primary tracking-action"
              disabled={submitting || waitingPhotos}
              onClick={() => setDialog('received')}
            >
              Ya tengo el objeto
            </button>
          </>
        )}

        {/* En un punto de recogida, «Devolver en el armario» lo sustituye (US-05.08, #647). */}
        {isRenter &&
          current.reservationStatus === 'in_progress' &&
          current.mode !== 'pickup_point' &&
          !current.returnTrip && (
            <>
              <p className="field-hint">
                Cuando se lo hayas devuelto al propietario, márcalo aquí.
              </p>
              <button
                type="button"
                className={`${current.returnRequest ? 'button-secondary' : 'button-primary'} tracking-action`}
                disabled={submitting}
                onClick={() => setDialog('returned')}
              >
                He devuelto el objeto
              </button>
            </>
          )}

        {/* «Valorar» se enseñará cuando US-08.01 y US-08.02 estén en develop (decisión de Marc). */}
        {current.reservationStatus === 'finished' && (
          <p className="tracking-finished">
            <Icon name="task_alt" />
            Alquiler finalizado.
          </p>
        )}

        {riderStep && (
          <form className="tracking-rider" onSubmit={handleRiderSubmit} noValidate>
            {riderStep === 'delivered' && (
              <div className="form-field">
                <label htmlFor="delivery-code">Código de entrega</label>
                <input
                  id="delivery-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={7}
                  value={code}
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? 'delivery-code-error' : 'delivery-code-hint'}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setCodeError(null);
                  }}
                />
                {codeError ? (
                  <p id="delivery-code-error" className="field-error" role="alert">
                    {codeError}
                  </p>
                ) : (
                  <p id="delivery-code-hint" className="field-hint">
                    Pídeselo al arrendatario.
                  </p>
                )}
              </div>
            )}
            {riderWaiting && (
              <p className="tracking-waiting">
                <Icon name="photo_camera" />
                <span>
                  El propietario todavía no ha subido las fotos del estado. Espera a que las
                  confirme antes de ir a recogerlo.
                </span>
              </p>
            )}
            <button
              type="submit"
              className="button-primary tracking-action"
              disabled={submitting || riderWaiting}
            >
              {submitting ? 'Guardando…' : `Marcar como ${STEP_LABELS[riderStep]}`}
            </button>
          </form>
        )}
      </div>

      {(current.reservationStatus !== 'finished' || returnOpen) && (
        <LiveIndicator status={liveStatus} />
      )}

      {dialog && dialogTexts && (
        <Modal title={dialogTexts.title} onClose={() => !submitting && setDialog(null)}>
          <div className="withdraw-notice">
            <span className="withdraw-notice-icon">
              <Icon name="warning" size="1.5rem" />
            </span>
            <div>
              <p className="withdraw-notice-question">{dialogTexts.question}</p>
              <p className="withdraw-notice-text">
                El alquiler de «{current.item.title}» pasará a «{dialogTexts.result}».
                {dialog === 'returned' &&
                  returnTripPending &&
                  ' Cancelaremos el rider que habías pedido.'}
              </p>
            </div>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="button-primary"
              disabled={submitting}
              onClick={() => confirmRenterAction(dialog)}
            >
              {submitting ? 'Guardando…' : dialogTexts.confirm}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={submitting}
              onClick={() => setDialog(null)}
            >
              Cancelar
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
