// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Cifras del Resumen del panel (US-11.02, #81, tarea #636): contrato del comentario de Kai en #81.

const ADMIN_ONLY = { error: 'Solo un admin puede ver el resumen del panel.' };
const EMPTY = { rentals: 0, rentalsInProgress: 0, rentalVolume: '0.00' };

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function getSummary(token?: string) {
  const call = request(app).get('/api/admin/resumen');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// Ana publica, bruno alquila y el admin mira el Resumen.
async function setUp() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  await createTestAdmin();
  const item = await createTestItem(ana.id, { deposit: 30 });
  return {
    item,
    renterId: bruno.id,
    token: await loginAs('admin@rentit.test'),
  };
}

describe('GET /api/admin/resumen', () => {
  it('returns 401 without a session', async () => {
    const response = await getSummary();

    expect(response.status).toBe(401);
  });

  it('returns 403 to a user who is not an admin', async () => {
    await createTestUser();

    const response = await getSummary(await loginAs('ana@rentit.test'));

    expect(response.status).toBe(403);
    expect(response.body).toEqual(ADMIN_ONLY);
  });

  // Que sea admin se lee de la BD en cada petición: si le quitan el rol, deja de ver el Resumen
  // aunque su sesión siga activa.
  it('returns 403 when the user is no longer an admin, even with a valid session', async () => {
    const admin = await createTestAdmin();
    const token = await loginAs('admin@rentit.test');
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: 'user' },
    });

    const response = await getSummary(token);

    expect(response.status).toBe(403);
    expect(response.body).toEqual(ADMIN_ONLY);
  });

  // A un admin bloqueado ya lo para la sesión (US-11.01): sus sesiones dejan de valer.
  it('returns 401 to a blocked admin', async () => {
    const admin = await createTestAdmin();
    const token = await loginAs('admin@rentit.test');
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: 'blocked' },
    });

    const response = await getSummary(token);

    expect(response.status).toBe(401);
  });

  it('returns everything at zero without reservations', async () => {
    const { token } = await setUp();

    const response = await getSummary(token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(EMPTY);
  });

  it('counts only the paid, in progress and finished reservations', async () => {
    const { item, renterId, token } = await setUp();
    const prices = {
      pending: 1,
      accepted: 2,
      rejected: 4,
      cancelled: 8,
      paid: 10,
      in_progress: 20.5,
      finished: 30,
    } as const;
    for (const [status, totalPrice] of Object.entries(prices)) {
      await createTestReservation(item.id, renterId, {
        status: status as keyof typeof prices,
        totalPrice,
      });
    }
    const expired = await createTestReservation(item.id, renterId, {
      totalPrice: 16,
    });
    await prisma.reservation.update({
      where: { id: expired.id },
      data: { status: 'expired' },
    });

    const response = await getSummary(token);

    expect(response.body).toEqual({
      rentals: 3,
      rentalsInProgress: 1,
      rentalVolume: '60.50',
    });
  });

  it('a paid reservation that is cancelled stops counting', async () => {
    const { item, renterId, token } = await setUp();
    const reservation = await createTestReservation(item.id, renterId, {
      status: 'paid',
      totalPrice: 25,
    });
    expect((await getSummary(token)).body).toEqual({
      rentals: 1,
      rentalsInProgress: 0,
      rentalVolume: '25.00',
    });

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'cancelled' },
    });

    expect((await getSummary(token)).body).toEqual(EMPTY);
  });

  it('the volume is only the rental: no delivery fee and no deposit', async () => {
    const { item, renterId, token } = await setUp();
    const reservation = await createTestReservation(item.id, renterId, {
      status: 'finished',
      totalPrice: 15,
    });
    await prisma.payment.create({
      data: {
        reservationId: reservation.id,
        rentalAmount: 15,
        deliveryAmount: 5,
        depositAmount: 30,
        depositStatus: 'released',
      },
    });

    const response = await getSummary(token);

    expect(response.body.rentalVolume).toBe('15.00');
  });

  it('adds the amounts exactly, without float errors', async () => {
    const { item, renterId, token } = await setUp();
    await createTestReservation(item.id, renterId, {
      status: 'paid',
      totalPrice: 0.1,
    });
    await createTestReservation(item.id, renterId, {
      status: 'finished',
      totalPrice: 0.2,
    });

    const response = await getSummary(token);

    expect(response.body.rentalVolume).toBe('0.30');
  });
});
