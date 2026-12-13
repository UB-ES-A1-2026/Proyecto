import type { ReservationStatus } from '@prisma/client';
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

// Abrir una incidencia como propietario (US-09.01, #76, tarea #456) y como arrendatario (US-09.04,
// #449, tarea #642).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 28/11/2026 y 13/12/2026

const HOUR = 60 * 60 * 1000;
const VALID = {
  type: 'damage',
  description: 'Ha vuelto con el cable cortado.',
};
const OUT_OF_TIME =
  'Solo se puede abrir una incidencia con el alquiler en curso o en las 48 h siguientes a la devolución.';
const RENTER_OUT_OF_TIME =
  'Solo se puede abrir una incidencia con el alquiler en curso.';
const ALREADY_OPEN = 'Este alquiler ya tiene una incidencia.';
const TYPE_ERROR = { error: 'Elige el tipo de incidencia.', field: 'type' };
const RENTER_VALID = {
  type: 'arrived_damaged',
  description: 'La pantalla ha llegado rota.',
};

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana alquila su objeto a bruno. Por defecto está «En curso», con la fianza retenida.
// `returnedHoursAgo`: finalizada y devuelta hace esas horas.
async function setUp({
  status = 'in_progress',
  returnedHoursAgo,
  depositStatus = 'held',
}: {
  status?: ReservationStatus;
  returnedHoursAgo?: number;
  depositStatus?: 'held' | 'released' | 'pending';
} = {}) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
  const item = await createTestItem(owner.id, { homeDelivery: true });
  const finished = returnedHoursAgo !== undefined;
  const reservation = await createTestReservation(item.id, renter.id, {
    status: finished ? 'finished' : status,
  });
  const delivered = finished || status === 'in_progress';
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: 'home',
      delivery: {
        create: delivered
          ? {
              status: 'delivered',
              deliveredAt: new Date(Date.now() - 72 * HOUR),
              returnedAt: finished
                ? new Date(Date.now() - returnedHoursAgo * HOUR)
                : null,
            }
          : {},
      },
      payment: {
        create: {
          rentalAmount: 15,
          depositAmount: 30,
          status: 'paid',
          depositStatus,
          depositReference: depositStatus === 'held' ? 'pi_fianza' : null,
        },
      },
    },
  });

  return {
    id: reservation.id,
    owner,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
    strangerToken: await loginAs('carla@rentit.test'),
  };
}

