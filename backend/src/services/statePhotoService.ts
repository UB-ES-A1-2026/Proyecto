// Fotos del estado del objeto (US-09.02, #77, tarea #454). Contrato en docs/modelo-datos.md.
// El propietario sube de 1 a 5 fotos antes de entregar el objeto y las confirma: desde entonces no
// se pueden cambiar. Las ven las dos personas de la reserva. Las fotos se suben como las de los
// objetos (ADR 0002): URL de subida → PUT al bucket → confirmar la clave.
// Y de 0 a 5 cuando se lo devuelven, en las 48 h siguientes (US-09.03, #448, tarea #455).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 27/11/2026
import { Prisma, type StatePhotoPhase } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  createUploadUrl,
  createViewUrl,
  deleteStoredPhoto,
  isStorageConfigured,
  UPLOAD_URL_SECONDS,
} from '../repositories/photoStorage.js';
import {
  confirmStatePhotos,
  createStatePhoto,
  deleteUnconfirmedStatePhoto,
  findAllStatePhotos,
  findStatePhotoByKey,
  findStatePhotos,
  phaseConfirmedWithout,
} from '../repositories/statePhotoRepository.js';
import { loadTracking } from './deliveryTrackingService.js';
import { publish } from './realtimeService.js';
import {
  newPhotoKey,
  validatePhotoRequest,
  verifyStoredImage,
  type PhotoUpload,
} from './photoService.js';

export const MAX_STATE_PHOTOS = 5;

export const NOT_PARTICIPANT_MESSAGE =
  'Solo las personas de esta reserva pueden ver las fotos del estado.';
export const NOT_OWNER_MESSAGE =
  'Solo el propietario puede subir las fotos del estado.';
export const NOT_BEFORE_DELIVERY_MESSAGE =
  'Las fotos de la entrega se suben antes de entregar el objeto.';
export const NOT_AFTER_RETURN_MESSAGE =
  'Las fotos de la devolución se suben en las 48 h siguientes a la devolución.';
export const DEPOSIT_SETTLED_MESSAGE =
  'La fianza ya está resuelta: no se pueden subir más fotos de la devolución.';
export const ALREADY_CONFIRMED_MESSAGE =
  'Las fotos ya están confirmadas y no se pueden cambiar.';
export const MAX_PHOTOS_MESSAGE = `Ya hay ${MAX_STATE_PHOTOS} fotos, que es el máximo.`;
export const NO_PHOTOS_MESSAGE = 'Sube al menos una foto.';
export const PHOTO_NOT_FOUND_MESSAGE = 'No existe esa foto.';
export const UNKNOWN_PHASE_MESSAGE = 'No existe esa fase de fotos.';
export const INVALID_KEY_MESSAGE = 'La clave de la foto no es válida.';

// La fase va en la URL en español, como en la BD. Un Map y no un objeto: con un objeto,
// «constructor» o «toString» también darían un valor.
const SLUG_BY_PHASE: Record<StatePhotoPhase, string> = {
  delivery: 'entrega',
  return: 'devolucion',
};
const PHASE_BY_SLUG = new Map<string, StatePhotoPhase>([
  ['entrega', 'delivery'],
  ['devolucion', 'return'],
]);

// Plazo para las fotos de la devolución: el mismo en que la fianza sigue retenida y se puede abrir
// una incidencia (US-09.01).
export const RETURN_PHOTO_HOURS = 48;
const MS_PER_HOUR = 60 * 60 * 1000;

export function parsePhase(slug: string): StatePhotoPhase {
  const phase = PHASE_BY_SLUG.get(slug);
  if (!phase) throw new AppError(404, UNKNOWN_PHASE_MESSAGE);
  return phase;
}

export interface StatePhotoView {
  id: string;
  order: number;
  // URL de lectura (1 h), o null si el almacenamiento no está configurado.
  url: string | null;
  createdAt: Date;
}

