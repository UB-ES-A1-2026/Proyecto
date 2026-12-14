// Intentos de abrir el armario con un código (US-05.07, #591 · tarea #668). Tarea #668: guardados en la BD. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { prisma } from './prisma.js';

// Apunta un intento y devuelve cuántos hay en la ventana: los de esa IP en ese punto y los del punto
// entero (el nuevo cuenta en los dos). Los que ya han salido de la ventana se borran de paso.
export async function addLockerAttempt(
  pickupPointId: string,
  ip: string,
  now: Date,
  windowStart: Date,
): Promise<{ id: string; fromIp: number; fromPoint: number }> {
  await prisma.lockerAttempt.deleteMany({
    where: { createdAt: { lte: windowStart } },
  });
  const attempt = await prisma.lockerAttempt.create({
    data: { pickupPointId, ip, createdAt: now },
    select: { id: true },
  });
  const inWindow = { pickupPointId, createdAt: { gt: windowStart } };
  const [fromIp, fromPoint] = await Promise.all([
    prisma.lockerAttempt.count({ where: { ...inWindow, ip } }),
    prisma.lockerAttempt.count({ where: inWindow }),
  ]);
  return { id: attempt.id, fromIp, fromPoint };
}

export async function removeLockerAttempt(id: string): Promise<void> {
  await prisma.lockerAttempt.deleteMany({ where: { id } });
}
