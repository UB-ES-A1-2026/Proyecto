import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { withdrawReturnWithCode } from '../../src/repositories/lockerRepository.js';
import {
  IN_LOCKER_MESSAGE,
  NOT_NEXT_STEP_MESSAGE,
  NOT_PARTICIPANT_MESSAGE,
} from '../../src/services/deliveryTrackingService.js';
import {
  INVALID_CODE_MESSAGE,
  NOT_IN_LOCKER_MESSAGE,
  NOT_OWNER_CODE_MESSAGE,
} from '../../src/services/lockerCodeService.js';
import { sendMail } from '../../src/services/mailGateway.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Recuperar mi objeto del armario con el código QR (US-05.09, #593 · tarea #679): el código de
// US-05.07 en la vuelta, con los papeles cambiados. Contrato en el comentario de Kai en #593. Desde
// el bug #738, dejar el objeto ya finaliza el alquiler: abrir con el código solo lo saca (y, en los
// objetos dejados antes del arreglo, con el alquiler aún en curso, lo finaliza como antes).
// Tarea #679: tests de la API. Generado con asistencia de IA – revisado por Alex, 14/12/2026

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

const HOUR_MS = 60 * 60 * 1000;
const POINT_NAME = 'Biblioteca Poblenou - Manuel Arranz';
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

const askCode = (id: string, token: string) =>
  authed('post', `/api/entregas/${id}/taquilla/codigo`, token);
const askLocker = (id: string, token: string) =>
  authed('post', `/api/entregas/${id}/taquilla`, token);
const deposit = (id: string, token: string) =>
  authed('post', `/api/entregas/${id}/taquilla/depositada`, token);
const withdraw = (id: string, token: string) =>
  authed('post', `/api/entregas/${id}/taquilla/recogida`, token);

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

function savedReservation(id: string) {
  return prisma.reservation.findUniqueOrThrow({
    where: { id },
    include: { delivery: true },
  });
}

// Un alquiler «En curso» en la Biblioteca Poblenou: el arrendatario ya tiene el objeto. Con
// `deposited`, lo ha devuelto en la taquilla por la API (desde #738 queda «Finalizada»); con
// `legacy`, como quedaban los dejados antes del #738: dentro y con el alquiler aún en curso.
async function setUp({
  deposited = true,
  legacy = false,
}: { deposited?: boolean; legacy?: boolean } = {}) {
  const owner = await newUser();
  const renter = await newUser();
  const point = await prisma.pickupPoint.findFirstOrThrow({
    where: { name: POINT_NAME },
  });
  const item = await createTestItem(owner.user.id, {
    pickupPointDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.user.id, {
    status: 'in_progress',
  });
  const id = reservation.id;
  await prisma.reservation.update({
    where: { id },
    data: {
      deliveryMode: 'pickup_point',
      delivery: {
        create: {
          pickupPointId: point.id,
          status: 'delivered',
          deliveredAt: new Date(Date.now() - 24 * HOUR_MS),
        },
      },
    },
  });
  const delivery = await prisma.delivery.findUniqueOrThrow({
    where: { reservationId: id },
  });
  if (deposited || legacy) {
    expect((await askLocker(id, renter.token)).status).toBe(200);
  }
  if (legacy) {
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { depositedAt: new Date(Date.now() - HOUR_MS) },
    });
  } else if (deposited) {
    expect((await deposit(id, renter.token)).status).toBe(200);
  }
  vi.mocked(publish).mockClear();
  vi.mocked(sendMail).mockClear();
  return {
    id,
    item,
    point,
    delivery,
    owner: owner.user,
    renter: renter.user,
    ownerToken: owner.token,
    renterToken: renter.token,
  };
}

const INVALID = { error: INVALID_CODE_MESSAGE, field: 'code' };

