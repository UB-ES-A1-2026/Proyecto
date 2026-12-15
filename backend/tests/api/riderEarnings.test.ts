// Ganancias del rider (US-10.04, #605): GET /api/trabajos/ganancias. Las cuentas por semana y por
// mes se prueban en tests/services/riderEarnings.test.ts; aquí, el endpoint. Contrato en #595.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

const FORBIDDEN_MESSAGE = 'Solo los riders aceptados pueden ver los trabajos.';

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function getEarnings(token?: string) {
  const call = request(app).get('/api/trabajos/ganancias');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// Una entrega por rider de `fee` euros. Con `deliveredAt`, ya está hecha a esa hora.
async function createDelivery(
  itemId: string,
  renterId: string,
  riderId: string,
  fee: string,
  deliveredAt?: Date,
) {
  const reservation = await createTestReservation(itemId, renterId, {
    startDate: '2026-12-01',
    endDate: '2026-12-01',
    status: 'paid',
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      status: deliveredAt ? 'finished' : 'paid',
      deliveryMode: 'rider',
      delivery: {
        create: {
          deliveryAddress: 'Carrer de Mallorca, 120, 3.º',
          deliveryNeighborhood: 'Eixample',
          fee,
          riderId,
          status: deliveredAt ? 'delivered' : 'assigned',
          assignedAt: new Date('2026-11-30T10:00:00Z'),
          deliveredAt: deliveredAt ?? null,
        },
      },
    },
  });
}

async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rita = await createTestRider('approved', {
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const roger = await createTestRider('approved', {
    username: 'roger',
    email: 'roger@rentit.test',
  });
  const item = await createTestItem(owner.id, { riderDelivery: true });
  return {
    renter,
    rita,
    roger,
    item,
    ritaToken: await loginAs('rita@rentit.test'),
  };
}

describe('GET /api/trabajos/ganancias', () => {
  it('adds up only the delivered jobs of the rider', async () => {
    const { renter, rita, roger, item, ritaToken } = await setUp();
    const now = new Date();
    const lastYear = new Date(now.getTime() - 400 * 24 * 60 * 60 * 1000);
    await createDelivery(item.id, renter.id, rita.id, '5.00', now);
    await createDelivery(item.id, renter.id, rita.id, '7.00', lastYear);
    // Sin entregar todavía, y de otro rider: no cuentan.
    await createDelivery(item.id, renter.id, rita.id, '3.00');
    await createDelivery(item.id, renter.id, roger.id, '3.00', now);

    const response = await getEarnings(ritaToken);

    expect(response.status).toBe(200);
    expect(response.body.week).toEqual({ amount: '5.00', deliveries: 1 });
    expect(response.body.month).toEqual({ amount: '5.00', deliveries: 1 });
    expect(response.body.total).toEqual({ amount: '12.00', deliveries: 2 });
    expect(response.body.byMonth).toHaveLength(2);
    expect(response.body.byMonth[0]).toMatchObject({
      amount: '5.00',
      deliveries: 1,
    });
    expect(response.body.byMonth[1]).toMatchObject({
      amount: '7.00',
      deliveries: 1,
    });
  });

  it('answers zeros and an empty list without deliveries', async () => {
    const { ritaToken } = await setUp();

    const response = await getEarnings(ritaToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      week: { amount: '0.00', deliveries: 0 },
      month: { amount: '0.00', deliveries: 0 },
      total: { amount: '0.00', deliveries: 0 },
      byMonth: [],
    });
  });

  it('answers 403 to accounts that are not approved riders and 401 without a session', async () => {
    await createTestUser();
    await createTestRider('pending', {
      username: 'pepa',
      email: 'pepa@rentit.test',
    });

    for (const email of ['ana@rentit.test', 'pepa@rentit.test']) {
      const response = await getEarnings(await loginAs(email));
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: FORBIDDEN_MESSAGE });
    }
    expect((await getEarnings()).status).toBe(401);
  });
});
