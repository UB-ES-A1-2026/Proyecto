// Las fotos de una fase en «Entrega de {objeto}»: las de la entrega (US-09.02, #464) o las de la
// devolución (US-09.03, #498). El propietario sube de 1 a 5, quita las que no quiera y las confirma;
// desde entonces no se pueden cambiar. Los textos de cada fase los pone StatePhotos.
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { ACCEPTED_PHOTO_TYPES, uploadStatePhoto, type StatePhoto } from '../services/photoService';
import {
  confirmStatePhotos,
  deleteStatePhoto,
  PHASE_SLUGS,
  type PhotoPhase,
  type StatePhotoPhase,
} from '../services/statePhotoService';
import { formatStepTime } from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { Modal } from './Modal';

export const MAX_PHOTOS = 5;
const NO_PHOTOS_MESSAGE = 'Sube al menos una foto.';
const FORMAT_MESSAGE = 'Solo se pueden subir fotos JPG, PNG o WebP.';
const MAX_MESSAGE = `Ya hay ${MAX_PHOTOS} fotos, que es el máximo.`;

// Una foto elegida que aún no está guardada: se está subiendo o ha fallado.
type PendingPhoto = {
  localId: number;
  file: File;
  error: string | null;
  // Un fallo de red o del almacenamiento se puede reintentar; una foto no válida, no.
  retryable: boolean;
};

type StatePhotoBlockProps = {
  phase: PhotoPhase;
  title: string;
  data: StatePhotoPhase;
  token: string;
  reservationId: string;
  // Quién las confirmó, para el arrendatario; null para el propietario.
  confirmedBy: string | null;
  // Qué se le pide al propietario mientras puede cambiarlas.
  intro: string;
  // Por qué ya no se pueden cambiar, si hay que decirlo.
  note?: string | null;
  // Qué pasa al confirmar, en la ventana.
  afterConfirm: string;
  confirmedMessage: string;
  photoLabel: (order: number) => string;
  onChange: (phase: PhotoPhase, change: (current: StatePhotoPhase) => StatePhotoPhase) => void;
  // Vuelve a pedir las fotos: han cambiado por otro lado.
  onReload: () => void;
  onConfirmed: () => void;
  children?: ReactNode;
};

