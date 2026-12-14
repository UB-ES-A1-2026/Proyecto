// Ventana «Verificar mi identidad» (US-01.5, #49): elegir una foto del DNI, NIE o pasaporte, verla
// en local y enviarla. Mismo recorrido que la foto de «Editar perfil» (EditProfileDialog). Wireframe:
// docs/wireframes/US-01.5-pedir-verificacion (pantallas 2 a 4).
// Tarea #765: ventana. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { ACCEPTED_PHOTO_TYPES } from '../services/photoService';
import type { PublicProfile } from '../services/userService';
import { requestIdentityVerification } from '../services/verificationService';
import { Icon } from './Icon';
import { Modal } from './Modal';

const MISSING_PHOTO = 'Sube una foto de tu documento.';
const PHOTO_TYPE_ERROR = 'Solo se pueden subir fotos JPG, PNG o WebP.';
const UNEXPECTED = 'Ha ocurrido un error inesperado.';

type VerifyIdentityDialogProps = {
  onClose: () => void;
  // La petición se ha guardado: el perfil propio ya con la verificación pendiente.
  onSent: (profile: PublicProfile) => void;
  // 409 (ya pedida o ya verificada): el perfil que se ve está desfasado. Se cierra y se recarga.
  onConflict: (message: string) => void;
};

type DocumentPhoto = { file: File; previewUrl?: string };

export function VerifyIdentityDialog({ onClose, onSent, onConflict }: VerifyIdentityDialogProps) {
  const { session, clearSession } = useAuth();
  const fieldId = useId();
  const photoInput = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const [photo, setPhoto] = useState<DocumentPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // La vista previa se libera al cambiar de foto y al cerrar la ventana.
  useEffect(() => {
    const url = photo?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo]);

  function handlePhotoSelected(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!ACCEPTED_PHOTO_TYPES.split(',').includes(file.type)) {
      setError(PHOTO_TYPE_ERROR);
      return;
    }
    setError(null);
    const previewUrl =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined;
    setPhoto({ file, previewUrl });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !session) return;

    // Sin foto no se llama a la API.
    if (!photo) {
      setError(MISSING_PHOTO);
      photoButton.current?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const profile = await requestIdentityVerification(photo.file, session.token);
      onSent(profile);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
        return;
      }
      if (requestError instanceof ApiError && requestError.status === 409) {
        onConflict(requestError.message);
        return;
      }
      // El resto (más de 5 MB, fallo al subirla al bucket, 503…) se dice en la ventana y se puede
      // reintentar con la misma foto o con otra.
      setError(requestError instanceof ApiError ? requestError.message : UNEXPECTED);
      setSubmitting(false);
    }
  }

  const errorId = `${fieldId}-error`;
  const describedBy = error ? `${fieldId}-hint ${errorId}` : `${fieldId}-hint`;

  return (
    <Modal title="Verificar mi identidad" onClose={onClose} closeDisabled={submitting}>
      <form onSubmit={handleSubmit} noValidate>
        <p className="verify-identity-intro">
          Sube una foto de tu DNI, NIE o pasaporte. Solo la verá el equipo de Rentit para comprobar
          tu nombre.
        </p>

        <div className="form-field">
          <span className="edit-profile-label">Foto del documento</span>
          {photo && (
            <figure className="verify-identity-preview">
              {photo.previewUrl && <img src={photo.previewUrl} alt="Foto de tu documento" />}
              <figcaption>{photo.file.name}</figcaption>
            </figure>
          )}
          <input
            ref={photoInput}
            type="file"
            accept={ACCEPTED_PHOTO_TYPES}
            className="manage-visually-hidden"
            aria-label="Subir una foto"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            tabIndex={-1}
            disabled={submitting}
            onChange={(event) => {
              handlePhotoSelected(event.target.files);
              event.target.value = '';
            }}
          />
          <button
            ref={photoButton}
            type="button"
            className="button-secondary verify-identity-pick"
            aria-describedby={describedBy}
            disabled={submitting}
            onClick={() => photoInput.current?.click()}
          >
            <Icon name="add_photo_alternate" />
            {photo ? 'Cambiar la foto' : 'Subir una foto'}
          </button>
          <p id={`${fieldId}-hint`} className="field-hint">
            JPG, PNG o WebP, hasta 5 MB.
          </p>
          {error && (
            <p id={errorId} role="alert" className="field-error">
              {error}
            </p>
          )}
        </div>

        <div className="form-actions">
          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting ? 'Enviando…' : 'Enviar'}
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
      </form>
    </Modal>
  );
}
