import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// GET /api/usuarios/me/favoritos (US-02.07, #600): contrato publicado en la sección «API» de #588.
// El bucket se sustituye por uno falso, como en itemPhotosView.test.ts.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026

vi.mock('../../src/repositories/photoStorage.js', () => ({
  isStorageConfigured: () => true,
  createViewUrl: async (key: string) => `https://s3.test/ver/${key}`,
}));

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function list(token: string) {
  return request(app)
    .get('/api/usuarios/me/favoritos')
    .set('Authorization', `Bearer ${token}`);
}

// Guarda el favorito directamente en la BD con una fecha fija, para que el orden no dependa de la
// velocidad de los tests.
function addFavorite(userId: string, itemId: string, createdAt: string) {
  return prisma.favorite.create({
    data: { userId, itemId, createdAt: new Date(createdAt) },
  });
}

// Ana publica y Bruno guarda.
async function setUp() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const token = await loginAs('bruno@rentit.test');
  return { ana, bruno, token };
}

beforeEach(async () => {
  await resetDb();
});

describe('GET /api/usuarios/me/favoritos', () => {
  it('lists the favorites from the last saved to the first, with the agreed fields', async () => {
    const { ana, bruno, token } = await setUp();
    const drill = await createTestItem(ana.id, {
      title: 'Taladro',
      dailyPrice: 5.5,
      neighborhood: 'Gràcia',
    });
    const ladder = await createTestItem(ana.id, { title: 'Escalera' });
    await prisma.itemPhoto.create({
      data: { itemId: drill.id, key: 'objetos/taladro.webp', order: 1 },
    });
    await addFavorite(bruno.id, drill.id, '2026-12-10T10:00:00Z');
    await addFavorite(bruno.id, ladder.id, '2026-12-11T10:00:00Z');

    const response = await list(token);

    expect(response.status).toBe(200);
    const category = await prisma.category.findUniqueOrThrow({
      where: { id: drill.categoryId },
    });
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      ladder.id,
      drill.id,
    ]);
    expect(response.body.items[1]).toEqual({
      id: drill.id,
      title: 'Taladro',
      dailyPrice: '5.50',
      neighborhood: 'Gràcia',
      category: { id: category.id, name: category.name },
      photo: 'https://s3.test/ver/objetos/taladro.webp',
      status: 'published',
      savedAt: '2026-12-10T10:00:00.000Z',
    });
    expect(response.body.items[0].photo).toBeNull();
  });

  it('keeps paused items with their status and hides withdrawn ones and those of blocked users', async () => {
    const { ana, bruno, token } = await setUp();
    const paused = await createTestItem(ana.id, { status: 'paused' });
    const withdrawn = await createTestItem(ana.id, { status: 'withdrawn' });
    const carla = await createTestUser({
      username: 'carla',
      email: 'carla@rentit.test',
      status: 'blocked',
    });
    const blockedOwners = await createTestItem(carla.id);
    await addFavorite(bruno.id, paused.id, '2026-12-10T10:00:00Z');
    await addFavorite(bruno.id, withdrawn.id, '2026-12-11T10:00:00Z');
    await addFavorite(bruno.id, blockedOwners.id, '2026-12-12T10:00:00Z');

    const response = await list(token);

    expect(response.body.items).toEqual([
      expect.objectContaining({ id: paused.id, status: 'paused' }),
    ]);
  });

  it('is empty without favorites and only shows your own', async () => {
    const { ana, bruno } = await setUp();
    const item = await createTestItem(ana.id);
    await addFavorite(bruno.id, item.id, '2026-12-10T10:00:00Z');
    await createTestUser({ username: 'carla', email: 'carla@rentit.test' });

    const response = await list(await loginAs('carla@rentit.test'));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [] });
  });

  it('answers 401 without a session', async () => {
    expect((await request(app).get('/api/usuarios/me/favoritos')).status).toBe(
      401,
    );
  });
});
