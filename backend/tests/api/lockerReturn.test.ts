import type { DeliveryMode } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  IN_LOCKER_MESSAGE,
  RETURN_IN_LOCKER_MESSAGE,
  NOT_NEXT_STEP_MESSAGE,
} from '../../src/services/deliveryTrackingService.js';
import {
  ALREADY_DEPOSITED_MESSAGE,
  CANNOT_CHANGE_MESSAGE,
  NOT_OWNER_WITHDRAW_MESSAGE,
  NOT_PICKUP_POINT_MESSAGE,
  NOT_RENTER_MESSAGE,
  noFreeLockerMessage,
} from '../../src/services/lockerService.js';
import { sendMail } from '../../src/services/mailGateway.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Devolver el objeto en el armario (US-05.08, #592 · tarea #650): el tramo de vuelta, con el cambio
// de Kai en #592 sobre el contrato de #68.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Bug #738: el alquiler acaba al dejar el objeto en el armario, no cuando el propietario lo saca.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #679 (US-05.09): el propietario ya no lo saca con «Ya lo he recogido» sino con el código del
// armario; con el objeto dentro, `recogida` da 409. Generado con asistencia de IA – revisado por Alex, 14/12/2026

vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});
// La pasarela de correo, espiada: así se comprueba a quién se escribe.
vi.mock('../../src/services/mailGateway.js', () => ({
  sendMail: vi.fn(async () => {}),
}));

const HOUR_MS = 60 * 60 * 1000;
const POINT_NAME = 'Mercat de la Barceloneta';

let userCount = 0;

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
  vi.mocked(sendMail).mockClear();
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

// Un alquiler «En curso» con entrega en el Mercat de la Barceloneta: el arrendatario ya tiene el
// objeto. Cada llamada crea su propietario y su arrendatario.
async function setUp(mode: DeliveryMode = 'pickup_point') {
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
  const reservation = await createTestReservation(item.id, renter.user.id, {
    status: 'in_progress',
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create: {
          ...(mode === 'pickup_point' && { pickupPointId: point.id }),
          status: 'delivered',
          deliveredAt: new Date(Date.now() - 24 * HOUR_MS),
        },
      },
    },
  });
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

function call(method: 'post' | 'delete', path: string, token: string) {
  return request(app)
    [method](`/api/entregas/${path}`)
    .set('Authorization', `Bearer ${token}`);
}

const askLocker = (id: string, token: string) =>
  call('post', `${id}/taquilla`, token);
const deposit = (id: string, token: string) =>
  call('post', `${id}/taquilla/depositada`, token);
const release = (id: string, token: string) =>
  call('delete', `${id}/taquilla`, token);
const withdraw = (id: string, token: string) =>
  call('post', `${id}/taquilla/recogida`, token);
const returned = (id: string, token: string) =>
  call('post', `${id}/devuelta`, token);
// El propietario saca el objeto con el código, en la pantalla del armario (tarea #679).
async function collectWithCode(id: string, pointId: string, token: string) {
  const asked = await call('post', `${id}/taquilla/codigo`, token);
  expect(asked.status).toBe(200);
  const opened = await request(app)
    .post(`/api/armarios/${pointId}/abrir`)
    .send({ code: asked.body.code });
  expect(opened.status).toBe(200);
  return track(id, token);
}
const track = (id: string, token: string) =>
  request(app)
    .get(`/api/entregas/${id}`)
    .set('Authorization', `Bearer ${token}`);