export interface StatePhotoPhaseView {
  photos: StatePhotoView[];
  // Cuándo se pulsó «Confirmar fotos»; null mientras se pueden cambiar.
  confirmedAt: Date | null;
  // Si quien lo mira puede subir, quitar o confirmar fotos ahora mismo.
  canEdit: boolean;
}

// Además, hasta cuándo las puede cambiar quien lo mira; null si ahora no puede.
export interface ReturnPhotosView extends StatePhotoPhaseView {
  editableUntil: Date | null;
}

export interface StatePhotos {
  delivery: StatePhotoPhaseView;
  return: ReturnPhotosView;
}

type Loaded = Awaited<ReturnType<typeof loadTracking>>;

// La reserva y quién la mira. Las fotos son de la reserva: el rider no las ve.
async function loadForPhotos(userId: string, reservationId: string) {
  const loaded = await loadTracking(userId, reservationId);
  if (loaded.viewer === 'rider') {
    throw new AppError(403, NOT_PARTICIPANT_MESSAGE);
  }
  return loaded;
}

// Las fotos de la entrega se pueden cambiar mientras el objeto no ha salido de manos del
// propietario: reserva aceptada o pagada y entrega sin recoger (pendiente o con rider asignado).
function isBeforeDelivery({ reservation, delivery }: Loaded): boolean {
  return (
    (reservation.status === 'accepted' || reservation.status === 'paid') &&
    (delivery.status === 'pending' || delivery.status === 'assigned')
  );
}

// Hasta cuándo se pueden subir las de la devolución: 48 h desde «He devuelto el objeto». null si el
// objeto todavía no se ha devuelto.
function returnDeadline({ reservation, delivery }: Loaded): Date | null {
  if (reservation.status !== 'finished' || !delivery.returnedAt) return null;
  return new Date(
    delivery.returnedAt.getTime() + RETURN_PHOTO_HOURS * MS_PER_HOUR,
  );
}

// Con una incidencia abierta se pueden subir (son sus pruebas); con la fianza liberada, devuelta o
// ejecutada ya no, porque el caso está cerrado (decisión del 02/12). Sin fianza, sí.
function isDepositSettled({ reservation }: Loaded): boolean {
  const status = reservation.payment?.depositStatus;
  return status === 'released' || status === 'returned' || status === 'charged';
}

// Por qué no se puede cambiar esta fase ahora, o null si se puede.
function whyNotNow(
  loaded: Loaded,
  phase: StatePhotoPhase,
  now: Date,
): string | null {
  if (phase === 'delivery') {
    return isBeforeDelivery(loaded) ? null : NOT_BEFORE_DELIVERY_MESSAGE;
  }
  const deadline = returnDeadline(loaded);
  if (!deadline || now >= deadline) return NOT_AFTER_RETURN_MESSAGE;
  return isDepositSettled(loaded) ? DEPOSIT_SETTLED_MESSAGE : null;
}

function canEditPhase(
  loaded: Loaded,
  phase: StatePhotoPhase,
  photos: { confirmedAt: Date | null }[],
  now: Date,
): boolean {
  return (
    loaded.viewer === 'owner' &&
    whyNotNow(loaded, phase, now) === null &&
    photos.every(({ confirmedAt }) => confirmedAt === null)
  );
}

// Comprueba que el propietario puede cambiar las fotos de la fase ahora. Devuelve las que ya hay.
async function assertCanEdit(
  loaded: Loaded,
  phase: StatePhotoPhase,
  now: Date,
) {
  if (loaded.viewer !== 'owner') {
    throw new AppError(403, NOT_OWNER_MESSAGE);
  }
  const photos = await findStatePhotos(loaded.reservation.id, phase);
  if (photos.some(({ confirmedAt }) => confirmedAt !== null)) {
    throw new AppError(409, ALREADY_CONFIRMED_MESSAGE);
  }
  const reason = whyNotNow(loaded, phase, now);
  if (reason) {
    throw new AppError(409, reason);
  }
  return photos;
}

