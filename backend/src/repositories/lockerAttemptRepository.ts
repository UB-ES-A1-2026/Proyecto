// Intentos de abrir el armario con un código (US-05.07, #591 · tarea #668). Tarea #668: guardados en la BD. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { prisma } from './prisma.js';

// Apunta un intento de `ip` en el punto si esa IP no ha llegado al máximo en la ventana; si ha llegado,
// no apunta nada y devuelve null. Los que ya han salido de la ventana se borran de paso. Un cerrojo
// de la BD por IP y punto hace que peticiones a la vez cuenten una detrás de otra: nunca pasan más
// de `max`. No cuenta nada de otras IP: bloquear a una no bloquea a las demás.
export function addLockerAttempt(
  pickupPointId: string,
  ip: string,
  now: Date,
  windowStart: Date,
  max: number,
): Promise<string | null> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${pickupPointId}|${ip}`}))`;
    await transaction.lockerAttempt.deleteMany({
      where: { pickupPointId, ip, createdAt: { lte: windowStart } },
    });
    const failures = await transaction.lockerAttempt.count({
      where: { pickupPointId, ip, createdAt: { gt: windowStart } },
    });
    if (failures >= max) return null;
    const attempt = await transaction.lockerAttempt.create({
      data: { pickupPointId, ip, createdAt: now },
      select: { id: true },
    });
    return attempt.id;
  });
}

export async function removeLockerAttempt(id: string): Promise<void> {
  await prisma.lockerAttempt.deleteMany({ where: { id } });
}

// Barrido general de los intentos viejos de cualquier IP (se hace de vez en cuando al apuntar).
export async function purgeLockerAttempts(windowStart: Date): Promise<void> {
  await prisma.lockerAttempt.deleteMany({
    where: { createdAt: { lte: windowStart } },
  });
}
