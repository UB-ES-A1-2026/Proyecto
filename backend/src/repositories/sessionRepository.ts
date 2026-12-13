import { prisma } from './prisma.js';

export function insertSession(data: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}) {
  return prisma.session.create({ data });
}

// Con el estado del usuario: una sesión de un usuario bloqueado no vale (US-11.01).
export function findSessionByTokenHash(tokenHash: string) {
  return prisma.session.findUnique({
    where: { tokenHash },
    include: { user: { select: { status: true } } },
  });
}

export function markSessionRevoked(sessionId: string, revokedAt: Date) {
  return prisma.session.update({
    where: { id: sessionId },
    data: { revokedAt },
  });
}

// Revoca todas las sesiones abiertas de un usuario (al bloquearlo, US-11.01).
export function markUserSessionsRevoked(userId: string, revokedAt: Date) {
  return prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt },
  });
}
