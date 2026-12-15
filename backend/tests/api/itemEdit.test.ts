import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// GET /api/usuarios/me/objetos y PATCH /api/objetos/:id (US-02.02, #108): contrato publicado
// en la issue, el que usa la pantalla «Mis objetos» de #109.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 03/11/2026

const VALID_CHANGES = {
  title: 'Taladro nuevo',
  description: 'Con maletín y brocas nuevas.',
  dailyPrice: 7.5,
  deposit: 40,
};

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// Ana es la propietaria del objeto y Bruno, otro usuario.
async function setUp() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(ana.id);
  const token = await loginAs('ana@rentit.test');

  return { ana, bruno, item, token };
}

function patchItem(token: string, id: string, body: object) {
  return request(app)
    .patch(`/api/objetos/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

function getMyItems(token: string) {
  return request(app)
    .get('/api/usuarios/me/objetos')
    .set('Authorization', `Bearer ${token}`);
}

beforeEach(async () => {
  await resetDb();
});

describe('GET /api/usuarios/me/objetos', () => {
  it('returns 401 without a session', async () => {
    const response = await request(app).get('/api/usuarios/me/objetos');

    expect(response.status).toBe(401);
  });

  it('returns an empty list when the user has no items', async () => {
    await createTestUser();
    const token = await loginAs('ana@rentit.test');

    const response = await getMyItems(token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('returns exactly the agreed fields, with the amount as text', async () => {
    const { ana, token } = await setUp();
    await prisma.item.deleteMany();
    const item = await createTestItem(ana.id, { dailyPrice: 5.5 });

    const response = await getMyItems(token);

    expect(response.body).toEqual([
      {
        id: item.id,
        title: item.title,
        dailyPrice: '5.50',
        neighborhood: item.neighborhood,
        address: null,
        status: 'published',
        riderSlots: [
          '09:00-11:00',
          '11:00-13:00',
          '13:00-15:00',
          '15:00-17:00',
          '17:00-19:00',
          '19:00-21:00',
        ],
        photo: null,
        moderation: null,
      },
    ]);
  });

  it('returns the address of the owner items', async () => {
    const { ana, token } = await setUp();
    await prisma.item.deleteMany();
    await createTestItem(ana.id, { address: 'Carrer de Verdi, 45' });

    const response = await getMyItems(token);

    expect(response.body[0].address).toBe('Carrer de Verdi, 45');
  });

  // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/11/2026
  it('shows the moderation of an item withdrawn by an admin (US-11.03)', async () => {
    const { ana, token } = await setUp();
    await prisma.item.deleteMany();
    const item = await createTestItem(ana.id, { status: 'withdrawn' });
    const admin = await createTestAdmin();
    const moderation = await prisma.itemModeration.create({
      data: {
        itemId: item.id,
        adminId: admin.id,
        reason: 'misleading',
        details: 'La foto no es del objeto.',
      },
    });

    const response = await getMyItems(token);

    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({ status: 'withdrawn' });
    expect(response.body[0].moderation).toEqual({
      reason: 'misleading',
      details: 'La foto no es del objeto.',
      withdrawnAt: moderation.withdrawnAt.toISOString(),
    });
    expect(JSON.stringify(response.body)).not.toContain(admin.id);
  });

  it('has no moderation when the owner withdrew the item or it is not withdrawn', async () => {
    const { ana, token } = await setUp();
    await createTestItem(ana.id, { status: 'withdrawn' });

    const response = await getMyItems(token);

    for (const item of response.body as Array<{ moderation: unknown }>) {
      expect(item.moderation).toBeNull();
    }
  });

  it('keeps the moderation after the admin withdraws through the API', async () => {
    const { item, token } = await setUp();
    const admin = await createTestAdmin();
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email, password: TEST_PASSWORD });
    await request(app)
      .post(`/api/admin/objetos/${item.id}/retirar`)
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ reason: 'scam' });

    const response = await getMyItems(token);

    const mine = (
      response.body as Array<{ id: string; moderation: unknown }>
    ).find(({ id }) => id === item.id);
    expect(mine?.moderation).toMatchObject({ reason: 'scam', details: null });
  });

  it('includes the items in every status', async () => {
    const { ana, token } = await setUp();
    await createTestItem(ana.id, { status: 'paused' });
    await createTestItem(ana.id, { status: 'withdrawn' });

    const response = await getMyItems(token);

    const statuses = (response.body as Array<{ status: string }>)
      .map(({ status }) => status)
      .sort();
    expect(statuses).toEqual(['paused', 'published', 'withdrawn']);
  });

  it('does not return the items of other users', async () => {
    const { bruno, token } = await setUp();
    const other = await createTestItem(bruno.id, { title: 'Escalera' });

    const response = await getMyItems(token);

    const ids = (response.body as Array<{ id: string }>).map(({ id }) => id);
    expect(ids).not.toContain(other.id);
    expect(ids).toHaveLength(1);
  });

  it('sorts from newest to oldest', async () => {
    const { ana, item: older, token } = await setUp();
    const newer = await createTestItem(ana.id, { title: 'Escalera' });
    await prisma.item.update({
      where: { id: older.id },
      data: { createdAt: new Date('2026-01-01T10:00:00.000Z') },
    });
    await prisma.item.update({
      where: { id: newer.id },
      data: { createdAt: new Date('2026-01-02T10:00:00.000Z') },
    });

    const response = await getMyItems(token);

    const ids = (response.body as Array<{ id: string }>).map(({ id }) => id);
    expect(ids).toEqual([newer.id, older.id]);
  });
});

describe('PATCH /api/objetos/:id', () => {
  // US-05.01 (#281): modos de entrega y dirección.
  describe('delivery modes and address', () => {
    it('changes the modes and the address, and returns the address to the owner', async () => {
      const { item, token } = await setUp();

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        homeDelivery: true,
        riderDelivery: true,
        pickupPointDelivery: false,
        address: '  Carrer de Verdi, 45  ',
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        homeDelivery: true,
        riderDelivery: true,
        pickupPointDelivery: false,
        address: 'Carrer de Verdi, 45',
      });
      const saved = await prisma.item.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.homeDelivery).toBe(true);
      expect(saved.address).toBe('Carrer de Verdi, 45');
    });

    it('keeps the stored modes and address when they are not sent', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, {
        homeDelivery: true,
        address: 'Carrer de Verdi, 45',
      });

      const response = await patchItem(token, item.id, VALID_CHANGES);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        homeDelivery: true,
        address: 'Carrer de Verdi, 45',
      });
    });

    it('uses the stored address when only the modes change', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, {
        pickupPointDelivery: true,
        address: 'Carrer de Verdi, 45',
      });

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        riderDelivery: true,
      });

      expect(response.status).toBe(200);
      expect(response.body.riderDelivery).toBe(true);
    });

    it('returns 400 when the result has no delivery mode', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, { pickupPointDelivery: true });

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        pickupPointDelivery: false,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'Elige al menos un modo de entrega.',
        field: 'deliveryModes',
      });
      const saved = await prisma.item.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.pickupPointDelivery).toBe(true);
    });

    it('returns 400 for the address when home or rider is on and there is none', async () => {
      const { item, token } = await setUp();

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        homeDelivery: true,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'El campo "dirección" no es correcto, revísalo.',
        field: 'address',
      });
    });

    // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
    it.each(['', '   '])(
      'clears the address when it is %j and only the pickup point is offered',
      async (address) => {
        const { ana, token } = await setUp();
        const item = await createTestItem(ana.id, {
          pickupPointDelivery: true,
          address: 'Carrer de Verdi, 45',
        });

        const response = await patchItem(token, item.id, {
          ...VALID_CHANGES,
          address,
        });

        expect(response.status).toBe(200);
        expect(response.body.address).toBeNull();
        const saved = await prisma.item.findUniqueOrThrow({
          where: { id: item.id },
        });
        expect(saved.address).toBeNull();
      },
    );

    it.each([
      ['homeDelivery', ''],
      ['homeDelivery', '   '],
      ['riderDelivery', ''],
      ['riderDelivery', '   '],
    ])(
      'returns 400 for the address when %s is on and the address is %j',
      async (flag, address) => {
        const { item, token } = await setUp();

        const response = await patchItem(token, item.id, {
          ...VALID_CHANGES,
          pickupPointDelivery: true,
          [flag]: true,
          address,
        });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
          error: 'El campo "dirección" no es correcto, revísalo.',
          field: 'address',
        });
      },
    );

    // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
    it('lets the owner fix a legacy free-text neighborhood', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, {
        neighborhood: 'Vila de Gràcia',
      });

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        neighborhood: '  Sants  ',
      });

      expect(response.status).toBe(200);
      expect(response.body.neighborhood).toBe('Sants');
      const saved = await prisma.item.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.neighborhood).toBe('Sants');
    });

    it('keeps the stored neighborhood when it is not sent', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, {
        neighborhood: 'Vila de Gràcia',
      });

      const response = await patchItem(token, item.id, VALID_CHANGES);

      expect(response.status).toBe(200);
      expect(response.body.neighborhood).toBe('Vila de Gràcia');
    });

    it.each(['Madrid', 'Vila de Gràcia', '', '   ', 42])(
      'returns 400 for the neighborhood when it is %j',
      async (neighborhood) => {
        const { item, token } = await setUp();

        const response = await patchItem(token, item.id, {
          ...VALID_CHANGES,
          neighborhood,
        });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
          error: 'El campo "barrio" no es correcto, revísalo.',
          field: 'neighborhood',
        });
        const saved = await prisma.item.findUniqueOrThrow({
          where: { id: item.id },
        });
        expect(saved.neighborhood).toBe('Gràcia');
      },
    );

    it('returns 400 when a blank address leaves a stored home delivery without address', async () => {
      const { ana, token } = await setUp();
      const item = await createTestItem(ana.id, {
        homeDelivery: true,
        address: 'Carrer de Verdi, 45',
      });

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        address: '   ',
      });

      expect(response.status).toBe(400);
      expect(response.body.field).toBe('address');
    });

    it.each([
      ['address', 'x'.repeat(201), 'dirección'],
      ['homeDelivery', 'sí', 'entrega a domicilio'],
      ['riderDelivery', 1, 'entrega con rider'],
      ['pickupPointDelivery', 'no', 'punto de recogida'],
    ])('returns 400 for an invalid %s (%j)', async (field, value, label) => {
      const { item, token } = await setUp();

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        homeDelivery: true,
        address: 'Carrer de Verdi, 45',
        [field]: value,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: `El campo "${label}" no es correcto, revísalo.`,
        field,
      });
    });
  });

  it('saves the changes and returns the item like the detail endpoint', async () => {
    const { ana, item, token } = await setUp();

    const response = await patchItem(token, item.id, VALID_CHANGES);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: item.id,
      title: 'Taladro nuevo',
      description: 'Con maletín y brocas nuevas.',
      dailyPrice: '7.50',
      deposit: '40.00',
      neighborhood: item.neighborhood,
      status: 'published',
      owner: { id: ana.id, username: 'ana', photo: null },
      photos: [],
    });
    expect(response.body.category).toEqual({
      id: item.categoryId,
      name: expect.any(String),
    });
    expect(JSON.stringify(response.body)).not.toContain('@rentit.test');

    const saved = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
    });
    expect(saved.title).toBe('Taladro nuevo');
    expect(saved.dailyPrice.toFixed(2)).toBe('7.50');
    expect(saved.deposit.toFixed(2)).toBe('40.00');
  });

  it('trims the texts and accepts a deposit of 0', async () => {
    const { item, token } = await setUp();

    const response = await patchItem(token, item.id, {
      ...VALID_CHANGES,
      title: '  Taladro  ',
      deposit: 0,
    });

    expect(response.status).toBe(200);
    expect(response.body.title).toBe('Taladro');
    expect(response.body.deposit).toBe('0.00');
  });

  it('does not change fields that cannot be edited', async () => {
    const { ana, bruno, item, token } = await setUp();

    const response = await patchItem(token, item.id, {
      ...VALID_CHANGES,
      status: 'withdrawn',
      ownerId: bruno.id,
    });

    expect(response.status).toBe(200);
    const saved = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
    });
    expect(saved.status).toBe('published');
    expect(saved.ownerId).toBe(ana.id);
  });

  it('returns 401 without a session', async () => {
    const { item } = await setUp();

    const response = await request(app)
      .patch(`/api/objetos/${item.id}`)
      .send(VALID_CHANGES);

    expect(response.status).toBe(401);
  });

  it('can edit a paused item', async () => {
    const { ana, token } = await setUp();
    const item = await createTestItem(ana.id, { status: 'paused' });

    const response = await patchItem(token, item.id, VALID_CHANGES);

    expect(response.status).toBe(200);
    expect(response.body.title).toBe('Taladro nuevo');
    expect(response.body.status).toBe('paused');
  });

  it('returns 409 for a withdrawn item and changes nothing', async () => {
    const { ana, token } = await setUp();
    const item = await createTestItem(ana.id, { status: 'withdrawn' });

    const response = await patchItem(token, item.id, VALID_CHANGES);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'No se puede editar un objeto retirado.',
    });
    const saved = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
    });
    expect(saved.title).toBe(item.title);
  });

  it('returns 403 for a withdrawn item of another user', async () => {
    const { ana } = await setUp();
    const item = await createTestItem(ana.id, { status: 'withdrawn' });
    const brunoToken = await loginAs('bruno@rentit.test');

    const response = await patchItem(brunoToken, item.id, VALID_CHANGES);

    expect(response.status).toBe(403);
  });

  it('returns 403 when the user is not the owner and changes nothing', async () => {
    const { item } = await setUp();
    const brunoToken = await loginAs('bruno@rentit.test');

    const response = await patchItem(brunoToken, item.id, VALID_CHANGES);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: 'Solo el propietario puede editar este objeto.',
    });
    const saved = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
    });
    expect(saved.title).toBe(item.title);
  });

  it.each([
    ['that does not exist', '00000000-0000-4000-8000-000000000000'],
    ['with an id that is not a UUID', 'no-es-un-uuid'],
  ])('returns 404 for an item %s', async (_case, id) => {
    const { token } = await setUp();

    const response = await patchItem(token, id, VALID_CHANGES);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'No hemos encontrado este objeto.',
    });
  });

  it.each([
    ['title', 'nombre', { title: '   ' }],
    ['title', 'nombre', { title: 'x'.repeat(101) }],
    ['title', 'nombre', { title: undefined }],
    ['description', 'descripción', { description: '' }],
    ['description', 'descripción', { description: 'x'.repeat(2001) }],
    ['dailyPrice', 'precio', { dailyPrice: 0 }],
    ['dailyPrice', 'precio', { dailyPrice: -1 }],
    ['dailyPrice', 'precio', { dailyPrice: 1.234 }],
    ['dailyPrice', 'precio', { dailyPrice: 100_000_000 }],
    ['dailyPrice', 'precio', { dailyPrice: 'mucho' }],
    ['deposit', 'fianza', { deposit: -1 }],
    ['deposit', 'fianza', { deposit: undefined }],
    // Bug #742: Stripe no cobra menos de 0,50 € ni más de 999.999,99 € de una vez.
    ['dailyPrice', 'precio', { dailyPrice: 0.3 }],
    ['dailyPrice', 'precio', { dailyPrice: 1_000_000 }],
    ['deposit', 'fianza', { deposit: 0.49 }],
    ['deposit', 'fianza', { deposit: 1_000_000 }],
  ])(
    'returns 400 for an invalid %s (%s, %j) and changes nothing',
    async (field, label, overrides) => {
      const { item, token } = await setUp();

      const response = await patchItem(token, item.id, {
        ...VALID_CHANGES,
        ...overrides,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: `El campo "${label}" no es correcto, revísalo.`,
        field,
      });
      const saved = await prisma.item.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(saved.title).toBe(item.title);
    },
  );
});
