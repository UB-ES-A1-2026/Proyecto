// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useState } from 'react';
import { useAuth } from '../context/useAuth';
import {
  DECISION_LABELS,
  INCIDENT_TYPE_LABELS,
  resolveAdminIncident,
  type IncidentDecision,
  type IncidentDetail,
} from '../services/adminIncidentService';
import { ApiError } from '../services/apiClient';
import { Icon } from './Icon';
import { Modal } from './Modal';

type AdminResolveIncidentDialogProps = {
  incident: IncidentDetail;
  decision: IncidentDecision;
  comment: string;
  onClose: () => void;
  onResolved: (updated: IncidentDetail) => void;
  // Errores de campo (400) que la API devuelve aunque el formulario ya los validara.
  onFieldError: (field: string | undefined, message: string) => void;
  // 409: otra persona ya la había resuelto; quien la usa vuelve a pedir su estado real.
  onConflict: (message: string) => void;
};

// Ventana «¿Resolver la incidencia?»: resume la decisión y el comentario antes de moverse la fianza.
export function AdminResolveIncidentDialog({
  incident,
  decision,
  comment,
  onClose,
  onResolved,
  onFieldError,
  onConflict,
}: AdminResolveIncidentDialogProps) {
  const { session, clearSession } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    if (submitting || !session) return;
    setSubmitting(true);
    setError(null);
    try {
      onResolved(await resolveAdminIncident(session.token, incident.id, decision, comment));
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return;
      }
      if (
        requestError instanceof ApiError &&
        requestError.status === 400 &&
        (requestError.field === 'decision' || requestError.field === 'comment')
      ) {
        // El error sale junto a su campo, en el formulario.
        onFieldError(requestError.field, requestError.message);
        return;
      }
      if (requestError instanceof ApiError && requestError.status === 409) {
        onConflict(requestError.message);
        return;
      }
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Ha ocurrido un error inesperado.',
      );
      setSubmitting(false);
    }
  }

  const consequence =
    decision === 'pay_owner'
      ? 'La fianza se cobrará y pasará al propietario.'
      : 'La fianza se liberará a favor del arrendatario.';

  return (
    <Modal title="¿Resolver la incidencia?" onClose={onClose} closeDisabled={submitting}>
      <div className="admin-withdraw-form">
        <p className="admin-incident-warning">
          <Icon name="warning" />
          <span>
            {incident.item.title} · {INCIDENT_TYPE_LABELS[incident.type]}. {consequence} Las dos
            personas recibirán la decisión y tu comentario.
          </span>
        </p>
        <p>
          <strong>Decisión:</strong> {DECISION_LABELS[decision]}
          <br />
          <strong>Comentario:</strong> {comment}
        </p>

        {error && (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {error}
          </p>
        )}

        <div className="form-actions">
          <button
            type="button"
            className="button-primary"
            disabled={submitting}
            onClick={handleConfirm}
          >
            {submitting ? 'Resolviendo…' : 'Resolver incidencia'}
          </button>
          <button
            type="button"
            className="button-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}
