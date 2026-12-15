// Tarea #782: aceptar o rechazar una ampliación (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Bloque de «Recibidas» con la ampliación pendiente y las ventanas de confirmación. Wireframe:
// docs/wireframes/US-04.10-responder-ampliacion. Contrato de la API en #590 (#781).
import { useState } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { acceptExtension, rejectExtension } from '../services/rentalExtensionService';
import type { Reservation } from '../services/reservationService';
import { formatPrice } from '../utils/rental';
import { Icon } from './Icon';
import { Modal } from './Modal';

type Decision = 'accept' | 'reject';

const longDateFormatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });
const deadlineDateFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
const deadlineTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
});

// «2026-12-16» → «16 de diciembre de 2026», sin que la zona horaria mueva el día.
function formatLongDate(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return longDateFormatter.format(new Date(year, month - 1, day));
}

function formatDeadline(date: string): string {
  const deadline = new Date(date);
  return `${deadlineDateFormatter.format(deadline)} a las ${deadlineTimeFormatter.format(deadline)}`;
}

const MESSAGES: Record<Decision, string> = {
  accept: 'Has aceptado la ampliación. Se ha cobrado el importe.',
  reject: 'Has rechazado la ampliación. Se ha liberado el importe bloqueado.',
};

type ExtensionDecisionProps = {
  reservation: Reservation;
  // La reserva que devuelve la API, con la fecha nueva si se acepta.
  onDecided: (updated: Reservation) => void;
  // Otra sesión o el plazo ya la han cerrado (409 sin campo): hay que volver a pedir la lista.
  onOutdated?: () => void;
};

export function ExtensionDecision({ reservation, onDecided, onOutdated }: ExtensionDecisionProps) {
  const { session, clearSession } = useAuth();
  const [confirming, setConfirming] = useState<Decision | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 409 con «endDate»: otra reserva ocupa los días; ya no se puede aceptar, sí rechazar.
  const [acceptBlocked, setAcceptBlocked] = useState(false);

  const extension = reservation.extension;
  if (!session) return null;
  // Tras responder, la tarjeta ya no tiene la ampliación pendiente, pero el mensaje se queda.
  if (completed !== null) {
    return (
      <p className={`reservation-decision-message is-${completed}`} role="status">
        <Icon name={completed === 'accept' ? 'check_circle' : 'cancel'} />
        {MESSAGES[completed]}
      </p>
    );
  }
  if (!extension || extension.status !== 'pending') return null;
  const token = session.token;

  const renter = reservation.renter.username;
  const amount = formatPrice(Number(extension.amount));

  async function decide(decision: Decision) {
    setSubmitting(true);
    setError(null);
    try {
      const updated =
        decision === 'accept'
          ? await acceptExtension(token, reservation.id)
          : await rejectExtension(token, reservation.id);
      setConfirming(null);
      setCompleted(decision);
      onDecided(updated);
    } catch (requestError: unknown) {
      setConfirming(null);
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return;
      }
      if (!(requestError instanceof ApiError)) {
        setError('Ha ocurrido un error inesperado.');
      } else {
        setError(requestError.message);
        if (requestError.status === 409 && requestError.field === 'endDate') {
          setAcceptBlocked(true);
        } else if (requestError.status === 409) {
          onOutdated?.();
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="reservation-decision extension-decision">
      <p className="extension-decision-text">
        <strong>
          {renter} pide quedárselo hasta el {formatLongDate(extension.newEndDate)} · {amount} más
        </strong>
      </p>
      {extension.expiresAt && (
        <p className="field-hint">
          Responde antes del {formatDeadline(extension.expiresAt)}: si no, caduca.
        </p>
      )}
      {error && (
        <p className="form-error manage-notice" role="alert">
          <Icon name="error" />
          {error}
        </p>
      )}
      <div className="reservation-decision-actions">
        {!acceptBlocked && (
          <button
            className="button-primary"
            type="button"
            disabled={submitting}
            onClick={() => setConfirming('accept')}
          >
            Aceptar ampliación
          </button>
        )}
        <button
          className="button-secondary"
          type="button"
          disabled={submitting}
          onClick={() => setConfirming('reject')}
        >
          Rechazar ampliación
        </button>
      </div>
      {confirming && (
        <Modal
          title={confirming === 'accept' ? '¿Aceptar la ampliación?' : '¿Rechazar la ampliación?'}
          onClose={() => setConfirming(null)}
          closeDisabled={submitting}
        >
          <p>
            {confirming === 'accept'
              ? `${renter} se quedará ${reservation.item.title} hasta el ${formatLongDate(extension.newEndDate)} y se le cobrarán ${amount}.`
              : `Se liberará el importe bloqueado y ${renter} tendrá que devolverlo el ${formatLongDate(reservation.endDate)}.`}
          </p>
          <div className="form-actions cancel-actions">
            <button
              type="button"
              className="button-secondary"
              disabled={submitting}
              onClick={() => setConfirming(null)}
            >
              Volver
            </button>
            <button
              type="button"
              className="button-primary"
              disabled={submitting}
              onClick={() => void decide(confirming)}
            >
              {confirming === 'accept'
                ? submitting
                  ? 'Aceptando…'
                  : 'Sí, aceptar'
                : submitting
                  ? 'Rechazando…'
                  : 'Sí, rechazar'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
