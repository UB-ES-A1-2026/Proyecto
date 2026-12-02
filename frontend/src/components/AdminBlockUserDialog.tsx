// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/useAuth';
import {
  BLOCK_REASON_ERROR,
  BLOCK_REASON_MAX_LENGTH,
  blockAdminUser,
} from '../services/adminUserService';
import { ApiError } from '../services/apiClient';
import { Icon } from './Icon';
import { Modal } from './Modal';

type AdminBlockUserDialogProps = {
  user: { id: string; username: string };
  onClose: () => void;
  onBlocked: () => void;
  // 409: otro admin ya lo había bloqueado. 404: el usuario ya no existe.
  onConflict?: () => void;
  onNotFound?: () => void;
};

// El admin confirma el bloqueo de un usuario y escribe el motivo, todo en la misma ventana.
export function AdminBlockUserDialog({
  user,
  onClose,
  onBlocked,
  onConflict,
  onNotFound,
}: AdminBlockUserDialogProps) {
  const { session, clearSession } = useAuth();
  const reasonId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !session) return;

    const trimmed = reason.trim();
    setError(null);
    if (trimmed === '' || trimmed.length > BLOCK_REASON_MAX_LENGTH) {
      setFieldError(BLOCK_REASON_ERROR);
      reasonRef.current?.focus();
      return;
    }

    setFieldError(null);
    setSubmitting(true);
    try {
      await blockAdminUser(session.token, user.id, trimmed);
      onBlocked();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return;
      }
      if (requestError instanceof ApiError && requestError.status === 409) onConflict?.();
      if (requestError instanceof ApiError && requestError.status === 404) onNotFound?.();
      if (requestError instanceof ApiError && requestError.status === 400) {
        // Un 400 es un problema del motivo: sale junto al campo.
        setFieldError(requestError.message);
        reasonRef.current?.focus();
      } else {
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : 'Ha ocurrido un error inesperado.',
        );
      }
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`¿Bloquear a ${user.username}?`} onClose={onClose} closeDisabled={submitting}>
      <form className="admin-withdraw-form" onSubmit={handleSubmit} noValidate>
        <p className="withdraw-notice-text">
          <Icon name="warning" /> No podrá usar Rentit: se cerrarán sus sesiones y su perfil y sus
          objetos dejarán de verse.
        </p>

        <div className="form-field">
          <label htmlFor={reasonId}>Motivo</label>
          <textarea
            id={reasonId}
            ref={reasonRef}
            value={reason}
            rows={3}
            maxLength={BLOCK_REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={
              fieldError ? `${reasonId}-error ${reasonId}-hint` : `${reasonId}-hint`
            }
          />
          <p id={`${reasonId}-hint`} className="field-hint">
            De 1 a {BLOCK_REASON_MAX_LENGTH} caracteres.
          </p>
          {fieldError && (
            <p id={`${reasonId}-error`} className="field-error">
              {fieldError}
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {error}
          </p>
        )}

        <div className="form-actions">
          <button type="submit" className="button-danger" disabled={submitting}>
            {submitting ? 'Bloqueando…' : 'Bloquear'}
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
