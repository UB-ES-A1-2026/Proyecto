// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  SLOT_NOT_ACCEPTED_MESSAGE,
  todayInSpain,
} from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// US-05.06 Ver solo las horas de entrega que acepta el propietario (#587) · tarea #621:
// GET /api/objetos/:id/entrega (slots y asap) y POST /api/reservas con una franja.

// 10:30 en Madrid (UTC+1 en diciembre): la franja en curso es la de 09:00-11:00.
const MORNING = new Date('2026-12-14T09:30:00.000Z');
// 22:00 en Madrid: ya no queda ninguna franja ese día.
const NIGHT = new Date('2026-12-14T21:00:00.000Z');

function daysFromToday(days: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// Ana entrega por rider solo en las franjas `riderSlots`; Bruno solicita.
async function setUp(riderSlots: string[]) {
  const ana = await createTestUser();
  await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
  const item = await createTestItem(ana.id, {
    neighborhood: 'Gràcia',
    address: 'Carrer de Verdi, 45, 2º 1ª',
    riderDelivery: true,
    riderSlots,
  });
  return { item, brunoToken: await loginAs('bruno@rentit.test') };
}

function getOptions(id: string, startDate?: string) {
  return request(app)
    .get(`/api/objetos/${id}/entrega`)
    .query(startDate ? { startDate } : {});
}

function requestWithSlot(
  token: string,
  itemId: string,
  slot: string,
  startDate: string = daysFromToday(10),
) {
  return request(app)
    .post('/api/reservas')
    .set('Authorization', `Bearer ${token}`)
    .send({
      confirmationTokenId: 'ctoken_ok',
      itemId,
      startDate,
      endDate: startDate,
      deliveryMode: 'rider',
      slot,
      deliveryAddress: 'Carrer de Pallars, 120',
      deliveryNeighborhood: 'Poblenou',
    });
}

const NOT_ACCEPTED = { error: SLOT_NOT_ACCEPTED_MESSAGE, field: 'slot' };

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  vi.useRealTimers();
});

// Solo se falsea Date: así la hora es fija y las peticiones siguen funcionando.
function at(now: Date) {
  vi.useFakeTimers({ toFake: ['Date'], now });
}

describe('GET /api/objetos/:id/entrega con las franjas del propietario', () => {
  it('solo trae las franjas que acepta el propietario, en el orden del día, y otro día sin «Lo antes posible»', async () => {
    const { item } = await setUp(['17:00-19:00', '09:00-11:00']);

    const response = await getOptions(item.id, daysFromToday(3));

    expect(response.status).toBe(200);
    expect(response.body.slots).toEqual(['09:00-11:00', '17:00-19:00']);
    expect(response.body.asap).toBe(false);
  });

  it('sin fecha de inicio trae las del propietario sin quitar ninguna por la hora', async () => {
    at(NIGHT);
    const { item } = await setUp(['19:00-21:00']);

    const response = await getOptions(item.id);

    expect(response.body.slots).toEqual(['19:00-21:00']);
    expect(response.body.asap).toBe(false);
  });

  it('si empieza hoy, quita las ya empezadas y ofrece «Lo antes posible» si la franja en curso es suya', async () => {
    at(MORNING);
    const { item } = await setUp(['09:00-11:00', '11:00-13:00', '17:00-19:00']);

    const response = await getOptions(item.id, todayInSpain());

    expect(response.body.slots).toEqual(['11:00-13:00', '17:00-19:00']);
    expect(response.body.asap).toBe(true);
  });

  it('si empieza hoy y la franja en curso no es suya, no ofrece «Lo antes posible»', async () => {
    at(MORNING);
    const { item } = await setUp(['13:00-15:00']);

    const response = await getOptions(item.id, todayInSpain());

    expect(response.body.slots).toEqual(['13:00-15:00']);
    expect(response.body.asap).toBe(false);
  });

  it('si empieza hoy y ya no queda ninguna de sus franjas, no trae ninguna', async () => {
    at(NIGHT);
    const { item } = await setUp(['19:00-21:00']);

    const response = await getOptions(item.id, todayInSpain());

    expect(response.body.slots).toEqual([]);
    expect(response.body.asap).toBe(false);
  });
});

describe('POST /api/reservas con una franja del propietario', () => {
  it('acepta una franja suya y la guarda', async () => {
    const { item, brunoToken } = await setUp(['09:00-11:00', '17:00-19:00']);

    const response = await requestWithSlot(brunoToken, item.id, '17:00-19:00');

    expect(response.status).toBe(201);
    expect(response.body.delivery.slot).toBe('17:00-19:00');
  });

  it('rechaza una franja que el propietario no acepta y no crea nada', async () => {
    const { item, brunoToken } = await setUp(['09:00-11:00']);

    const response = await requestWithSlot(brunoToken, item.id, '17:00-19:00');

    expect(response.status).toBe(400);
    expect(response.body).toEqual(NOT_ACCEPTED);
    expect(await prisma.reservation.count()).toBe(0);
  });

  it('una franja que no existe sigue siendo «Elige una hora de entrega.»', async () => {
    const { item, brunoToken } = await setUp(['09:00-11:00']);

    const response = await requestWithSlot(brunoToken, item.id, '08:00-10:00');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'Elige una hora de entrega.',
      field: 'slot',
    });
  });

  it('una franja suya que ya ha empezado hoy sigue siendo «Elige una hora de entrega.»', async () => {
    at(MORNING);
    const { item, brunoToken } = await setUp(['09:00-11:00', '17:00-19:00']);

    const response = await requestWithSlot(
      brunoToken,
      item.id,
      '09:00-11:00',
      todayInSpain(),
    );

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Elige una hora de entrega.');
  });

  it('acepta «Lo antes posible» hoy si la franja en curso es suya', async () => {
    at(MORNING);
    const { item, brunoToken } = await setUp(['09:00-11:00']);

    const response = await requestWithSlot(
      brunoToken,
      item.id,
      'asap',
      todayInSpain(),
    );

    expect(response.status).toBe(201);
    expect(response.body.delivery.slot).toBe('asap');
  });

  it('rechaza «Lo antes posible» hoy si la franja en curso no es suya o ya no hay franja', async () => {
    at(MORNING);
    const { item, brunoToken } = await setUp(['13:00-15:00']);

    const morning = await requestWithSlot(
      brunoToken,
      item.id,
      'asap',
      todayInSpain(),
    );
    at(NIGHT);
    const night = await requestWithSlot(
      brunoToken,
      item.id,
      'asap',
      todayInSpain(),
    );

    expect(morning.status).toBe(400);
    expect(morning.body).toEqual(NOT_ACCEPTED);
    expect(night.status).toBe(400);
    expect(night.body).toEqual(NOT_ACCEPTED);
  });

  it('para otro día, «Lo antes posible» se sigue aceptando, como en US-05.01', async () => {
    const { item, brunoToken } = await setUp(['13:00-15:00']);

    const response = await requestWithSlot(brunoToken, item.id, 'asap');

    expect(response.status).toBe(201);
  });
});
