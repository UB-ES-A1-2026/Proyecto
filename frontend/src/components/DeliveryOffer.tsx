// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 04/12/2026
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { DELIVERY_MODE_LABELS } from '../services/deliveryService';
import { offerDelivery, type OfferableMode } from '../services/deliveryOfferService';
import type { Reservation } from '../services/reservationService';
import { getDeliveryOfferState } from '../utils/deliveryOffer';
import { hasStarted, hoursUntilStart } from '../utils/deliveryTimeline';
import { DeliveryTimeline } from './DeliveryTimeline';
import { Icon, type IconName } from './Icon';

export const NO_MODES_MESSAGE = 'Elige al menos un modo de entrega.';
export const NO_ADDRESS_HINT = 'Añade tu dirección en "Editar" para ofrecer este modo.';
// Errores tras los que la solicitud ya no admite otra entrega: el formulario se cierra.
const CLOSING_STATUSES = [403, 404, 409];
const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

const MODE_ICONS: Record<OfferableMode, IconName> = { home: 'home', pickup_point: 'pin_drop' };

type DeliveryOfferProps = {
  reservation: Reservation;
  // La API devuelve la solicitud ya con la oferta: la tarjeta pasa a «Esperando…» sin pedir la lista.
  onOffered: (updated: Reservation) => void;
  // Un rider la aceptó (409) o ya estaba ofrecida: hay que volver a pedir la solicitud.
  onOutdated?: () => void;
};

