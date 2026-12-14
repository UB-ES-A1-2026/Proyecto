import { prisma } from './prisma.js';

// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026
// Las búsquedas incluyen el estado de la solicitud de rider para el login y el perfil (US-10.03).
const withRiderApplication = {
  riderApplication: { select: { status: true, rejectionReason: true } },
} as const;

export function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    include: withRiderApplication,
  });
}

// Bug #741: el nombre de usuario no distingue mayúsculas («Ana» ocupa también «ana»), igual que el
// índice único sobre lower(nombre_usuario). Se compara con lower(a) = lower(b), no con
// `mode: 'insensitive'`: Prisma lo traduce a ILIKE sin escapar, y «_» o «%» harían de comodín
// («rider_abc» encontraría a «riderXabc»). Así además se usa el índice.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function findUserByUsername(username: string) {
  const [match] = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM usuario WHERE lower(nombre_usuario) = lower(${username}) LIMIT 1
  `;
  return match ? prisma.user.findUnique({ where: { id: match.id } }) : null;
}

export function createUser(data: {
  username: string;
  email: string;
  passwordHash: string;
}) {
  return prisma.user.create({ data });
}

export function findUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    include: withRiderApplication,
  });
}
