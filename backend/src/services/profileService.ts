// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
import type { IdentityVerificationStatus } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import { findLatestVerification } from '../repositories/identityVerificationRepository.js';
import {
  findPublicProfile,
  updateBio,
} from '../repositories/profileRepository.js';
import { listFirstPhotoUrls, userPhotoUrl } from './photoService.js';
import { getUserRating } from './ratingService.js';

const USER_NOT_FOUND = 'No hemos encontrado este usuario.';

const MAX_BIO_LENGTH = 500;
const INVALID_BIO_MESSAGE = 'El campo "bio" no es correcto, revísalo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PublicProfile {
  id: string;
  username: string;
  bio: string | null;
  // URL de lectura de la foto, o null si no tiene o el almacenamiento no está configurado.
  photo: string | null;
  memberSince: string;
  rating: { average: number | null; count: number };
  items: {
    id: string;
    title: string;
    dailyPrice: string;
    neighborhood: string;
    photo: string | null;
  }[];
  isOwnProfile: boolean;
  // Tarea #767: la insignia «Verificado» la ve cualquiera (US-11.06). Generado con asistencia de IA –
  // revisado por Alex, 14/12/2026
  verified: boolean;
  // Última petición de verificación de identidad (US-01.5, #49), solo en el perfil propio; null
  // para cualquier otra persona o si nunca la ha pedido. Nunca lleva la clave ni la URL del documento.
  verification: OwnVerification | null;
}

// Tarea #764: estado de la verificación en el perfil propio. Generado con asistencia de IA –
// revisado por Alex, 14/12/2026
export interface OwnVerification {
  status: IdentityVerificationStatus;
  rejectionReason: string | null;
  requestedAt: string;
}

async function ownVerification(
  userId: string,
): Promise<OwnVerification | null> {
  const latest = await findLatestVerification(userId);
  return latest
    ? {
        status: latest.status,
        rejectionReason: latest.rejectionReason,
        requestedAt: latest.createdAt.toISOString(),
      }
    : null;
}

// Perfil público de un usuario. `viewerId` es quien lo mira (undefined si no tiene sesión).
export async function getPublicProfile(
  userId: string,
  viewerId?: string,
): Promise<PublicProfile> {
  const user = UUID_PATTERN.test(userId)
    ? await findPublicProfile(userId)
    : null;

  // Un usuario bloqueado se trata como si no existiera.
  if (!user || user.status === 'blocked') {
    throw new AppError(404, USER_NOT_FOUND);
  }

  const itemPhotos = await listFirstPhotoUrls(user.items.map(({ id }) => id));
  const isOwnProfile = viewerId === user.id;

  return {
    id: user.id,
    username: user.username,
    bio: user.bio,
    photo: await userPhotoUrl(user.photoUrl),
    memberSince: user.createdAt.toISOString(),
    // Media de las valoraciones que ha recibido (US-08.02, #298).
    rating: await getUserRating(user.id),
    items: user.items.map((item) => ({
      id: item.id,
      title: item.title,
      dailyPrice: item.dailyPrice.toFixed(2),
      neighborhood: item.neighborhood,
      photo: itemPhotos.get(item.id) ?? null,
    })),
    isOwnProfile,
    verified: user.verified,
    verification: isOwnProfile ? await ownVerification(user.id) : null,
  };
}

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
// Postgres (UTF8) no admite NUL ni sustitutos UTF-16 sueltos: sin esto serían un 500.
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// Edita la bio del propio usuario (solo se acepta ese campo; el resto del cuerpo se ignora).
// Se recorta; en blanco se guarda como null. El límite cuenta caracteres, como VARCHAR(500).
export async function updateOwnBio(
  userId: string,
  body: unknown,
): Promise<PublicProfile> {
  const { bio } = (body ?? {}) as Record<string, unknown>;

  if (
    typeof bio !== 'string' ||
    [...bio.trim()].length > MAX_BIO_LENGTH ||
    bio.includes('\u0000') ||
    LONE_SURROGATE.test(bio)
  ) {
    throw new AppError(400, INVALID_BIO_MESSAGE, 'bio');
  }

  await updateBio(userId, bio.trim() || null);
  return getPublicProfile(userId, userId);
}
