// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 07/12/2026
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { chooseDelivery, getOfferPickupPoints } from '../services/deliveryChoiceService';
import type { OfferableMode } from '../services/deliveryOfferService';
import {
  DELIVERY_MODE_LABELS,
  formatDistance,
  type PickupPoint,
} from '../services/deliveryService';
import type { Reservation } from '../services/reservationService';
import { getDeliveryChoiceState, TRACKABLE_STATUSES } from '../utils/deliveryChoice';
import { formatPrice } from '../utils/rental';
import { DeliveryTimeline } from './DeliveryTimeline';
import { Icon, type IconName } from './Icon';

// Mismos textos que la API (#480): el frontend los comprueba antes de enviar.
export const NO_MODE_MESSAGE = 'Elige un modo de entrega.';
export const NO_POINT_MESSAGE = 'Elige un punto de recogida.';
export const POINTS_ERROR_MESSAGE = 'No hemos podido cargar los puntos de recogida.';
const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

// Los puntos que se ven de entrada: el resto, tras «Y N más…».
const VISIBLE_POINTS = 3;

const MODE_ORDER: OfferableMode[] = ['home', 'pickup_point'];
const MODE_ICONS: Record<OfferableMode, IconName> = { home: 'home', pickup_point: 'pin_drop' };

type NearbyPoint = PickupPoint & { distanceKm: number | null };
type PointsResult = { points: NearbyPoint[] } | { error: true };

type DeliveryChoiceProps = {
  reservation: Reservation;
  // La API devuelve la solicitud ya con la entrega elegida: la tarjeta pasa al resumen sin pedir
  // la lista.
  onChosen: (updated: Reservation) => void;
  // Ya no se puede elegir (409): hay que volver a pedir la solicitud.
  onOutdated?: () => void;
};

