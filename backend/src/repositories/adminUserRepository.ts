// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
// Usuarios en el panel del admin: lista, búsqueda y bloqueo (US-11.01, #486).
import { prisma } from './prisma.js';

// Busca por nombre de usuario o correo, sin distinguir mayúsculas. Sin búsqueda, todos.
// Los más recientes primero.
export function findUsersForAdmin(search: string | null) {
  return prisma.user.findMany({
    where: search
      ? {
          OR: [
            { username: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {},
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

// Todo o nada, en una transacción: pasa al usuario a «bloqueado» solo si estaba activo y no es
// admin (la condición y el cambio son una sola sentencia, así que dos bloqueos a la vez no se
// pisan) y guarda el motivo. Devuelve false, sin cambiar nada, si no se ha podido bloquear.
export function blockUserByAdmin(
  userId: string,
  data: { adminId: string; reason: string },
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: userId, status: 'active', role: 'user' },
      data: { status: 'blocked' },
    });
    if (count === 0) return false;

    await tx.userBlock.create({ data: { userId, ...data } });
    return true;
  });
}
