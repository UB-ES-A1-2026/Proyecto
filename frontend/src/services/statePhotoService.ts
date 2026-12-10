// Fotos del estado del objeto antes de entregarlo (US-09.02, #77; tarea #464), con la API de #454
// (Marc). La subida de cada foto está en photoService (uploadStatePhoto).
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { apiRequest } from './apiClient';
import type { StatePhoto } from './photoService';

export type StatePhotoPhase = {
  photos: StatePhoto[];
  // Cuándo se pulsó «Confirmar fotos»; null mientras se pueden cambiar.
  confirmedAt: string | null;
  // Si quien lo mira puede subir, quitar y confirmar ahora (solo el propietario, antes de entregar).
  canEdit: boolean;
};

type StatePhotosResponse = { delivery: StatePhotoPhase };

// Mismo texto que la API (409) cuando se intenta entregar o recoger sin las fotos confirmadas.
export const NO_STATE_PHOTOS_MESSAGE = 'El propietario todavía no ha subido las fotos del estado.';

function photosPath(reservationId: string): string {
  return `/entregas/${encodeURIComponent(reservationId)}/fotos`;
}

// GET /api/entregas/:id/fotos: el propietario y el arrendatario (el rider recibe 403).
export async function getDeliveryPhotos(
  token: string,
  reservationId: string,
): Promise<StatePhotoPhase> {
  const { delivery } = await apiRequest<StatePhotosResponse>(photosPath(reservationId), { token });
  return delivery;
}

// Quita una foto antes de confirmar (también del almacenamiento).
export function deleteDeliveryPhoto(
  token: string,
  reservationId: string,
  photoId: string,
): Promise<void> {
  return apiRequest<void>(`${photosPath(reservationId)}/entrega/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    token,
  });
}

// «Confirmar fotos»: desde aquí ya no se pueden cambiar.
export async function confirmDeliveryPhotos(
  token: string,
  reservationId: string,
): Promise<StatePhotoPhase> {
  const { delivery } = await apiRequest<StatePhotosResponse>(
    `${photosPath(reservationId)}/entrega/confirmar`,
    { method: 'POST', token },
  );
  return delivery;
}
