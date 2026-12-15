// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestUser } from '../helpers/users.js';

beforeEach(async () => {
  await resetDb();
});

// createTestItem siempre pone la misma descripción: se cambia después.
async function publish(ownerId: string, title: string, description: string) {
  const { id } = await createTestItem(ownerId, { title });
  await prisma.item.update({ where: { id }, data: { description } });
}

async function titles(query: Record<string, string>) {
  const response = await request(app).get('/api/objetos').query(query);
  expect(response.status).toBe(200);
  return response.body.items
    .map((item: { title: string }) => item.title)
    .sort();
}

describe('search without accents (#714)', () => {
  beforeEach(async () => {
    const ana = await createTestUser();
    await publish(ana.id, 'Cámara réflex', 'Con su funda.');
    await publish(ana.id, 'Sillas', 'Plegables, de CAMPAÑA.');
    await publish(ana.id, 'Taladro', 'Al 100% de batería.');
  });

  it.each(['camara', 'CÁMARA', 'cámara réflex', 'reflex'])(
    'finds the title written with accents by «%s»',
    async (q) => {
      expect(await titles({ q })).toEqual(['Cámara réflex']);
    },
  );

  it('also ignores accents in the description, but keeps the ñ', async () => {
    expect(await titles({ q: 'campaña' })).toEqual(['Sillas']);
    expect(await titles({ q: 'campana' })).toEqual([]);
    expect(await titles({ q: 'bateria' })).toEqual(['Taladro']);
  });

  it('treats % and _ as normal characters', async () => {
    expect(await titles({ q: '100%' })).toEqual(['Taladro']);
    expect(await titles({ q: '_' })).toEqual([]);
  });

  it('counts the same items in the map', async () => {
    const response = await request(app)
      .get('/api/objetos/mapa')
      .query({ q: 'camara' });
    expect(response.body.total).toBe(1);
  });
});
