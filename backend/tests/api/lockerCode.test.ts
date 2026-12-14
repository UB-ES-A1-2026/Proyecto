import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  IN_LOCKER_MESSAGE,
  NOT_PAID_MESSAGE,
  NOT_PARTICIPANT_MESSAGE,
} from '../../src/services/deliveryTrackingService.js';
import { withdrawOutboundWithCode } from '../../src/repositories/lockerRepository.js';
import {
  MAX_LOCKER_FAILURES,
  MAX_LOCKER_POINT_FAILURES,
} from '../../src/services/lockerAttempts.js';
import {
  INVALID_CODE_MESSAGE,
  LOCKER_NOT_FOUND_MESSAGE,
  NOT_IN_LOCKER_MESSAGE,
  NOT_RENTER_CODE_MESSAGE,
  TOO_MANY_ATTEMPTS_MESSAGE,
} from '../../src/services/lockerCodeService.js';
import { sendMail } from '../../src/services/mailGateway.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Recoger el objeto del armario con el código QR (US-05.07, #591 · tarea #668): un test por cada
// caso del contrato de Kai en #591.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});
vi.mock('../../src/services/mailGateway.js', () => ({
  sendMail: vi.fn(async () => {}),
}));

const POINT_NAME = 'Biblioteca Jaume Fuster';
const OTHER_POINT_NAME = 'Mercat de Sant Antoni';
const CODE_FORMAT =
  /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

let userCount = 0;

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
  vi.mocked(sendMail).mockClear();
  userCount = 0;
});

async function newUser() {
  userCount += 1;
  const user = await createTestUser({
    username: `vecino${userCount}`,
    email: `vecino${userCount}@rentit.test`,
  });
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password: TEST_PASSWORD });
  return { user, token: login.body.token as string };
}

function authed(method: 'get' | 'post', path: string, token: string) {
  return request(app)[method](path).set('Authorization', `Bearer ${token}`);
}

// Una reserva pagada con entrega en el punto, las fotos confirmadas y, si `deposited`, el objeto ya
// dentro de la taquilla que le toque (pedida y confirmada por la API, como en la app).
async function setUp({
  pointName = POINT_NAME,
  deposited = true,
}: { pointName?: string; deposited?: boolean } = {}) {
  const owner = await newUser();
  const renter = await newUser();
  const point = await prisma.pickupPoint.findFirstOrThrow({
    where: { name: pointName },
  });
  const item = await createTestItem(owner.user.id, {
    pickupPointDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.user.id, {
    status: 'paid',
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: 'pickup_point',
      delivery: { create: { pickupPointId: point.id } },
    },
  });
  await confirmDeliveryPhotos(reservation.id, owner.user.id);
  if (deposited) {
    const id = reservation.id;
    expect(
      (await authed('post', `/api/entregas/${id}/taquilla`, owner.token))
        .status,
    ).toBe(200);
    expect(
      (
        await authed(
          'post',
          `/api/entregas/${id}/taquilla/depositada`,
          owner.token,
        )
      ).status,
    ).toBe(200);
  }
  const delivery = await prisma.delivery.findUniqueOrThrow({
    where: { reservationId: reservation.id },
  });
  return {
    id: reservation.id,
    item,
    point,
    delivery,
    owner: owner.user,
    renter: renter.user,
    ownerToken: owner.token,
    renterToken: renter.token,
  };
}

const askCode = (id: string, token: string) =>
  authed('post', `/api/entregas/${id}/taquilla/codigo`, token);

function open(pointId: string, code: unknown, ip?: string) {
  const test = request(app).post(`/api/armarios/${pointId}/abrir`);
  if (ip) test.set('X-Forwarded-For', ip);
  return test.send({ code });
}

function lockerUse(deliveryId: string) {
  return prisma.lockerUse.findFirstOrThrow({
    where: { deliveryId },
    orderBy: { assignedAt: 'desc' },
  });
}

const INVALID = { error: INVALID_CODE_MESSAGE, field: 'code' };

