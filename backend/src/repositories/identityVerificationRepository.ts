// Peticiones de verificación de identidad (US-01.5, #49), tabla verificacion_identidad.
// Tarea #764: repositorio. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { prisma } from './prisma.js';

// Lo que decide si la cuenta puede pedir la verificación y si ya la tiene o la espera.
export async function findVerificationRequester(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      username: true,
      role: true,
      isRider: true,
      verified: true,
      identityVerifications: {
        where: { status: 'pending' },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!user) return null;

  const { identityVerifications, ...flags } = user;
  return { ...flags, hasPending: identityVerifications.length > 0 };
}

// La última petición del usuario, para su perfil. Nunca se lee aquí la clave del documento.
export function findLatestVerification(userId: string) {
  return prisma.identityVerification.findFirst({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { status: true, rejectionReason: true, createdAt: true },
  });
}

// `pending-same-key`: la pendiente ya es la de esta misma clave (doble clic o reintento); su
// documento no se puede borrar.
export type CreateVerificationResult =
  'created' | 'verified' | 'pending' | 'pending-same-key';

// Crea la petición pendiente si el usuario no está verificado ni tiene otra pendiente. Bloquea antes
// la fila del usuario (FOR UPDATE): dos envíos a la vez se ejecutan uno detrás de otro, y el segundo
// ya ve la pendiente del primero. Así hay como mucho una pendiente sin índice parcial.
export function createPendingVerification(
  userId: string,
  documentKey: string,
): Promise<CreateVerificationResult> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM usuario WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await transaction.user.findUniqueOrThrow({
      where: { id: userId },
      select: { verified: true },
    });
    if (user.verified) return 'verified';

    const pending = await transaction.identityVerification.findFirst({
      where: { userId, status: 'pending' },
      select: { documentKey: true },
    });
    if (pending) {
      return pending.documentKey === documentKey
        ? 'pending-same-key'
        : 'pending';
    }

    await transaction.identityVerification.create({
      data: { userId, documentKey },
    });
    return 'created';
  });
}

// Admins que reciben el aviso de una petición nueva: los que pueden entrar al panel.
export async function findActiveAdminIds(): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { role: 'admin', status: 'active' },
    select: { id: true },
  });
  return admins.map(({ id }) => id);
}
