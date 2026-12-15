// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../services/apiClient';
import { useAuth } from '../context/useAuth';
import {
  DECISION_LABELS,
  getAdminIncident,
  INCIDENT_TYPE_LABELS,
  type IncidentDecision,
  type IncidentDetail,
  type IncidentPhoto,
} from '../services/adminIncidentService';
import { AdminResolveIncidentDialog } from './AdminResolveIncidentDialog';
import { Icon } from './Icon';

export const COMMENT_MAX_LENGTH = 1000;
const DECISION_ERROR = 'Elige qué pasa con la fianza.';
const COMMENT_ERROR = 'Explica la decisión.';

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

type PhotoGroupProps = { label: string; missing: string; photos: IncidentPhoto[] };

function PhotoGroup({ label, missing, photos }: PhotoGroupProps) {
  if (photos.length === 0) return <p className="admin-incident-no-photo">{missing}</p>;
  return (
    <>
      {photos.map((photo) => (
        <figure key={photo.id} className="admin-incident-photo">
          {photo.url ? (
            <img src={photo.url} alt={`Foto de la ${label.toLowerCase()}`} />
          ) : (
            <p className="admin-incident-no-photo">Foto no disponible</p>
          )}
          <figcaption>
            {label} · {dateTimeFormatter.format(new Date(photo.createdAt))}
          </figcaption>
        </figure>
      ))}
    </>
  );
}

type AdminIncidentDetailProps = {
  incident: IncidentDetail;
  onResolved: (updated: IncidentDetail) => void;
};

// Detalle de una incidencia: lo que escribió el propietario, las fotos y, si sigue abierta, la
// decisión sobre la fianza con su comentario.
export function AdminIncidentDetail({ incident, onResolved }: AdminIncidentDetailProps) {
  const { session, clearSession } = useAuth();
  const decisionRef = useRef<HTMLInputElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const commentId = useId();
  const [decision, setDecision] = useState<IncidentDecision | null>(null);
  const [comment, setComment] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const isOpen = incident.status === 'open';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = comment.trim();
    const missingDecision = decision === null;
    const badComment = trimmed.length === 0 || trimmed.length > COMMENT_MAX_LENGTH;
    setDecisionError(missingDecision ? DECISION_ERROR : null);
    setCommentError(badComment ? COMMENT_ERROR : null);
    // La ventana de confirmación solo se abre cuando no hay errores.
    if (!missingDecision && !badComment && session) setConfirming(true);
    // El foco va al primer control con error.
    else if (missingDecision) decisionRef.current?.focus();
    else if (badComment) commentRef.current?.focus();
  }

  // 409: ya estaba resuelta. Se pide su estado real para que detalle y lista no mientan.
  async function handleConflict(message: string) {
    setConfirming(false);
    setNotice(message);
    if (!session) return;
    try {
      onResolved(await getAdminIncident(session.token, incident.id));
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) clearSession();
    }
  }

  return (
    <article className="admin-incident">
      <h2 className="admin-incident-title">{incident.item.title}</h2>
      <p>
        <strong>{isOpen ? 'Abierta' : 'Resuelta'}</strong> · {INCIDENT_TYPE_LABELS[incident.type]} ·{' '}
        {dateFormatter.format(new Date(incident.createdAt))}
        <br />
        Propietario: {incident.owner.username} · Arrendatario: {incident.renter.username}
      </p>
      <p className="admin-incident-text">
        <strong>Descripción</strong>
        <br />
        {incident.description}
      </p>

      {notice && (
        <p ref={noticeRef} tabIndex={-1} role="status" className="form-success manage-notice">
          <Icon name="check_circle" />
          {notice}
        </p>
      )}

      <section aria-labelledby={`${commentId}-photos`}>
        <p id={`${commentId}-photos`}>
          <strong>Fotos de la entrega y de la devolución</strong>
        </p>
        <div className="admin-incident-photos">
          <div>
            <PhotoGroup
              label="Entrega"
              missing="Sin foto de la entrega."
              photos={incident.photos.delivery}
            />
          </div>
          <div>
            <PhotoGroup
              label="Devolución"
              missing="Sin foto de la devolución."
              photos={incident.photos.return}
            />
          </div>
        </div>
      </section>

      {isOpen ? (
        <form className="admin-incident-form card" onSubmit={handleSubmit} noValidate>
          <fieldset className="admin-reasons">
            <legend>Decisión sobre la fianza</legend>
            <label className="admin-reason">
              <input
                type="radio"
                name="decision"
                ref={decisionRef}
                aria-invalid={decisionError ? 'true' : undefined}
                aria-describedby={decisionError ? `${commentId}-decision-error` : undefined}
                checked={decision === 'refund_renter'}
                onChange={() => setDecision('refund_renter')}
              />
              <span>
                <span className="admin-reason-label">{DECISION_LABELS.refund_renter}</span>
                <span className="admin-reason-hint">
                  La fianza se libera a favor de {incident.renter.username}.
                </span>
              </span>
            </label>
            <label className="admin-reason">
              <input
                type="radio"
                name="decision"
                aria-invalid={decisionError ? 'true' : undefined}
                aria-describedby={decisionError ? `${commentId}-decision-error` : undefined}
                checked={decision === 'pay_owner'}
                onChange={() => setDecision('pay_owner')}
              />
              <span>
                <span className="admin-reason-label">{DECISION_LABELS.pay_owner}</span>
                <span className="admin-reason-hint">
                  La fianza se cobra y pasa a {incident.owner.username}.
                </span>
              </span>
            </label>
            {decisionError && (
              <p id={`${commentId}-decision-error`} role="alert" className="field-error">
                {decisionError}
              </p>
            )}
          </fieldset>

          <div className="form-field">
            <label htmlFor={commentId}>Comentario</label>
            <textarea
              id={commentId}
              ref={commentRef}
              rows={4}
              value={comment}
              placeholder="Escribe el comentario…"
              aria-invalid={commentError ? 'true' : undefined}
              aria-describedby={`${commentId}-hint${commentError ? ` ${commentId}-error` : ''}`}
              onChange={(event) => setComment(event.target.value)}
            />
            {commentError && (
              <p id={`${commentId}-error`} role="alert" className="field-error">
                {commentError}
              </p>
            )}
            <p id={`${commentId}-hint`} className="field-hint">
              Lo leerán las dos personas. De 1 a {COMMENT_MAX_LENGTH} caracteres.
            </p>
          </div>

          <div className="form-actions">
            <button type="submit" className="button-primary">
              Resolver incidencia
            </button>
          </div>
        </form>
      ) : (
        incident.resolution && (
          <div className="admin-incident-form card">
            <p className="admin-incident-text">
              <strong>Decisión:</strong> {DECISION_LABELS[incident.resolution.decision]}
              <br />
              <strong>Comentario:</strong> {incident.resolution.comment}
            </p>
          </div>
        )
      )}

      {confirming && decision && (
        <AdminResolveIncidentDialog
          incident={incident}
          decision={decision}
          comment={comment.trim()}
          onClose={() => setConfirming(false)}
          onConflict={handleConflict}
          onFieldError={(field, message) => {
            setConfirming(false);
            if (field === 'decision') setDecisionError(message);
            else setCommentError(message);
          }}
          onResolved={(updated) => {
            setConfirming(false);
            setNotice('Incidencia resuelta.');
            onResolved(updated);
          }}
        />
      )}
    </article>
  );
}