describe('POST /api/entregas/:id/taquilla/codigo', () => {
  it('da al arrendatario un código XXXX-XXXX que vale 30 minutos y solo guarda su hash', async () => {
    const { id, point, delivery, renterToken } = await setUp();
    const before = Date.now();

    const response = await askCode(id, renterToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: expect.stringMatching(CODE_FORMAT),
      expiresAt: expect.any(String),
      locker: {
        number: 1,
        pickupPoint: { id: point.id, name: POINT_NAME, address: point.address },
      },
    });
    const expiresAt = new Date(response.body.expiresAt).getTime();
    expect(expiresAt - before).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000);
    expect(expiresAt - before).toBeLessThanOrEqual(30 * 60 * 1000 + 5000);
    const use = await lockerUse(delivery.id);
    expect(use.codeHash).toMatch(/^\$2[aby]\$/);
    expect(use.codeHash).not.toContain(response.body.code.replace('-', ''));
    expect(use.codeExpiresAt?.toISOString()).toBe(response.body.expiresAt);
  });

  it('solo el arrendatario: el propietario recibe 403 y quien no es de la reserva, 403', async () => {
    const { id, ownerToken } = await setUp();
    const stranger = await newUser();

    const asOwner = await askCode(id, ownerToken);
    const asStranger = await askCode(id, stranger.token);

    expect(asOwner.status).toBe(403);
    expect(asOwner.body).toEqual({ error: NOT_RENTER_CODE_MESSAGE });
    expect(asStranger.status).toBe(403);
    expect(asStranger.body).toEqual({ error: NOT_PARTICIPANT_MESSAGE });
  });

  it('409 sin el objeto dentro: sin taquilla o con la taquilla solo guardada', async () => {
    const { id, ownerToken, renterToken } = await setUp({ deposited: false });

    const without = await askCode(id, renterToken);
    await authed('post', `/api/entregas/${id}/taquilla`, ownerToken);
    const onlyAssigned = await askCode(id, renterToken);

    for (const response of [without, onlyAssigned]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NOT_IN_LOCKER_MESSAGE });
    }
  });

  it('409 con la reserva cancelada, aunque el objeto siga dentro', async () => {
    const { id, renterToken } = await setUp();
    await authed('post', `/api/reservas/${id}/cancelar`, renterToken);

    const response = await askCode(id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_PAID_MESSAGE });
  });
});

