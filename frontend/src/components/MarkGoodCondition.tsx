// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useState } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { markGoodCondition, type Reservation } from '../services/reservationService';
import { Icon } from './Icon';
import { Modal } from './Modal';

// Textos de la historia (#460).
const CONFIRM_TEXT =
  '¿Ha vuelto en buen estado? Se liberará la fianza y ya no podrás abrir una incidencia.';
const RELEASE_FAILED = 'No se ha podido liberar la fianza. Inténtalo de nuevo.';

const dayFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

type MarkGoodConditionProps = {
  reservation: Reservation;
  // Solo el propietario ve «Ha vuelto en buen estado» (US-09.05, #469): las enviadas no la llevan.
  role: 'sent' | 'received';
  // La solicitud actualizada que devuelve la API, con la fianza ya liberada.
  onMarked: (updated: Reservation) => void;
  // La API dice que ya no se puede (409, 403, 404): al cerrar la ventana hay que volver a pedir
  // el estado de la solicitud.
  onOutdated?: () => void;
};

// «Ha vuelto en buen estado» (US-09.05, #469): botón junto a «Abrir incidencia» y ventana de
// confirmación. Según el wireframe docs/wireframes/US-09.05-buen-estado.
export function MarkGoodCondition({
  reservation,
  role,
  onMarked,
  onOutdated,
}: MarkGoodConditionProps) {
  const { session, clearSession } = useAuth();
  const [confirming, setConfirming] = useState(false);

  if (!session || role !== 'received' || !reservation.canMarkGoodCondition) return null;

  return (
    <div className="good-condition">
      <button type="button" className="button-primary" onClick={() => setConfirming(true)}>
        <Icon name="check_circle" />
        Ha vuelto en buen estado
      </button>
      {confirming && (
        <ConfirmDialog
          token={session.token}
          reservation={reservation}
          onClose={(outdated) => {
            setConfirming(false);
            if (outdated) onOutdated?.();
          }}
          onMarked={(updated) => {
            setConfirming(false);
            onMarked(updated);
          }}
          onSessionExpired={clearSession}
        />
      )}
    </div>
  );
}

function ConfirmDialog({
  token,
  reservation,
  onClose,
  onMarked,
  onSessionExpired,
}: {
  token: string;
  reservation: Reservation;
  onClose: (outdated: boolean) => void;
  onMarked: (updated: Reservation) => void;
  onSessionExpired: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Con 403, 404 o 409 ya no se puede: se explica y solo se deja cerrar.
  const [blocked, setBlocked] = useState(false);

  async function confirm() {
    setSubmitting(true);
    setError(null);
    try {
      onMarked(await markGoodCondition(token, reservation.id));
    } catch (requestError: unknown) {
      setSubmitting(false);
      if (requestError instanceof ApiError && requestError.status === 401) {
        onSessionExpired();
        return;
      }
      if (requestError instanceof ApiError && [403, 404, 409].includes(requestError.status)) {
        setError(requestError.message);
        setBlocked(true);
        return;
      }
      // Sin conexión, el aviso de siempre; con cualquier otro error (Stripe), se puede reintentar.
      const offline = requestError instanceof ApiError && requestError.status === 0;
      setError(offline ? requestError.message : RELEASE_FAILED);
    }
  }

  const start = dayFormatter.format(parseLocalDate(reservation.startDate));
  const end = dayFormatter.format(parseLocalDate(reservation.endDate));

  return (
    <Modal
      title="¿Ha vuelto en buen estado?"
      onClose={() => onClose(blocked)}
      closeDisabled={submitting}
    >
      <p className="cancel-item">
        <strong>{reservation.item.title}</strong> ·{' '}
        {reservation.startDate === reservation.endDate ? start : `del ${start} al ${end}`}
      </p>
      <p className="cancel-summary">
        <Icon name="warning" size="1.125rem" />
        <span>{CONFIRM_TEXT}</span>
      </p>
      {error && (
        <p role="alert" className="form-error cancel-error">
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
          {blocked ? 'Cerrar' : 'Volver'}
        </button>
        {!blocked && (
          <button
            type="button"
            className="button-primary"
            disabled={submitting}
            onClick={() => void confirm()}
          >
            {submitting ? 'Liberando…' : 'Ha vuelto en buen estado'}
          </button>
        )}
      </div>
    </Modal>
  );
}
