// Favoritos (US-02.06, #597).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import { prisma } from './prisma.js';

// Lo que hace falta para decidir si se puede guardar: de quién es, su estado y si su dueño está
// bloqueado.
export function findItemForFavorite(itemId: string) {
  return prisma.item.findUnique({
    where: { id: itemId },
    select: {
      ownerId: true,
      status: true,
      owner: { select: { status: true } },
    },
  });
}

export function itemExists(itemId: string): Promise<boolean> {
  return prisma.item
    .count({ where: { id: itemId } })
    .then((count) => count > 0);
}

// upsert: guardarlo otra vez no duplica la fila ni cambia la fecha en que se guardó.
export async function saveFavorite(
  userId: string,
  itemId: string,
): Promise<void> {
  await prisma.favorite.upsert({
    where: { userId_itemId: { userId, itemId } },
    create: { userId, itemId },
    update: {},
  });
}

// deleteMany: quitar uno que no estaba no es un error.
export async function removeFavorite(
  userId: string,
  itemId: string,
): Promise<void> {
  await prisma.favorite.deleteMany({ where: { userId, itemId } });
}

// Del último guardado al primero; a igual fecha, por id para que el orden sea estable.
export async function listFavoriteItemIds(userId: string): Promise<string[]> {
  const rows = await prisma.favorite.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { itemId: 'asc' }],
    select: { itemId: true },
  });

  return rows.map((row) => row.itemId);
}

// «Mis favoritos» (US-02.07, #600): los objetos guardados que se siguen viendo (publicados o
// pausados, de usuarios activos), del último guardado al primero.
export function listFavoriteItems(userId: string) {
  return prisma.favorite.findMany({
    where: {
      userId,
      item: { status: { not: 'withdrawn' }, owner: { status: 'active' } },
    },
    orderBy: [{ createdAt: 'desc' }, { itemId: 'asc' }],
    select: {
      createdAt: true,
      item: {
        select: {
          id: true,
          title: true,
          dailyPrice: true,
          neighborhood: true,
          status: true,
          category: { select: { id: true, name: true } },
        },
      },
    },
  });
}