describe('POST /api/armarios/:pickupPointId/abrir', () => {
  it('con el código bueno abre la taquilla: entregada, en curso, aviso y correo al propietario', async () => {
    const { id, point, delivery, item, owner, renter, renterToken } =
      await setUp();
    const { code } = (await askCode(id, renterToken)).body;
    vi.mocked(publish).mockClear();

    const response = await open(point.id, code);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      lockerNumber: 1,
      pickupPoint: { name: POINT_NAME },
    });
    const updated = await prisma.reservation.findUniqueOrThrow({
      where: { id },
      include: { delivery: true },
    });
    expect(updated.status).toBe('in_progress');
    expect(updated.delivery?.status).toBe('delivered');
    expect(updated.delivery?.deliveredAt).toBeInstanceOf(Date);
    expect(await lockerUse(delivery.id)).toMatchObject({
      active: null,
      withdrawnAt: expect.any(Date),
      codeHash: null,
      codeExpiresAt: null,
    });
    expect(
      await prisma.notification.findMany({
        // El del arrendatario es el de «ya está en el armario» (#646).
        where: { reservationId: id, userId: owner.id },
        select: { userId: true, message: true },
      }),
    ).toEqual([
      {
        userId: owner.id,
        message: `${renter.username} ya tiene tu ${item.title}`,
      },
    ]);
    expect(vi.mocked(sendMail)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendMail).mock.calls[0]?.[0]).toMatchObject({
      kind: 'received',
    });
    // Ni el aviso ni el correo llevan el código.
    expect(JSON.stringify(vi.mocked(sendMail).mock.calls)).not.toContain(code);
    expect(publish).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({ reservationId: id, status: 'delivered' }),
    );
  });

  it('da igual minúsculas, sin guion y con espacios', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body as {
      code: string;
    };
    const typed =
      ` ${code.slice(0, 2)} ${code.slice(2).replace('-', '')} `.toLowerCase();

    const response = await open(point.id, typed);

    expect(response.status).toBe(200);
  });

  it('un código ya usado no vuelve a abrir', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;
    expect((await open(point.id, code)).status).toBe(200);

    const again = await open(point.id, code);

    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID);
  });

  it('no valen un código caducado, uno sustituido por otro ni uno de otro punto', async () => {
    const { id, point, delivery, renterToken } = await setUp();
    const other = await setUp({ pointName: OTHER_POINT_NAME });
    const first = (await askCode(id, renterToken)).body.code;
    const second = (await askCode(id, renterToken)).body.code;
    const otherCode = (await askCode(other.id, other.renterToken)).body.code;

    const replaced = await open(point.id, first);
    const fromOtherPoint = await open(point.id, otherCode);
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { codeExpiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await open(point.id, second);

    for (const response of [replaced, fromOtherPoint, expired]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual(INVALID);
    }
    expect(
      (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('paid');
  });

  it('un formato incorrecto da el mismo 400', async () => {
    const { point } = await setUp({ deposited: false });

    for (const code of ['ABC', 'O0O0-I1I1', 12345678, undefined]) {
      const response = await open(point.id, code);
      expect(response.status).toBe(400);
      expect(response.body).toEqual(INVALID);
    }
  });

  it('con la reserva cancelada, el código ya no abre', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;
    await authed('post', `/api/reservas/${id}/cancelar`, renterToken);

    const response = await open(point.id, code);

    expect(response.status).toBe(400);
    expect(response.body).toEqual(INVALID);
  });

  it('si llegan dos peticiones a la vez con el mismo código, solo una abre', async () => {
    const { id, point, owner, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    const responses = await Promise.all([
      open(point.id, code),
      open(point.id, code),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(
      await prisma.notification.count({
        where: { reservationId: id, userId: owner.id },
      }),
    ).toBe(1);
  });

  // Revisión de seguridad de #668: la comprobación con bcrypt y la retirada son dos pasos. Si entre
  // medias se pide un código nuevo, el hash cambia y el código viejo ya no puede abrir.
  it('un código sustituido entre la comprobación y la retirada no abre', async () => {
    const { id, point, delivery, renterToken } = await setUp();
    const first = (await askCode(id, renterToken)).body.code as string;
    const staleHash = (await lockerUse(delivery.id)).codeHash!;
    await askCode(id, renterToken);

    const opened = await withdrawOutboundWithCode(
      (await lockerUse(delivery.id)).id,
      id,
      new Date(),
      staleHash,
    );

    expect(opened).toBe(false);
    expect((await lockerUse(delivery.id)).withdrawnAt).toBeNull();
    expect(
      (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('paid');
    // Con el código viejo escrito en la pantalla tampoco abre.
    expect((await open(point.id, first)).status).toBe(400);
  });

  it('muchas peticiones a la vez con el mismo código: solo una abre y la reserva pasa a «En curso» una vez', async () => {
    const { id, point, delivery, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => open(point.id, code)),
    );

    expect(responses.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(
      responses.filter(({ status }) => status === 400 || status === 429),
    ).toHaveLength(3);
    expect((await lockerUse(delivery.id)).withdrawnAt).not.toBeNull();
    expect(
      (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('in_progress');
  });

  it('404 si el armario no existe', async () => {
    for (const pointId of [
      '00000000-0000-4000-8000-000000000000',
      'no-es-un-uuid',
    ]) {
      const response = await open(pointId, 'ABCD-EFGH');
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: LOCKER_NOT_FOUND_MESSAGE });
    }
  });
});

describe('límite de intentos del armario', () => {
  it('tras 5 fallos desde la misma IP en el mismo armario da 429, aunque el código sea el bueno', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      expect((await open(point.id, 'AAAA-AAAA')).status).toBe(400);
    }
    const blocked = await open(point.id, code);

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: TOO_MANY_ATTEMPTS_MESSAGE });
    expect(
      (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('paid');
  });

  it('el bloqueo es de ese armario: en otro armario se sigue pudiendo abrir', async () => {
    const { point } = await setUp({ deposited: false });
    const other = await setUp({ pointName: OTHER_POINT_NAME });
    const { code } = (await askCode(other.id, other.renterToken)).body;

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await open(point.id, 'AAAA-AAAA');
    }

    expect((await open(point.id, 'AAAA-AAAA')).status).toBe(429);
    expect((await open(other.point.id, code)).status).toBe(200);
  });

  // Con `trust proxy` a 1 (src/app.ts), la IP es la que añade el proxy de Render al final de
  // X-Forwarded-For: cada cliente tiene su contador y no puede cambiarlo enviando la cabecera.
  it('detrás del proxy, cada IP tiene su contador y no se puede falsear con X-Forwarded-For', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await open(point.id, 'AAAA-AAAA', '203.0.113.1');
    }

    expect((await open(point.id, 'AAAA-AAAA', '203.0.113.1')).status).toBe(429);
    // El cliente pone otra IP delante, pero Render añade la real al final.
    expect(
      (await open(point.id, code, '198.51.100.7, 203.0.113.1')).status,
    ).toBe(429);
    expect((await open(point.id, code, '203.0.113.2')).status).toBe(200);
  });

  // Revisión de seguridad de #668: los intentos están en la BD y se apuntan antes de mirar el código,
  // así que peticiones a la vez no se cuelan por encima del límite.
  it('con muchas peticiones a la vez desde la misma IP, solo pasan 5 a mirar el código', async () => {
    const { point } = await setUp();

    const responses = await Promise.all(
      Array.from({ length: 12 }, () =>
        open(point.id, 'AAAA-AAAA', '203.0.113.9'),
      ),
    );

    // Nunca más de 5 llegan a mirar el código (alguna de más puede salir bloqueada si coincide con las
    // demás en el mismo instante: es lo seguro).
    const statuses = responses.map(({ status }) => status);
    const checked = statuses.filter((status) => status === 400).length;
    expect(checked).toBeGreaterThanOrEqual(1);
    expect(checked).toBeLessThanOrEqual(MAX_LOCKER_FAILURES);
    expect(checked + statuses.filter((status) => status === 429).length).toBe(
      12,
    );
    // Solo se guardan los fallos: las bloqueadas no cuentan.
    expect(await prisma.lockerAttempt.count()).toBe(checked);
  });

  it('cambiar de IP no da intentos nuevos: el armario entero se bloquea tras 30 fallos', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    for (let attempt = 1; attempt <= MAX_LOCKER_POINT_FAILURES; attempt += 1) {
      expect(
        (await open(point.id, 'AAAA-AAAA', `198.51.100.${attempt}`)).status,
      ).toBe(400);
    }

    expect((await open(point.id, code, '192.0.2.200')).status).toBe(429);
  });

  it('los fallos están en la BD, no en memoria: siguen ahí sin que el proceso los recuerde', async () => {
    const { point } = await setUp();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await open(point.id, 'AAAA-AAAA', '203.0.113.5');
    }

    expect(
      await prisma.lockerAttempt.count({
        where: { pickupPointId: point.id, ip: '203.0.113.5' },
      }),
    ).toBe(5);
    expect((await open(point.id, 'AAAA-AAAA', '203.0.113.5')).status).toBe(429);
  });

  it('un acierto no borra los fallos anteriores', async () => {
    const { id, point, renterToken } = await setUp();
    const { code } = (await askCode(id, renterToken)).body;

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await open(point.id, 'AAAA-AAAA');
    }
    expect((await open(point.id, code)).status).toBe(200);
    expect((await open(point.id, 'AAAA-AAAA')).status).toBe(400);

    expect((await open(point.id, 'AAAA-AAAA')).status).toBe(429);
  });
});

describe('GET /api/armarios y el seguimiento', () => {
  it('lista los puntos de recogida por nombre, sin sesión', async () => {
    const response = await request(app).get('/api/armarios');

    expect(response.status).toBe(200);
    const names = (response.body as { name: string }[]).map(({ name }) => name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(response.body).toContainEqual({
      id: expect.any(String),
      name: POINT_NAME,
      address: 'Plaça de Lesseps, 20-22',
    });
  });

  it('locker.pickupPoint lleva el id y «Ya tengo el objeto» da 409 con el objeto dentro', async () => {
    const { id, point, renterToken } = await setUp();

    const tracking = await authed('get', `/api/entregas/${id}`, renterToken);
    const received = await authed(
      'post',
      `/api/entregas/${id}/recibida`,
      renterToken,
    );

    expect(tracking.body.locker.pickupPoint).toEqual({
      id: point.id,
      name: POINT_NAME,
      address: point.address,
    });
    expect(received.status).toBe(409);
    expect(received.body).toEqual({ error: IN_LOCKER_MESSAGE });
  });
});
