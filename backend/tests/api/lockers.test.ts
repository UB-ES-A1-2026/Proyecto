import type { DeliveryMode } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  ALREADY_DEPOSITED_MESSAGE,
  CANNOT_CHANGE_MESSAGE,
  NO_LOCKER_MESSAGE,
  NO_PHOTOS_MESSAGE,
  NOT_OWNER_MESSAGE,
  NOT_OWNER_WITHDRAW_MESSAGE,
  NOT_PICKUP_POINT_MESSAGE,
  NOT_RENTER_MESSAGE,
  noFreeLockerMessage,
} from '../../src/services/lockerService.js';
import {
  NOT_NEXT_STEP_MESSAGE,
  NOT_PAID_MESSAGE,
  NOT_PARTICIPANT_MESSAGE,
} from '../../src/services/deliveryTrackingService.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation, dayInSpain } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Armario del punto de recogida (US-05.03, #68 · tarea #646): un test por cada caso del contrato.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

// El canal en tiempo real de verdad, pero espiado: así se comprueba a quién avisa.
vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

const HOUR_MS = 60 * 60 * 1000;
const POINT_NAME = 'Biblioteca Jaume Fuster';

let userCount = 0;

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
  userCount = 0;
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

async function newUser() {
  userCount += 1;
  const user = await createTestUser({
    username: `vecino${userCount}`,
    email: `vecino${userCount}@rentit.test`,
  });
  return { user, token: await loginAs(user.email) };
}

// Una reserva pagada con entrega en la Biblioteca Jaume Fuster y las fotos de la entrega
// confirmadas. Cada llamada crea su propietario y su arrendatario.
async function setUp(
  mode: DeliveryMode = 'pickup_point',
  { photos = true }: { photos?: boolean } = {},
) {
  const owner = await newUser();
  const renter = await newUser();
  const point = await prisma.pickupPoint.findFirstOrThrow({
    where: { name: POINT_NAME },
  });
  const item = await createTestItem(owner.user.id, {
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: true,
  });
  // Empieza hoy: el objeto solo se entrega desde la fecha de inicio (bug #737).
  const reservation = await createTestReservation(item.id, renter.user.id, {
    status: 'paid',
    startDate: dayInSpain(0),
    endDate: dayInSpain(2),
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create: mode === 'pickup_point' ? { pickupPointId: point.id } : {},
      },
    },
  });
  if (photos) await confirmDeliveryPhotos(reservation.id, owner.user.id);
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

function call(
  method: 'post' | 'delete',
  path: string,
  token?: string,
): request.Test {
  const test = request(app)[method](`/api/entregas/${path}`);
  return token ? test.set('Authorization', `Bearer ${token}`) : test;
}

const askLocker = (id: string, token?: string) =>
  call('post', `${id}/taquilla`, token);
const deposit = (id: string, token?: string) =>
  call('post', `${id}/taquilla/depositada`, token);
const release = (id: string, token?: string) =>
  call('delete', `${id}/taquilla`, token);
const withdraw = (id: string, token?: string) =>
  call('post', `${id}/taquilla/recogida`, token);

function track(id: string, token: string) {
  return request(app)
    .get(`/api/entregas/${id}`)
    .set('Authorization', `Bearer ${token}`);
}

// Ocupa la taquilla `number` del punto con otra entrega, como si otro propietario la hubiera pedido.
async function occupyLocker(
  number: number,
  { expiresInMs = HOUR_MS }: { expiresInMs?: number } = {},
) {
  const other = await setUp();
  const locker = await prisma.locker.findFirstOrThrow({
    where: { pickupPointId: other.point.id, number },
  });
  const assignedAt = new Date(Date.now() - 3 * HOUR_MS);
  return prisma.lockerUse.create({
    data: {
      lockerId: locker.id,
      deliveryId: other.delivery.id,
      leg: 'outbound',
      assignedAt,
      expiresAt: new Date(Date.now() + expiresInMs),
    },
  });
}

function lockerUses(deliveryId: string) {
  return prisma.lockerUse.findMany({
    where: { deliveryId },
    orderBy: { assignedAt: 'asc' },
    include: { locker: true },
  });
}

