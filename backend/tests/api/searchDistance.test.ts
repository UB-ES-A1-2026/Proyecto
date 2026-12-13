// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { SEARCH_PAGE_SIZE } from '../../src/services/itemSearchService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestUser } from '../helpers/users.js';

// Filtrar por distancia a un barrio (US-03.08, #589, tarea #631): contrato del comentario de Kai
// en #589. Distancias desde Sants con la fórmula de la tarifa del rider, redondeadas a 1 decimal:
// La Bordeta 0,9 · Hostafrancs 1,1 · Les Corts 2,2 · Gràcia 4,5 · Diagonal Mar más de 5.

beforeEach(async () => {
  await resetDb();
});

function search(query: Record<string, string>) {
  return request(app).get('/api/objetos').query(query);
}

type Row = { title: string; distanceKm: number | null };

function rows(response: request.Response): Row[] {
  return response.body.items.map(({ title, distanceKm }: Row) => ({
    title,
    distanceKm,
  }));
}

async function createAround(ownerId: string) {
  const at = (title: string, neighborhood: string) =>
    createTestItem(ownerId, { title, neighborhood });
  await at('Diagonal Mar', 'Diagonal Mar i el Front Marítim del Poblenou');
  await at('Gràcia', 'Gràcia');
  await at('Les Corts', 'Les Corts');
  await at('Hostafrancs', 'Hostafrancs');
  await at('La Bordeta', 'La Bordeta');
  await at('Sants', 'Sants');
  await at('Escrito a mano', 'Sants de dalt');
}