async function toView(photo: {
  id: string;
  key: string;
  order: number;
  createdAt: Date;
}): Promise<StatePhotoView> {
  return {
    id: photo.id,
    order: photo.order,
    url: isStorageConfigured() ? await createViewUrl(photo.key) : null,
    createdAt: photo.createdAt,
  };
}

// GET /api/entregas/:id/fotos: las fotos de cada fase. El arrendatario solo las recibe cuando la
// propietaria las ha confirmado: hasta entonces puede quitarlas (revisión de Kai en #501).
export async function getStatePhotos(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<StatePhotos> {
  const loaded = await loadForPhotos(userId, reservationId);
  // El arrendatario solo recibe las fotos ya confirmadas, de la entrega y de la devolución (#504).
  const all = (await findAllStatePhotos(reservationId)).filter(
    ({ confirmedAt }) => loaded.viewer === 'owner' || confirmedAt !== null,
  );
  const toPhaseView = async (
    phase: StatePhotoPhase,
  ): Promise<StatePhotoPhaseView> => {
    const photos = all.filter((photo) => photo.phase === phase);
    return {
      photos: await Promise.all(photos.map(toView)),
      confirmedAt:
        photos.find(({ confirmedAt }) => confirmedAt)?.confirmedAt ?? null,
      canEdit: canEditPhase(loaded, phase, photos, now),
    };
  };
  const returned = await toPhaseView('return');

  return {
    delivery: await toPhaseView('delivery'),
    return: {
      ...returned,
      editableUntil: returned.canEdit ? returnDeadline(loaded) : null,
    },
  };
}

// POST /api/entregas/:id/fotos/:fase/subida: URL para subir una foto al bucket.
export async function requestStatePhotoUpload(
  userId: string,
  reservationId: string,
  phase: StatePhotoPhase,
  body: unknown,
  now: Date = new Date(),
): Promise<PhotoUpload> {
  const loaded = await loadForPhotos(userId, reservationId);
  const photos = await assertCanEdit(loaded, phase, now);
  const { contentType, size } = validatePhotoRequest(body);
  if (photos.length >= MAX_STATE_PHOTOS) {
    throw new AppError(409, MAX_PHOTOS_MESSAGE);
  }

  // La clave la decide siempre el backend, en la carpeta de la reserva y la fase.
  const key = newPhotoKey(
    `reservas/${reservationId}/${SLUG_BY_PHASE[phase]}`,
    contentType,
  );
  const uploadUrl = await createUploadUrl(key, contentType, size);
  return { key, uploadUrl, expiresIn: UPLOAD_URL_SECONDS };
}

// POST /api/entregas/:id/fotos/:fase: comprueba el fichero subido y guarda su clave.
export async function confirmStatePhotoUpload(
  userId: string,
  reservationId: string,
  phase: StatePhotoPhase,
  body: unknown,
  now: Date = new Date(),
): Promise<StatePhotoView> {
  const loaded = await loadForPhotos(userId, reservationId);
  const photos = await assertCanEdit(loaded, phase, now);

  const { key } = (body ?? {}) as Record<string, unknown>;
  const keyPattern = new RegExp(
    `^reservas/${reservationId}/${SLUG_BY_PHASE[phase]}/[0-9a-f-]{36}\\.(jpg|png|webp)$`,
  );
  if (typeof key !== 'string' || !keyPattern.test(key)) {
    throw new AppError(400, INVALID_KEY_MESSAGE, 'key');
  }
  if (await findStatePhotoByKey(key)) {
    throw new AppError(409, 'Esta foto ya está guardada.', 'key');
  }
  if (photos.length >= MAX_STATE_PHOTOS) {
    // No se guardará nunca: se borra para no dejar ficheros huérfanos en el bucket.
    await deleteStoredPhoto(key);
    throw new AppError(409, MAX_PHOTOS_MESSAGE);
  }

  await verifyStoredImage(key);

  const used = new Set(photos.map(({ order }) => order));
  const order =
    Array.from({ length: MAX_STATE_PHOTOS }, (_, index) => index + 1).find(
      (candidate) => !used.has(candidate),
    ) ?? MAX_STATE_PHOTOS;

  try {
    const photo = await createStatePhoto({
      reservationId,
      uploadedById: userId,
      phase,
      key,
      order,
    });
    // Si mientras tanto se han confirmado las fotos de la fase, esta llegaría tarde: se quedaría
    // sin confirmar y ya no se podría quitar. Se deshace y se avisa (revisión de Kai en #459).
    if (await phaseConfirmedWithout(reservationId, phase, photo.id)) {
      await deleteUnconfirmedStatePhoto(photo.id, reservationId, phase);
      await deleteStoredPhoto(key).catch(() => undefined);
      throw new AppError(409, ALREADY_CONFIRMED_MESSAGE);
    }
    return toView(photo);
  } catch (error) {
    // Dos confirmaciones a la vez: el índice único (reserva, fase, orden) para a la segunda.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new AppError(
        409,
        'Se ha guardado otra foto a la vez. Vuelve a intentarlo.',
      );
    }
    throw error;
  }
}