describe('POST /api/entregas/:id/taquilla/codigo en la vuelta', () => {
  it('da al propietario un código XXXX-XXXX de la taquilla de la vuelta y solo guarda su hash', async () => {
    const { id, point, delivery, ownerToken } = await setUp();

    const response = await askCode(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: expect.stringMatching(CODE_FORMAT),
      expiresAt: expect.any(String),
      locker: {
        number: 1,
        pickupPoint: { id: point.id, name: POINT_NAME, address: point.address },
      },
    });
    const use = await lockerUse(delivery.id);
    expect(use.leg).toBe('inbound');
    expect(use.codeHash).toMatch(/^\$2[aby]\$/);
    expect(use.codeExpiresAt?.toISOString()).toBe(response.body.expiresAt);
  });

  it('solo el propietario: quien alquila y el rider reciben 403, y quien no es de la reserva también', async () => {
    const { id, delivery, renterToken } = await setUp();
    const rider = await newUser();
    const stranger = await newUser();
    await prisma.delivery.update({
      where: { id: delivery.id },
      data: { riderId: rider.user.id },
    });

    const asRenter = await askCode(id, renterToken);
    const asRider = await askCode(id, rider.token);
    const asStranger = await askCode(id, stranger.token);

    for (const response of [asRenter, asRider]) {
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_OWNER_CODE_MESSAGE });
    }
    expect(asStranger.status).toBe(403);
    expect(asStranger.body).toEqual({ error: NOT_PARTICIPANT_MESSAGE });
    expect((await lockerUse(delivery.id)).codeHash).toBeNull();
  });

  it('409 sin el objeto dentro: sin taquilla o con la taquilla solo pedida', async () => {
    const { id, ownerToken, renterToken } = await setUp({ deposited: false });

    const without = await askCode(id, ownerToken);
    await askLocker(id, renterToken);
    const onlyAssigned = await askCode(id, ownerToken);

    for (const response of [without, onlyAssigned]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NOT_IN_LOCKER_MESSAGE });
    }
  });

  it('409 con el alquiler finalizado y el objeto ya fuera del armario', async () => {
    const { id, point, ownerToken } = await setUp();
    const { code } = (await askCode(id, ownerToken)).body;
    expect((await open(point.id, code)).status).toBe(200);

    const response = await askCode(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_NEXT_STEP_MESSAGE });
  });

  it('también con un objeto dejado antes del bug #738 (alquiler aún en curso)', async () => {
    const { id, ownerToken, renterToken } = await setUp({ legacy: true });

    expect((await askCode(id, ownerToken)).status).toBe(200);
    expect((await askCode(id, renterToken)).body).toEqual({
      error: NOT_OWNER_CODE_MESSAGE,
    });
  });
});