// Línea de tiempo, aviso, formulario y estados de «otra entrega» en una solicitud recibida
// (US-05.04, #509). Solo sale cuando la API dice que la solicitud va por ese camino.
export function DeliveryOffer({ reservation, onOffered, onOutdated }: DeliveryOfferProps) {
  const { session, clearSession } = useAuth();
  const state = getDeliveryOfferState(reservation);
  const canOfferHome = reservation.canOfferHome ?? false;
  const renter = reservation.renter.username;

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Record<OfferableMode, boolean>>({
    home: canOfferHome,
    pickup_point: true,
  });
  const [modesError, setModesError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const offerButtonRef = useRef<HTMLButtonElement>(null);
  const firstCheckboxRef = useRef<HTMLInputElement>(null);
  const pickupCheckboxRef = useRef<HTMLInputElement>(null);
  const waitingRef = useRef<HTMLDivElement>(null);
  const justOffered = useRef(false);
  // Guarda síncrona: dos envíos en el mismo instante (Intro dos veces) solo mandan una petición.
  const sending = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const hintId = useId();
  const errorId = useId();
  const homeHintId = useId();

  // Al abrir el formulario, el foco va a la primera casilla que se pueda marcar.
  useEffect(() => {
    if (open) (canOfferHome ? firstCheckboxRef : pickupCheckboxRef).current?.focus();
  }, [open, canOfferHome]);

  // Con un error de la API el botón de enviar se desactiva o se quita: el foco va al aviso.
  useEffect(() => {
    if (requestError) errorRef.current?.focus();
  }, [requestError]);

  // Tras enviar, el foco va al estado nuevo: el botón que se pulsó ya no está.
  useEffect(() => {
    if (state === 'waiting' && justOffered.current) {
      justOffered.current = false;
      waitingRef.current?.focus();
    }
  }, [state]);

  if (!session) return null;
  const token = session.token;

  function focusFirstCheckbox() {
    (canOfferHome ? firstCheckboxRef : pickupCheckboxRef).current?.focus();
  }

  function toggle(mode: OfferableMode) {
    setSelected((current) => ({ ...current, [mode]: !current[mode] }));
    setModesError(null);
  }

  function close() {
    setOpen(false);
    setModesError(null);
    // El botón vuelve a aparecer: se le devuelve el foco una vez pintado.
    setTimeout(() => offerButtonRef.current?.focus(), 0);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const modes = (['home', 'pickup_point'] as const).filter(
      (mode) => selected[mode] && (mode !== 'home' || canOfferHome),
    );
    if (modes.length === 0) {
      setModesError(NO_MODES_MESSAGE);
      focusFirstCheckbox();
      return;
    }

    sending.current = true;
    setSubmitting(true);
    setRequestError(null);
    setModesError(null);
    try {
      const updated = await offerDelivery(token, reservation.id, modes);
      justOffered.current = true;
      setOpen(false);
      onOffered(updated);
    } catch (error: unknown) {
      justOffered.current = false;
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        return;
      }
      if (error instanceof ApiError && error.status === 400 && error.field === 'modes') {
        setModesError(error.message);
        focusFirstCheckbox();
      } else if (error instanceof ApiError) {
        setRequestError(error.message);
        // Con 403, 404 o 409 ya no hay nada que ofrecer aquí (otra sesión se adelantó o la solicitud
        // cambió). Con un fallo de red o un 500 el formulario sigue abierto para reintentar.
        if (CLOSING_STATUSES.includes(error.status)) setOpen(false);
        if (error.status === 409) onOutdated?.();
      } else {
        setRequestError(UNEXPECTED_MESSAGE);
      }
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  // Al cerrar el aviso, el foco no se pierde: va al botón, al estado o, si ya no hay nada de eso
  // (un rider aceptó), a la tarjeta.
  function dismissError() {
    // La tarjeta se busca antes: sin aviso ni estado, este bloque desaparece del DOM.
    const card = rootRef.current?.closest<HTMLElement>('article');
    setRequestError(null);
    setTimeout(() => {
      const target = offerButtonRef.current ?? waitingRef.current ?? card;
      if (target && !target.hasAttribute('tabindex') && target.tagName !== 'BUTTON') {
        target.tabIndex = -1;
      }
      target?.focus();
    }, 0);
  }

  const errorNotice = requestError && (
    <p ref={errorRef} tabIndex={-1} className="delivery-offer-error form-error" role="alert">
      <Icon name="error" />
      <span>{requestError}</span>
      <button
        type="button"
        className="delivery-offer-dismiss"
        aria-label="Cerrar aviso"
        onClick={dismissError}
      >
        <Icon name="close" size="1rem" />
      </button>
    </p>
  );

  if (state === null) {
    return errorNotice ? <div ref={rootRef}>{errorNotice}</div> : null;
  }

  const hoursLeft = state === 'notice' ? hoursUntilStart(reservation.startDate) : null;
  // «Faltan menos de 24 h» no vale si el alquiler empieza hoy (el backend cuenta «sin rider» hasta
  // el propio día de inicio) ni cuando falta menos de una hora.
  const noRiderReason =
    hoursLeft !== null
      ? 'Faltan menos de 24 h y ningún rider la ha aceptado.'
      : hasStarted(reservation.startDate)
        ? 'El alquiler empieza hoy y ningún rider ha aceptado la entrega.'
        : 'Falta menos de 1 h para el inicio y ningún rider la ha aceptado.';

  return (
    <div ref={rootRef} className="delivery-offer">
      {errorNotice}
      {state === 'notice' && (
        <>
          <DeliveryTimeline current="no_rider" hoursLeft={hoursLeft} />
          {open ? (
            <form
              className="delivery-offer-form"
              onSubmit={(event) => void submit(event)}
              noValidate
            >
              <fieldset aria-describedby={hintId}>
                <legend>Ofrece a {renter} otra forma de entrega</legend>
                <p id={hintId} className="delivery-offer-hint">
                  Marca una o las dos. {renter} elegirá entre ellas.
                </p>
                {(['home', 'pickup_point'] as const).map((mode) => {
                  const disabled = mode === 'home' && !canOfferHome;
                  const nameId = `${hintId}-${mode}-name`;
                  const describedBy = [
                    `${hintId}-${mode}-line`,
                    disabled ? homeHintId : null,
                    modesError ? errorId : null,
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <label key={mode} className={`offer-row${disabled ? ' is-disabled' : ''}`}>
                      <span className="offer-row-icon">
                        <Icon name={MODE_ICONS[mode]} />
                      </span>
                      <span className="offer-row-text">
                        <span id={nameId} className="offer-row-name">
                          {DELIVERY_MODE_LABELS[mode]}
                        </span>
                        <small id={`${hintId}-${mode}-line`}>
                          {mode === 'home'
                            ? `${renter} pasa a buscarlo por tu dirección.`
                            : `Lo dejas en un punto cercano y ${renter} lo recoge.`}
                        </small>
                        {disabled && (
                          <small id={homeHintId} className="offer-row-hint">
                            {NO_ADDRESS_HINT}
                          </small>
                        )}
                      </span>
                      <input
                        ref={
                          mode === 'pickup_point'
                            ? pickupCheckboxRef
                            : canOfferHome
                              ? firstCheckboxRef
                              : undefined
                        }
                        type="checkbox"
                        checked={selected[mode] && !disabled}
                        disabled={disabled}
                        aria-labelledby={nameId}
                        aria-describedby={describedBy}
                        aria-invalid={modesError && !disabled ? true : undefined}
                        onChange={() => toggle(mode)}
                      />
                    </label>
                  );
                })}
                {modesError && (
                  <p id={errorId} className="field-error delivery-offer-field-error">
                    <Icon name="error" size="1rem" />
                    {modesError}
                  </p>
                )}
              </fieldset>
              <div className="delivery-offer-actions">
                <button className="button-primary" type="submit" disabled={submitting}>
                  {submitting ? 'Enviando…' : `Enviar a ${renter}`}
                </button>
                <button
                  className="button-secondary"
                  type="button"
                  disabled={submitting}
                  onClick={close}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div className="delivery-offer-panel is-notice">
              <p className="delivery-offer-title">
                <span className="delivery-offer-badge">
                  <Icon name="pedal_bike" />
                </span>
                Ningún rider ha aceptado la entrega
              </p>
              <p>
                {noRiderReason} Ofrece a {renter} otra forma de recibir el objeto.
              </p>
              <button
                ref={offerButtonRef}
                className="button-primary"
                type="button"
                onClick={() => setOpen(true)}
              >
                Ofrecer otra entrega
              </button>
            </div>
          )}
        </>
      )}
      {state === 'waiting' && (
        <>
          <DeliveryTimeline current="offered" />
          <div
            ref={waitingRef}
            className="delivery-offer-panel is-waiting"
            role="status"
            tabIndex={-1}
          >
            <p className="delivery-offer-title">Esperando a que {renter} elija la entrega.</p>
            <p>Le has ofrecido:</p>
            <ul className="delivery-pills">
              {reservation.deliveryOffer?.modes.map((mode) => (
                <li key={mode} className="delivery-pill">
                  <Icon name={MODE_ICONS[mode]} size="1rem" />
                  {DELIVERY_MODE_LABELS[mode]}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {state === 'chosen' && (
        <>
          <DeliveryTimeline current="chosen" />
          <div className="delivery-offer-panel is-chosen" role="status">
            <p className="delivery-offer-title">
              <Icon name="check_circle" />
              {renter} ha elegido{' '}
              {reservation.delivery && DELIVERY_MODE_LABELS[reservation.delivery.mode]}
            </p>
            {reservation.delivery?.pickupPoint && (
              <p>
                {reservation.delivery.pickupPoint.name} · {reservation.delivery.pickupPoint.address}
              </p>
            )}
          </div>
        </>
      )}
      {state === 'not_chosen' && (
        <>
          <DeliveryTimeline current="offered" failed />
          <div className="delivery-offer-panel is-failed" role="status">
            <p className="delivery-offer-title">
              <Icon name="cancel" />
              Cancelada
            </p>
            <p>Se ha cancelado porque {renter} no eligió ninguna entrega antes del inicio.</p>
          </div>
        </>
      )}
    </div>
  );
}
