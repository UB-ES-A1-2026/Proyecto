import type {
  DeliveryMode,
  DeliveryStatus,
  DepositStatus,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { refund, release } from '../../src/services/paymentGateway.js';
import { publish } from '../../src/services/realtimeService.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Bug #736: una reserva pagada cuyo inicio ya pasó sin entrega se quedaba «pagada» para siempre y no
// se podía cancelar (409) ni reembolsar. Ahora se cancela sola al leer y se devuelve todo. La
// pasarela simulada de verdad, pero espiada.
// Bug #736: cancelación automática sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026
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
vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

const DAY_MS = 24 * 60 * 60 * 1000;
const POINT_NAME = 'Biblioteca Jaume Fuster';

function day(offset: number): string {
  const today = new Date(`${todayInSpain()}T00:00:00.000Z`);
  return new Date(today.getTime() + offset * DAY_MS).toISOString().slice(0, 10);
}

let created = 0;

beforeEach(async () => {
  created = 0;
  await resetDb();
  vi.mocked(release).mockClear();
  vi.mocked(refund).mockClear();
  vi.mocked(publish).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria, bruno el arrendatario y rita una rider aceptada.
async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rider = await createTestRider('approved', {
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const item = await createTestItem(owner.id, {
    title: 'Taladro percutor Bosch',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: true,
  });
  return {
    owner,
    renter,
    rider,
    item,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
  };
}

interface PaidOptions {
  startDate: string;
  endDate: string;
  mode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  riderId: string | null;
  offered: boolean;
  depositStatus: DepositStatus;
}

// Una reserva pagada (alquiler 15 €, tarifa 5 €, fianza 10 € retenida) que empezó ayer, por rider y
// sin que ningún rider la aceptara: el caso del bug.
async function createPaid(
  itemId: string,
  renterId: string,
  options: Partial<PaidOptions> = {},
) {
  const startDate = options.startDate ?? day(-1);
  const reservation = await createTestReservation(itemId, renterId, {
    startDate,
    endDate: options.endDate ?? startDate,
    status: 'paid',
  });
  const mode = options.mode ?? 'rider';
  const point =
    mode === 'pickup_point'
      ? await prisma.pickupPoint.findFirstOrThrow({
          where: { name: POINT_NAME },
        })
      : null;
  const offered = options.offered ?? false;
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create: {
          pickupPointId: point?.id ?? null,
          fee: mode === 'rider' ? '5.00' : null,
          deliveryCode: mode === 'rider' ? '048213' : null,
          status: options.deliveryStatus ?? 'pending',
          riderId: options.riderId ?? null,
          deliveredAt:
            options.deliveryStatus === 'delivered' ? new Date() : null,
          offeredModes: offered ? ['home'] : [],
          offeredAt: offered ? new Date() : null,
        },
      },
    },
  });
  created += 1;
  const suffix = created === 1 ? '' : `_${created}`;
  await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: 15,
      deliveryAmount: mode === 'rider' ? 5 : 0,
      depositAmount: 10,
      status: 'paid',
      depositStatus: options.depositStatus ?? 'held',
      rentalReference: `alquiler_ref${suffix}`,
      depositReference:
        options.depositStatus === 'pending' ? null : `fianza_ref${suffix}`,
    },
  });
  return reservation;
}

// Una foto del estado de la entrega (US-09.02); `confirmedAt` null es subida sin «Confirmar fotos».
async function addDeliveryPhoto(
  reservationId: string,
  ownerId: string,
  confirmedAt: Date | null,
) {
  await prisma.statePhoto.create({
    data: {
      reservationId,
      uploadedById: ownerId,
      phase: 'delivery',
      key: `fotos-estado/${reservationId}/entrega-1.jpg`,
      order: 1,
      confirmedAt,
    },
  });
}

function get(path: string, token: string) {
  return request(app)
    .get(`/api${path}`)
    .set('Authorization', `Bearer ${token}`);
}

async function noticesOf(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { type: true, message: true, reservationId: true },
  });
}

async function stored(id: string) {
  return prisma.reservation.findUniqueOrThrow({
    where: { id },
    include: { payment: true, cancellation: true, delivery: true },
  });
}

