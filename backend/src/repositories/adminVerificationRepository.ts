// El admin revisa las peticiones de verificación de identidad (US-11.06, #586), tabla
// verificacion_identidad.
// Tarea #767: repositorio. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { prisma } from './prisma.js';

const verificationSelect = {
  id: true,
  status: true,
  documentKey: true,
  createdAt: true,
  reviewedAt: true,
  rejectionReason: true,
  user: { select: { id: true, username: true } },
} as const;

export type StoredVerification = NonNullable<
  Awaited<ReturnType<typeof findVerification>>
>;

// Las pendientes, la más antigua primero (el id desempata).
export function findPendingVerifications() {
  return prisma.identityVerification.findMany({
    where: { status: 'pending' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: verificationSelect,
  });
}

export function findVerification(id: string) {
  return prisma.identityVerification.findUnique({
    where: { id },
    select: verificationSelect,
  });
}

// Resolución única: solo pasa de `pendiente` a resuelta si nadie se le ha adelantado (como
// `resolveIfPending` de US-11.03); si dos admins la resuelven a la vez, gana uno y el otro recibe
// `false`. La clave del documento se borra de la BD en el mismo paso. Al aprobar, el usuario queda
// verificado en la misma transacción.
export function resolveVerification(
  id: string,
  userId: string,
  resolution:
    { status: 'approved' } | { status: 'rejected'; rejectionReason: string },
  reviewedById: string,
  reviewedAt: Date,
): Promise<boolean> {
  return prisma.$transaction(async (transaction) => {
    const { count } = await transaction.identityVerification.updateMany({
      where: { id, status: 'pending' },
      data: {
        ...resolution,
        documentKey: null,
        reviewedById,
        reviewedAt,
      },
    });
    if (count !== 1) return false;

    if (resolution.status === 'approved') {
      await transaction.user.update({
        where: { id: userId },
        data: { verified: true },
      });
    }
    return true;
  });
}
