import type { DepositStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  authorizeDeposit,
  capture,
  refund,
  release,
} from '../../src/services/paymentGateway.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// El admin ve y resuelve las incidencias (US-11.04, #450, tarea #457). La pasarela simulada de
// verdad, pero espiada.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026

vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    release: vi.fn(),
    refund: vi.fn(),
    capture: vi.fn(),
    authorizeDeposit: vi.fn(),
  };
});

const HOUR = 60 * 60 * 1000;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const ADMIN_ONLY = {
  error: 'Solo un admin puede ver y resolver las incidencias.',
};
const NOT_FOUND = { error: 'No hemos encontrado esta incidencia.' };
const ALREADY_RESOLVED = { error: 'Esta incidencia ya está resuelta.' };
const REFUND = { decision: 'refund_renter', comment: 'No se ven daños.' };
const PAY = { decision: 'pay_owner', comment: 'El cable está cortado.' };

const gateway = { release, refund, capture, authorizeDeposit };

beforeEach(async () => {
  await resetDb();
  for (const call of Object.values(gateway)) vi.mocked(call).mockReset();
  vi.mocked(authorizeDeposit).mockResolvedValue({ reference: 'pi_nueva' });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

type Deposit = {
  depositStatus: DepositStatus | null;
  depositReference?: string | null;
  rentalReference?: string | null;
};

// ana alquiló su objeto a bruno, que lo devolvió hace 2 horas, y abrió una incidencia.
async function setUp(
  {
    depositStatus,
    depositReference = null,
    rentalReference = null,
  }: Deposit = { depositStatus: 'held', depositReference: 'pi_fianza' },
) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const admin = await createTestAdmin();
  const item = await createTestItem(owner.id, { homeDelivery: true });
  const { id: reservationId } = await createTestReservation(
    item.id,
    renter.id,
    { status: 'finished' },
  );
  await prisma.reservation.update({
    where: { id: reservationId },
    data: {
      deliveryMode: 'home',
      delivery: {
        create: {
          status: 'delivered',
          deliveredAt: new Date(Date.now() - 72 * HOUR),
          returnedAt: new Date(Date.now() - 2 * HOUR),
        },
      },
      payment: {
        create: {
          rentalAmount: 15,
          depositAmount: depositStatus === null ? 0 : 30,
          status: 'paid',
          depositStatus,
          depositReference,
          rentalReference,
        },
      },
    },
  });
  const incident = await prisma.incident.create({
    data: {
      reservationId,
      openedById: owner.id,
      type: 'damage',
      description: 'Ha vuelto con el cable cortado.',
    },
  });
  return {
    owner,
    renter,
    admin,
    item,
    reservationId,
    id: incident.id,
    token: await loginAs(admin.email),
    ownerToken: await loginAs('ana@rentit.test'),
  };
}

function get(path: string, token?: string) {
  const call = request(app).get(`/api/admin/incidencias${path}`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function resolve(id: string, token: string | undefined, body: unknown) {
  const call = request(app)
    .post(`/api/admin/incidencias/${id}/resolver`)
    .send(body as object);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function payment(reservationId: string) {
  return prisma.payment.findUniqueOrThrow({ where: { reservationId } });
}

function expectNoGatewayCalls() {
  for (const call of Object.values(gateway))
    expect(call).not.toHaveBeenCalled();
}

describe('acceso: solo un admin', () => {
  it('401 sin sesión', async () => {
    expect((await get('')).status).toBe(401);
    expect((await get(`/${UNKNOWN_ID}`)).status).toBe(401);
    expect((await resolve(UNKNOWN_ID, undefined, REFUND)).status).toBe(401);
  });

  it('403 si no es admin, aunque sea quien la abrió', async () => {
    const { id, ownerToken } = await setUp();

    for (const response of [
      await get('', ownerToken),
      await get(`/${id}`, ownerToken),
      await resolve(id, ownerToken, {}),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body).toEqual(ADMIN_ONLY);
    }
    expect(
      (await prisma.incident.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('open');
  });

  it('403 si el admin está bloqueado', async () => {
    const { id, admin, token } = await setUp();
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: 'blocked' },
    });

    expect([401, 403]).toContain((await resolve(id, token, REFUND)).status);
    expect(await prisma.incident.count({ where: { status: 'open' } })).toBe(1);
  });
});

describe('GET /api/admin/incidencias', () => {
  it('devuelve una lista vacía si no hay', async () => {
    const admin = await createTestAdmin();

    const response = await get('', await loginAs(admin.email));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ incidents: [] });
  });

  it('lleva el objeto, las personas, el tipo, la fecha y el estado', async () => {
    const { id, item, owner, renter, token } = await setUp();

    const response = await get('', token);

    expect(response.body.incidents).toEqual([
      {
        id,
        item: { id: item.id, title: item.title },
        owner: { id: owner.id, username: 'ana' },
        renter: { id: renter.id, username: 'bruno' },
        type: 'damage',
        createdAt: expect.any(String),
        status: 'open',
      },
    ]);
  });

  it('pone las abiertas primero y, dentro de cada estado, la más nueva arriba', async () => {
    const { id, owner, renter, admin, item, token } = await setUp();
    const add = async (hoursAgo: number, resolved: boolean) => {
      const reservation = await createTestReservation(item.id, renter.id, {
        status: 'finished',
      });
      const incident = await prisma.incident.create({
        data: {
          reservationId: reservation.id,
          openedById: owner.id,
          type: 'late_return',
          description: 'Otra.',
          createdAt: new Date(Date.now() - hoursAgo * HOUR),
          ...(resolved && {
            status: 'resolved' as const,
            decision: 'refund_renter' as const,
            resolutionComment: 'Ya está.',
            resolvedById: admin.id,
            resolvedAt: new Date(),
          }),
        },
      });
      return incident.id;
    };
    // La resuelta más nueva es posterior a todas las abiertas.
    await prisma.incident.update({
      where: { id },
      data: { createdAt: new Date(Date.now() - 3 * HOUR) },
    });
    const oldResolved = await add(5, true);
    const newResolved = await add(1, true);
    const newOpen = await add(2, false);

    const response = await get('', token);

    expect(
      response.body.incidents.map((incident: { id: string }) => incident.id),
    ).toEqual([newOpen, id, newResolved, oldResolved]);
  });
});

describe('GET /api/admin/incidencias/:id', () => {
  it('lleva además la descripción, las fotos de las dos fases y la resolución', async () => {
    const { id, reservationId, owner, token } = await setUp();
    await confirmDeliveryPhotos(reservationId, owner.id);
    await prisma.statePhoto.create({
      data: {
        reservationId,
        uploadedById: owner.id,
        phase: 'return',
        key: `reservas/${reservationId}/devolucion/prueba.jpg`,
        order: 1,
      },
    });

    const response = await get(`/${id}`, token);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id,
      status: 'open',
      description: 'Ha vuelto con el cable cortado.',
      resolution: null,
    });
    const photo = {
      id: expect.any(String),
      // Sin almacenamiento configurado en los tests.
      url: null,
      createdAt: expect.any(String),
    };
    expect(response.body.photos).toEqual({
      delivery: [photo],
      return: [photo],
    });
  });

  it('sin fotos, las dos listas van vacías', async () => {
    const { id, token } = await setUp();

    expect((await get(`/${id}`, token)).body.photos).toEqual({
      delivery: [],
      return: [],
    });
  });

  it.each([UNKNOWN_ID, 'no-es-un-uuid'])('404 con %s', async (id) => {
    const { token } = await setUp();

    const response = await get(`/${id}`, token);

    expect(response.status).toBe(404);
    expect(response.body).toEqual(NOT_FOUND);
  });
});