describe('vuelta completa en el armario', () => {
  it('el arrendatario pide taquilla y la deja: el alquiler acaba; después el propietario la saca con el código', async () => {
    const { id, delivery, point, ownerToken, renterToken } = await setUp();

    const asked = await askLocker(id, renterToken);
    expect(asked.status).toBe(200);
    expect(asked.body.role).toBe('renter');
    expect(asked.body.locker).toEqual({
      leg: 'return',
      number: 1,
      // Tarea #668: con el id para la URL del QR (US-05.07). Generado con asistencia de IA – revisado por Alex, 14/12/2026
      pickupPoint: { id: point.id, name: POINT_NAME, address: point.address },
      assignedAt: expect.any(String),
      expiresAt: expect.any(String),
      depositedAt: null,
    });

    const deposited = await deposit(id, renterToken);
    expect(deposited.status).toBe(200);
    expect(deposited.body.locker.depositedAt).toEqual(expect.any(String));
    // Dejarlo cuenta como devuelto (bug #738): «Finalizada» y la hora de la devolución es la del
    // depósito, aunque el propietario aún no lo haya sacado.
    expect(deposited.body.reservationStatus).toBe('finished');
    expect(deposited.body.returnedAt).toBe(deposited.body.locker.depositedAt);

    const collected = await collectWithCode(id, point.id, ownerToken);
    expect(collected.status).toBe(200);
    expect(collected.body.reservationStatus).toBe('finished');
    // Sacarlo no cambia la hora de la devolución.
    expect(collected.body.returnedAt).toBe(deposited.body.returnedAt);
    expect(collected.body.locker).toBeNull();
    const [use] = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery.id },
    });
    expect(use).toMatchObject({
      leg: 'inbound',
      active: null,
      withdrawnAt: expect.any(Date),
    });
    const saved = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    expect(saved.returnedAt).toEqual(use!.depositedAt);
    expect((await track(id, renterToken)).body.locker).toBeNull();
  });

  it('al dejarlo avisa solo al propietario, con el correo de siempre, y al sacarlo, al arrendatario', async () => {
    const { id, item, point, owner, renter, ownerToken, renterToken } =
      await setUp();
    await askLocker(id, renterToken);

    await deposit(id, renterToken);

    let notifications = await prisma.notification.findMany({
      where: { reservationId: id },
    });
    expect(notifications).toEqual([
      expect.objectContaining({
        userId: owner.id,
        type: 'delivery_status',
        message: `${renter.username} ha dejado ${item.title} en el armario de ${POINT_NAME}`,
      }),
    ]);
    expect(vi.mocked(sendMail)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendMail).mock.calls[0]?.[0]).toMatchObject({
      kind: 'returned',
      to: owner.email,
    });
    // Dejarlo finaliza el alquiler (bug #738).
    expect(vi.mocked(publish)).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({ reservationId: id, status: 'finished' }),
    );

    vi.mocked(publish).mockClear();
    await collectWithCode(id, point.id, ownerToken);

    notifications = await prisma.notification.findMany({
      where: { reservationId: id, userId: renter.id },
    });
    expect(notifications).toEqual([
      expect.objectContaining({
        type: 'delivery_status',
        message: `${owner.username} ya ha recogido ${item.title}`,
      }),
    ]);
    expect(vi.mocked(publish)).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({ reservationId: id, status: 'finished' }),
    );
    // El correo de la devolución sale una sola vez: al dejarlo.
    expect(vi.mocked(sendMail)).toHaveBeenCalledTimes(1);
  });
});

describe('quién hace cada paso de la vuelta', () => {
  it('solo el arrendatario pide, deja y suelta la taquilla', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, renterToken);

    for (const response of [
      await askLocker(id, ownerToken),
      await deposit(id, ownerToken),
      await release(id, ownerToken),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_RENTER_MESSAGE });
    }
  });

  it('solo el propietario la recoge', async () => {
    const { id, renterToken } = await setUp();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);

    const response = await withdraw(id, renterToken);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: NOT_OWNER_WITHDRAW_MESSAGE });
  });

  it('solo en punto de recogida', async () => {
    const { id, renterToken } = await setUp('home');

    const response = await askLocker(id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_PICKUP_POINT_MESSAGE });
  });
});

describe('quién ve la taquilla de la vuelta', () => {
  it('el arrendatario desde que la pide; el propietario, solo con el objeto dentro', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, renterToken);

    expect((await track(id, renterToken)).body.locker).toMatchObject({
      leg: 'return',
      depositedAt: null,
    });
    expect((await track(id, ownerToken)).body.locker).toBeNull();

    await deposit(id, renterToken);

    expect((await track(id, ownerToken)).body.locker).toMatchObject({
      leg: 'return',
      number: 1,
      depositedAt: expect.any(String),
    });
  });
});

describe('taquillas de la vuelta', () => {
  it('pedirla otra vez devuelve la misma y se puede soltar antes de dejar nada', async () => {
    const { id, delivery, renterToken } = await setUp();
    await askLocker(id, renterToken);

    const again = await askLocker(id, renterToken);
    const released = await release(id, renterToken);

    expect(again.body.locker.number).toBe(1);
    expect(released.status).toBe(200);
    expect(released.body.locker).toBeNull();
    expect(
      await prisma.lockerUse.findMany({ where: { deliveryId: delivery.id } }),
    ).toEqual([
      expect.objectContaining({ active: null, releasedAt: expect.any(Date) }),
    ]);
  });

  it('comparte las taquillas del punto con la ida: sin libres responde 409', async () => {
    const others = await Promise.all([1, 2, 3, 4].map(() => setUp()));
    for (const other of others) await askLocker(other.id, other.renterToken);
    const { id, renterToken } = await setUp();

    const response = await askLocker(id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: noFreeLockerMessage(POINT_NAME) });
  });

  it('dos arrendatarios a la vez con una sola libre: solo uno se la lleva', async () => {
    const others = await Promise.all([1, 2, 3].map(() => setUp()));
    for (const other of others) await askLocker(other.id, other.renterToken);
    const first = await setUp();
    const second = await setUp();

    const responses = await Promise.all([
      askLocker(first.id, first.renterToken),
      askLocker(second.id, second.renterToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('con el objeto dentro ya no se puede soltar ni dejar otra vez', async () => {
    const { id, renterToken } = await setUp();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);

    const releaseAfter = await release(id, renterToken);
    const depositAgain = await deposit(id, renterToken);

    expect(releaseAfter.status).toBe(409);
    expect(releaseAfter.body).toEqual({ error: CANNOT_CHANGE_MESSAGE });
    expect(depositAgain.status).toBe(409);
    expect(depositAgain.body).toEqual({ error: ALREADY_DEPOSITED_MESSAGE });
  });

  // Tarea #679: con el objeto dentro, «Ya lo he recogido» ya no lo saca (se saca con el código).
  it('con el objeto dentro, «recogida» responde 409 y no lo saca', async () => {
    const { id, delivery, ownerToken, renterToken } = await setUp();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);

    const response = await withdraw(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: IN_LOCKER_MESSAGE });
    const [use] = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery.id },
    });
    expect(use).toMatchObject({ active: true, withdrawnAt: null });
  });

  it('sin el objeto dentro no hay nada que recoger', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await askLocker(id, renterToken);

    const response = await withdraw(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_NEXT_STEP_MESSAGE });
    const saved = await prisma.reservation.findUniqueOrThrow({ where: { id } });
    expect(saved.status).toBe('in_progress');
  });
});

