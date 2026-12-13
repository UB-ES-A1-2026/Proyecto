import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// PUT y DELETE /api/objetos/:id/favorito y GET /api/usuarios/me/favoritos/ids (US-02.06, #597):
// contrato publicado en la sección «API» de #55.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// Ana publica los objetos y Bruno los guarda.
async function setUp() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(ana.id, { title: 'Taladro' });
  const token = await loginAs('bruno@rentit.test');

  return { ana, bruno, item, token };
}

function save(token: string, id: string) {
  return request(app)
    .put(`/api/objetos/${id}/favorito`)
    .set('Authorization', `Bearer ${token}`);
}

function remove(token: string, id: string) {
  return request(app)
    .delete(`/api/objetos/${id}/favorito`)
    .set('Authorization', `Bearer ${token}`);
}

function listIds(token: string) {
  return request(app)
    .get('/api/usuarios/me/favoritos/ids')
    .set('Authorization', `Bearer ${token}`);
}

function countFavorites() {
  return prisma.favorite.count();
}

beforeEach(async () => {
  await resetDb();
});

describe('PUT /api/objetos/:id/favorito', () => {
  it('saves the item and answers 204 without body', async () => {
    const { bruno, item, token } = await setUp();

    const response = await save(token, item.id);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    const rows = await prisma.favorite.findMany();
    expect(rows).toEqual([
      expect.objectContaining({ userId: bruno.id, itemId: item.id }),
    ]);
  });

  it('is idempotent: saving twice keeps one row and the first date', async () => {
    const { item, token } = await setUp();
    await save(token, item.id);
    const first = await prisma.favorite.findFirstOrThrow();

    const response = await save(token, item.id);

    expect(response.status).toBe(204);
    const rows = await prisma.favorite.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].createdAt).toEqual(first.createdAt);
  });

  it('lets a paused item be saved, because its page is still visible', async () => {
    const { ana, token } = await setUp();
    const paused = await createTestItem(ana.id, { status: 'paused' });

    expect((await save(token, paused.id)).status).toBe(204);
  });

  it('answers 401 without a session', async () => {
    const { item } = await setUp();

    const response = await request(app).put(`/api/objetos/${item.id}/favorito`);

    expect(response.status).toBe(401);
    expect(await countFavorites()).toBe(0);
  });

  it('answers 403 to a rider account', async () => {
    const { item } = await setUp();
    await createTestRider('approved');
    const riderToken = await loginAs('rider@rentit.test');

    const response = await save(riderToken, item.id);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe(
      'Las cuentas de rider no pueden guardar favoritos.',
    );
    expect(await countFavorites()).toBe(0);
  });

  it('answers 403 when the item is your own', async () => {
    const { item } = await setUp();
    const anaToken = await loginAs('ana@rentit.test');

    const response = await save(anaToken, item.id);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe(
      'No puedes guardar tus propios objetos en favoritos.',
    );
    expect(await countFavorites()).toBe(0);
  });

  it('answers 404 for a withdrawn item', async () => {
    const { ana, token } = await setUp();
    const withdrawn = await createTestItem(ana.id, { status: 'withdrawn' });

    const response = await save(token, withdrawn.id);

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('No hemos encontrado este objeto.');
  });

  it('answers 404 for an item of a blocked user', async () => {
    const { token } = await setUp();
    const carla = await createTestUser({
      username: 'carla',
      email: 'carla@rentit.test',
      status: 'blocked',
    });
    const item = await createTestItem(carla.id);

    expect((await save(token, item.id)).status).toBe(404);
    expect(await countFavorites()).toBe(0);
  });

  it('answers 404 for an id that does not exist or is not a uuid', async () => {
    const { token } = await setUp();

    expect((await save(token, MISSING_ID)).status).toBe(404);
    expect((await save(token, 'no-es-un-id')).status).toBe(404);
  });
});

describe('DELETE /api/objetos/:id/favorito', () => {
  it('removes the saved item and answers 204', async () => {
    const { item, token } = await setUp();
    await save(token, item.id);

    const response = await remove(token, item.id);

    expect(response.status).toBe(204);
    expect(await countFavorites()).toBe(0);
  });

  it('answers 204 when the item was not saved', async () => {
    const { item, token } = await setUp();

    expect((await remove(token, item.id)).status).toBe(204);
  });

  it('removes an item that has been withdrawn since it was saved', async () => {
    const { item, token } = await setUp();
    await save(token, item.id);
    await prisma.item.update({
      where: { id: item.id },
      data: { status: 'withdrawn' },
    });

    expect((await remove(token, item.id)).status).toBe(204);
    expect(await countFavorites()).toBe(0);
  });

  it('only removes the favorite of whoever asks', async () => {
    const { item, token } = await setUp();
    await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
    const carlaToken = await loginAs('carla@rentit.test');
    await save(token, item.id);
    await save(carlaToken, item.id);

    await remove(carlaToken, item.id);

    expect(await listIds(token).then((r) => r.body.itemIds)).toEqual([item.id]);
    expect(await listIds(carlaToken).then((r) => r.body.itemIds)).toEqual([]);
  });

  it('answers 401 without a session and 404 for an unknown id', async () => {
    const { item, token } = await setUp();

    expect(
      (await request(app).delete(`/api/objetos/${item.id}/favorito`)).status,
    ).toBe(401);
    expect((await remove(token, MISSING_ID)).status).toBe(404);
  });
});

describe('GET /api/usuarios/me/favoritos/ids', () => {
  it('lists the saved ids from the last saved to the first', async () => {
    const { ana, item, token } = await setUp();
    const second = await createTestItem(ana.id, { title: 'Escalera' });
    await save(token, item.id);
    await save(token, second.id);
    // Fechas distintas aunque las dos peticiones caigan en el mismo milisegundo.
    await prisma.favorite.updateMany({
      where: { itemId: item.id },
      data: { createdAt: new Date('2026-12-01T10:00:00Z') },
    });

    const response = await listIds(token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ itemIds: [second.id, item.id] });
  });

  it('is empty without favorites and private to each user', async () => {
    const { item, token } = await setUp();
    await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
    const carlaToken = await loginAs('carla@rentit.test');
    await save(token, item.id);

    expect((await listIds(carlaToken)).body).toEqual({ itemIds: [] });
  });

  it('answers 401 without a session', async () => {
    expect(
      (await request(app).get('/api/usuarios/me/favoritos/ids')).status,
    ).toBe(401);
  });
});