describe('POST /api/admin/incidencias/:id/resolver', () => {
  it('guarda la decisión, el comentario sin espacios sobrantes, quién y cuándo', async () => {
    const { id, admin, token } = await setUp();

    const response = await resolve(id, token, {
      ...REFUND,
      comment: '  No se ven daños.  ',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id,
      status: 'resolved',
      resolution: {
        decision: 'refund_renter',
        comment: 'No se ven daños.',
        resolvedAt: expect.any(String),
      },
    });
    expect(
      await prisma.incident.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      status: 'resolved',
      decision: 'refund_renter',
      resolvedById: admin.id,
    });
  });

  it.each<
    [string, object, Deposit, DepositStatus | null, keyof typeof gateway | null]
  >([
    [
      'devolver: retenida',
      REFUND,
      { depositStatus: 'held', depositReference: 'pi_fianza' },
      'released',
      'release',
    ],
    [
      'devolver: cobrada',
      REFUND,
      { depositStatus: 'collected', depositReference: 'pi_fianza' },
      'returned',
      'refund',
    ],
    [
      'devolver: pendiente',
      REFUND,
      { depositStatus: 'pending', rentalReference: 'pi_alquiler' },
      'released',
      null,
    ],
    [
      'dar: retenida',
      PAY,
      { depositStatus: 'held', depositReference: 'pi_fianza' },
      'charged',
      'capture',
    ],
    [
      'dar: cobrada',
      PAY,
      { depositStatus: 'collected', depositReference: 'pi_fianza' },
      'charged',
      null,
    ],
    [
      'dar: pendiente',
      PAY,
      { depositStatus: 'pending', rentalReference: 'pi_alquiler' },
      'charged',
      'authorizeDeposit',
    ],
    [
      'dar: pendiente de demo, sin pasarela',
      PAY,
      { depositStatus: 'pending' },
      'charged',
      null,
    ],
    [
      'devolver: cobrada de demo, sin pasarela',
      REFUND,
      { depositStatus: 'collected' },
      'returned',
      null,
    ],
    ['dar: sin fianza', PAY, { depositStatus: null }, null, null],
    [
      'devolver: ya liberada',
      REFUND,
      { depositStatus: 'released', depositReference: 'pi_fianza' },
      'released',
      null,
    ],
  ])('%s', async (_, body, deposit, expected, call) => {
    const { id, reservationId, token } = await setUp(deposit);

    const response = await resolve(id, token, body);

    expect(response.status).toBe(200);
    expect((await payment(reservationId)).depositStatus).toBe(expected);
    for (const [name, spy] of Object.entries(gateway)) {
      expect(spy, name).toHaveBeenCalledTimes(name === call ? 1 : 0);
    }
  });

  it('una fianza pendiente se cobra entera con la tarjeta del alquiler y guarda su referencia', async () => {
    const { id, reservationId, token } = await setUp({
      depositStatus: 'pending',
      rentalReference: 'pi_alquiler',
    });

    await resolve(id, token, PAY);

    expect(authorizeDeposit).toHaveBeenCalledWith('pi_alquiler', 3000, {
      capture: true,
      purpose: 'incident',
    });
    expect((await payment(reservationId)).depositReference).toBe('pi_nueva');
  });

  it.each([
    [
      'sin decisión',
      { comment: 'Algo.' },
      'decision',
      'Elige qué pasa con la fianza.',
    ],
    [
      'con una decisión desconocida',
      { decision: 'half', comment: 'Algo.' },
      'decision',
      'Elige qué pasa con la fianza.',
    ],
    [
      'sin comentario',
      { decision: 'pay_owner' },
      'comment',
      'Explica la decisión.',
    ],
    [
      'con el comentario en blanco',
      { decision: 'pay_owner', comment: '   ' },
      'comment',
      'Explica la decisión.',
    ],
    [
      'con el comentario demasiado largo',
      { decision: 'pay_owner', comment: 'a'.repeat(1001) },
      'comment',
      'Explica la decisión.',
    ],
    ['sin cuerpo', undefined, 'decision', 'Elige qué pasa con la fianza.'],
  ])('400 %s', async (_, body, field, error) => {
    const { id, token } = await setUp();

    const response = await resolve(id, token, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error, field });
    expectNoGatewayCalls();
  });

  it('admite un comentario de 1000 caracteres', async () => {
    const { id, token } = await setUp();

    const response = await resolve(id, token, {
      ...PAY,
      comment: 'a'.repeat(1000),
    });

    expect(response.status).toBe(200);
  });

  it.each([UNKNOWN_ID, 'no-es-un-uuid'])('404 con %s', async (id) => {
    const { token } = await setUp();

    const response = await resolve(id, token, REFUND);

    expect(response.status).toBe(404);
    expect(response.body).toEqual(NOT_FOUND);
  });

  it('409 si ya está resuelta, sin cambiar la decisión', async () => {
    const { id, reservationId, token } = await setUp();
    await resolve(id, token, REFUND);

    const response = await resolve(id, token, PAY);

    expect(response.status).toBe(409);
    expect(response.body).toEqual(ALREADY_RESOLVED);
    expect((await payment(reservationId)).depositStatus).toBe('released');
    expect(capture).not.toHaveBeenCalled();
  });

  it('si dos admins la resuelven a la vez, solo gana una decisión', async () => {
    const { id, reservationId, token } = await setUp();

    const responses = await Promise.all([
      resolve(id, token, REFUND),
      resolve(id, token, PAY),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { decision } = await prisma.incident.findUniqueOrThrow({
      where: { id },
    });
    const refunded = decision === 'refund_renter';
    expect((await payment(reservationId)).depositStatus).toBe(
      refunded ? 'released' : 'charged',
    );
    expect(release).toHaveBeenCalledTimes(refunded ? 1 : 0);
    expect(capture).toHaveBeenCalledTimes(refunded ? 0 : 1);
  });

  it.each([
    [
      'release',
      REFUND,
      { depositStatus: 'held', depositReference: 'pi_fianza' },
    ],
    [
      'refund',
      REFUND,
      { depositStatus: 'collected', depositReference: 'pi_fianza' },
    ],
    ['capture', PAY, { depositStatus: 'held', depositReference: 'pi_fianza' }],
    [
      'authorizeDeposit',
      PAY,
      { depositStatus: 'pending', rentalReference: 'pi_alquiler' },
    ],
  ] as [keyof typeof gateway, object, Deposit][])(
    '502 si falla %s: no cambia nada y se puede reintentar',
    async (name, body, deposit) => {
      const { id, reservationId, token } = await setUp(deposit);
      vi.mocked(gateway[name]).mockRejectedValueOnce(new Error('Stripe caído'));

      const response = await resolve(id, token, body);

      expect(response.status).toBe(502);
      expect(response.body).toEqual({
        error: 'No se ha podido mover la fianza. Inténtalo de nuevo.',
      });
      expect(
        await prisma.incident.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({ status: 'open', decision: null, resolvedAt: null });
      expect((await payment(reservationId)).depositStatus).toBe(
        deposit.depositStatus,
      );

      expect((await resolve(id, token, body)).status).toBe(200);
    },
  );

  it('una vez resuelta, leer «Mis solicitudes» no vuelve a mover la fianza', async () => {
    const { id, reservationId, token, ownerToken } = await setUp();
    await resolve(id, token, PAY);
    await prisma.delivery.update({
      where: { reservationId },
      data: { returnedAt: new Date(Date.now() - 49 * HOUR) },
    });

    await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect((await payment(reservationId)).depositStatus).toBe('charged');
    expect(release).not.toHaveBeenCalled();
    expect(refund).not.toHaveBeenCalled();
  });
});

describe('aviso de la campana al resolver (US-06.03)', () => {
  // Los avisos de esa reserva, de cada persona, como los ve en la campana.
  async function notices(reservationId: string) {
    return prisma.notification.findMany({
      where: { reservationId },
      orderBy: { userId: 'asc' },
    });
  }

  async function bell(email: string) {
    const response = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${await loginAs(email)}`);
    return response.body as {
      unreadCount: number;
      notifications: { type: string; message: string; link: string }[];
    };
  }

  it('si se devuelve la fianza, avisa a las dos personas con la decisión y el comentario', async () => {
    const { id, reservationId, token, owner, renter, admin, item } =
      await setUp();

    expect((await resolve(id, token, REFUND)).status).toBe(200);

    const sent = await notices(reservationId);
    expect(sent).toHaveLength(2);
    expect(sent.map(({ userId }) => userId).sort()).toEqual(
      [owner.id, renter.id].sort(),
    );
    expect(sent.some(({ userId }) => userId === admin.id)).toBe(false);

    const ownerBell = await bell('ana@rentit.test');
    expect(ownerBell.unreadCount).toBe(1);
    expect(ownerBell.notifications[0]).toMatchObject({
      type: 'incident_resolved',
      message: `Incidencia de ${item.title} resuelta: la fianza se devuelve a bruno. «No se ven daños.»`,
      link: `/mis-solicitudes?pestana=recibidas&solicitud=${reservationId}`,
    });
    const renterBell = await bell('bruno@rentit.test');
    expect(renterBell.notifications[0]).toMatchObject({
      type: 'incident_resolved',
      message: `Incidencia de ${item.title} resuelta: te devolvemos la fianza. «No se ven daños.»`,
      link: `/mis-solicitudes?pestana=enviadas&solicitud=${reservationId}`,
    });
  });

  it('si la fianza es para el propietario, cada uno lo lee desde su lado', async () => {
    const { id, reservationId, token, owner, renter, item } = await setUp();

    expect((await resolve(id, token, PAY)).status).toBe(200);

    const sent = await notices(reservationId);
    const byUser = Object.fromEntries(
      sent.map(({ userId, message }) => [userId, message]),
    );
    expect(byUser[owner.id]).toBe(
      `Incidencia de ${item.title} resuelta: la fianza es para ti. «El cable está cortado.»`,
    );
    expect(byUser[renter.id]).toBe(
      `Incidencia de ${item.title} resuelta: la fianza es para ana. «El cable está cortado.»`,
    );
  });

  it('no avisa a nadie si falla la pasarela, y avisa una sola vez al reintentar', async () => {
    const { id, reservationId, token } = await setUp();
    vi.mocked(release).mockRejectedValueOnce(new Error('Stripe caído'));

    expect((await resolve(id, token, REFUND)).status).toBe(502);
    expect(await notices(reservationId)).toHaveLength(0);

    expect((await resolve(id, token, REFUND)).status).toBe(200);
    expect(await notices(reservationId)).toHaveLength(2);
  });

  it('una incidencia ya resuelta (409) no vuelve a avisar', async () => {
    const { id, reservationId, token } = await setUp();
    await resolve(id, token, REFUND);

    expect((await resolve(id, token, PAY)).status).toBe(409);
    expect(await notices(reservationId)).toHaveLength(2);
  });

  it('si dos admins la resuelven a la vez, solo avisa la que gana', async () => {
    const { id, reservationId, token } = await setUp();

    await Promise.all([resolve(id, token, REFUND), resolve(id, token, PAY)]);

    expect(await notices(reservationId)).toHaveLength(2);
  });

  it('un comentario largo se recorta con «…» para caber en el aviso', async () => {
    const { id, reservationId, token, item } = await setUp();
    // Casi 1000, con emojis al principio: en el aviso cuentan como un carácter y no se parten.
    const comment = '😀'.repeat(10) + 'a'.repeat(975);

    expect((await resolve(id, token, { ...REFUND, comment })).status).toBe(200);

    for (const { message } of await notices(reservationId)) {
      const chars = Array.from(message);
      expect(chars).toHaveLength(300);
      expect(message.startsWith(`Incidencia de ${item.title} resuelta: `)).toBe(
        true,
      );
      expect(message).toContain('«😀😀😀😀😀😀😀😀😀😀a');
      expect(message.endsWith('a…»')).toBe(true);
    }
  });
});

describe('reglas de la base de datos', () => {
  it('una resuelta necesita los cuatro datos de la resolución', async () => {
    const { id } = await setUp();

    await expect(
      prisma.incident.update({ where: { id }, data: { status: 'resolved' } }),
    ).rejects.toThrow(/incidencia_resolucion_completa/);
  });

  it('una abierta no puede tener decisión, y el comentario no puede estar en blanco', async () => {
    const { id, admin } = await setUp();

    await expect(
      prisma.incident.update({
        where: { id },
        data: { decision: 'pay_owner' },
      }),
    ).rejects.toThrow(/incidencia_resolucion_completa/);
    await expect(
      prisma.incident.update({
        where: { id },
        data: {
          status: 'resolved',
          decision: 'pay_owner',
          resolutionComment: '  ',
          resolvedById: admin.id,
          resolvedAt: new Date(),
        },
      }),
    ).rejects.toThrow(/incidencia_comentario_no_vacio/);
  });
});