describe('«He devuelto el objeto» con punto de recogida', () => {
  it('responde 409: en punto de recogida se devuelve en el armario', async () => {
    const { id, renterToken } = await setUp();

    const response = await returned(id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RETURN_IN_LOCKER_MESSAGE });
    const saved = await prisma.reservation.findUniqueOrThrow({ where: { id } });
    expect(saved.status).toBe('in_progress');
  });

  it('con domicilio sigue igual', async () => {
    const { id, renterToken } = await setUp('home');

    const response = await returned(id, renterToken);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('finished');
  });
});

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
describe('lockerToCollect en «Recibidas» con la vuelta', () => {
  async function receivedCard(id: string, token: string) {
    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    return (
      response.body.received as { id: string; lockerToCollect: boolean }[]
    ).find((reservation) => reservation.id === id);
  }

  it('es true con el objeto devuelto en la taquilla, hasta que el propietario lo saca', async () => {
    const { id, point, ownerToken, renterToken } = await setUp();
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });

    await askLocker(id, renterToken);
    // Solo guardada: aún no hay nada que recoger.
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });

    await deposit(id, renterToken);
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: true,
    });

    await collectWithCode(id, point.id, ownerToken);
    expect(await receivedCard(id, ownerToken)).toMatchObject({
      lockerToCollect: false,
    });
  });
});

// Bug #738: si el propietario no saca el objeto, el alquiler no se queda «En curso» para siempre.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('el propietario no saca el objeto del armario (bug #738)', () => {
  async function withDeposit() {
    const context = await setUp();
    await prisma.payment.create({
      data: {
        reservationId: context.id,
        rentalAmount: 15,
        depositAmount: 30,
        status: 'paid',
        rentalReference: 'pi_alquiler',
        depositStatus: 'held',
      },
    });
    return context;
  }

  it('al dejarlo, el alquiler queda «Finalizada» con la hora de la devolución, sin que lo saque', async () => {
    const { id, ownerToken, renterToken } = await withDeposit();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);

    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id },
      include: { delivery: true },
    });
    expect(saved.status).toBe('finished');
    expect(saved.delivery?.returnedAt).toEqual(expect.any(Date));
    // El propietario sigue viendo que tiene que sacarlo.
    expect((await track(id, ownerToken)).body.locker).toMatchObject({
      leg: 'return',
      depositedAt: expect.any(String),
    });
  });

  it('a las 48 h del depósito la fianza se libera aunque el propietario no lo haya sacado', async () => {
    const { id, renterToken } = await withDeposit();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);
    await prisma.delivery.update({
      where: { reservationId: id },
      data: { returnedAt: new Date(Date.now() - 49 * HOUR_MS) },
    });

    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${renterToken}`);

    expect(response.status).toBe(200);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { reservationId: id },
    });
    expect(payment.depositStatus).toBe('released');
  });

  it('un objeto dejado antes del arreglo (alquiler aún en curso) finaliza al sacarlo con el código', async () => {
    const { id, point, delivery, ownerToken, renterToken } =
      await withDeposit();
    await askLocker(id, renterToken);
    // Como quedaban antes del bug #738: el objeto dentro y la reserva en curso, sin devolución.
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { depositedAt: new Date() },
    });

    const collected = await collectWithCode(id, point.id, ownerToken);

    expect(collected.status).toBe(200);
    expect(collected.body.reservationStatus).toBe('finished');
    expect(collected.body.returnedAt).toEqual(expect.any(String));
    expect(collected.body.locker).toBeNull();
  });

  it('con el alquiler ya finalizado, no se puede soltar ni dejar otra vez', async () => {
    const { id, renterToken } = await withDeposit();
    await askLocker(id, renterToken);
    await deposit(id, renterToken);

    expect((await release(id, renterToken)).body).toEqual({
      error: CANNOT_CHANGE_MESSAGE,
    });
    expect((await deposit(id, renterToken)).body).toEqual({
      error: ALREADY_DEPOSITED_MESSAGE,
    });
  });
});