function open(id: string, token: string | null, body: unknown = VALID) {
  const call = request(app)
    .post(`/api/reservas/${id}/incidencia`)
    .send(body as object);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

describe('POST /api/reservas/:id/incidencia', () => {
  it('lets the owner open an incident with the rental in progress', async () => {
    const { id, owner, ownerToken } = await setUp();

    const response = await open(id, ownerToken);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      type: 'damage',
      description: 'Ha vuelto con el cable cortado.',
      status: 'open',
      createdAt: expect.any(String),
    });
    const saved = await prisma.incident.findUniqueOrThrow({
      where: { reservationId: id },
    });
    expect(saved).toMatchObject({ openedById: owner.id, status: 'open' });
  });

  it.each(['late_return', 'no_return'])(
    'accepts the type %s and trims the description',
    async (type) => {
      const { id, ownerToken } = await setUp();

      const response = await open(id, ownerToken, {
        type,
        description: '   No lo ha devuelto.   ',
      });

      expect(response.status).toBe(201);
      expect(response.body.description).toBe('No lo ha devuelto.');
    },
  );

  it('lets the owner open it up to 48 h after the return', async () => {
    const { id, ownerToken } = await setUp({ returnedHoursAgo: 47 });

    expect((await open(id, ownerToken)).status).toBe(201);
  });

  it('returns 409 more than 48 h after the return', async () => {
    const { id, ownerToken } = await setUp({ returnedHoursAgo: 49 });

    const response = await open(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: OUT_OF_TIME });
  });

  it('returns 409 before the rental starts', async () => {
    const { id, ownerToken } = await setUp({ status: 'paid' });

    const response = await open(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: OUT_OF_TIME });
  });

  it('returns 409 if the deposit was already released (object back in good state)', async () => {
    const { id, ownerToken } = await setUp({
      returnedHoursAgo: 2,
      depositStatus: 'released',
    });

    const response = await open(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: OUT_OF_TIME });
    expect(await prisma.incident.count()).toBe(0);
  });

  it('returns 409 for a second incident in the same rental', async () => {
    const { id, ownerToken } = await setUp();
    await open(id, ownerToken);

    const response = await open(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'Este alquiler ya tiene una incidencia.',
    });
  });

  it.each([
    ['without type', { description: 'Roto.' }],
    ['with an unknown type', { type: 'otro', description: 'Roto.' }],
  ])('returns 400 %s', async (_, body) => {
    const { id, ownerToken } = await setUp();

    const response = await open(id, ownerToken, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'Elige el tipo de incidencia.',
      field: 'type',
    });
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['too long', 'a'.repeat(2001)],
  ])('returns 400 with a description %s', async (_, description) => {
    const { id, ownerToken } = await setUp();

    const response = await open(id, ownerToken, {
      type: 'damage',
      description,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'El campo "descripción" no es correcto, revísalo.',
      field: 'description',
    });
  });

  // Desde US-09.04 el arrendatario también puede (con sus tipos): solo queda fuera quien no es de
  // la reserva.
  it('returns 403 to someone outside the rental', async () => {
    const { id, strangerToken } = await setUp();

    for (const body of [VALID, RENTER_VALID]) {
      const response = await open(id, strangerToken, body);
      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        error:
          'Solo el propietario o el arrendatario pueden abrir una incidencia de este alquiler.',
      });
    }
  });

  it.each(['arrived_damaged', 'not_arrived'])(
    'returns 400 when the owner uses the renter type %s',
    async (type) => {
      const { id, ownerToken } = await setUp();

      const response = await open(id, ownerToken, { type, description: 'X' });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(TYPE_ERROR);
    },
  );

  it('returns 404 for a rental that does not exist and 401 without a session', async () => {
    const { id, ownerToken } = await setUp();

    expect(
      (await open('00000000-0000-4000-8000-000000000000', ownerToken)).status,
    ).toBe(404);
    expect((await open('no-es-un-id', ownerToken)).status).toBe(404);
    expect((await open(id, null)).status).toBe(401);
  });
});

describe('«Mis solicitudes» con incidencias (US-09.01)', () => {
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

  // Desde US-09.04 los dos ven el botón con el alquiler en curso.
  it('in progress, the owner and the renter can open one', async () => {
    const { ownerToken, renterToken } = await setUp();

    const owner = await myReservations(ownerToken);
    const renter = await myReservations(renterToken);

    expect(owner.received[0]).toMatchObject({
      incident: null,
      canOpenIncident: true,
      depositStatus: 'held',
    });
    expect(renter.sent[0]).toMatchObject({
      incident: null,
      canOpenIncident: true,
    });
  });

  it('after opening it, both see the incident and the deposit stays held', async () => {
    const { id, ownerToken, renterToken } = await setUp({
      returnedHoursAgo: 1,
    });
    await open(id, ownerToken);

    const owner = await myReservations(ownerToken);
    const renter = await myReservations(renterToken);

    for (const reservation of [owner.received[0], renter.sent[0]]) {
      expect(reservation).toMatchObject({
        incident: {
          id: expect.any(String),
          type: 'damage',
          status: 'open',
          createdAt: expect.any(String),
        },
        canOpenIncident: false,
        depositStatus: 'held',
      });
    }
  });

  // Revisión de Kai en #461: en plazo, pero la fianza ya se liberó y el POST respondería 409.
  it('in time but with the deposit already released, the button does not show', async () => {
    const { ownerToken } = await setUp({
      returnedHoursAgo: 2,
      depositStatus: 'released',
    });

    const owner = await myReservations(ownerToken);

    expect(owner.received[0]).toMatchObject({
      canOpenIncident: false,
      depositStatus: 'released',
    });
  });

  it('more than 48 h after the return the button is gone', async () => {
    const { ownerToken } = await setUp({ returnedHoursAgo: 49 });

    const owner = await myReservations(ownerToken);

    expect(owner.received[0]!.canOpenIncident).toBe(false);
  });
});

