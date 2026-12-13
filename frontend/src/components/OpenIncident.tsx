// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
// Lado del arrendatario (US-09.04, #449): generado con asistencia de IA (Claude) – revisado por
// Kai Oliveros, 12/12/2026.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import {
  INCIDENT_TYPE_LABELS,
  incidentTypesFor,
  MAX_INCIDENT_DESCRIPTION,
  openIncident,
  type IncidentType,
  type OpenedIncident,
} from '../services/incidentService';
import type { Reservation } from '../services/reservationService';
import { Icon } from './Icon';
import { Modal } from './Modal';

// Textos de la historia (#76 y #449).
const TYPE_ERROR = 'Elige el tipo de incidencia.';
const DESCRIPTION_ERROR = 'El campo "descripción" no es correcto, revísalo.';
const OPEN_FAILED = 'No se ha podido abrir la incidencia. Inténtalo de nuevo.';

const dayFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

type OpenIncidentProps = {
  reservation: Reservation;
  // «Recibidas»: el propietario, con sus tres tipos (US-09.01, #468). «Enviadas»: el arrendatario,
  // con «Ha llegado dañado» y «No ha llegado» (US-09.04, #449). En las dos, el botón solo sale con
  // canOpenIncident, que la API calcula para quien mira.
  role: 'sent' | 'received';
  onOpened: (reservationId: string, incident: OpenedIncident) => void;
  // La API dice que ya no se puede (409, 403, 404): al cerrar la ventana hay que volver a pedir
  // el estado de la solicitud.
  onOutdated?: () => void;
};

