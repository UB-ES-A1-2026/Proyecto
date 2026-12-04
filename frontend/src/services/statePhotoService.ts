// Fotos del estado del objeto: antes de entregarlo (US-09.02, #77; tarea #464), con la API de #454, y
// cuando lo devuelven (US-09.03, #448; tarea #498), con la de #455 (Marc). La subida de cada foto está
// en photoService (uploadStatePhoto).
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { apiRequest } from './apiClient';
import type { PhotoPhaseSlug, StatePhoto } from './photoService';

export type PhotoPhase = 'delivery' | 'return';

export const PHASE_SLUGS: Record<PhotoPhase, PhotoPhaseSlug> = {
  delivery: 'entrega',
  return: 'devolucion',
};

export type StatePhotoPhase = {
  photos: StatePhoto[];
  // Cuándo se pulsó «Confirmar fotos»; null mientras se pueden cambiar.
  confirmedAt: string | null;
  // Si quien lo mira puede subir, quitar y confirmar ahora (solo el propietario, en su plazo).
  canEdit: boolean;
  // Solo en la devolución: hasta cuándo puede cambiarlas quien lo mira; null si ahora no puede.
  editableUntil?: string | null;
  // Solo en la devolución, si la API lo manda: si el propietario puede abrir una incidencia ahora.
  canOpenIncident?: boolean;
};

export type StatePhotos = {
  delivery: StatePhotoPhase;
  // Una API anterior a US-09.03 no la manda.
  return?: StatePhotoPhase;
};

// Mismo texto que la API (409) cuando se intenta entregar o recoger sin las fotos confirmadas.
export const NO_STATE_PHOTOS_MESSAGE = 'El propietario todavía no ha subido las fotos del estado.';

function photosPath(reservationId: string): string {
  return `/entregas/${encodeURIComponent(reservationId)}/fotos`;
}

// GET /api/entregas/:id/fotos: el propietario y el arrendatario (el rider recibe 403).
export function getStatePhotos(token: string, reservationId: string): Promise<StatePhotos> {
  return apiRequest<StatePhotos>(photosPath(reservationId), { token });
}

// Quita una foto antes de confirmar (también del almacenamiento).
export function deleteStatePhoto(
  token: string,
  reservationId: string,
  phase: PhotoPhase,
  photoId: string,
): Promise<void> {
  return apiRequest<void>(
    `${photosPath(reservationId)}/${PHASE_SLUGS[phase]}/${encodeURIComponent(photoId)}`,
    { method: 'DELETE', token },
  );
}

// «Confirmar fotos»: desde aquí ya no se pueden cambiar.
export function confirmStatePhotos(
  token: string,
  reservationId: string,
  phase: PhotoPhase,
): Promise<StatePhotos> {
  return apiRequest<StatePhotos>(`${photosPath(reservationId)}/${PHASE_SLUGS[phase]}/confirmar`, {
    method: 'POST',
    token,
  });
}
