// Tarea #768: panel de verificaciones de identidad (US-11.06, #586). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAdminData } from '../components/adminData';
import { Icon } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import {
  approveVerification,
  getVerification,
  REJECTION_REASON_MAX_LENGTH,
  rejectVerification,
  type VerificationDetail,
} from '../services/adminVerificationService';
import { ApiError } from '../services/apiClient';

const REASON_ERROR = 'Explica el motivo del rechazo.';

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

type Notice = { kind: 'success' | 'error'; text: string };

type DetailProps = {
  verification: VerificationDetail;
  onDone: (notice: Notice, resolved: boolean) => void;
};

// Detalle de una petición: nombre, foto del documento y la decisión (aprobar o rechazar con motivo).
function VerificationDetailView({ verification, onDone }: DetailProps) {
  const { session, clearSession } = useAuth();
  const reasonId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null);
  const username = verification.user.username;

  // Tarea #768: al pulsar «Rechazar» el foco pasa al motivo (si no, se queda en un botón que ya no
  // existe). Generado con asistencia de IA – revisado por Max, 14/12/2026
  useEffect(() => {
    if (rejecting) reasonRef.current?.focus();
  }, [rejecting]);

  async function resolve(action: 'approve' | 'reject') {
    if (!session) return;
    setError(null);
    setSubmitting(action);
    try {
      if (action === 'approve') {
        await approveVerification(session.token, verification.id);
        onDone({ kind: 'success', text: `Has verificado a ${username}.` }, true);
      } else {
        await rejectVerification(session.token, verification.id, reason.trim());
        onDone({ kind: 'success', text: `Has rechazado la verificación de ${username}.` }, true);
      }
    } catch (requestError) {
      setSubmitting(null);
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
      } else if (requestError instanceof ApiError && requestError.status === 409) {
        // Otro admin la resolvió antes: vuelve a la lista (recargada) con el aviso.
        onDone({ kind: 'error', text: requestError.message }, false);
      } else if (
        requestError instanceof ApiError &&
        requestError.status === 400 &&
        requestError.field === 'reason'
      ) {
        setReasonError(requestError.message);
        reasonRef.current?.focus();
      } else {
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : 'No hemos podido completar la acción. Inténtalo de nuevo más tarde.',
        );
      }
    }
  }

  function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim().length === 0) {
      setReasonError(REASON_ERROR);
      reasonRef.current?.focus();
      return;
    }
    setReasonError(null);
    void resolve('reject');
  }

  return (
    <article className="admin-incident">
      <h2 className="admin-incident-title">Verificación de {username}</h2>
      <p>
        Pedida el {dateTimeFormatter.format(new Date(verification.createdAt))} ·{' '}
        <Link to={`/usuarios/${encodeURIComponent(verification.user.id)}`}>Ver perfil</Link>
      </p>

      <figure className="admin-incident-photo admin-verification-photo">
        {verification.photo && !photoFailed ? (
          <img
            src={verification.photo}
            alt={`Documento de identidad de ${username}`}
            // Tarea #768: es un DNI; que la petición al bucket no lleve el Referer de la app.
            referrerPolicy="no-referrer"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <p className="admin-incident-no-photo">Foto no disponible</p>
        )}
      </figure>

      {error && (
        <p role="alert" className="form-error manage-notice">
          <Icon name="error" />
          {error}
        </p>
      )}

      {rejecting ? (
        <form className="rider-reject-form" onSubmit={handleReject} noValidate>
          <div className="form-field">
            <label htmlFor={reasonId}>Motivo del rechazo</label>
            <textarea
              id={reasonId}
              ref={reasonRef}
              value={reason}
              maxLength={REJECTION_REASON_MAX_LENGTH}
              rows={3}
              onChange={(event) => setReason(event.target.value)}
              aria-invalid={reasonError ? 'true' : undefined}
              aria-describedby={`${reasonId}-hint${reasonError ? ` ${reasonId}-error` : ''}`}
            />
            {reasonError && (
              <p id={`${reasonId}-error`} role="alert" className="field-error">
                {reasonError}
              </p>
            )}
            <p id={`${reasonId}-hint`} className="field-hint">
              Lo verá {username}. Hasta {REJECTION_REASON_MAX_LENGTH} caracteres.
            </p>
          </div>
          <div className="rider-decision-actions">
            <button type="submit" className="button-danger" disabled={submitting !== null}>
              {submitting === 'reject' ? 'Rechazando…' : 'Rechazar verificación'}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={submitting !== null}
              onClick={() => {
                setRejecting(false);
                setReasonError(null);
              }}
            >
              Volver
            </button>
          </div>
        </form>
      ) : (
        <div className="rider-decision-actions">
          <button
            type="button"
            className="button-primary"
            disabled={submitting !== null}
            onClick={() => void resolve('approve')}
          >
            {submitting === 'approve' ? 'Aprobando…' : 'Aprobar'}
          </button>
          <button
            type="button"
            className="button-secondary"
            disabled={submitting !== null}
            onClick={() => setRejecting(true)}
          >
            Rechazar
          </button>
        </div>
      )}
    </article>
  );
}

