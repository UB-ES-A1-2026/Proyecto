// Entregas hechas del rider (US-10.02, #604): GET /api/trabajos/hechos y «Mis trabajos» sin las
// entregadas. Contrato en la sección «API» de #79.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
// Tarea #775: los trabajos llevan `leg` (US-10.05, #734). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DeliveryStatus } from '@prisma/client';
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

function get(path: string, token?: string) {
  const call = request(app).get(`/api${path}`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// ana publica (en Gràcia), bruno alquila, y rita y roger son riders aceptados.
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
  const item = await createTestItem(owner.id, {
    title: 'Taladro percutor Bosch',
    neighborhood: 'Gràcia',
    riderDelivery: true,
  });
  return {
    renter,
    rita,
    roger,
    item,
    ritaToken: await loginAs('rita@rentit.test'),
  };
}

// Una reserva con rider. Con `deliveredAt`, la entrega está hecha a esa hora.
async function createRiderJob(
  itemId: string,
  renterId: string,
  riderId: string,
  options: Partial<{
    startDate: string;
    deliveredAt: string;
    deliveryStatus: DeliveryStatus;
    status: 'in_progress' | 'finished' | 'cancelled' | 'paid';
  }> = {},
) {
  const startDate = options.startDate ?? '2026-12-01';
  const reservation = await createTestReservation(itemId, renterId, {
    startDate,
    endDate: startDate,
    status: 'paid',
  });
  const delivered = options.deliveredAt !== undefined;
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      status: options.status ?? (delivered ? 'in_progress' : 'paid'),
      deliveryMode: 'rider',
      delivery: {
        create: {
          slot: '09:00-11:00',
          deliveryAddress: 'Carrer de Mallorca, 120, 3.º',
          deliveryNeighborhood: 'Eixample',
          fee: '5.00',
          riderId,
          status:
            options.deliveryStatus ?? (delivered ? 'delivered' : 'assigned'),
          assignedAt: new Date('2026-11-30T10:00:00Z'),
          deliveredAt: delivered ? new Date(options.deliveredAt!) : null,
        },
      },
    },
  });
  return reservation;
}

describe('GET /api/trabajos/hechos', () => {
  it('lists only the delivered jobs of the rider, most recent first, without addresses', async () => {
    const { renter, rita, roger, item, ritaToken } = await setUp();
    const older = await createRiderJob(item.id, renter.id, rita.id, {
      startDate: '2026-12-01',
      deliveredAt: '2026-12-01T09:30:00Z',
      status: 'finished',
    });
    const newer = await createRiderJob(item.id, renter.id, rita.id, {
      startDate: '2026-12-08',
      deliveredAt: '2026-12-08T10:15:00Z',
    });
    await createRiderJob(item.id, renter.id, rita.id);
    await createRiderJob(item.id, renter.id, roger.id, {
      deliveredAt: '2026-12-09T10:00:00Z',
    });

    const response = await get('/trabajos/hechos', ritaToken);

    expect(response.status).toBe(200);
    expect(response.body.jobs.map(({ id }: { id: string }) => id)).toEqual([
      newer.id,
      older.id,
    ]);
    expect(response.body.jobs[0]).toEqual({
      id: newer.id,
      // Tarea #775 (US-10.05): la ida.
      leg: 'outbound',
      item: { id: item.id, title: 'Taladro percutor Bosch' },
      startDate: '2026-12-08',
      slot: '09:00-11:00',
      fee: '5.00',
      pickupNeighborhood: 'Gràcia',
      deliveryNeighborhood: 'Eixample',
      deliveredAt: '2026-12-08T10:15:00.000Z',
    });
  });

  it('answers an empty list without delivered jobs', async () => {
    const { renter, rita, item, ritaToken } = await setUp();
    await createRiderJob(item.id, renter.id, rita.id);

    const response = await get('/trabajos/hechos', ritaToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ jobs: [] });
  });

  it('answers 403 to accounts that are not approved riders and 401 without a session', async () => {
    await createTestUser();
    await createTestRider('pending', {
      username: 'pepa',
      email: 'pepa@rentit.test',
    });

    for (const email of ['ana@rentit.test', 'pepa@rentit.test']) {
      const response = await get('/trabajos/hechos', await loginAs(email));
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: FORBIDDEN_MESSAGE });
    }
    expect((await get('/trabajos/hechos')).status).toBe(401);
  });
});

describe('GET /api/trabajos/mios sin las entregadas (US-10.02)', () => {
  it('only keeps the jobs still to deliver', async () => {
    const { renter, rita, item, ritaToken } = await setUp();
    const pending = await createRiderJob(item.id, renter.id, rita.id);
    await createRiderJob(item.id, renter.id, rita.id, {
      deliveredAt: '2026-12-08T10:15:00Z',
    });

    const response = await get('/trabajos/mios', ritaToken);

    expect(response.status).toBe(200);
    expect(response.body.jobs.map(({ id }: { id: string }) => id)).toEqual([
      pending.id,
    ]);
  });
});
