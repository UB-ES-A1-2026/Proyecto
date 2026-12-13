import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export interface ItemSearchCriteria {
  text?: string;
  // Filtros de US-03.02 (#117). Todos opcionales y combinados con AND.
  categoryId?: string;
  // Importe en texto con punto decimal («10.50»): Prisma lo compara como Decimal, sin floats.
  maxPrice?: string;
  // Igualdad exacta con un barrio de la lista (US-03.08, #631).
  neighborhood?: string;
  // Con «Distancia» (US-03.08, #631): los barrios que están a esa distancia o menos.
  neighborhoods?: string[];
}

// Solo objetos publicados: los pausados y retirados no salen en la búsqueda (#112), y tampoco
// los de un usuario bloqueado (US-11.01).
function buildWhere(criteria: ItemSearchCriteria): Prisma.ItemWhereInput {
  const where: Prisma.ItemWhereInput = {
    status: 'published',
    owner: { status: 'active' },
  };

  if (criteria.categoryId) {
    where.categoryId = criteria.categoryId;
  }

  if (criteria.maxPrice) {
    where.dailyPrice = { lte: criteria.maxPrice };
  }

  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // El barrio se elige de la lista (US-03.08, #631): con «contiene», «Poblenou» traía también los
  // de «Diagonal Mar i el Front Marítim del Poblenou».
  if (criteria.neighborhoods) {
    where.neighborhood = { in: criteria.neighborhoods };
  } else if (criteria.neighborhood) {
    where.neighborhood = criteria.neighborhood;
  }

  if (criteria.text) {
    where.OR = [
      { title: { contains: criteria.text, mode: 'insensitive' } },
      { description: { contains: criteria.text, mode: 'insensitive' } },
    ];
  }

  return where;
}

const summarySelect = {
  id: true,
  title: true,
  dailyPrice: true,
  neighborhood: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.ItemSelect;

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Con «Distancia» (US-03.08, #631) el orden depende del barrio, que no está en la BD como número:
// se traen todos los que cumplen los filtros, solo con lo que hace falta para ordenarlos, y el
// service los ordena y pagina. Son pocos (los de unos cuantos barrios).
export function findSearchCandidates(criteria: ItemSearchCriteria) {
  return prisma.item.findMany({
    where: buildWhere(criteria),
    select: { id: true, neighborhood: true, createdAt: true },
  });
}

// Los resúmenes de una página ya elegida, en cualquier orden: el service los reordena.
export function findItemSummaries(ids: string[]) {
  return prisma.item.findMany({
    where: { id: { in: ids } },
    select: summarySelect,
  });
}

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Mapa de «Buscar» (US-03.04, #667): cuántos objetos hay de cada barrio con los mismos filtros que
// la lista, así que la suma es el `total` de searchItems.
export async function countItemsByNeighborhood(
  criteria: ItemSearchCriteria,
): Promise<{ neighborhood: string; count: number }[]> {
  const groups = await prisma.item.groupBy({
    by: ['neighborhood'],
    where: buildWhere(criteria),
    _count: { _all: true },
  });
  return groups.map(({ neighborhood, _count }) => ({
    neighborhood,
    count: _count._all,
  }));
}

export async function searchItems(
  criteria: ItemSearchCriteria,
  { skip, take }: { skip: number; take: number },
) {
  const where = buildWhere(criteria);

  const [items, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip,
      take,
      select: summarySelect,
    }),
    prisma.item.count({ where }),
  ]);

  return { items, total };
}