describe('taquillas de la migración', () => {
  it('cada punto de recogida tiene sus 4 taquillas, que resetDb() conserva', async () => {
    const points = await prisma.pickupPoint.findMany({
      include: { lockers: { orderBy: { number: 'asc' } } },
    });

    expect(points.length).toBeGreaterThanOrEqual(6);
    for (const point of points) {
      expect(point.lockers.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
    }
  });
});

describe('POST /api/entregas/:id/taquilla', () => {
  it('guarda al propietario la taquilla 1 durante 2 horas y se la enseña en el seguimiento', async () => {
    const { id, delivery, point, ownerToken } = await setUp();
    const before = Date.now();

    const response = await askLocker(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('owner');
    expect(response.body.status).toBe('pending');
    expect(response.body.reservationStatus).toBe('paid');
    expect(response.body.locker).toEqual({
      leg: 'outbound',
      number: 1,
      pickupPoint: { name: POINT_NAME, address: point.address },
      assignedAt: expect.any(String),
      expiresAt: expect.any(String),
      depositedAt: null,
    });
    const assignedAt = new Date(response.body.locker.assignedAt).getTime();
    expect(assignedAt).toBeGreaterThanOrEqual(before - 1000);
    expect(
      new Date(response.body.locker.expiresAt).getTime() - assignedAt,
    ).toBe(2 * HOUR_MS);
    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({ leg: 'outbound', active: true });
  });

  it('pedirla otra vez devuelve la misma taquilla y no guarda otra', async () => {
    const { id, delivery, ownerToken } = await setUp();
    await askLocker(id, ownerToken);

    const again = await askLocker(id, ownerToken);

    expect(again.status).toBe(200);
    expect(again.body.locker.number).toBe(1);
    expect(await lockerUses(delivery.id)).toHaveLength(1);
  });

  it('da la libre de número más bajo', async () => {
    await occupyLocker(1);
    await occupyLocker(3);
    const { id, ownerToken } = await setUp();

    const response = await askLocker(id, ownerToken);

    expect(response.body.locker.number).toBe(2);
  });

  it('sin taquillas libres en el punto responde 409 con su nombre', async () => {
    for (const number of [1, 2, 3, 4]) await occupyLocker(number);
    const { id, delivery, ownerToken } = await setUp();

    const response = await askLocker(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: noFreeLockerMessage(POINT_NAME) });
    expect(response.body.error).toBe(
      'No quedan taquillas libres en Biblioteca Jaume Fuster. Inténtalo más tarde.',
    );
    expect(await lockerUses(delivery.id)).toHaveLength(0);
  });

  it('una taquilla guardada que ha caducado no cuenta y queda liberada a la hora en que caducó', async () => {
    const expired = await occupyLocker(1, { expiresInMs: -HOUR_MS });
    const { id, ownerToken } = await setUp();

    const response = await askLocker(id, ownerToken);

    expect(response.body.locker.number).toBe(1);
    const old = await prisma.lockerUse.findUniqueOrThrow({
      where: { id: expired.id },
    });
    expect(old.active).toBeNull();
    expect(old.releasedAt).toEqual(old.expiresAt);
  });

  it('con dos propietarios a la vez y una sola libre, solo uno se la lleva', async () => {
    for (const number of [1, 2, 3]) await occupyLocker(number);
    const first = await setUp();
    const second = await setUp();

    const responses = await Promise.all([
      askLocker(first.id, first.ownerToken),
      askLocker(second.id, second.ownerToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = responses.find(({ status }) => status === 200)!;
    expect(winner.body.locker.number).toBe(4);
    const locker4 = await prisma.locker.findFirstOrThrow({
      where: { pickupPointId: first.point.id, number: 4 },
    });
    expect(
      await prisma.lockerUse.count({
        where: { lockerId: locker4.id, active: true },
      }),
    ).toBe(1);
  });

  it('con un doble clic del mismo propietario se guarda una sola taquilla', async () => {
    const { id, delivery, ownerToken } = await setUp();

    const responses = await Promise.all([
      askLocker(id, ownerToken),
      askLocker(id, ownerToken),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(responses.map(({ body }) => body.locker.number)).toEqual([1, 1]);
    expect(await lockerUses(delivery.id)).toHaveLength(1);
  });

  it('solo el propietario: el arrendatario recibe 403 y quien no es de la reserva, el 403 de siempre', async () => {
    const { id, delivery, renterToken } = await setUp();
    const stranger = await newUser();

    const asRenter = await askLocker(id, renterToken);
    const asStranger = await askLocker(id, stranger.token);

    expect(asRenter.status).toBe(403);
    expect(asRenter.body).toEqual({ error: NOT_OWNER_MESSAGE });
    expect(asStranger.status).toBe(403);
    expect(asStranger.body).toEqual({ error: NOT_PARTICIPANT_MESSAGE });
    expect(await lockerUses(delivery.id)).toHaveLength(0);
  });

  it('solo en punto de recogida: con domicilio o rider responde 409', async () => {
    const home = await setUp('home');
    const rider = await setUp('rider');

    for (const { id, ownerToken } of [home, rider]) {
      const response = await askLocker(id, ownerToken);
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NOT_PICKUP_POINT_MESSAGE });
    }
  });

  it('sin las fotos de la entrega confirmadas responde 409', async () => {
    const { id, delivery, ownerToken } = await setUp('pickup_point', {
      photos: false,
    });

    const response = await askLocker(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NO_PHOTOS_MESSAGE });
    expect(await lockerUses(delivery.id)).toHaveLength(0);
  });

  it('con la reserva sin pagar responde 409', async () => {
    const { id, ownerToken } = await setUp();
    await prisma.reservation.update({
      where: { id },
      data: { status: 'accepted' },
    });

    const response = await askLocker(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_PAID_MESSAGE });
  });

  it('una reserva que no existe da 404 y sin sesión, 401', async () => {
    const { ownerToken } = await setUp();

    const missing = await askLocker(
      '00000000-0000-4000-8000-000000000000',
      ownerToken,
    );
    const anonymous = await askLocker('00000000-0000-4000-8000-000000000000');

    expect(missing.status).toBe(404);
    expect(anonymous.status).toBe(401);
  });
});

describe('POST /api/entregas/:id/taquilla/depositada', () => {
  it('marca el objeto dentro, avisa solo al arrendatario y no cambia los estados', async () => {
    const { id, item, owner, renter, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    vi.mocked(publish).mockClear();

    const response = await deposit(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.locker).toMatchObject({
      number: 1,
      depositedAt: expect.any(String),
    });
    expect(response.body.status).toBe('pending');
    expect(response.body.reservationStatus).toBe('paid');
    const notifications = await prisma.notification.findMany({
      where: { reservationId: id },
    });
    expect(notifications).toEqual([
      expect.objectContaining({
        userId: renter.id,
        type: 'delivery_status',
        message: `${item.title} ya está en el armario de ${POINT_NAME}`,
      }),
    ]);
    expect(vi.mocked(publish)).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({ reservationId: id, status: 'in_locker' }),
    );
    // Ahora el arrendatario ve la taquilla.
    const asRenter = await track(id, renterToken);
    expect(asRenter.body.locker).toMatchObject({
      number: 1,
      pickupPoint: { name: POINT_NAME },
    });
  });

  it('confirmarlo otra vez o pedir taquilla después responde que ya está en el armario', async () => {
    const { id, ownerToken } = await setUp();
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);

    const again = await deposit(id, ownerToken);
    const ask = await askLocker(id, ownerToken);

    for (const response of [again, ask]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: ALREADY_DEPOSITED_MESSAGE });
    }
    expect(
      await prisma.notification.count({ where: { reservationId: id } }),
    ).toBe(1);
  });

  it('sin taquilla guardada, o con ella caducada, responde 409 y no avisa a nadie', async () => {
    const { id, delivery, ownerToken } = await setUp();

    const without = await deposit(id, ownerToken);
    await askLocker(id, ownerToken);
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: {
        assignedAt: new Date(Date.now() - 3 * HOUR_MS),
        expiresAt: new Date(Date.now() - HOUR_MS),
      },
    });
    const expired = await deposit(id, ownerToken);

    for (const response of [without, expired]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NO_LOCKER_MESSAGE });
    }
    expect(
      await prisma.notification.count({ where: { reservationId: id } }),
    ).toBe(0);
  });

  it('solo lo confirma el propietario', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);

    const response = await deposit(id, renterToken);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: NOT_OWNER_MESSAGE });
  });
});