describe('bug #736: reserva pagada cuyo inicio pasó sin entrega', () => {
  it('GET /usuarios/me/reservas la cancela, devuelve todo sin penalización y avisa a los dos, una sola vez', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id);

    const first = await get('/usuarios/me/reservas', renterToken);
    const second = await get('/usuarios/me/reservas', renterToken);

    expect(first.status).toBe(200);
    expect(first.body.sent[0]).toMatchObject({
      id: reservation.id,
      status: 'cancelled',
      cancellationReason: null,
      cancellation: null,
    });
    expect(second.body.sent[0].status).toBe('cancelled');
    // Alquiler y tarifa (20 €) en un solo reembolso, y la fianza retenida se suelta.
    expect(vi.mocked(refund).mock.calls).toEqual([['alquiler_ref', 2000]]);
    expect(vi.mocked(release).mock.calls).toEqual([['fianza_ref']]);
    const row = await stored(reservation.id);
    expect(row.payment).toMatchObject({
      status: 'refunded',
      depositStatus: 'released',
    });
    // Sin penalización de US-04.05: no hay fila de cancelación.
    expect(row.cancellation).toBeNull();

    expect(await noticesOf(renter.id)).toEqual([
      {
        type: 'request_cancelled',
        message:
          'Se ha cancelado tu solicitud de Taladro percutor Bosch porque no se entregó antes del inicio. Te hemos devuelto todo.',
        reservationId: reservation.id,
      },
    ]);
    expect(await noticesOf(owner.id)).toEqual([
      {
        type: 'request_cancelled',
        message:
          'Se ha cancelado la solicitud de Taladro percutor Bosch de bruno porque no se entregó antes del inicio.',
        reservationId: reservation.id,
      },
    ]);
    expect(vi.mocked(publish)).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      expect.objectContaining({
        reservationId: reservation.id,
        status: 'cancelled',
      }),
    );
  });

  it('GET /notificaciones también la cancela, y lo puede disparar el propietario', async () => {
    const { item, renter, owner, ownerToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id);

    const response = await get('/notificaciones', ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.notifications[0]).toMatchObject({
      type: 'request_cancelled',
      link: `/mis-solicitudes?pestana=recibidas&solicitud=${reservation.id}`,
    });
    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(await noticesOf(owner.id)).toHaveLength(1);
    expect(await noticesOf(renter.id)).toHaveLength(1);
  });

  it('lecturas a la vez de las dos partes cancelan y devuelven una sola vez', async () => {
    const { item, renter, renterToken, ownerToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id);

    await Promise.all([
      get('/usuarios/me/reservas', renterToken),
      get('/notificaciones', ownerToken),
      get('/notificaciones', renterToken),
      get('/usuarios/me/reservas', ownerToken),
    ]);

    expect(vi.mocked(refund)).toHaveBeenCalledTimes(1);
    expect(
      await prisma.notification.count({
        where: { reservationId: reservation.id },
      }),
    ).toBe(2);
  });

  // Review de Max (#795): con rider, «Recogido» lo marca el rider, y solo puede hacerlo con las fotos
  // de la entrega confirmadas (US-09.02). Sin ellas, el objeto no ha podido salir dentro del flujo.
  it('con un rider que aceptó, sin fotos de entrega confirmadas: se cancela y se avisa al rider en tiempo real', async () => {
    const { item, renter, owner, rider, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      deliveryStatus: 'assigned',
      riderId: rider.id,
    });
    // Subida pero sin «Confirmar fotos»: no cuenta.
    await addDeliveryPhoto(reservation.id, owner.id, null);

    await get('/usuarios/me/reservas', renterToken);

    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(vi.mocked(publish)).toHaveBeenCalledWith(
      [renter.id, owner.id, rider.id],
      'entrega.estado',
      expect.objectContaining({ status: 'cancelled' }),
    );
  });

  it('con un rider que aceptó y las fotos de entrega confirmadas: NO se cancela sola (no se sabe si el objeto cambió de manos)', async () => {
    const { item, renter, owner, rider, renterToken, ownerToken } =
      await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      startDate: day(-3),
      deliveryStatus: 'assigned',
      riderId: rider.id,
    });
    await addDeliveryPhoto(reservation.id, owner.id, new Date());

    await get('/usuarios/me/reservas', renterToken);
    await get('/notificaciones', ownerToken);

    // Si se cancelara, un rider (o una segunda cuenta de rider del arrendatario) que recibe el objeto
    // y no marca «Recogido» dejaría que se devolviera todo con el objeto fuera de casa.
    expect(await stored(reservation.id)).toMatchObject({
      status: 'paid',
      payment: { status: 'paid', depositStatus: 'held' },
    });
    expect(refund).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    expect(await noticesOf(renter.id)).toEqual([]);
    expect(await noticesOf(owner.id)).toEqual([]);
  });

  it('sin rider que aceptara (pendiente), aunque las fotos de entrega estén confirmadas: se cancela', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id);
    await addDeliveryPhoto(reservation.id, owner.id, new Date());

    await get('/usuarios/me/reservas', renterToken);

    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(vi.mocked(refund).mock.calls).toEqual([['alquiler_ref', 2000]]);
  });

  it('recogida en casa del propietario sin «Ya tengo el objeto»: NO se cancela sola (solo depende del arrendatario)', async () => {
    const { item, renter, owner, renterToken, ownerToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      mode: 'home',
      startDate: day(-3),
    });

    await get('/usuarios/me/reservas', renterToken);
    await get('/notificaciones', ownerToken);

    // Si se cancelara, quien recibe el objeto en mano y no lo marca se quedaría objeto y reembolso.
    expect(await stored(reservation.id)).toMatchObject({
      status: 'paid',
      payment: { status: 'paid' },
    });
    expect(refund).not.toHaveBeenCalled();
    expect(await noticesOf(renter.id)).toEqual([]);
    expect(await noticesOf(owner.id)).toEqual([]);
  });

  it('punto de recogida sin que el propietario dejara nada en el armario: se cancela y se devuelve el alquiler', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      mode: 'pickup_point',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(vi.mocked(refund).mock.calls).toEqual([['alquiler_ref', 1500]]);
  });

  it('alquiler largo con la fianza cobrada: se devuelve la fianza y después el alquiler', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      startDate: day(-2),
      endDate: day(6),
      depositStatus: 'collected',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(vi.mocked(refund).mock.calls).toEqual([
      ['fianza_ref', undefined],
      ['alquiler_ref', 2000],
    ]);
    expect((await stored(reservation.id)).payment).toMatchObject({
      status: 'refunded',
      depositStatus: 'returned',
    });
  });

  it('con la fianza aún pendiente queda liberada sin tocar la pasarela', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      depositStatus: 'pending',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(release).not.toHaveBeenCalled();
    expect((await stored(reservation.id)).payment?.depositStatus).toBe(
      'released',
    );
  });

  it('punto de recogida con una taquilla guardada pero vacía: se cancela y la taquilla se suelta', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      mode: 'pickup_point',
    });
    const { delivery } = await stored(reservation.id);
    const locker = await prisma.locker.findFirstOrThrow({
      where: { pickupPoint: { name: POINT_NAME }, number: 1 },
    });
    await prisma.lockerUse.create({
      data: {
        lockerId: locker.id,
        deliveryId: delivery!.id,
        leg: 'outbound',
        assignedAt: new Date(),
        expiresAt: new Date(Date.now() + DAY_MS),
      },
    });

    await get('/usuarios/me/reservas', renterToken);

    expect((await stored(reservation.id)).status).toBe('cancelled');
    const [use] = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery!.id },
    });
    expect(use).toMatchObject({ active: null, releasedAt: expect.any(Date) });
  });

  it('no cancela lo que empieza hoy, lo que el rider ya ha recogido, lo que ya está en el armario ni lo que está en curso', async () => {
    const { item, renter, rider, renterToken } = await setUp();
    await createPaid(item.id, renter.id, { startDate: day(0) });
    await createPaid(item.id, renter.id, {
      deliveryStatus: 'picked_up',
      riderId: rider.id,
    });
    await createPaid(item.id, renter.id, {
      deliveryStatus: 'on_the_way',
      riderId: rider.id,
    });
    const inLocker = await createPaid(item.id, renter.id, {
      mode: 'pickup_point',
    });
    const { delivery } = await stored(inLocker.id);
    const locker = await prisma.locker.findFirstOrThrow({
      where: { pickupPoint: { name: POINT_NAME }, number: 1 },
    });
    await prisma.lockerUse.create({
      data: {
        lockerId: locker.id,
        deliveryId: delivery!.id,
        leg: 'outbound',
        assignedAt: new Date(Date.now() - DAY_MS),
        expiresAt: new Date(Date.now() - DAY_MS / 2),
        depositedAt: new Date(Date.now() - DAY_MS + 1000),
      },
    });
    const started = await createPaid(item.id, renter.id, {
      mode: 'home',
      deliveryStatus: 'delivered',
    });
    await prisma.reservation.update({
      where: { id: started.id },
      data: { status: 'in_progress' },
    });

    const response = await get('/usuarios/me/reservas', renterToken);

    expect(
      response.body.sent.filter(
        ({ status }: { status: string }) => status === 'cancelled',
      ),
    ).toHaveLength(0);
    expect(refund).not.toHaveBeenCalled();
    expect(await noticesOf(renter.id)).toEqual([]);
  });

  it('con una otra entrega sin elegir la cancela US-05.05, con su propio aviso, y no dos veces', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id, {
      offered: true,
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(await stored(reservation.id)).toMatchObject({
      status: 'cancelled',
      cancellationReason: 'delivery_not_chosen',
    });
    expect(vi.mocked(refund)).toHaveBeenCalledTimes(1);
    expect((await noticesOf(renter.id)).map(({ type }) => type)).toEqual([
      'delivery_not_chosen',
    ]);
  });

  it('si la pasarela falla, la reserva sigue pagada, no se avisa y la siguiente lectura lo reintenta', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createPaid(item.id, renter.id);
    vi.mocked(refund).mockRejectedValueOnce(new Error('Stripe caído'));

    const failed = await get('/usuarios/me/reservas', renterToken);
    expect(failed.status).toBe(200);
    expect(failed.body.sent[0].status).toBe('paid');
    expect((await stored(reservation.id)).payment).toMatchObject({
      status: 'paid',
      depositStatus: 'held',
    });
    expect(await noticesOf(renter.id)).toEqual([]);

    const retried = await get('/usuarios/me/reservas', renterToken);
    expect(retried.body.sent[0].status).toBe('cancelled');
    expect(await noticesOf(renter.id)).toHaveLength(1);
  });
});