describe('POST /api/armarios/:pickupPointId/abrir con un código de la vuelta', () => {
  it('saca el objeto: taquilla libre y sin código, el alquiler sigue finalizado desde el depósito, aviso y entrega.estado', async () => {
    const { id, point, delivery, item, owner, renter, ownerToken } =
      await setUp();
    const before = await savedReservation(id);
    expect(before.status).toBe('finished');
    const { code } = (await askCode(id, ownerToken)).body;

    const response = await open(point.id, code);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      lockerNumber: 1,
      pickupPoint: { name: POINT_NAME },
    });
    const after = await savedReservation(id);
    expect(after.status).toBe('finished');
    // Las 48 h cuentan desde el depósito (#738): abrir no cambia la hora de la devolución.
    expect(after.delivery?.returnedAt).toEqual(before.delivery?.returnedAt);
    expect(await lockerUse(delivery.id)).toMatchObject({
      leg: 'inbound',
      active: null,
      withdrawnAt: expect.any(Date),
      codeHash: null,
      codeExpiresAt: null,
    });
    expect(
      await prisma.notification.findMany({
        where: { reservationId: id, userId: renter.id },
        select: { type: true, message: true },
      }),
    ).toEqual([
      {
        type: 'delivery_status',
        message: `${owner.username} ya ha recogido ${item.title}`,
      },
    ]);
    expect(publish).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({ reservationId: id, status: 'finished' }),
    );
    // Sin correo, como la recogida de la vuelta; y el código no sale en ningún sitio.
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(publish).mock.calls)).not.toContain(code);
    // El propietario ya no ve la taquilla y no queda nada que recoger.
    expect(
      (await authed('get', `/api/entregas/${id}`, ownerToken)).body.locker,
    ).toBeNull();
  });

  it('con un objeto dejado antes del bug #738, abrir finaliza el alquiler, como la recogida de antes', async () => {
    const { id, point, delivery, ownerToken } = await setUp({ legacy: true });
    const { code } = (await askCode(id, ownerToken)).body;

    expect((await open(point.id, code)).status).toBe(200);

    const after = await savedReservation(id);
    expect(after.status).toBe('finished');
    expect(after.delivery?.returnedAt).toEqual(
      (await lockerUse(delivery.id)).withdrawnAt,
    );
  });

  it('no valen un código de la vuelta caducado ni uno sustituido por otro', async () => {
    const { id, point, delivery, ownerToken } = await setUp();
    const first = (await askCode(id, ownerToken)).body.code;
    const second = (await askCode(id, ownerToken)).body.code;

    const replaced = await open(point.id, first);
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { codeExpiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await open(point.id, second);

    for (const response of [replaced, expired]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual(INVALID);
    }
    expect((await lockerUse(delivery.id)).withdrawnAt).toBeNull();
  });

  it('el código de la ida ya usado no abre la taquilla de la vuelta', async () => {
    // Ida en el armario: el propietario lo deja y quien alquila lo saca con su código.
    const owner = await newUser();
    const renter = await newUser();
    const point = await prisma.pickupPoint.findFirstOrThrow({
      where: { name: POINT_NAME },
    });
    const item = await createTestItem(owner.user.id, {
      pickupPointDelivery: true,
    });
    const { id } = await createTestReservation(item.id, renter.user.id, {
      status: 'paid',
    });
    await prisma.reservation.update({
      where: { id },
      data: {
        deliveryMode: 'pickup_point',
        delivery: { create: { pickupPointId: point.id } },
      },
    });
    await confirmDeliveryPhotos(id, owner.user.id);
    await askLocker(id, owner.token);
    await deposit(id, owner.token);
    const outboundCode = (await askCode(id, renter.token)).body.code;
    expect((await open(point.id, outboundCode)).status).toBe(200);
    // Vuelta: quien alquila lo devuelve en la misma taquilla 1.
    await askLocker(id, renter.token);
    expect((await deposit(id, renter.token)).status).toBe(200);

    const reused = await open(point.id, outboundCode);

    expect(reused.status).toBe(400);
    expect(reused.body).toEqual(INVALID);
    const inbound = await prisma.lockerUse.findFirstOrThrow({
      where: { delivery: { reservationId: id }, leg: 'inbound' },
    });
    expect(inbound.withdrawnAt).toBeNull();
    // Con el código de la vuelta, sí.
    const returnCode = (await askCode(id, owner.token)).body.code;
    expect((await open(point.id, returnCode)).status).toBe(200);
  });

  it('muchas peticiones a la vez con el mismo código: solo una abre y sale un solo aviso', async () => {
    const { id, point, delivery, renter, ownerToken } = await setUp();
    const { code } = (await askCode(id, ownerToken)).body;

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => open(point.id, code)),
    );

    expect(responses.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(
      responses.filter(({ status }) => status === 400 || status === 429),
    ).toHaveLength(3);
    expect((await lockerUse(delivery.id)).withdrawnAt).not.toBeNull();
    expect(
      await prisma.notification.count({
        where: { reservationId: id, userId: renter.id },
      }),
    ).toBe(1);
  });

  // Igual que en la ida (#668): si entre la comprobación con bcrypt y la retirada se pide otro
  // código, el hash cambia y el viejo ya no abre.
  it('un código sustituido entre la comprobación y la retirada no abre', async () => {
    const { id, delivery, ownerToken } = await setUp({ legacy: true });
    await askCode(id, ownerToken);
    const staleHash = (await lockerUse(delivery.id)).codeHash!;
    await askCode(id, ownerToken);

    const opened = await withdrawReturnWithCode(
      (await lockerUse(delivery.id)).id,
      id,
      new Date(),
      staleHash,
    );

    expect(opened).toBe(false);
    expect((await lockerUse(delivery.id)).withdrawnAt).toBeNull();
    expect((await savedReservation(id)).status).toBe('in_progress');
  });
});

describe('POST /api/entregas/:id/taquilla/recogida con el objeto en la taquilla de la vuelta', () => {
  it('responde 409: se saca con el código, y no cambia nada', async () => {
    for (const legacy of [false, true]) {
      const { id, delivery, ownerToken } = await setUp({ legacy });
      const before = await savedReservation(id);

      const response = await withdraw(id, ownerToken);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: IN_LOCKER_MESSAGE });
      expect((await lockerUse(delivery.id)).withdrawnAt).toBeNull();
      expect((await savedReservation(id)).status).toBe(before.status);
    }
  });

  it('en la ida cancelada con el objeto dentro sigue sacándolo', async () => {
    const owner = await newUser();
    const renter = await newUser();
    const point = await prisma.pickupPoint.findFirstOrThrow({
      where: { name: POINT_NAME },
    });
    const item = await createTestItem(owner.user.id, {
      pickupPointDelivery: true,
    });
    const { id } = await createTestReservation(item.id, renter.user.id, {
      status: 'paid',
    });
    await prisma.reservation.update({
      where: { id },
      data: {
        deliveryMode: 'pickup_point',
        delivery: { create: { pickupPointId: point.id } },
      },
    });
    await confirmDeliveryPhotos(id, owner.user.id);
    await askLocker(id, owner.token);
    await deposit(id, owner.token);
    await authed('post', `/api/reservas/${id}/cancelar`, renter.token);

    const response = await withdraw(id, owner.token);

    expect(response.status).toBe(200);
    expect(response.body.locker).toBeNull();
  });
});
