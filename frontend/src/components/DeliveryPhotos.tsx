// «Fotos de la entrega» en «Entrega de {objeto}» (US-09.02, #77; tarea #464). El propietario sube
// de 1 a 5 fotos del estado del objeto antes de entregarlo y las confirma; desde entonces no se
// pueden cambiar y las ve también el arrendatario. Wireframe: docs/wireframes/US-09.02-check-in-out.
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import type { DeliveryMode, TrackingRole } from '../services/deliveryTrackingService';
import { ACCEPTED_PHOTO_TYPES, uploadStatePhoto, type StatePhoto } from '../services/photoService';
import {
  confirmDeliveryPhotos,
  deleteDeliveryPhoto,
  getDeliveryPhotos,
  type StatePhotoPhase,
} from '../services/statePhotoService';
import { formatStepTime } from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { Modal } from './Modal';

const MAX_PHOTOS = 5;
const NO_PHOTOS_MESSAGE = 'Sube al menos una foto.';
const FORMAT_MESSAGE = 'Solo se pueden subir fotos JPG, PNG o WebP.';
const MAX_MESSAGE = `Ya hay ${MAX_PHOTOS} fotos, que es el máximo.`;
const LOAD_ERROR_MESSAGE = 'No hemos podido cargar las fotos de la entrega.';
const CONFIRMED_MESSAGE = 'Fotos confirmadas. Ya puedes entregar el objeto.';

// Una foto elegida que aún no está guardada: se está subiendo o ha fallado.
type PendingPhoto = {
  localId: number;
  file: File;
  error: string | null;
  // Un fallo de red o del almacenamiento se puede reintentar; una foto no válida, no.
  retryable: boolean;
};

type DeliveryPhotosProps = {
  reservationId: string;
  role: TrackingRole;
  mode: DeliveryMode;
  owner: string;
  renter: string;
  // Lo que dice el seguimiento: si cambia (el propietario las confirma), se vuelven a pedir.
  photosConfirmed: boolean;
  // Tras «Confirmar fotos», para que el seguimiento se ponga al día.
  onConfirmed: () => void;
};