describe('quién ve la taquilla en GET /api/entregas/:id', () => {
  it('guardada y vacía, solo la ve el propietario; caducada, ya no la ve nadie', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);

    expect((await track(id, ownerToken)).body.locker).toMatchObject({
      number: 1,
    });
    expect((await track(id, renterToken)).body.locker).toBeNull();

    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: {
        assignedAt: new Date(Date.now() - 3 * HOUR_MS),
        expiresAt: new Date(Date.now() - HOUR_MS),
      },
    });
    expect((await track(id, ownerToken)).body.locker).toBeNull();
  });

  it('el rider nunca la ve ni puede pedirla', async () => {
    const { id, ownerToken } = await setUp('rider');
    const rider = await newUser();
    await prisma.delivery.update({
      where: { reservationId: id },
      data: {
        riderId: rider.user.id,
        status: 'assigned',
        assignedAt: new Date(),
      },
    });

    const asRider = await track(id, rider.token);
    const ask = await askLocker(id, rider.token);

    expect(asRider.body.locker).toBeNull();
    expect(ask.status).toBe(403);
    expect(ask.body).toEqual({ error: NOT_OWNER_MESSAGE });
    expect((await track(id, ownerToken)).body.locker).toBeNull();
  });
});

describe('DELETE /api/entregas/:id/taquilla', () => {
  it('suelta la taquilla, que queda libre para otro', async () => {
    const { id, delivery, ownerToken } = await setUp();
    await askLocker(id, ownerToken);

    const response = await release(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.locker).toBeNull();
    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({ active: null, releasedAt: expect.any(Date) });
    const other = await setUp();
    expect(
      (await askLocker(other.id, other.ownerToken)).body.locker.number,
    ).toBe(1);
  });

  it('con el objeto dentro ya no se puede soltar, y sin taquilla responde que no tiene ninguna', async () => {
    const { id, ownerToken } = await setUp();

    const without = await release(id, ownerToken);
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);
    const afterDeposit = await release(id, ownerToken);

    expect(without.status).toBe(409);
    expect(without.body).toEqual({ error: NO_LOCKER_MESSAGE });
    expect(afterDeposit.status).toBe(409);
    expect(afterDeposit.body).toEqual({ error: CANNOT_CHANGE_MESSAGE });
  });
});