describe('GET /api/objetos con maxDistanceKm', () => {
  it('up to 1 km: the same neighborhood (0) and the ones at 1 km or less', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({
      neighborhood: 'Sants',
      maxDistanceKm: '1',
    });

    expect(response.status).toBe(200);
    expect(rows(response)).toEqual([
      { title: 'Sants', distanceKm: 0 },
      { title: 'La Bordeta', distanceKm: 0.9 },
    ]);
    expect(response.body.total).toBe(2);
  });

  it('up to 3 km, from the closest to the farthest', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({
      neighborhood: 'Sants',
      maxDistanceKm: '3',
    });

    expect(rows(response)).toEqual([
      { title: 'Sants', distanceKm: 0 },
      { title: 'La Bordeta', distanceKm: 0.9 },
      { title: 'Hostafrancs', distanceKm: 1.1 },
      { title: 'Les Corts', distanceKm: 2.2 },
    ]);
  });

  it('up to 5 km leaves out the farther ones and the handwritten neighborhoods', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({
      neighborhood: 'Sants',
      maxDistanceKm: '5',
    });

    expect(rows(response).map(({ title }) => title)).toEqual([
      'Sants',
      'La Bordeta',
      'Hostafrancs',
      'Les Corts',
      'Gràcia',
    ]);
    expect(rows(response)[4]).toEqual({ title: 'Gràcia', distanceKm: 4.5 });
  });

  it('includes the limit itself after rounding to 1 decimal', async () => {
    const ana = await createTestUser();
    // De El Gòtic a El Raval salen 1,004 km, que con 1 decimal es 1,0: entra con «Hasta 1 km».
    await createTestItem(ana.id, {
      title: 'El Raval',
      neighborhood: 'El Raval',
    });

    const response = await search({
      neighborhood: 'El Gòtic',
      maxDistanceKm: '1',
    });

    expect(rows(response)).toEqual([{ title: 'El Raval', distanceKm: 1 }]);
  });

  it('with the same distance, keeps the usual order: newest first', async () => {
    const ana = await createTestUser();
    const older = await createTestItem(ana.id, {
      title: 'Antiguo',
      neighborhood: 'Sants',
    });
    await prisma.item.update({
      where: { id: older.id },
      data: { createdAt: new Date('2026-01-01T00:00:00Z') },
    });
    await createTestItem(ana.id, { title: 'Nuevo', neighborhood: 'Sants' });

    const response = await search({
      neighborhood: 'Sants',
      maxDistanceKm: '1',
    });

    expect(rows(response).map(({ title }) => title)).toEqual([
      'Nuevo',
      'Antiguo',
    ]);
  });

  it('paginates the sorted list and keeps the total', async () => {
    const ana = await createTestUser();
    for (let index = 0; index < SEARCH_PAGE_SIZE; index += 1) {
      await createTestItem(ana.id, {
        title: `Bordeta ${index}`,
        neighborhood: 'La Bordeta',
      });
    }
    await createTestItem(ana.id, { title: 'Sants', neighborhood: 'Sants' });

    const first = await search({ neighborhood: 'Sants', maxDistanceKm: '1' });
    const second = await search({
      neighborhood: 'Sants',
      maxDistanceKm: '1',
      page: '2',
    });

    expect(first.body.total).toBe(SEARCH_PAGE_SIZE + 1);
    expect(first.body.items).toHaveLength(SEARCH_PAGE_SIZE);
    expect(first.body.items[0].title).toBe('Sants');
    expect(second.body.items).toHaveLength(1);
    expect(second.body.items[0].distanceKm).toBe(0.9);
  });

  it('combines the distance with the other filters and still hides paused items and blocked owners', async () => {
    const ana = await createTestUser();
    const bruno = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    // La descripción del helper habla de un taladro: se busca por un título que no la comparte.
    await createTestItem(ana.id, {
      title: 'Escalera',
      neighborhood: 'La Bordeta',
    });
    await createTestItem(ana.id, {
      title: 'Taladro',
      neighborhood: 'La Bordeta',
    });
    await createTestItem(ana.id, {
      title: 'Escalera pausada',
      neighborhood: 'Sants',
      status: 'paused',
    });
    await createTestItem(bruno.id, {
      title: 'Escalera de bruno',
      neighborhood: 'Sants',
    });
    await prisma.user.update({
      where: { id: bruno.id },
      data: { status: 'blocked' },
    });

    const response = await search({
      q: 'escalera',
      neighborhood: 'Sants',
      maxDistanceKm: '1',
    });

    expect(rows(response)).toEqual([{ title: 'Escalera', distanceKm: 0.9 }]);
  });

  it('without maxDistanceKm, only the exact neighborhood and distanceKm null', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({ neighborhood: 'Sants' });

    expect(rows(response)).toEqual([{ title: 'Sants', distanceKm: null }]);
  });

  // Lo que manda un formulario con «Solo este barrio»: la distancia vacía cuenta como si no viniera.
  it('an empty maxDistanceKm counts as no distance', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({ neighborhood: 'Sants', maxDistanceKm: '' });

    expect(response.status).toBe(200);
    expect(rows(response)).toEqual([{ title: 'Sants', distanceKm: null }]);
  });

  it('without maxDistanceKm, a neighborhood that is not in the list returns no items', async () => {
    const ana = await createTestUser();
    await createAround(ana.id);

    const response = await search({ neighborhood: 'Sant' });

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.total).toBe(0);
  });
});

describe('GET /api/objetos con maxDistanceKm: errores', () => {
  it('returns 400 when there is a distance but no neighborhood', async () => {
    for (const query of [
      { maxDistanceKm: '3' },
      { maxDistanceKm: '3', neighborhood: '  ' },
    ]) {
      const response = await search(query);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'Elige un barrio para filtrar por distancia.',
        field: 'neighborhood',
      });
    }
  });

  it.each(['2', '10', '0', '-1', '1.5', 'tres'])(
    'returns 400 for maxDistanceKm=%s',
    async (maxDistanceKm) => {
      const response = await search({ neighborhood: 'Sants', maxDistanceKm });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'El campo "distancia" no es correcto, revísalo.',
        field: 'maxDistanceKm',
      });
    },
  );

  it('returns 400 with a distance and a neighborhood that is not in the list', async () => {
    const response = await search({ neighborhood: 'Sant', maxDistanceKm: '1' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'El campo "barrio" no es correcto, revísalo.',
      field: 'neighborhood',
    });
  });
});
