// Pedir la verificación de identidad (US-01.5, #49). Mismo flujo en tres pasos que la foto de perfil
// (ADR 0002): pedir URL de subida → el navegador sube la foto del documento al bucket → confirmar la
// clave. Reutiliza photoService (tipo, tamaño y magic bytes) y photoStorage; las claves van bajo
// `verificaciones/<idUsuario>/`. La clave y la foto nunca vuelven al usuario: solo las ve el admin
// (US-11.06). Contrato en la sección «Contrato de la API» de #49.
// Tarea #764: servicio. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { AppError } from '../errors/appError.js';
import {
  createPendingVerification,
  findActiveAdminIds,
  findVerificationRequester,
} from '../repositories/identityVerificationRepository.js';
import {
  createUploadUrl,
  UPLOAD_URL_SECONDS,
} from '../repositories/photoStorage.js';
import { notify } from './notificationService.js';
import {
  newPhotoKey,
  validatePhotoRequest,
  verifyStoredImage,
  type PhotoUpload,
} from './photoService.js';
import { deleteQuietly } from './profilePhotoService.js';
import { getPublicProfile, type PublicProfile } from './profileService.js';

export const NOT_ALLOWED_MESSAGE =
  'Esta cuenta no puede pedir la verificación de identidad.';
export const ALREADY_VERIFIED_MESSAGE = 'Tu identidad ya está verificada.';
export const ALREADY_PENDING_MESSAGE =
  'Ya has pedido la verificación: la estamos revisando.';
const MISSING_KEY_MESSAGE = 'Sube una foto de tu documento.';
const INVALID_KEY_MESSAGE = 'La clave de la foto no es válida.';

const CONFLICT_MESSAGES = {
  verified: ALREADY_VERIFIED_MESSAGE,
  pending: ALREADY_PENDING_MESSAGE,
  'pending-same-key': ALREADY_PENDING_MESSAGE,
} as const;

export function verificationFolder(userId: string): string {
  return `verificaciones/${userId}`;
}

// Solo una cuenta de usuario la puede pedir: un rider no publica ni alquila (que es para lo que
// sirve la insignia) y un admin podría aprobarse a sí mismo.
async function findAllowedRequester(userId: string) {
  const user = await findVerificationRequester(userId);
  if (!user || user.role !== 'user' || user.isRider) {
    throw new AppError(403, NOT_ALLOWED_MESSAGE);
  }
  return user;
}

// POST /api/usuarios/me/verificacion/subida
export async function requestVerificationUpload(
  userId: string,
  body: unknown,
): Promise<PhotoUpload> {
  const user = await findAllowedRequester(userId);
  if (user.verified) {
    throw new AppError(409, ALREADY_VERIFIED_MESSAGE);
  }
  if (user.hasPending) {
    throw new AppError(409, ALREADY_PENDING_MESSAGE);
  }
  const { contentType, size } = validatePhotoRequest(body);

  // La clave la decide siempre el backend, nunca el cliente.
  const key = newPhotoKey(verificationFolder(userId), contentType);
  const uploadUrl = await createUploadUrl(key, contentType, size);

  return { key, uploadUrl, expiresIn: UPLOAD_URL_SECONDS };
}

function validateKey(userId: string, body: unknown): string {
  const { key } = (body ?? {}) as Record<string, unknown>;
  if (key === undefined || key === null || key === '') {
    throw new AppError(400, MISSING_KEY_MESSAGE, 'key');
  }

  // Solo una clave de su propia carpeta: nunca la de otro usuario ni la de otra carpeta.
  const keyPattern = new RegExp(
    `^${verificationFolder(userId)}/[0-9a-f-]{36}\\.(jpg|png|webp)$`,
  );
  if (typeof key !== 'string' || !keyPattern.test(key)) {
    throw new AppError(400, INVALID_KEY_MESSAGE, 'key');
  }
  return key;
}

// POST /api/usuarios/me/verificacion: comprueba el fichero subido y guarda la petición pendiente.
export async function submitVerification(
  userId: string,
  body: unknown,
): Promise<PublicProfile> {
  const { username } = await findAllowedRequester(userId);
  const key = validateKey(userId, body);
  await verifyStoredImage(key);

  // Si ya está verificado o tiene una pendiente se comprueba solo dentro de la transacción, que
  // bloquea la fila del usuario: así dos envíos a la vez (dos pestañas, doble clic) no crean dos.
  const result = await createPendingVerification(userId, key);
  if (result !== 'created') {
    // No se guardará nunca: se borra para no dejar el documento huérfano en el bucket. Salvo si es
    // la clave de la pendiente (la misma petición confirmada dos veces): ese documento lo revisa el admin.
    if (result !== 'pending-same-key') await deleteQuietly(key);
    throw new AppError(409, CONFLICT_MESSAGES[result]);
  }

  // El aviso va después de guardar y nunca hace fallar la petición (como el resto de notify).
  const adminIds = await findActiveAdminIds();
  await notify(
    adminIds.map((adminId) => ({
      userId: adminId,
      type: 'verification_requested',
      message: `${username} ha pedido verificar su identidad`,
    })),
  );

  return getPublicProfile(userId, userId);
}
