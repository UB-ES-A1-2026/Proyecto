// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { neighborhoodCentre } from '../../src/services/neighborhoods.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem, getTestCategory } from '../helpers/items.js';
import { createTestUser } from '../helpers/users.js';

beforeEach(async () => {
  await resetDb();
});

function map(query: Record<string, string> = {}) {
  return request(app).get('/api/objetos/mapa').query(query);
}

function pin(neighborhood: string, count: number) {
  const centre = neighborhoodCentre(neighborhood);
  if (!centre) throw new Error(`${neighborhood} no está en la lista`);
  return { neighborhood, lat: centre.lat, lng: centre.lng, count };
}

describe('GET /api/objetos/mapa (US-03.04, #667)', () => {
  it('groups the items by neighborhood at the centre of each one, most items first', async () => {
    const ana = await createTestUser();
    await createTestItem(ana.id, { neighborhood: 'Sants' });
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'El Raval' });

    const response = await map();

    expect(response.status).toBe(200);
    // Empate entre El Raval y Sants: por nombre.
    expect(response.body).toEqual({
      pins: [pin('Gràcia', 3), pin('El Raval', 1), pin('Sants', 1)],
      total: 5,
      unmapped: 0,
    });
  });

  it('counts the same items as the search list with each filter', async () => {
    const ana = await createTestUser();
    const sport = await getTestCategory('Deporte');
    await createTestItem(ana.id, {
      title: 'Taladro barato',
      neighborhood: 'Gràcia',
      dailyPrice: 5,
    });
    await createTestItem(ana.id, {
      title: 'Taladro caro',
      neighborhood: 'Sants',
      dailyPrice: 30,
    });
    await createTestItem(ana.id, {
      title: 'Bicicleta',
      neighborhood: 'Sants',
      categoryId: sport.id,
    });

    const cases: [Record<string, string>, ReturnType<typeof pin>[]][] = [
      [{ q: 'caro' }, [pin('Sants', 1)]],
      [{ categoryId: sport.id }, [pin('Sants', 1)]],
      [{ maxPrice: '10' }, [pin('Gràcia', 1), pin('Sants', 1)]],
      [{ neighborhood: 'Sants' }, [pin('Sants', 2)]],
      [{ neighborhood: 'Sants', maxPrice: '10' }, [pin('Sants', 1)]],
    ];
    for (const [query, pins] of cases) {
      const [mapResponse, listResponse] = await Promise.all([
        map(query),
        request(app).get('/api/objetos').query(query),
      ]);
      expect(mapResponse.body.pins, JSON.stringify(query)).toEqual(pins);
      expect(mapResponse.body.total).toBe(listResponse.body.total);
    }
  });

  it('with a distance, counts the same nearby neighborhoods as the search list', async () => {
    const ana = await createTestUser();
    // Desde Sants: Les Corts está a 2,2 km y Gràcia a 4,5 km.
    await createTestItem(ana.id, { neighborhood: 'Sants' });
    await createTestItem(ana.id, { neighborhood: 'Les Corts' });
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    const query = { neighborhood: 'Sants', maxDistanceKm: '3' };

    const [mapResponse, listResponse] = await Promise.all([
      map(query),
      request(app).get('/api/objetos').query(query),
    ]);

    expect(mapResponse.body.pins).toEqual([
      pin('Les Corts', 1),
      pin('Sants', 1),
    ]);
    expect(mapResponse.body.total).toBe(listResponse.body.total);
  });

  it('rejects a distance without a neighborhood, like the search list', async () => {
    const response = await map({ maxDistanceKm: '3' });

    expect(response.status).toBe(400);
    expect(response.body.field).toBe('neighborhood');
  });

  it('does not count paused or withdrawn items, nor those of a blocked user', async () => {
    const ana = await createTestUser();
    const bruno = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
      status: 'blocked',
    });
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'Gràcia', status: 'paused' });
    await createTestItem(ana.id, {
      neighborhood: 'Gràcia',
      status: 'withdrawn',
    });
    await createTestItem(bruno.id, { neighborhood: 'Gràcia' });

    const response = await map();

    expect(response.body).toEqual({
      pins: [pin('Gràcia', 1)],
      total: 1,
      unmapped: 0,
    });
  });

  it('puts the items with a neighborhood written by hand in unmapped', async () => {
    const ana = await createTestUser();
    await createTestItem(ana.id, { neighborhood: 'Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'Vila de Gràcia' });
    await createTestItem(ana.id, { neighborhood: 'Mi calle' });

    const response = await map();

    expect(response.body).toEqual({
      pins: [pin('Gràcia', 1)],
      total: 3,
      unmapped: 2,
    });
  });

  it('only counts the exact neighborhood, not the ones that contain its name', async () => {
    const ana = await createTestUser();
    await createTestItem(ana.id, { neighborhood: 'Poblenou' });
    await createTestItem(ana.id, {
      neighborhood: 'Diagonal Mar i el Front Marítim del Poblenou',
    });

    const response = await map({ neighborhood: 'Poblenou' });

    expect(response.body).toEqual({
      pins: [pin('Poblenou', 1)],
      total: 1,
      unmapped: 0,
    });
  });

  it('returns no pins when nothing matches', async () => {
    const ana = await createTestUser();
    await createTestItem(ana.id, { title: 'Taladro', neighborhood: 'Gràcia' });

    const response = await map({ q: 'piano' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ pins: [], total: 0, unmapped: 0 });
  });

  it.each([
    ['q', 'a'.repeat(101), 'búsqueda'],
    ['categoryId', 'no-es-un-uuid', 'categoría'],
    ['maxPrice', '0', 'precio máximo'],
    ['maxPrice', 'diez', 'precio máximo'],
    ['neighborhood', 'a'.repeat(101), 'barrio'],
  ])('rejects %s=%s with 400 and the field', async (field, value, label) => {
    const response = await map({ [field]: value });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: `El campo "${label}" no es correcto, revísalo.`,
      field,
    });
  });

  it('is not taken as the id of an item', async () => {
    const response = await map();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ pins: [], total: 0, unmapped: 0 });
  });
});