// Verificaciones de identidad pendientes (US-11.06): el admin compara el nombre del perfil con el
// del documento y aprueba o rechaza con motivo. La lista vive en el panel; el detalle se pide al abrir.
export function AdminVerificationsPage() {
  const { verifications, verificationsError, removeVerification, reloadVerifications } =
    useAdminData();
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<VerificationDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  useEffect(() => {
    if (!token || !selectedId) return;
    let ignore = false;
    getVerification(token, selectedId)
      .then((data) => {
        if (!ignore) setDetail(data);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else {
          setDetailError(
            requestError instanceof ApiError
              ? requestError.message
              : 'No hemos podido cargar la verificación. Inténtalo de nuevo más tarde.',
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [token, selectedId, clearSession]);

  function open(id: string) {
    setDetail(null);
    setDetailError(null);
    setNotice(null);
    setSelectedId(id);
  }

  if (selectedId) {
    return (
      <section className="admin-page">
        <button type="button" className="button-quiet" onClick={() => setSelectedId(null)}>
          <Icon name="chevron_left" />
          Volver a Verificaciones
        </button>
        {detailError ? (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {detailError}
          </p>
        ) : detail ? (
          <VerificationDetailView
            key={detail.id}
            verification={detail}
            onDone={(result, resolved) => {
              if (resolved) removeVerification(detail.id);
              else reloadVerifications();
              setSelectedId(null);
              setNotice(result);
            }}
          />
        ) : (
          <p className="admin-page-subtitle">Cargando…</p>
        )}
      </section>
    );
  }

  return (
    <section className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Verificaciones de identidad</h1>
          <p className="admin-page-subtitle">
            Comprueba que el nombre del perfil coincide con el del documento.
          </p>
        </div>
      </header>

      {notice && (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role={notice.kind === 'success' ? 'status' : 'alert'}
          className={`${notice.kind === 'success' ? 'form-success' : 'form-error'} manage-notice`}
        >
          <Icon name={notice.kind === 'success' ? 'check_circle' : 'error'} />
          {notice.text}
        </p>
      )}

      <div className="admin-table-card card">
        {verificationsError ? (
          <p role="alert" className="form-error manage-notice admin-table-message">
            <Icon name="error" />
            {verificationsError}
          </p>
        ) : (
          <table className="admin-table">
            <caption className="manage-visually-hidden">Verificaciones pendientes</caption>
            <thead>
              <tr>
                <th scope="col">Usuario</th>
                <th scope="col">Fecha</th>
                <th scope="col">
                  <span className="manage-visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {verifications === null ? (
                [0, 1, 2].map((row) => (
                  <tr key={row} aria-hidden="true">
                    <td colSpan={3}>
                      <span className="skeleton admin-table-skeleton" />
                    </td>
                  </tr>
                ))
              ) : verifications.length === 0 ? (
                <tr>
                  <td colSpan={3} className="admin-table-empty">
                    No hay verificaciones pendientes.
                  </td>
                </tr>
              ) : (
                verifications.map((verification) => (
                  <tr key={verification.id}>
                    <td data-label="Usuario">
                      <strong>{verification.user.username}</strong>
                    </td>
                    <td data-label="Fecha">
                      Pedida el {dateFormatter.format(new Date(verification.createdAt))}
                    </td>
                    <td className="admin-table-action">
                      <button
                        type="button"
                        className="button-secondary"
                        aria-label={`Revisar la verificación de ${verification.user.username}`}
                        onClick={() => open(verification.id)}
                      >
                        Revisar
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