// «Abrir incidencia» (US-09.01, #468; US-09.04, #449): botón, formulario dentro del detalle de la
// solicitud y ventana «¿Abrir una incidencia?». Según los wireframes
// docs/wireframes/US-09.01-abrir-incidencia y docs/wireframes/US-09.04-incidencia-arrendatario.
export function OpenIncident({ reservation, role, onOpened, onOutdated }: OpenIncidentProps) {
  const { session, clearSession } = useAuth();
  const [formOpen, setFormOpen] = useState(false);
  const [type, setType] = useState<IncidentType | null>(null);
  const [description, setDescription] = useState('');
  const [typeError, setTypeError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstTypeRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const descriptionId = useId();
  const typeErrorId = useId();
  const descriptionHintId = useId();
  const descriptionErrorId = useId();

  // El foco pasa al formulario al abrirlo y vuelve al botón al cancelarlo.
  useEffect(() => {
    if (formOpen) headingRef.current?.focus();
    else if (wasOpen.current) openButtonRef.current?.focus();
    wasOpen.current = formOpen;
  }, [formOpen]);

  if (!session || !reservation.canOpenIncident) return null;

  const types = incidentTypesFor(role);

  function closeForm() {
    setFormOpen(false);
    setType(null);
    setDescription('');
    setTypeError(null);
    setDescriptionError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typeProblem = type === null ? TYPE_ERROR : null;
    const text = description.trim();
    const descriptionProblem =
      text.length === 0 || text.length > MAX_INCIDENT_DESCRIPTION ? DESCRIPTION_ERROR : null;
    setTypeError(typeProblem);
    setDescriptionError(descriptionProblem);
    // El foco va al primer campo con error.
    if (typeProblem) firstTypeRef.current?.focus();
    else if (descriptionProblem) descriptionRef.current?.focus();
    if (typeProblem || descriptionProblem) return;
    setConfirming(true);
  }

  const token = session.token;

  return (
    <div className="open-incident">
      {!formOpen ? (
        <button
          ref={openButtonRef}
          type="button"
          className="button-secondary"
          onClick={() => setFormOpen(true)}
        >
          <Icon name="warning" />
          Abrir incidencia
        </button>
      ) : (
        <form className="incident-form" onSubmit={handleSubmit} noValidate>
          <h4 ref={headingRef} tabIndex={-1} className="incident-form-title">
            Abrir incidencia
          </h4>
          <fieldset
            className="incident-types"
            aria-describedby={typeError ? typeErrorId : undefined}
          >
            <legend>Tipo</legend>
            {types.map((option, index) => (
              <label key={option.value} className="incident-type">
                <input
                  ref={index === 0 ? firstTypeRef : undefined}
                  type="radio"
                  name={`incident-type-${reservation.id}`}
                  value={option.value}
                  checked={type === option.value}
                  onChange={() => {
                    setType(option.value);
                    setTypeError(null);
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
            {typeError && (
              <p id={typeErrorId} role="alert" className="field-error">
                {typeError}
              </p>
            )}
          </fieldset>
          <div className="form-field">
            <label htmlFor={descriptionId}>Descripción</label>
            <textarea
              id={descriptionId}
              ref={descriptionRef}
              value={description}
              rows={4}
              aria-invalid={descriptionError ? true : undefined}
              aria-describedby={
                descriptionError ? `${descriptionHintId} ${descriptionErrorId}` : descriptionHintId
              }
              onChange={(event) => {
                setDescription(event.target.value);
                setDescriptionError(null);
              }}
            />
            <p id={descriptionHintId} className="field-hint">
              De 1 a {MAX_INCIDENT_DESCRIPTION} caracteres.
            </p>
            {descriptionError && (
              <p id={descriptionErrorId} role="alert" className="field-error">
                {descriptionError}
              </p>
            )}
          </div>
          <div className="form-actions">
            <button type="button" className="button-secondary" onClick={closeForm}>
              Cancelar
            </button>
            <button type="submit" className="button-primary">
              Abrir incidencia
            </button>
          </div>
        </form>
      )}
      {confirming && type && (
        <ConfirmDialog
          token={token}
          reservation={reservation}
          role={role}
          type={type}
          description={description.trim()}
          onClose={(outdated) => {
            setConfirming(false);
            if (outdated) onOutdated?.();
          }}
          onFieldError={(field, message) => {
            setConfirming(false);
            if (field === 'type') setTypeError(message);
            else setDescriptionError(message);
          }}
          onOpened={(incident) => {
            setConfirming(false);
            closeForm();
            onOpened(reservation.id, incident);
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
  role,
  type,
  description,
  onClose,
  onFieldError,
  onOpened,
  onSessionExpired,
}: {
  token: string;
  reservation: Reservation;
  role: 'sent' | 'received';
  type: IncidentType;
  description: string;
  onClose: (outdated: boolean) => void;
  onFieldError: (field: string | undefined, message: string) => void;
  onOpened: (incident: OpenedIncident) => void;
  onSessionExpired: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Con 403, 404 o 409 ya no se puede abrir: se explica y solo se deja cerrar.
  const [blocked, setBlocked] = useState(false);

  async function confirm() {
    setSubmitting(true);
    setError(null);
    try {
      onOpened(await openIncident(token, reservation.id, { type, description }));
    } catch (requestError: unknown) {
      setSubmitting(false);
      if (requestError instanceof ApiError && requestError.status === 401) {
        onSessionExpired();
        return;
      }
      if (requestError instanceof ApiError && requestError.status === 400 && requestError.field) {
        onFieldError(requestError.field, requestError.message);
        return;
      }
      if (requestError instanceof ApiError && [403, 404, 409].includes(requestError.status)) {
        setError(requestError.message);
        setBlocked(true);
        return;
      }
      // Sin conexión, el aviso de siempre; con cualquier otro error, se puede reintentar.
      const offline = requestError instanceof ApiError && requestError.status === 0;
      setError(offline ? requestError.message : OPEN_FAILED);
    }
  }

  const start = dayFormatter.format(parseLocalDate(reservation.startDate));
  const end = dayFormatter.format(parseLocalDate(reservation.endDate));

  return (
    <Modal
      title="¿Abrir una incidencia?"
      onClose={() => onClose(blocked)}
      closeDisabled={submitting}
    >
      <p className="cancel-item">
        <strong>{reservation.item.title}</strong> ·{' '}
        {reservation.startDate === reservation.endDate ? start : `del ${start} al ${end}`} ·{' '}
        {role === 'received'
          ? `solicitada por ${reservation.renter.username}`
          : `propietario: ${reservation.owner.username}`}
      </p>
      <p>
        Tipo: <strong>{INCIDENT_TYPE_LABELS[type]}</strong>
      </p>
      <p className="incident-summary-description">«{description}»</p>
      <p className="cancel-summary">
        <Icon name="warning" size="1.125rem" />
        {/* El arrendatario no lee nada de la fianza ni del pago: lo decide el admin (US-11.04). */}
        <span>
          {role === 'received'
            ? `La plataforma mediará y la fianza de ${reservation.renter.username} seguirá retenida hasta que el admin resuelva la incidencia.`
            : `La plataforma mediará: avisaremos a ${reservation.owner.username} y el admin revisará la incidencia.`}
        </span>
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
            {submitting ? 'Abriendo…' : 'Abrir incidencia'}
          </button>
        )}
      </div>
    </Modal>
  );
}
