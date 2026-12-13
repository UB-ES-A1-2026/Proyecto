// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem, getTestCategory } from '../helpers/items.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Franjas de «Entrega por rider» del objeto (US-02.05, #54, tarea #620): contrato publicado en #54.

const ALL_SLOTS = [
  '09:00-11:00',
  '11:00-13:00',
  '13:00-15:00',
  '15:00-17:00',
  '17:00-19:00',
  '19:00-21:00',
];

const NO_SLOT_ERROR = {
  error: 'Elige al menos una franja de entrega.',
  field: 'riderSlots',
};

const INVALID_SLOTS_ERROR = {
  error: 'El campo "franjas de entrega" no es correcto, revísalo.',
  field: 'riderSlots',
};

const CHANGES = {
  title: 'Taladro percutor',
  description: 'Taladro con maletín y brocas para madera y pared.',
  dailyPrice: 5,
  deposit: 30,
};

beforeEach(async () => {
  await resetDb();
});

async function loginAsAna(): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'ana@rentit.test', password: TEST_PASSWORD });
  return response.body.token as string;
}

async function riderBody(extra: object = {}) {
  const category = await getTestCategory('Deporte');
  return {
    title: 'Tienda de campaña para 4',
    description: 'Tienda iglú, fácil de montar.',
    categoryId: category.id,
    dailyPrice: 7.5,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 12',
    riderDelivery: true,
    ...extra,
  };
}

