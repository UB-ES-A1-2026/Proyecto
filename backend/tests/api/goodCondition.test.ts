import type { DepositStatus, ReservationStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { refund, release } from '../../src/services/paymentGateway.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// «Ha vuelto en buen estado» (US-09.05, #460, tarea #477). La pasarela simulada de verdad, espiada.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 02/12/2026
vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    release: vi.fn(actual.release),
    refund: vi.fn(actual.refund),
  };
});

const HOUR = 60 * 60 * 1000;
const NOT_POSSIBLE =
  'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.';

type Options = {
  status?: ReservationStatus;
  returnedHoursAgo?: number;
  depositStatus?: DepositStatus | null;
};

beforeEach(async () => {
  await resetDb();
  vi.mocked(release).mockClear();
  vi.mocked(refund).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana alquiló su objeto a bruno, que lo devolvió hace 2 horas. La fianza, retenida.
async function setUp({
  status = 'finished',
  returnedHoursAgo = 2,
  depositStatus = 'held',
}: Options = {}) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
  const item = await createTestItem(owner.id, { homeDelivery: true });
  const { id } = await createTestReservation(item.id, renter.id, { status });
  await prisma.reservation.update({
    where: { id },
    data: {
      deliveryMode: 'home',
      delivery: {
        create: {
          status: 'delivered',
          deliveredAt: new Date(Date.now() - 72 * HOUR),
          returnedAt:
            status === 'finished'
              ? new Date(Date.now() - returnedHoursAgo * HOUR)
              : null,
        },
      },
      payment: {
        create: {
          rentalAmount: 15,
          depositAmount: depositStatus === null ? 0 : 30,
          status: 'paid',
          depositStatus,
          depositReference:
            depositStatus === 'held' || depositStatus === 'collected'
              ? 'pi_fianza'
              : null,
        },
      },
    },
  });
  return {
    id,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
    strangerToken: await loginAs('carla@rentit.test'),
  };
}

function markGood(id: string, token?: string) {
  const call = request(app).post(`/api/reservas/${id}/buen-estado`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function openIncident(id: string, token: string) {
  return request(app)
    .post(`/api/reservas/${id}/incidencia`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'damage', description: 'Roto.' });
}

async function myReservations(token: string) {
  const response = await request(app)
    .get('/api/usuarios/me/reservas')
    .set('Authorization', `Bearer ${token}`);
  expect(response.status).toBe(200);
  return response.body as {
    sent: Record<string, unknown>[];
    received: Record<string, unknown>[];
  };
}

async function depositOf(reservationId: string) {
  const payment = await prisma.payment.findUniqueOrThrow({
    where: { reservationId },
  });
  return payment.depositStatus;
}

describe('POST /api/reservas/:id/buen-estado', () => {
  it('libera la fianza retenida en ese momento y devuelve la solicitud actualizada', async () => {
    const { id, ownerToken } = await setUp();

    const response = await markGood(id, ownerToken);

    expect(response.status).toBe(200);
    expect(release).toHaveBeenCalledWith('pi_fianza');
    expect(refund).not.toHaveBeenCalled();
    expect(await depositOf(id)).toBe('released');
    expect(response.body).toMatchObject({
      id,
      status: 'finished',
      depositStatus: 'released',
      canOpenIncident: false,
      canMarkGoodCondition: false,
    });
    // La misma forma que en «Mis solicitudes».
    const { received } = await myReservations(ownerToken);
    expect(response.body).toEqual(received[0]);
  });

  it('devuelve la fianza cobrada', async () => {
    const { id, ownerToken } = await setUp({ depositStatus: 'collected' });

    const response = await markGood(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.depositStatus).toBe('returned');
    expect(refund).toHaveBeenCalledWith('pi_fianza');
    expect(release).not.toHaveBeenCalled();
  });

  it('una fianza que no llegó a retenerse queda liberada sin llamar a Stripe', async () => {
    const { id, ownerToken } = await setUp({ depositStatus: 'pending' });

    expect((await markGood(id, ownerToken)).status).toBe(200);

    expect(await depositOf(id)).toBe('released');
    expect(release).not.toHaveBeenCalled();
  });

  it('después ya no se puede abrir una incidencia ni volver a marcarlo', async () => {
    const { id, ownerToken } = await setUp();
    await markGood(id, ownerToken);

    expect((await openIncident(id, ownerToken)).status).toBe(409);
    const again = await markGood(id, ownerToken);

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: NOT_POSSIBLE });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('con una incidencia abierta responde 409 y la fianza sigue retenida', async () => {
    const { id, ownerToken } = await setUp();
    expect((await openIncident(id, ownerToken)).status).toBe(201);

    const response = await markGood(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_POSSIBLE });
    expect(await depositOf(id)).toBe('held');
    expect(release).not.toHaveBeenCalled();
  });

  it.each<[string, Options]>([
    ['pasadas las 48 h', { returnedHoursAgo: 49 }],
    ['con el alquiler en curso', { status: 'in_progress' }],
    ['con la fianza ya liberada', { depositStatus: 'released' }],
    ['con la fianza ejecutada', { depositStatus: 'charged' }],
    ['sin fianza', { depositStatus: null }],
  ])('responde 409 %s', async (_, options) => {
    const { id, ownerToken } = await setUp(options);

    const response = await markGood(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_POSSIBLE });
    expect(release).not.toHaveBeenCalled();
    expect(refund).not.toHaveBeenCalled();
  });

  it.each([
    ['el arrendatario', 'renterToken'],
    ['otra persona', 'strangerToken'],
  ] as const)('responde 403 a %s', async (_, who) => {
    const users = await setUp();

    const response = await markGood(users.id, users[who]);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error:
        'Solo el propietario puede decir que el objeto ha vuelto en buen estado.',
    });
    expect(await depositOf(users.id)).toBe('held');
  });

  it('responde 404 si el alquiler no existe y 401 sin sesión', async () => {
    const { id, ownerToken } = await setUp();
    const unknown = '00000000-0000-4000-8000-000000000000';

    expect((await markGood(unknown, ownerToken)).status).toBe(404);
    expect((await markGood('no-es-un-id', ownerToken)).status).toBe(404);
    expect((await markGood(id)).status).toBe(401);
  });

  it('si Stripe falla responde 502, la fianza sigue retenida y se puede reintentar', async () => {
    const { id, ownerToken } = await setUp();
    vi.mocked(release).mockRejectedValueOnce(new Error('Stripe caído'));

    const failed = await markGood(id, ownerToken);

    expect(failed.status).toBe(502);
    expect(failed.body).toEqual({
      error: 'No se ha podido liberar la fianza. Inténtalo de nuevo.',
    });
    expect(await depositOf(id)).toBe('held');
    expect((await markGood(id, ownerToken)).status).toBe(200);
    expect(await depositOf(id)).toBe('released');
  });

  it('con un doble clic solo se libera una vez', async () => {
    const { id, ownerToken } = await setUp();

    const responses = await Promise.all([
      markGood(id, ownerToken),
      markGood(id, ownerToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('a la vez que una incidencia, nunca quedan las dos cosas', async () => {
    const { id, ownerToken } = await setUp();

    const [good, incident] = await Promise.all([
      markGood(id, ownerToken),
      openIncident(id, ownerToken),
    ]);

    const goodWon = good.status === 200;
    expect([good.status, incident.status]).toEqual(
      goodWon ? [200, 409] : [409, 201],
    );
    expect(await prisma.incident.count()).toBe(goodWon ? 0 : 1);
    expect(await depositOf(id)).toBe(goodWon ? 'released' : 'held');
  });
});

describe('canMarkGoodCondition en «Mis solicitudes» (US-09.05)', () => {
  it('solo es true para el propietario, en plazo y con la fianza sin liberar', async () => {
    const { ownerToken, renterToken } = await setUp();

    expect((await myReservations(ownerToken)).received[0]).toMatchObject({
      canMarkGoodCondition: true,
      canOpenIncident: true,
    });
    expect((await myReservations(renterToken)).sent[0]).toMatchObject({
      canMarkGoodCondition: false,
    });
  });

  it.each<[string, Options]>([
    ['en curso', { status: 'in_progress' }],
    ['pasadas las 48 h', { returnedHoursAgo: 49 }],
    ['sin fianza', { depositStatus: null }],
  ])('es false %s', async (_, options) => {
    const { ownerToken } = await setUp(options);

    expect((await myReservations(ownerToken)).received[0]).toMatchObject({
      canMarkGoodCondition: false,
    });
  });
});

// Aviso al arrendatario en la campana (US-06.03) al marcarlo. Generado con asistencia de IA (Claude)
// – revisado por Marc Sanz, 08/12/2026
describe('aviso al arrendatario de «Ha vuelto en buen estado» (US-09.05)', () => {
  function avisos() {
    return prisma.notification.findMany({
      where: { type: 'deposit_released' },
      include: { user: { select: { username: true } } },
    });
  }

  async function bell(token: string) {
    const response = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    return response.body as {
      unreadCount: number;
      notifications: { type: string; message: string; link: string }[];
    };
  }

  it('avisa solo al arrendatario, una vez, con el texto y la solicitud en «Enviadas»', async () => {
    const { id, ownerToken, renterToken, strangerToken } = await setUp();

    expect((await markGood(id, ownerToken)).status).toBe(200);

    const sent = await avisos();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      reservationId: id,
      read: false,
      message:
        'ana ha confirmado que Taladro percutor ha vuelto en buen estado. Tu fianza está liberada.',
      user: { username: 'bruno' },
    });
    const { notifications } = await bell(renterToken);
    expect(notifications[0]).toMatchObject({
      type: 'deposit_released',
      link: `/mis-solicitudes?pestana=enviadas&solicitud=${id}`,
    });
    expect((await bell(ownerToken)).notifications).toHaveLength(0);
    expect((await bell(strangerToken)).notifications).toHaveLength(0);
  });

  it('con la fianza cobrada dice que se le ha devuelto', async () => {
    const { id, ownerToken } = await setUp({ depositStatus: 'collected' });

    expect((await markGood(id, ownerToken)).status).toBe(200);

    expect((await avisos())[0]?.message).toBe(
      'ana ha confirmado que Taladro percutor ha vuelto en buen estado. Te hemos devuelto la fianza.',
    );
  });

  it('con un doble clic solo llega un aviso', async () => {
    const { id, ownerToken } = await setUp();

    await Promise.all([markGood(id, ownerToken), markGood(id, ownerToken)]);

    expect(await avisos()).toHaveLength(1);
  });

  it('no avisa si responde 409 o si Stripe falla', async () => {
    const withIncident = await setUp();
    expect(
      (await openIncident(withIncident.id, withIncident.ownerToken)).status,
    ).toBe(201);
    expect(
      (await markGood(withIncident.id, withIncident.ownerToken)).status,
    ).toBe(409);
    expect(await avisos()).toHaveLength(0);

    await resetDb();
    const { id, ownerToken } = await setUp();
    vi.mocked(release).mockRejectedValueOnce(new Error('Stripe caído'));
    expect((await markGood(id, ownerToken)).status).toBe(502);
    expect(await avisos()).toHaveLength(0);
  });
});
