// El admin revisa las verificaciones de identidad (US-11.06, #586, tarea #767): ve las pendientes,
// abre una (con la URL firmada de la foto, que solo sale aquí) y la aprueba o la rechaza con motivo.
// Las pide el usuario en US-01.5 (identityVerificationService). Contrato en #586 y en
// docs/modelo-datos.md.
// Tarea #767: servicio. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { IdentityVerificationStatus } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  findPendingVerifications,
  findVerification,
  resolveVerification,
  type StoredVerification,
} from '../repositories/adminVerificationRepository.js';
import {
  createViewUrl,
  isStorageConfigured,
} from '../repositories/photoStorage.js';
import { assertAdmin } from './adminService.js';
import { notify } from './notificationService.js';
import { deleteQuietly } from './profilePhotoService.js';

export const ADMIN_ONLY_VERIFICATIONS_MESSAGE =
  'Solo un admin puede revisar las verificaciones de identidad.';
export const VERIFICATION_NOT_FOUND_MESSAGE =
  'No hemos encontrado esta petición.';
export const ALREADY_RESOLVED_MESSAGE = 'Esta petición ya está resuelta.';
export const MISSING_REASON_MESSAGE = 'Explica el motivo del rechazo.';
// El mismo texto que el bloqueo de usuarios (US-11.01).
export const REASON_TOO_LONG_MESSAGE =
  'El motivo puede tener como máximo 500 caracteres.';
export const MAX_REASON_LENGTH = 500;
// `mensaje` es varchar(300).
export const MAX_NOTICE_LENGTH = 300;

export const APPROVED_NOTICE = 'Tu identidad está verificada';
const REJECTED_PREFIX = 'No hemos podido verificar tu identidad: ';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Solo se borra la foto subida por el propio usuario (US-01.5): la clave fija del seed
// (`verificaciones/demo/…`) no casa, y así repetir el seed vuelve a enseñarla.
function ownedKeyPattern(userId: string): RegExp {
  return new RegExp(
    `^verificaciones/${userId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`,
  );
}

export interface VerificationSummary {
  id: string;
  user: { id: string; username: string };
  createdAt: Date;
}

export interface AdminVerification extends VerificationSummary {
  status: IdentityVerificationStatus;
  // La única URL del documento de toda la API: null si ya está resuelta (no hay clave) o sin S3.
  photo: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
}

function toSummary({ id, user, createdAt }: StoredVerification) {
  return { id, user, createdAt };
}

async function toDetail(
  verification: StoredVerification,
): Promise<AdminVerification> {
  const { documentKey } = verification;
  return {
    ...toSummary(verification),
    status: verification.status,
    photo:
      documentKey && isStorageConfigured()
        ? await createViewUrl(documentKey)
        : null,
    reviewedAt: verification.reviewedAt,
    rejectionReason: verification.rejectionReason,
  };
}

async function loadVerification(id: string): Promise<StoredVerification> {
  const verification = UUID_PATTERN.test(id)
    ? await findVerification(id)
    : null;
  if (!verification) {
    throw new AppError(404, VERIFICATION_NOT_FOUND_MESSAGE);
  }
  return verification;
}

// GET /api/admin/verificaciones
export async function listVerifications(
  adminId: string,
): Promise<VerificationSummary[]> {
  await assertAdmin(adminId, ADMIN_ONLY_VERIFICATIONS_MESSAGE);
  return (await findPendingVerifications()).map(toSummary);
}

// GET /api/admin/verificaciones/:id
export async function getVerification(
  adminId: string,
  id: string,
): Promise<AdminVerification> {
  await assertAdmin(adminId, ADMIN_ONLY_VERIFICATIONS_MESSAGE);
  return toDetail(await loadVerification(id));
}

function validateReason(body: unknown): string {
  const { reason } = (body ?? {}) as Record<string, unknown>;
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (text.length === 0) {
    throw new AppError(400, MISSING_REASON_MESSAGE, 'reason');
  }
  // Cuenta caracteres, como VARCHAR(500).
  if (Array.from(text).length > MAX_REASON_LENGTH) {
    throw new AppError(400, REASON_TOO_LONG_MESSAGE, 'reason');
  }
  return text;
}

// El motivo cabe en `mensaje` (varchar 300): si es largo, se recorta con «…» (como el comentario de
// US-11.04). El motivo completo lo ve el usuario en su perfil. Recorta por caracteres, no por
// unidades UTF-16.
export function rejectedNotice(reason: string): string {
  const room = MAX_NOTICE_LENGTH - Array.from(REJECTED_PREFIX).length;
  const chars = Array.from(reason);
  return `${REJECTED_PREFIX}${
    chars.length <= room ? reason : `${chars.slice(0, room - 1).join('')}…`
  }`;
}

// Resuelve la petición y, ya fuera de la transacción, borra la foto y avisa al usuario: si fallan,
// la resolución no se deshace.
async function resolve(
  adminId: string,
  id: string,
  decide: () =>
    { status: 'approved' } | { status: 'rejected'; rejectionReason: string },
): Promise<AdminVerification> {
  await assertAdmin(adminId, ADMIN_ONLY_VERIFICATIONS_MESSAGE);
  const verification = await loadVerification(id);
  if (verification.status !== 'pending') {
    throw new AppError(409, ALREADY_RESOLVED_MESSAGE);
  }
  const resolution = decide();

  const resolved = await resolveVerification(
    id,
    verification.user.id,
    resolution,
    adminId,
    new Date(),
  );
  if (!resolved) {
    throw new AppError(409, ALREADY_RESOLVED_MESSAGE);
  }

  const { documentKey } = verification;
  if (documentKey && ownedKeyPattern(verification.user.id).test(documentKey)) {
    await deleteQuietly(documentKey);
  }
  await notify([
    {
      userId: verification.user.id,
      type:
        resolution.status === 'approved'
          ? 'verification_approved'
          : 'verification_rejected',
      message:
        resolution.status === 'approved'
          ? APPROVED_NOTICE
          : rejectedNotice(resolution.rejectionReason),
    },
  ]);
  return toDetail(await loadVerification(id));
}

// POST /api/admin/verificaciones/:id/aprobar
export function approveVerification(
  adminId: string,
  id: string,
): Promise<AdminVerification> {
  return resolve(adminId, id, () => ({ status: 'approved' }));
}

// POST /api/admin/verificaciones/:id/rechazar
export function rejectVerification(
  adminId: string,
  id: string,
  body: unknown,
): Promise<AdminVerification> {
  return resolve(adminId, id, () => ({
    status: 'rejected',
    rejectionReason: validateReason(body),
  }));
}