function publish(token: string, body: object) {
  return request(app)
    .post('/api/objetos')
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

function patchItem(token: string, id: string, body: object) {
  return request(app)
    .patch(`/api/objetos/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

async function storedSlots(id: string): Promise<string[]> {
  const item = await prisma.item.findUniqueOrThrow({ where: { id } });
  return item.riderSlots;
}

describe('POST /api/objetos con riderSlots', () => {
  it('saves the chosen slots, sorted and without repeats, and returns them', async () => {
    await createTestUser();
    const token = await loginAsAna();

    const response = await publish(
      token,
      await riderBody({
        riderSlots: [
          '19:00-21:00',
          '09:00-11:00',
          '17:00-19:00',
          '19:00-21:00',
        ],
      }),
    );

    expect(response.status).toBe(201);
    const expected = ['09:00-11:00', '17:00-19:00', '19:00-21:00'];
    expect(response.body.riderSlots).toEqual(expected);
    expect(await storedSlots(response.body.id)).toEqual(expected);
  });

  it('saves all six slots when they are not sent', async () => {
    await createTestUser();
    const token = await loginAsAna();

    const response = await publish(token, await riderBody());

    expect(response.status).toBe(201);
    expect(response.body.riderSlots).toEqual(ALL_SLOTS);
    expect(await storedSlots(response.body.id)).toEqual(ALL_SLOTS);
  });

  it('returns 400 with rider and no slot, and does not publish', async () => {
    await createTestUser();
    const token = await loginAsAna();

    const response = await publish(token, await riderBody({ riderSlots: [] }));

    expect(response.status).toBe(400);
    expect(response.body).toEqual(NO_SLOT_ERROR);
    expect(await prisma.item.count()).toBe(0);
  });

  it('accepts no slot when the item has no rider delivery', async () => {
    await createTestUser();
    const token = await loginAsAna();

    const response = await publish(
      token,
      await riderBody({
        riderDelivery: false,
        pickupPointDelivery: true,
        riderSlots: [],
      }),
    );

    expect(response.status).toBe(201);
    expect(response.body.riderSlots).toEqual([]);
  });

  it.each([
    ['a slot that does not exist', ['08:00-10:00']],
    ['a mix of valid and invalid slots', ['09:00-11:00', 'por la tarde']],
    ['something that is not a list', '09:00-11:00'],
    ['a list with a number', [9]],
    ['null', null],
  ])('returns 400 for %s', async (_case, riderSlots) => {
    await createTestUser();
    const token = await loginAsAna();

    const response = await publish(token, await riderBody({ riderSlots }));

    expect(response.status).toBe(400);
    expect(response.body).toEqual(INVALID_SLOTS_ERROR);
    expect(await prisma.item.count()).toBe(0);
  });
});

describe('PATCH /api/objetos/:id con riderSlots', () => {
  async function riderItem(riderSlots?: string[]) {
    const ana = await createTestUser();
    const item = await createTestItem(ana.id, {
      riderDelivery: true,
      ...(riderSlots ? { riderSlots } : {}),
    });
    return { item, token: await loginAsAna() };
  }

  it('changes the slots and returns them sorted', async () => {
    const { item, token } = await riderItem();

    const response = await patchItem(token, item.id, {
      ...CHANGES,
      riderSlots: ['17:00-19:00', '13:00-15:00'],
    });

    expect(response.status).toBe(200);
    expect(response.body.riderSlots).toEqual(['13:00-15:00', '17:00-19:00']);
    expect(await storedSlots(item.id)).toEqual(['13:00-15:00', '17:00-19:00']);
  });

  it('keeps the stored slots when they are not sent', async () => {
    const { item, token } = await riderItem(['17:00-19:00', '19:00-21:00']);

    const response = await patchItem(token, item.id, CHANGES);

    expect(response.status).toBe(200);
    expect(response.body.riderSlots).toEqual(['17:00-19:00', '19:00-21:00']);
  });

  it('returns 400 with rider and no slot, and changes nothing', async () => {
    const { item, token } = await riderItem(['17:00-19:00']);

    const response = await patchItem(token, item.id, {
      ...CHANGES,
      title: 'Otro nombre',
      riderSlots: [],
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(NO_SLOT_ERROR);
    const saved = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
    });
    expect(saved.title).toBe('Taladro percutor');
    expect(saved.riderSlots).toEqual(['17:00-19:00']);
  });

  it('returns 400 when rider is turned on and the stored slots are empty', async () => {
    const ana = await createTestUser();
    const item = await createTestItem(ana.id, {
      pickupPointDelivery: true,
      address: 'Carrer de Verdi, 45',
      riderSlots: [],
    });
    const token = await loginAsAna();

    const response = await patchItem(token, item.id, {
      ...CHANGES,
      riderDelivery: true,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(NO_SLOT_ERROR);
  });

  it('keeps the slots when rider delivery is turned off, for when it is turned on again', async () => {
    const { item, token } = await riderItem(['09:00-11:00']);

    const response = await patchItem(token, item.id, {
      ...CHANGES,
      riderDelivery: false,
      pickupPointDelivery: true,
    });

    expect(response.status).toBe(200);
    expect(response.body.riderSlots).toEqual(['09:00-11:00']);
  });

  it('returns 400 for a slot that does not exist', async () => {
    const { item, token } = await riderItem();

    const response = await patchItem(token, item.id, {
      ...CHANGES,
      riderSlots: ['21:00-23:00'],
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(INVALID_SLOTS_ERROR);
    expect(await storedSlots(item.id)).toEqual(ALL_SLOTS);
  });
});

describe('riderSlots en la ficha y en «Mis objetos»', () => {
  it('the detail and «Mis objetos» return the saved slots', async () => {
    const ana = await createTestUser();
    const item = await createTestItem(ana.id, {
      riderDelivery: true,
      riderSlots: ['17:00-19:00', '19:00-21:00'],
    });
    const token = await loginAsAna();

    const detail = await request(app).get(`/api/objetos/${item.id}`);
    const mine = await request(app)
      .get('/api/usuarios/me/objetos')
      .set('Authorization', `Bearer ${token}`);

    expect(detail.body.riderSlots).toEqual(['17:00-19:00', '19:00-21:00']);
    expect(mine.body[0].riderSlots).toEqual(['17:00-19:00', '19:00-21:00']);
  });

  it('an item created without slots accepts all six (criterio 4)', async () => {
    const ana = await createTestUser();
    const item = await createTestItem(ana.id, { riderDelivery: true });

    const detail = await request(app).get(`/api/objetos/${item.id}`);

    expect(detail.body.riderSlots).toEqual(ALL_SLOTS);
  });
});