export function StatePhotoBlock({
  phase,
  title,
  data,
  token,
  reservationId,
  confirmedBy,
  intro,
  note = null,
  afterConfirm,
  confirmedMessage,
  photoLabel,
  onChange,
  onReload,
  onConfirmed,
  children,
}: StatePhotoBlockProps) {
  const { clearSession } = useAuth();
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Las fotos cuya imagen no ha cargado (por ejemplo, su URL ha caducado): sale su hueco, no una rota.
  const [brokenUrls, setBrokenUrls] = useState<string[]>([]);
  const nextId = useRef(0);
  const titleId = `${phase}-photos-title`;

  function handleError(requestError: unknown, fallback: string): string | null {
    if (requestError instanceof ApiError && requestError.status === 401) {
      clearSession();
      return null;
    }
    return requestError instanceof ApiError ? requestError.message : fallback;
  }

  const { photos, canEdit, confirmedAt } = data;
  // Si el plazo acaba a media subida, las que quedaban no se enseñan, pero sí por qué han fallado.
  const shownPending = canEdit ? pending : [];
  const shownError = error ?? (canEdit ? null : pending.find((entry) => entry.error)?.error);

  const busy = uploading !== null || submitting;
  const freeSlots = MAX_PHOTOS - photos.length - pending.length;

  async function upload(queue: PendingPhoto[]) {
    // De una en una: la API numera cada foto según las que ya hay.
    for (const photo of queue) {
      setUploading(photo.localId);
      try {
        const saved = await uploadStatePhoto(reservationId, photo.file, token, PHASE_SLUGS[phase]);
        setPending((current) => current.filter(({ localId }) => localId !== photo.localId));
        onChange(phase, (current) => ({ ...current, photos: [...current.photos, saved] }));
      } catch (uploadError) {
        const message = handleError(uploadError, 'No se ha podido subir la foto.');
        if (message === null) return;
        const retryable = !(uploadError instanceof ApiError && uploadError.status === 400);
        setPending((current) =>
          current.map((entry) =>
            entry.localId === photo.localId ? { ...entry, error: message, retryable } : entry,
          ),
        );
        // Ya confirmadas o fuera de plazo: se enseña lo que hay ahora.
        if (uploadError instanceof ApiError && uploadError.status === 409) onReload();
      }
    }
    setUploading(null);
  }

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    setError(null);

    const rejected = files.filter((file) => !ACCEPTED_PHOTO_TYPES.split(',').includes(file.type));
    const valid = files.filter((file) => !rejected.includes(file));
    const accepted = valid.slice(0, Math.max(freeSlots, 0));
    const messages = rejected.map((file) => `«${file.name}»: ${FORMAT_MESSAGE}`);
    if (accepted.length < valid.length) messages.push(MAX_MESSAGE);
    if (messages.length > 0) setError(messages.join(' '));

    const queue = accepted.map((file) => ({
      localId: nextId.current++,
      file,
      error: null,
      retryable: true,
    }));
    if (queue.length === 0) return;
    setPending((current) => [...current, ...queue]);
    void upload(queue);
  }

  function retry(photo: PendingPhoto) {
    const queued = { ...photo, error: null };
    setPending((current) =>
      current.map((entry) => (entry.localId === photo.localId ? queued : entry)),
    );
    void upload([queued]);
  }

  async function remove(photo: StatePhoto) {
    if (busy) return;
    setError(null);
    setSubmitting(true);
    try {
      await deleteStatePhoto(token, reservationId, phase, photo.id);
      onChange(phase, (current) => ({
        ...current,
        photos: current.photos.filter(({ id }) => id !== photo.id),
      }));
    } catch (removeError) {
      const message = handleError(removeError, 'No se ha podido quitar la foto.');
      if (message !== null) {
        setError(message);
        onReload();
      }
    } finally {
      setSubmitting(false);
    }
  }

  function askConfirm() {
    setError(null);
    if (photos.length === 0) {
      setError(NO_PHOTOS_MESSAGE);
      return;
    }
    setDialog(true);
  }

  async function confirm() {
    setSubmitting(true);
    try {
      const saved = await confirmStatePhotos(token, reservationId, phase);
      onChange(phase, (current) => saved[phase] ?? current);
      setPending([]);
      setConfirmed(true);
      onConfirmed();
    } catch (confirmError) {
      const message = handleError(confirmError, 'No se han podido confirmar las fotos.');
      if (message !== null) {
        setError(message);
        onReload();
      }
    } finally {
      setSubmitting(false);
      setDialog(false);
    }
  }

  const confirmedLine = confirmedAt
    ? `Confirmadas ${confirmedBy ? `por ${confirmedBy} ` : ''}el ${formatStepTime(confirmedAt)}`
    : null;

  return (
    <section className="tracking-photos" aria-labelledby={titleId}>
      {confirmed && (
        <p role="status" className="form-success manage-notice">
          <Icon name="check_circle" />
          {confirmedMessage}
        </p>
      )}
      <div className="tracking-photos-header">
        <h2 id={titleId}>{title}</h2>
        {canEdit && (
          <span className="badge badge-neutral">
            {photos.length} de {MAX_PHOTOS}
          </span>
        )}
      </div>

      {canEdit && (
        <>
          <p>{intro}</p>
          <p className="field-hint">JPG, PNG o WebP, de 5 MB como máximo cada una.</p>
        </>
      )}
      {confirmedLine && <p className="field-hint">{confirmedLine}</p>}
      {note && <p>{note}</p>}

      {(photos.length > 0 || shownPending.length > 0) && (
        <ul className="tracking-photo-list">
          {photos.map((photo) => (
            <li key={photo.id} className="tracking-photo">
              {photo.url && !brokenUrls.includes(photo.url) ? (
                <img
                  src={photo.url}
                  alt={photoLabel(photo.order)}
                  onError={() => setBrokenUrls((current) => [...current, photo.url ?? ''])}
                />
              ) : (
                <span className="tracking-photo-file">Foto {photo.order}</span>
              )}
              <span className="tracking-photo-time">{formatStepTime(photo.createdAt)}</span>
              {canEdit && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={busy}
                  onClick={() => void remove(photo)}
                  aria-label={`Quitar la foto ${photo.order}`}
                >
                  <Icon name="close" />
                  Quitar
                </button>
              )}
            </li>
          ))}
          {shownPending.map((photo) => (
            <li key={photo.localId} className="tracking-photo">
              <span className="tracking-photo-file">{photo.file.name}</span>
              {photo.error ? (
                <>
                  <span className="field-error" role="alert">
                    {photo.error}
                  </span>
                  <span className="tracking-photo-actions">
                    {photo.retryable && (
                      <button
                        type="button"
                        className="button-secondary"
                        disabled={busy}
                        onClick={() => retry(photo)}
                      >
                        Reintentar
                      </button>
                    )}
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={busy}
                      aria-label={`Quitar ${photo.file.name}`}
                      onClick={() =>
                        setPending((current) =>
                          current.filter(({ localId }) => localId !== photo.localId),
                        )
                      }
                    >
                      <Icon name="close" />
                      Quitar
                    </button>
                  </span>
                </>
              ) : (
                <span className="field-hint" role="status">
                  Subiendo…
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {shownError && (
        <p role="alert" className="field-error">
          {shownError}
        </p>
      )}

      {canEdit && (
        <div className="tracking-photos-actions">
          <label
            className={`button-secondary tracking-photos-picker${
              busy || freeSlots <= 0 ? ' is-disabled' : ''
            }`}
          >
            <Icon name="add_photo_alternate" />
            Subir fotos
            <input
              type="file"
              accept={ACCEPTED_PHOTO_TYPES}
              multiple
              disabled={busy || freeSlots <= 0}
              onChange={handleFiles}
            />
          </label>
          <button type="button" className="button-primary" disabled={busy} onClick={askConfirm}>
            {uploading !== null ? 'Subiendo…' : 'Confirmar fotos'}
          </button>
        </div>
      )}

      {children}

      {dialog && (
        <Modal
          title="Confirmar fotos"
          onClose={() => !submitting && setDialog(false)}
          closeDisabled={submitting}
        >
          <div className="withdraw-notice">
            <span className="withdraw-notice-icon">
              <Icon name="warning" size="1.5rem" />
            </span>
            <div>
              <p className="withdraw-notice-question">
                ¿Confirmas {photos.length === 1 ? 'esta foto' : `estas ${photos.length} fotos`}?
                Después ya no se pueden cambiar
              </p>
              <p className="withdraw-notice-text">{afterConfirm}</p>
            </div>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="button-primary"
              disabled={submitting}
              onClick={() => void confirm()}
            >
              {submitting ? 'Guardando…' : 'Sí, confirmar'}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={submitting}
              onClick={() => setDialog(false)}
            >
              Cancelar
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
