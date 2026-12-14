// Tarea #779: «Pedir más días» de un alquiler en curso (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Botón en las acciones de la tarjeta de «Enviadas» y ventana con el calendario de demanda de
// US-04.07. Wireframe: docs/wireframes/US-04.06-pedir-mas-dias. Contrato de la API en #65 (#778).
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { getItemDemand } from '../services/demandService';
import { requestExtension } from '../services/rentalExtensionService';
import type { Reservation } from '../services/reservationService';
import { formatDayLabel, monthBounds, monthOf } from '../utils/calendar';
import { calculateTotalPrice, daysUntil, formatPrice, todayIso } from '../utils/rental';
import { DateRangeCalendar, type CalendarDemand } from './DateRangeCalendar';
import { Icon } from './Icon';
import { Modal } from './Modal';

// Los mismos textos que la API (#778).
const NOT_LATER_MESSAGE = 'La nueva fecha de fin tiene que ser posterior a la actual.';
const NOT_AVAILABLE_MESSAGE = 'El objeto no está disponible en esas fechas.';
// Como en el calendario de la solicitud (US-04.07).
const DEMAND_ERROR_MESSAGE = 'No se ha podido cargar la demanda de las fechas.';

type RequestExtensionProps = {
  reservation: Reservation;
  role: 'sent' | 'received';
  // La reserva que devuelve la API, ya con la ampliación pendiente.
  onRequested: (updated: Reservation) => void;
  // La API dice que ya no se puede (403, 404 o 409 «Ya has pedido…»/«Solo se pueden pedir…»): al
  // cerrar la ventana hay que volver a pedir la lista.
  onOutdated?: () => void;
};

// Solo el arrendatario, con el alquiler en curso y sin otra ampliación pendiente: lo dice la API
// con canRequestExtension. Sin el precio por día no se puede enseñar el importe.
export function RequestExtension({
  reservation,
  role,
  onRequested,
  onOutdated,
}: RequestExtensionProps) {
  const { session, clearSession } = useAuth();
  const [open, setOpen] = useState(false);

  if (
    !session ||
    role !== 'sent' ||
    !reservation.canRequestExtension ||
    reservation.item.dailyPrice === undefined
  ) {
    return null;
  }

  return (
    <div className="request-extension">
      <button
        type="button"
        className="button-secondary"
        aria-label={`Pedir más días de ${reservation.item.title}`}
        onClick={() => setOpen(true)}
      >
        <Icon name="event" />
        Pedir más días
      </button>
      {open && (
        <ExtensionDialog
          token={session.token}
          reservation={reservation}
          dailyPrice={Number(reservation.item.dailyPrice)}
          onClose={(outdated) => {
            setOpen(false);
            if (outdated) onOutdated?.();
          }}
          onRequested={(updated) => {
            setOpen(false);
            onRequested(updated);
          }}
          onSessionExpired={clearSession}
        />
      )}
    </div>
  );
}

// Lo que se sabe de cada mes ya visto: su demanda o que no ha cargado.
type MonthDemand = CalendarDemand | 'failed';