describe('«Ya tengo el objeto» con el armario', () => {
  it('con el objeto dentro, lo da por retirado y la taquilla queda libre', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);

    const response = await request(app)
      .post(`/api/entregas/${id}/recibida`)
      .set('Authorization', `Bearer ${renterToken}`);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('in_progress');
    expect(response.body.locker).toBeNull();
    expect((await track(id, ownerToken)).body.locker).toBeNull();
    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({
      active: null,
      withdrawnAt: expect.any(Date),
      releasedAt: null,
    });
    // Con la reserva en curso, el armario es para que el arrendatario lo devuelva (US-05.08).
    const ask = await askLocker(id, ownerToken);
    expect(ask.status).toBe(403);
    expect(ask.body).toEqual({ error: NOT_RENTER_MESSAGE });
  });

  it('con la taquilla solo guardada, la libera', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);

    await request(app)
      .post(`/api/entregas/${id}/recibida`)
      .set('Authorization', `Bearer ${renterToken}`);

    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({
      active: null,
      releasedAt: expect.any(Date),
      withdrawnAt: null,
    });
  });
});

describe('cancelar con el armario y POST /api/entregas/:id/taquilla/recogida', () => {
  function cancel(id: string, token: string) {
    return request(app)
      .post(`/api/reservas/${id}/cancelar`)
      .set('Authorization', `Bearer ${token}`);
  }

  it('cancelar con la taquilla solo guardada la libera', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);

    expect((await cancel(id, renterToken)).status).toBe(200);

    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({ active: null, releasedAt: expect.any(Date) });
    expect((await track(id, ownerToken)).body.locker).toBeNull();
  });

  it('cancelar con el objeto dentro se puede; el propietario sigue viéndolo y lo recoge', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);

    expect((await cancel(id, renterToken)).status).toBe(200);
    expect((await track(id, renterToken)).body.locker).toBeNull();
    expect((await track(id, ownerToken)).body.locker).toMatchObject({
      number: 1,
      depositedAt: expect.any(String),
    });

    const response = await withdraw(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('cancelled');
    expect(response.body.locker).toBeNull();
    const [use] = await lockerUses(delivery.id);
    expect(use).toMatchObject({ active: null, withdrawnAt: expect.any(Date) });

    const again = await withdraw(id, ownerToken);
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: NOT_NEXT_STEP_MESSAGE });
  });

  it('recoger solo se puede con la reserva cancelada y por el propietario', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);

    const notCancelled = await withdraw(id, ownerToken);
    const asRenter = await withdraw(id, renterToken);

    expect(notCancelled.status).toBe(409);
    expect(notCancelled.body).toEqual({ error: NOT_NEXT_STEP_MESSAGE });
    expect(asRenter.status).toBe(403);
    expect(asRenter.body).toEqual({ error: NOT_OWNER_WITHDRAW_MESSAGE });
  });
});

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
describe('lockerToCollect en «Recibidas»', () => {
  async function receivedCard(id: string, token: string) {
    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    return (
      response.body.received as { id: string; lockerToCollect: boolean }[]
    ).find((reservation) => reservation.id === id);
  }

  function cancel(id: string, token: string) {
    return request(app)
      .post(`/api/reservas/${id}/cancelar`)
      .set('Authorization', `Bearer ${token}`);
  }

  it('solo es true con la reserva cancelada y el objeto dentro, hasta que el propietario lo saca', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });

    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);
    // Dentro pero sin cancelar: lo recoge el arrendatario, no hay nada que sacar.
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });

    await cancel(id, renterToken);
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: true,
    });

    await withdraw(id, ownerToken);
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });
  });

  it('cancelada con la taquilla solo guardada, no hay nada que recoger', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    await cancel(id, renterToken);

    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });
  });

  it('también sale en la tarjeta que devuelve «Ha vuelto en buen estado»', async () => {
    const { getReceivedReservation } =
      await import('../../src/services/myReservationsService.js');
    const { id, owner, ownerToken, renterToken } = await setUp();
    await askLocker(id, ownerToken);
    await deposit(id, ownerToken);
    await cancel(id, renterToken);

    expect(await getReceivedReservation(owner.id, id)).toMatchObject({
      lockerToCollect: true,
    });
  });
});