// Aviso al arrendatario en la campana (US-06.03) al abrir la incidencia (criterio 4 de #76).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
describe('aviso al arrendatario al abrir una incidencia (US-09.01)', () => {
  function notificationsOf(token: string) {
    return request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${token}`);
  }

  it('the renter gets one notification that opens the rental in «Enviadas»', async () => {
    const { id, ownerToken, renterToken } = await setUp();

    expect((await open(id, ownerToken)).status).toBe(201);

    const response = await notificationsOf(renterToken);
    expect(response.status).toBe(200);
    expect(response.body.unreadCount).toBe(1);
    expect(response.body.notifications).toEqual([
      expect.objectContaining({
        type: 'incident_opened',
        message:
          'ana ha abierto una incidencia en el alquiler de Taladro percutor',
        read: false,
        reservationId: id,
        link: `/mis-solicitudes?pestana=enviadas&solicitud=${id}`,
      }),
    ]);
  });

  it('nobody else is notified: not the owner who opens it, not a stranger', async () => {
    const { id, ownerToken, strangerToken } = await setUp();

    await open(id, ownerToken);

    expect((await notificationsOf(ownerToken)).body.notifications).toEqual([]);
    expect((await notificationsOf(strangerToken)).body.notifications).toEqual(
      [],
    );
  });

  it('a rejected attempt does not notify again', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await open(id, ownerToken);

    expect((await open(id, ownerToken)).status).toBe(409);
    expect((await open(id, renterToken, RENTER_VALID)).status).toBe(409);
    expect((await open(id, ownerToken, { type: 'otro' })).status).toBe(409);

    expect(
      await prisma.notification.count({ where: { type: 'incident_opened' } }),
    ).toBe(1);
  });

  it('out of time, no incident and no notification', async () => {
    const { id, ownerToken } = await setUp({ returnedHoursAgo: 49 });

    expect((await open(id, ownerToken)).status).toBe(409);
    expect(await prisma.notification.count()).toBe(0);
  });
});

// El arrendatario abre una incidencia desde «Enviadas» con el alquiler en curso (US-09.04, #449,
// tarea #642). Contrato del comentario de Kai en #449.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
describe('POST /api/reservas/:id/incidencia como arrendatario (US-09.04)', () => {
  function notificationsOf(token: string) {
    return request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${token}`);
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

  it.each(['arrived_damaged', 'not_arrived'])(
    'lets the renter open a %s incident with the rental in progress',
    async (type) => {
      const { id, renterToken } = await setUp();

      const response = await open(id, renterToken, {
        type,
        description: '  La pantalla ha llegado rota.  ',
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: expect.any(String),
        type,
        description: 'La pantalla ha llegado rota.',
        status: 'open',
        createdAt: expect.any(String),
      });
      const incident = await prisma.incident.findUniqueOrThrow({
        where: { reservationId: id },
        include: { openedBy: { select: { username: true } } },
      });
      expect(incident).toMatchObject({ type, status: 'open' });
      expect(incident.openedBy.username).toBe('bruno');
    },
  );

  it.each(['damage', 'late_return', 'no_return', 'otro', undefined])(
    'returns 400 when the renter uses the type %s',
    async (type) => {
      const { id, renterToken } = await setUp();

      const response = await open(id, renterToken, {
        type,
        description: 'Roto.',
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(TYPE_ERROR);
      expect(await prisma.incident.count()).toBe(0);
    },
  );

  it('returns 400 to the renter without a description', async () => {
    const { id, renterToken } = await setUp();

    const response = await open(id, renterToken, {
      type: 'not_arrived',
      description: '   ',
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'El campo "descripción" no es correcto, revísalo.',
      field: 'description',
    });
  });

  // El propietario puede hasta 48 h después de la devolución; el arrendatario, solo en curso.
  it.each([
    ['paid, before it starts', { status: 'paid' as const }],
    ['finished an hour ago', { returnedHoursAgo: 1 }],
  ])('returns 409 to the renter when the rental is %s', async (_, options) => {
    const { id, renterToken } = await setUp(options);

    const response = await open(id, renterToken, RENTER_VALID);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RENTER_OUT_OF_TIME });
    expect(await prisma.incident.count()).toBe(0);
  });

  it('one incident per rental, whoever opens it', async () => {
    const first = await setUp();
    expect((await open(first.id, first.ownerToken)).status).toBe(201);
    const afterOwner = await open(first.id, first.renterToken, RENTER_VALID);
    expect(afterOwner.status).toBe(409);
    expect(afterOwner.body).toEqual({ error: ALREADY_OPEN });

    await resetDb();
    const second = await setUp();
    expect(
      (await open(second.id, second.renterToken, RENTER_VALID)).status,
    ).toBe(201);
    const afterRenter = await open(second.id, second.ownerToken);
    expect(afterRenter.status).toBe(409);
    expect(afterRenter.body).toEqual({ error: ALREADY_OPEN });
  });

  it('two at once, one from each side: only one is opened', async () => {
    const { id, ownerToken, renterToken } = await setUp();

    const responses = await Promise.all([
      open(id, ownerToken),
      open(id, renterToken, RENTER_VALID),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    expect(await prisma.incident.count()).toBe(1);
  });

  it('the owner gets one notification that opens the rental in «Recibidas»', async () => {
    const { id, ownerToken, renterToken, strangerToken } = await setUp();

    expect((await open(id, renterToken, RENTER_VALID)).status).toBe(201);

    const owner = await notificationsOf(ownerToken);
    expect(owner.body.unreadCount).toBe(1);
    expect(owner.body.notifications).toEqual([
      expect.objectContaining({
        type: 'incident_opened',
        message:
          'bruno ha abierto una incidencia en el alquiler de Taladro percutor',
        read: false,
        reservationId: id,
        link: `/mis-solicitudes?pestana=recibidas&solicitud=${id}`,
      }),
    ]);
    expect((await notificationsOf(renterToken)).body.notifications).toEqual([]);
    expect((await notificationsOf(strangerToken)).body.notifications).toEqual(
      [],
    );
  });

  it('a rejected attempt does not notify', async () => {
    const { id, renterToken } = await setUp({ returnedHoursAgo: 1 });

    expect((await open(id, renterToken, RENTER_VALID)).status).toBe(409);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('after opening it, both see the incident and nobody can open another', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await open(id, renterToken, RENTER_VALID);

    const owner = await myReservations(ownerToken);
    const renter = await myReservations(renterToken);

    for (const reservation of [owner.received[0], renter.sent[0]]) {
      expect(reservation).toMatchObject({
        incident: { type: 'arrived_damaged', status: 'open' },
        canOpenIncident: false,
      });
    }
  });

  it('the renter does not see the button once the rental has finished', async () => {
    const { ownerToken, renterToken } = await setUp({ returnedHoursAgo: 1 });

    expect((await myReservations(renterToken)).sent[0]!.canOpenIncident).toBe(
      false,
    );
    // El propietario sí, en sus 48 h (US-09.01).
    expect(
      (await myReservations(ownerToken)).received[0]!.canOpenIncident,
    ).toBe(true);
  });

  it('the admin sees the new types in the list and in the detail', async () => {
    const { id, renterToken } = await setUp();
    await open(id, renterToken, {
      type: 'not_arrived',
      description: 'No ha llegado nadie.',
    });
    await createTestAdmin();
    const adminToken = await loginAs('admin@rentit.test');

    const list = await request(app)
      .get('/api/admin/incidencias')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.incidents).toEqual([
      expect.objectContaining({ type: 'not_arrived', status: 'open' }),
    ]);

    const detail = await request(app)
      .get(`/api/admin/incidencias/${list.body.incidents[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      type: 'not_arrived',
      description: 'No ha llegado nadie.',
    });
  });
});