// DELETE /api/entregas/:id/fotos/:fase/:fotoId: quita una foto antes de confirmar.
export async function deleteStatePhoto(
  userId: string,
  reservationId: string,
  phase: StatePhotoPhase,
  photoId: string,
  now: Date = new Date(),
): Promise<void> {
  const loaded = await loadForPhotos(userId, reservationId);
  await assertCanEdit(loaded, phase, now);

  const key = /^[0-9a-f-]{36}$/i.test(photoId)
    ? await deleteUnconfirmedStatePhoto(photoId, reservationId, phase)
    : null;
  if (!key) throw new AppError(404, PHOTO_NOT_FOUND_MESSAGE);

  // Ya no está en la BD; si el bucket falla, queda un fichero huérfano pero la foto no sale.
  await deleteStoredPhoto(key).catch(() => undefined);
}

// POST /api/entregas/:id/fotos/:fase/confirmar: «Confirmar fotos». Desde aquí no se pueden cambiar.
export async function confirmStatePhotoPhase(
  userId: string,
  reservationId: string,
  phase: StatePhotoPhase,
  now = new Date(),
): Promise<StatePhotos> {
  const loaded = await loadForPhotos(userId, reservationId);
  const photos = await assertCanEdit(loaded, phase, now);
  if (photos.length === 0) {
    throw new AppError(400, NO_PHOTOS_MESSAGE);
  }
  if ((await confirmStatePhotos(reservationId, phase, now)) === 0) {
    throw new AppError(409, ALREADY_CONFIRMED_MESSAGE);
  }

  // Avisa en tiempo real, como cada paso del seguimiento (US-05.02): la pantalla del arrendatario y
  // la del rider vuelven a pedir la entrega y ven que ya pueden seguir (petición de Kai en #465).
  const { reservation, delivery } = loaded;
  const userIds = [reservation.renterId, reservation.item.ownerId];
  if (delivery.riderId) userIds.push(delivery.riderId);
  publish(userIds, 'entrega.estado', {
    reservationId,
    status: delivery.status,
    at: now.toISOString(),
  });

  return getStatePhotos(userId, reservationId, now);
}

export type IncidentPhoto = Pick<StatePhotoView, 'id' | 'url' | 'createdAt'>;
export type IncidentPhotos = Record<StatePhotoPhase, IncidentPhoto[]>;

// Las fotos de las dos fases para el admin que revisa una incidencia (US-11.04, #457). Quién puede
// verlas lo comprueba adminIncidentService.
export async function getIncidentPhotos(
  reservationId: string,
): Promise<IncidentPhotos> {
  const all = await findAllStatePhotos(reservationId);
  const ofPhase = (phase: StatePhotoPhase): Promise<IncidentPhoto[]> =>
    Promise.all(
      all
        .filter((photo) => photo.phase === phase)
        .map(async (photo) => {
          const { id, url, createdAt } = await toView(photo);
          return { id, url, createdAt };
        }),
    );
  return {
    delivery: await ofPhase('delivery'),
    return: await ofPhase('return'),
  };
}