export function DeliveryPhotos({
  reservationId,
  role,
  mode,
  owner,
  renter,
  photosConfirmed,
  onConfirmed,
}: DeliveryPhotosProps) {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [phase, setPhase] = useState<StatePhotoPhase | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Las fotos cuya imagen no ha cargado (por ejemplo, su URL ha caducado): sale su hueco, no una rota.
  const [brokenUrls, setBrokenUrls] = useState<string[]>([]);
  const nextId = useRef(0);
  // El arrendatario solo ve las fotos ya confirmadas; el rider, ninguna (la API le da 403).
  const shouldLoad = role === 'owner' || (role === 'renter' && photosConfirmed);

  const handleError = useCallback(
    (requestError: unknown, fallback: string): string | null => {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return null;
      }
      return requestError instanceof ApiError ? requestError.message : fallback;
    },
    [clearSession],
  );

  const load = useCallback(() => {
    if (!token || !shouldLoad) return;
    getDeliveryPhotos(token, reservationId)
      .then((loaded) => {
        setPhase(loaded);
        setLoadFailed(false);
      })
      .catch((requestError: unknown) => {
        if (handleError(requestError, LOAD_ERROR_MESSAGE) !== null) setLoadFailed(true);
      });
  }, [token, shouldLoad, reservationId, handleError]);

  useEffect(() => {
    load();
  }, [load, photosConfirmed]);

  if (!shouldLoad) return null;
  if (loadFailed) {
    return (
      <p role="alert" className="form-error manage-notice">
        <Icon name="error" />
        {LOAD_ERROR_MESSAGE}
      </p>
    );
  }
  if (!phase) return null;

  const photos = phase.photos;
  const canEdit = phase.canEdit;
  // Fuera del plazo de cambiarlas y sin ninguna (alquileres de antes de esta historia): nada.
  if (!canEdit && photos.length === 0) return null;

  const busy = uploading !== null || submitting;
  const freeSlots = MAX_PHOTOS - photos.length - pending.length;

  async function upload(queue: PendingPhoto[]) {
    if (!token) return;
    // De una en una: la API numera cada foto según las que ya hay.
    for (const photo of queue) {
      setUploading(photo.localId);
      try {
        const saved = await uploadStatePhoto(reservationId, photo.file, token);
        setPending((current) => current.filter(({ localId }) => localId !== photo.localId));
        setPhase((current) => current && { ...current, photos: [...current.photos, saved] });
      } catch (uploadError) {
        const message = handleError(uploadError, 'No se ha podido subir la foto.');
        if (message === null) return;
        const retryable = !(uploadError instanceof ApiError && uploadError.status === 400);
        setPending((current) =>
          current.map((entry) =>
            entry.localId === photo.localId ? { ...entry, error: message, retryable } : entry,
          ),
        );
        // Ya confirmadas o el objeto ya ha salido: se enseña lo que hay ahora.
        if (uploadError instanceof ApiError && uploadError.status === 409) load();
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
    if (!token || busy) return;
    setError(null);
    setSubmitting(true);
    try {
      await deleteDeliveryPhoto(token, reservationId, photo.id);
      setPhase(
        (current) =>
          current && { ...current, photos: current.photos.filter(({ id }) => id !== photo.id) },
      );
    } catch (removeError) {
      const message = handleError(removeError, 'No se ha podido quitar la foto.');
      if (message !== null) {
        setError(message);
        load();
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
    if (!token) return;
    setSubmitting(true);
    try {
      setPhase(await confirmDeliveryPhotos(token, reservationId));
      setPending([]);
      setConfirmed(true);
      onConfirmed();
    } catch (confirmError) {
      const message = handleError(confirmError, 'No se han podido confirmar las fotos.');
      if (message !== null) {
        setError(message);
        load();
      }
    } finally {
      setSubmitting(false);
      setDialog(false);
    }
  }

  const blocked =
    mode === 'rider'
      ? 'el rider no podrá recogerlo'
      : `${renter} no podrá marcar «Ya tengo el objeto»`;
  const afterConfirm =
    mode === 'rider'
      ? `${renter} las verá en su «Ver entrega» y el rider ya podrá recogerlo.`
      : `${renter} las verá en su «Ver entrega» y ya podrá marcar que tiene el objeto.`;
  const confirmedLine = phase.confirmedAt
    ? `Confirmadas ${role === 'renter' ? `por ${owner} ` : ''}el ${formatStepTime(phase.confirmedAt)}`
    : null;

  return (
    <section className="tracking-photos" aria-labelledby="delivery-photos-title">
      {confirmed && (
        <p role="status" className="form-success manage-notice">
          <Icon name="check_circle" />
          {CONFIRMED_MESSAGE}
        </p>
      )}
      <div className="tracking-photos-header">
        <h2 id="delivery-photos-title">Fotos de la entrega</h2>
        {canEdit && (
          <span className="badge badge-neutral">
            {photos.length} de {MAX_PHOTOS}
          </span>
        )}
      </div>

      {canEdit && (
        <>
          <p>
            Antes de entregar el objeto, sube de 1 a {MAX_PHOTOS} fotos de cómo está. Hasta que las
            confirmes, {blocked}.
          </p>
          <p className="field-hint">JPG, PNG o WebP, de 5 MB como máximo cada una.</p>
        </>
      )}
      {confirmedLine && <p className="field-hint">{confirmedLine}</p>}

      {(photos.length > 0 || pending.length > 0) && (
        <ul className="tracking-photo-list">
          {photos.map((photo) => (
            <li key={photo.id} className="tracking-photo">
              {photo.url && !brokenUrls.includes(photo.url) ? (
                <img
                  src={photo.url}
                  alt={`Foto ${photo.order} del estado del objeto`}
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
          {pending.map((photo) => (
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

      {error && (
        <p role="alert" className="field-error">
          {error}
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