function amountOf(value: string | undefined): number {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

// Línea de tiempo, formulario, resumen y cancelación automática de «otra entrega» en una solicitud
// enviada (US-05.05, #510). Solo sale cuando la API dice que la solicitud va por ese camino.
export function DeliveryChoice({ reservation, onChosen, onOutdated }: DeliveryChoiceProps) {
  const { session, clearSession } = useAuth();
  const state = getDeliveryChoiceState(reservation);
  const owner = reservation.owner.username;
  const offeredModes = MODE_ORDER.filter((mode) => reservation.deliveryOffer?.modes.includes(mode));
  // Con un solo modo ofrecido ya viene marcado (aun así hay que confirmar).
  const initialMode: OfferableMode | '' = offeredModes.length === 1 ? offeredModes[0] : '';

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<OfferableMode | ''>(initialMode);
  const [pointId, setPointId] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [modeError, setModeError] = useState<string | null>(null);
  const [pointError, setPointError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [points, setPoints] = useState<PointsResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Se acaba de elegir aquí: el resumen se anima y se lleva el foco; lo devuelto solo lo sabe la
  // respuesta (al recargar, la API ya no guarda la tarifa del rider).
  const [fresh, setFresh] = useState(false);

  const openButtonRef = useRef<HTMLButtonElement>(null);
  const firstModeRef = useRef<HTMLInputElement>(null);
  const firstPointRef = useRef<HTMLInputElement>(null);
  const pointsRef = useRef<HTMLFieldSetElement>(null);
  // La página crea `onOutdated` en cada render: se guarda en una ref para no repetir la petición.
  const onOutdatedRef = useRef(onOutdated);
  const focusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const summaryRef = useRef<HTMLDivElement>(null);

  const token = session?.token;
  const reservationId = reservation.id;

  const hintId = useId();
  const modeErrorId = useId();
  const pointErrorId = useId();
  const requestErrorId = useId();

  const wantsPoints = open && offeredModes.includes('pickup_point');

  useEffect(() => {
    onOutdatedRef.current = onOutdated;
  });

  // Los puntos de recogida de esta oferta, de más cerca a más lejos (como en US-05.01). Salen de
  // la propia reserva porque el objeto puede no tener ese modo activado.
  useEffect(() => {
    if (!wantsPoints || !token) return;
    let ignore = false;
    getOfferPickupPoints(token, reservationId)
      .then((result) => {
        if (!ignore) setPoints({ points: result.pickupPoints });
      })
      .catch((error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
        } else if (error instanceof ApiError && error.status === 409) {
          // Ya no hay nada que elegir (o ese modo no se ofrece): se avisa y se vuelve a pedir.
          setRequestError(error.message);
          setOpen(false);
          onOutdatedRef.current?.();
        } else {
          setPoints({ error: true });
        }
      });
    return () => {
      ignore = true;
    };
  }, [wantsPoints, token, reservationId, attempt, clearSession]);

  // El foco diferido de «Cancelar» no debe dispararse con la tarjeta ya desmontada.
  useEffect(() => () => clearTimeout(focusTimer.current), []);

  // Al abrir el formulario, el foco va al primer modo.
  useEffect(() => {
    if (open) firstModeRef.current?.focus();
  }, [open]);

  // Tras confirmar, el foco va al resumen: el formulario que se usó ya no está.
  useEffect(() => {
    if (state === 'chosen' && fresh) summaryRef.current?.focus();
  }, [state, fresh]);

  if (!session || !token) return null;
  const authToken = token;

  function selectMode(next: OfferableMode) {
    setMode(next);
    setModeError(null);
    setRequestError(null);
    if (next !== 'pickup_point') setPointError(null);
  }

  function selectPoint(id: string) {
    setPointId(id);
    setPointError(null);
    setRequestError(null);
  }

  function close() {
    setOpen(false);
    setModeError(null);
    setPointError(null);
    setRequestError(null);
    // El botón vuelve a aparecer: se le devuelve el foco una vez pintado.
    clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => openButtonRef.current?.focus(), 0);
  }

  function retryPoints() {
    setPoints(null);
    setAttempt((current) => current + 1);
  }

  // El foco va al primer punto o, si aún no hay lista (cargando o fallida), a su grupo.
  function focusPoints() {
    (firstPointRef.current ?? pointsRef.current)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (mode === '') {
      setModeError(NO_MODE_MESSAGE);
      firstModeRef.current?.focus();
      return;
    }
    if (mode === 'pickup_point' && !pointId) {
      // Con la lista vacía ya se dice que no hay puntos: no se añade un error que lo contradiga.
      if (!(points && 'points' in points && points.points.length === 0)) {
        setPointError(NO_POINT_MESSAGE);
      }
      focusPoints();
      return;
    }

    setSubmitting(true);
    setRequestError(null);
    setModeError(null);
    setPointError(null);
    try {
      const updated = await chooseDelivery(
        authToken,
        reservation.id,
        mode === 'home' ? { mode } : { mode, pickupPointId: pointId },
      );
      setFresh(true);
      setOpen(false);
      onChosen(updated);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        return;
      }
      if (error instanceof ApiError && error.status === 400 && error.field === 'mode') {
        setModeError(error.message);
        firstModeRef.current?.focus();
      } else if (
        error instanceof ApiError &&
        error.status === 400 &&
        error.field === 'pickupPointId'
      ) {
        setPointError(error.message);
        focusPoints();
      } else if (error instanceof ApiError) {
        setRequestError(error.message);
        // 409: ya no hay nada que elegir aquí. 502: el formulario se queda para reintentar.
        if (error.status === 409) {
          setOpen(false);
          onOutdated?.();
        }
      } else {
        setRequestError(UNEXPECTED_MESSAGE);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const errorNotice = requestError && (
    <p id={requestErrorId} className="delivery-offer-error form-error" role="alert">
      <Icon name="error" />
      <span>{requestError}</span>
      <button
        type="button"
        className="delivery-offer-dismiss"
        aria-label="Cerrar aviso"
        onClick={() => setRequestError(null)}
      >
        <Icon name="close" size="1rem" />
      </button>
    </p>
  );

  if (state === null) return errorNotice || null;

  const riderFee = amountOf(reservation.deliveryAmount);
  // Lo devuelto del rider al elegir: lo guarda la API, así que sale igual tras recargar.
  const refunded = amountOf(reservation.deliveryOffer?.refundedDeliveryAmount ?? undefined);
  const chosen = reservation.delivery;
  const pickupPoint = chosen?.pickupPoint;
  const trackable = TRACKABLE_STATUSES.includes(reservation.status);
  const nearby = points && 'points' in points ? points.points : null;
  const visiblePoints = nearby && !showAll ? nearby.slice(0, VISIBLE_POINTS) : nearby;
  const hiddenPoints = nearby ? nearby.length - (visiblePoints?.length ?? 0) : 0;
  const deposit = reservation.deposit === undefined ? 1 : amountOf(reservation.deposit);

  return (
    <div className="delivery-offer delivery-choice">
      {!open && errorNotice}
      <DeliveryTimeline
        current={state === 'chosen' ? 'chosen' : 'offered'}
        failed={state === 'not_chosen'}
      />
      {state === 'choose' &&
        (open ? (
          <form className="delivery-offer-form" onSubmit={(event) => void submit(event)} noValidate>
            <fieldset aria-describedby={hintId}>
              <legend>Elige cómo recibir {reservation.item.title}</legend>
              <p id={hintId} className="delivery-offer-hint">
                {owner} te ofrece estas opciones.
                {riderFee > 0 && ` Te devolvemos los ${formatPrice(riderFee)} del rider.`}
              </p>
              {offeredModes.map((offered, index) => {
                const nameId = `${hintId}-${offered}-name`;
                const lineId = `${hintId}-${offered}-line`;
                const describedBy = [lineId, modeError ? modeErrorId : null]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div key={offered} className="delivery-choice-option">
                    <label className="offer-row">
                      <span className="offer-row-icon">
                        <Icon name={MODE_ICONS[offered]} />
                      </span>
                      <span className="offer-row-text">
                        <span id={nameId} className="offer-row-name">
                          {DELIVERY_MODE_LABELS[offered]}
                        </span>
                        <small id={lineId}>
                          {offered === 'home'
                            ? `Pasas a buscarlo por casa de ${owner}. Te damos la dirección al confirmar.`
                            : 'Elige uno cerca de ti.'}
                        </small>
                      </span>
                      <input
                        ref={index === 0 ? firstModeRef : undefined}
                        type="radio"
                        name={`${hintId}-mode`}
                        checked={mode === offered}
                        aria-labelledby={nameId}
                        aria-describedby={describedBy}
                        aria-invalid={modeError ? true : undefined}
                        onChange={() => selectMode(offered)}
                      />
                    </label>
                    {offered === 'pickup_point' && mode === 'pickup_point' && (
                      <fieldset
                        ref={pointsRef}
                        tabIndex={-1}
                        className="delivery-choice-points"
                        aria-describedby={pointError ? pointErrorId : undefined}
                      >
                        <legend>Puntos cercanos</legend>
                        {points === null && (
                          <p role="status" className="field-hint">
                            Cargando puntos cercanos…
                          </p>
                        )}
                        {points && 'error' in points && (
                          <div className="delivery-choice-points-error">
                            <p role="alert" className="field-error">
                              {POINTS_ERROR_MESSAGE}
                            </p>
                            <button
                              type="button"
                              className="button-secondary"
                              onClick={retryPoints}
                            >
                              Reintentar
                            </button>
                          </div>
                        )}
                        {nearby && nearby.length === 0 && (
                          <p className="field-hint">
                            Ahora mismo no hay puntos de recogida disponibles.
                          </p>
                        )}
                        {visiblePoints?.map((point, pointIndex) => (
                          <label
                            key={point.id}
                            className={`delivery-point${pointId === point.id ? ' is-selected' : ''}`}
                          >
                            <input
                              ref={pointIndex === 0 ? firstPointRef : undefined}
                              type="radio"
                              name={`${hintId}-point`}
                              value={point.id}
                              checked={pointId === point.id}
                              aria-describedby={pointError ? pointErrorId : undefined}
                              aria-invalid={pointError ? true : undefined}
                              onChange={() => selectPoint(point.id)}
                            />
                            <span className="delivery-point-name">
                              {point.name} · {point.address}
                            </span>
                            {point.distanceKm !== null && (
                              <span className="delivery-point-distance">
                                {formatDistance(point.distanceKm)}
                              </span>
                            )}
                          </label>
                        ))}
                        {pointError && (
                          <p
                            id={pointErrorId}
                            role="alert"
                            className="field-error delivery-offer-field-error"
                          >
                            <Icon name="error" size="1rem" />
                            {pointError}
                          </p>
                        )}
                        {hiddenPoints > 0 && (
                          <button
                            type="button"
                            className="delivery-choice-more"
                            onClick={() => setShowAll(true)}
                          >
                            Y {hiddenPoints} más, de más cerca a más lejos
                          </button>
                        )}
                      </fieldset>
                    )}
                  </div>
                );
              })}
              {modeError && (
                <p id={modeErrorId} className="field-error delivery-offer-field-error">
                  <Icon name="error" size="1rem" />
                  {modeError}
                </p>
              )}
            </fieldset>
            {errorNotice}
            <div className="delivery-offer-actions">
              <button
                className="button-secondary"
                type="button"
                disabled={submitting}
                onClick={close}
              >
                Cancelar
              </button>
              <button className="button-primary" type="submit" disabled={submitting}>
                {submitting ? 'Confirmando…' : 'Confirmar entrega'}
              </button>
            </div>
          </form>
        ) : (
          <div className="delivery-offer-panel is-notice">
            <p className="delivery-offer-title">
              <span className="delivery-offer-badge">
                <Icon name="swap_horiz" />
              </span>
              Elige otra entrega
            </p>
            <p>
              Ningún rider ha aceptado tu entrega. {owner} te ofrece otra forma de recibir el
              objeto.
            </p>
            <button
              ref={openButtonRef}
              className="button-primary"
              type="button"
              onClick={() => setOpen(true)}
            >
              Elegir otra entrega
            </button>
          </div>
        ))}
      {state === 'chosen' && (
        <div
          ref={summaryRef}
          className={`delivery-offer-panel is-chosen delivery-choice-summary${fresh ? ' is-fresh' : ''}`}
          role="status"
          tabIndex={-1}
        >
          <p className="delivery-offer-title">
            <span className="delivery-choice-check">
              <Icon name="check" />
            </span>
            Entrega confirmada
          </p>
          <dl className="delivery-choice-facts">
            <dt>Entrega:</dt>
            <dd>
              {chosen && DELIVERY_MODE_LABELS[chosen.mode]}
              {pickupPoint && ` · ${pickupPoint.name} · ${pickupPoint.address}`}
            </dd>
            {refunded > 0 && (
              <>
                <dt>Reembolso:</dt>
                <dd className="delivery-choice-refund">
                  Te hemos devuelto {formatPrice(refunded)} de la entrega por rider.
                </dd>
              </>
            )}
          </dl>
          {trackable && (
            <Link to={`/entregas/${reservation.id}`} className="button-primary">
              <Icon name="pin_drop" />
              Ver entrega
            </Link>
          )}
        </div>
      )}
      {state === 'not_chosen' && (
        <div className="delivery-offer-panel is-failed" role="status">
          <p className="delivery-offer-title">
            <Icon name="cancel" />
            Cancelada
          </p>
          <p>Se ha cancelado porque no se eligió ninguna entrega antes del inicio</p>
          <p>Te devolvemos lo pagado, sin penalización:</p>
          <ul className="delivery-choice-refunds">
            <li>Alquiler {formatPrice(amountOf(reservation.totalPrice))}</li>
            {riderFee > 0 && <li>Entrega por rider {formatPrice(riderFee)}</li>}
            {deposit > 0 && <li>La fianza no se cobra</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