function ExtensionDialog({
  token,
  reservation,
  dailyPrice,
  onClose,
  onRequested,
  onSessionExpired,
}: {
  token: string;
  reservation: Reservation;
  dailyPrice: number;
  onClose: (outdated: boolean) => void;
  onRequested: (updated: Reservation) => void;
  onSessionExpired: () => void;
}) {
  const { startDate, endDate } = reservation;
  const itemId = reservation.item.id;
  const today = todayIso();
  const errorId = useId();
  const [month, setMonth] = useState(() => monthOf(endDate));
  const [months, setMonths] = useState<Record<string, MonthDemand>>({});
  const [chosen, setChosen] = useState('');
  // Error de la fecha que devuelve la API (400 o 409 con field «endDate»), hasta elegir otra.
  const [apiDateError, setApiDateError] = useState<string | null>(null);
  // Error del bloqueo (402, 502) o de la conexión: se puede volver a intentar.
  const [formError, setFormError] = useState<string | null>(null);
  // Con 403, 404 o 409 sin campo ya no se puede: se explica y solo se deja cerrar.
  const [blocked, setBlocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // La demanda del mes visible (US-04.07), como al solicitar. Si falla, el calendario va sin colores.
  useEffect(() => {
    let ignore = false;
    const { from, to } = monthBounds(month);

    getItemDemand(token, itemId, from, to)
      .then(({ days, bookedDays }) => {
        if (ignore) return;
        const counts = Object.fromEntries(days.map((day) => [day.date, day.pendingRequests]));
        // La API cuenta como reservados los días de este mismo alquiler: se quitan para que se
        // vean marcados y se pueda pulsar el fin actual.
        const booked = bookedDays.filter((date) => date < startDate || date > endDate);
        setMonths((current) => ({ ...current, [month]: { counts, booked } }));
      })
      .catch((error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired();
        } else {
          setMonths((current) => ({ ...current, [month]: 'failed' }));
        }
      });

    return () => {
      ignore = true;
    };
  }, [month, token, itemId, startDate, endDate, onSessionExpired]);

  const monthDemand = months[month];
  const calendarDemand = monthDemand && monthDemand !== 'failed' ? monthDemand : null;
  // Días de otras reservas de todos los meses vistos: para ir del fin actual a la fecha elegida
  // hay que pasar por ellos.
  const bookedDays = Object.values(months).flatMap((demand) =>
    demand === 'failed' ? [] : demand.booked,
  );

  // Las dos comprobaciones de la historia en el front; la API las repite.
  const dateError =
    chosen && chosen <= endDate
      ? NOT_LATER_MESSAGE
      : chosen && bookedDays.some((date) => date > endDate && date <= chosen)
        ? NOT_AVAILABLE_MESSAGE
        : apiDateError;
  const valid = chosen !== '' && dateError === null;
  const extraDays = valid ? daysUntil(chosen, endDate) : 0;
  const amount = formatPrice(calculateTotalPrice(dailyPrice, extraDays));
  const error = dateError ?? formError;

  // En el móvil el error puede quedar bajo el borde de la ventana: se desplaza hasta él.
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  function handleSelectDate(date: string) {
    setChosen(date);
    setApiDateError(null);
    setFormError(null);
  }

  async function confirm() {
    if (!valid) return;
    setSubmitting(true);
    setFormError(null);
    try {
      onRequested(await requestExtension(token, reservation.id, chosen));
    } catch (requestError: unknown) {
      setSubmitting(false);
      if (!(requestError instanceof ApiError)) {
        setFormError('Ha ocurrido un error inesperado.');
        return;
      }
      if (requestError.status === 401) {
        onSessionExpired();
      } else if (requestError.field === 'endDate') {
        setApiDateError(requestError.message);
      } else if ([403, 404, 409].includes(requestError.status)) {
        setFormError(requestError.message);
        setBlocked(true);
      } else {
        // 402 y 502: «No se ha podido bloquear el importe. Inténtalo de nuevo.» Sin conexión, el
        // aviso de siempre. Se puede volver a pulsar «Confirmar y pagar».
        setFormError(requestError.message);
      }
    }
  }

  return (
    <Modal title="Pedir más días" onClose={() => onClose(blocked)} closeDisabled={submitting}>
      <p className="extension-intro">
        Ahora lo tienes hasta el {formatDayLabel(endDate)}. Elige la nueva fecha de fin.
      </p>
      <DateRangeCalendar
        startDate={startDate}
        endDate={chosen || endDate}
        today={today}
        month={month}
        onMonthChange={setMonth}
        onSelectDate={handleSelectDate}
        demand={calendarDemand}
        currentEnd={endDate}
        errorId={dateError ? errorId : undefined}
      />
      {monthDemand === 'failed' && (
        <p className="field-hint rental-demand-error">{DEMAND_ERROR_MESSAGE}</p>
      )}
      <p className="extension-new-end">
        Nueva fecha de fin:{' '}
        {chosen ? <strong>{formatDayLabel(chosen)}</strong> : 'Elige una fecha en el calendario'}
      </p>
      {valid && (
        <>
          <p className="extension-amount" aria-live="polite">
            {extraDays === 1 ? '1 día más' : `${extraDays} días más`} × {formatPrice(dailyPrice)} ={' '}
            <strong>{amount}</strong>
          </p>
          <p className="reservation-payment-note">
            <Icon name="lock" size="1.125rem" />
            <span>
              Bloquearemos {amount} en la tarjeta con la que pagaste el alquiler. Se cobran si{' '}
              {reservation.owner.username} acepta; si no, se liberan.
            </span>
          </p>
        </>
      )}
      {error && (
        <p ref={errorRef} id={errorId} role="alert" className="form-error cancel-error">
          <Icon name="error" size="1.125rem" />
          {error}
        </p>
      )}
      <div className="form-actions cancel-actions">
        <button
          type="button"
          className="button-secondary"
          disabled={submitting}
          onClick={() => onClose(blocked)}
        >
          {blocked ? 'Cerrar' : 'Cancelar'}
        </button>
        {!blocked && (
          <button
            type="button"
            className="button-primary"
            disabled={!valid || submitting}
            onClick={() => void confirm()}
          >
            {submitting ? 'Bloqueando…' : 'Confirmar y pagar'}
          </button>
        )}
      </div>
    </Modal>
  );
}
