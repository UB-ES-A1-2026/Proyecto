import type {
  DeliveryMode,
  DepositStatus,
  ReservationStatus,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { refund, release } from '../../src/services/paymentGateway.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Elegir la otra entrega que ofrece el propietario (US-05.05, #446, tarea #480) y cancelación
// automática si no se elige antes del inicio. La pasarela simulada de verdad, pero espiada.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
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

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_MODE = 'Elige un modo de entrega.';
const NOT_OFFERED =
  'Ese modo no es uno de los que te ha ofrecido el propietario.';
const NO_POINT = 'Elige un punto de recogida.';
const NO_OFFER = 'Esta reserva no tiene otra entrega pendiente de elegir.';
const STARTED = 'Esta reserva ya ha empezado y no se puede cambiar la entrega.';
const CANCELLED =
  'Esta reserva está cancelada y ya no se puede elegir la entrega.';

function day(offset: number): string {
  const today = new Date(`${todayInSpain()}T00:00:00.000Z`);
  return new Date(today.getTime() + offset * DAY_MS).toISOString().slice(0, 10);
}

// Las referencias de pago son únicas: la primera reserva de cada test usa «alquiler_ref» y
// «fianza_ref»; las siguientes, con un número.
let created = 0;

beforeEach(async () => {
  created = 0;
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

// ana es la propietaria, bruno el arrendatario, carla una tercera y rita una rider aceptada.
async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
  await createTestRider('approved', {
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const item = await createTestItem(owner.id, {
    title: 'Taladro percutor Bosch',
    homeDelivery: true,
    riderDelivery: true,
  });
  return {
    owner,
    renter,
    item,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
    carlaToken: await loginAs('carla@rentit.test'),
    ritaToken: await loginAs('rita@rentit.test'),
  };
}

interface OfferOptions {
  startDate: string;
  endDate: string;
  status: ReservationStatus;
  modes: DeliveryMode[];
  offered: boolean;
  payment: boolean;
  depositStatus: DepositStatus | null;
  mode: DeliveryMode;
}

// Una reserva por rider, pagada y con una oferta de otra entrega pendiente (por defecto: empieza
// mañana, tarifa de 5 €, alquiler de 15 € y fianza de 10 € retenida).
async function createOffered(
  itemId: string,
  renterId: string,
  options: Partial<OfferOptions> = {},
) {
  const startDate = options.startDate ?? day(1);
  const reservation = await createTestReservation(itemId, renterId, {
    startDate,
    endDate: options.endDate ?? startDate,
    status: (options.status ?? 'paid') as 'paid',
  });
  const offered = options.offered ?? true;
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: options.mode ?? 'rider',
      delivery: {
        create: {
          slot: '09:00-11:00',
          deliveryAddress: 'Carrer de Mallorca, 120, 3.º',
          deliveryNeighborhood: 'Eixample',
          fee: '5.00',
          deliveryCode: '048213',
          offeredModes: offered
            ? (options.modes ?? ['home', 'pickup_point'])
            : [],
          offeredAt: offered ? new Date() : null,
        },
      },
    },
  });
  created += 1;
  const suffix = created === 1 ? '' : `_${created}`;
  if (options.payment ?? true) {
    await prisma.payment.create({
      data: {
        reservationId: reservation.id,
        rentalAmount: 15,
        deliveryAmount: 5,
        depositAmount: 10,
        status: 'paid',
        depositStatus: options.depositStatus ?? 'held',
        rentalReference: `alquiler_ref${suffix}`,
        depositReference:
          options.depositStatus === 'pending' ? null : `fianza_ref${suffix}`,
      },
    });
  }
  return reservation;
}

function choose(id: string, token: string | undefined, body: object = {}) {
  const call = request(app).post(`/api/reservas/${id}/otra-entrega/elegir`);
  return (token ? call.set('Authorization', `Bearer ${token}`) : call).send(
    body,
  );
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
  const row = await prisma.reservation.findUniqueOrThrow({
    where: { id },
    include: { delivery: true, payment: true, cancellation: true },
  });
  return row;
}

describe('POST /reservas/:id/otra-entrega/elegir: errores', () => {
  it('sin sesión es 401', async () => {
    const { item, renter } = await setUp();
    const reservation = await createOffered(item.id, renter.id);
    expect((await choose(reservation.id, undefined)).status).toBe(401);
  });

  it('404 si la reserva no existe o el id no es un UUID', async () => {
    const { renterToken } = await setUp();
    const missing = await choose(
      '00000000-0000-4000-8000-000000000000',
      renterToken,
      { mode: 'home' },
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('No hemos encontrado esta reserva.');
    expect((await choose('no-es-uuid', renterToken)).status).toBe(404);
  });

  it('403 si no es el arrendatario: ni el propietario ni un tercero', async () => {
    const { item, renter, ownerToken, carlaToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    for (const token of [ownerToken, carlaToken]) {
      const response = await choose(reservation.id, token, { mode: 'home' });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe(
        'Solo el arrendatario puede elegir la entrega de esta reserva.',
      );
    }
    expect(refund).not.toHaveBeenCalled();
  });

  it('400 sin modo: «Elige un modo de entrega.»', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    for (const body of [{}, { mode: '' }, { mode: 3 }]) {
      const response = await choose(reservation.id, renterToken, body);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: NO_MODE, field: 'mode' });
    }
  });

  it('400 si el modo no es de los ofrecidos', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      modes: ['home'],
    });

    for (const mode of ['pickup_point', 'rider', 'volando']) {
      const response = await choose(reservation.id, renterToken, { mode });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: NOT_OFFERED, field: 'mode' });
    }
    expect(refund).not.toHaveBeenCalled();
    expect((await stored(reservation.id)).deliveryMode).toBe('rider');
  });

  it('400 con punto de recogida sin punto, con un id malformado o que no existe', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    for (const body of [
      { mode: 'pickup_point' },
      { mode: 'pickup_point', pickupPointId: 'xx' },
      { mode: 'pickup_point', pickupPointId: 7 },
      {
        mode: 'pickup_point',
        pickupPointId: '00000000-0000-4000-8000-000000000000',
      },
    ]) {
      const response = await choose(reservation.id, renterToken, body);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: NO_POINT,
        field: 'pickupPointId',
      });
    }
    expect(refund).not.toHaveBeenCalled();
  });

  it('409 sin oferta pendiente: por rider sin oferta o de otro modo', async () => {
    const { item, renter, renterToken } = await setUp();
    const noOffer = await createOffered(item.id, renter.id, {
      offered: false,
    });
    const response = await choose(noOffer.id, renterToken, { mode: 'home' });
    expect(response.status).toBe(409);
    expect(response.body.error).toBe(NO_OFFER);

    const home = await createOffered(item.id, renter.id, {
      startDate: day(5),
      mode: 'home',
      offered: false,
    });
    expect((await choose(home.id, renterToken, { mode: 'home' })).status).toBe(
      409,
    );
  });

  it('409 si ya se eligió: la segunda vez no devuelve nada más', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    expect(
      (await choose(reservation.id, renterToken, { mode: 'home' })).status,
    ).toBe(200);
    const second = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(second.status).toBe(409);
    expect(second.body.error).toBe(NO_OFFER);
    expect(vi.mocked(refund)).toHaveBeenCalledTimes(1);
  });

  it('409 si la reserva ya empezó (en curso, finalizada o con el inicio pasado)', async () => {
    const { item, renter, renterToken } = await setUp();
    const states = await Promise.all([
      createOffered(item.id, renter.id, {
        startDate: day(-3),
        endDate: day(-2),
      }),
      createOffered(item.id, renter.id, {
        startDate: day(10),
        status: 'in_progress',
      }),
      createOffered(item.id, renter.id, {
        startDate: day(20),
        status: 'finished',
      }),
    ]);

    for (const reservation of states) {
      const response = await choose(reservation.id, renterToken, {
        mode: 'home',
      });
      expect(response.status).toBe(409);
      expect(response.body.error).toBe(STARTED);
    }
    expect(refund).not.toHaveBeenCalled();
  });

  it('409 si la reserva está cancelada', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      status: 'cancelled',
    });

    const response = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe(CANCELLED);
  });

  it('el día de inicio todavía se puede elegir', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      startDate: day(0),
    });

    expect(
      (await choose(reservation.id, renterToken, { mode: 'home' })).status,
    ).toBe(200);
  });
});

describe('POST /reservas/:id/otra-entrega/elegir: elegir', () => {
  it('recogida en casa: cambia el modo, conserva la oferta, devuelve la tarifa y avisa al propietario', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    const response = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: reservation.id,
      status: 'paid',
      refundedAmount: '5.00',
      deliveryAmount: '0.00',
      deliveryOffer: {
        modes: ['home', 'pickup_point'],
        refundedDeliveryAmount: '5.00',
      },
      canChooseDelivery: false,
      delivery: { mode: 'home', fee: null },
    });
    expect(vi.mocked(refund).mock.calls).toEqual([
      ['alquiler_ref', 500, 'delivery_fee'],
    ]);
    expect(release).not.toHaveBeenCalled();

    const row = await stored(reservation.id);
    expect(row.deliveryMode).toBe('home');
    expect(row.delivery).toMatchObject({
      pickupPointId: null,
      slot: null,
      deliveryAddress: null,
      deliveryNeighborhood: null,
      deliveryCode: null,
      riderId: null,
    });
    // La tarifa devuelta se conserva para saber cuánto se devolvió (nunca sale como tarifa).
    expect(row.delivery?.fee?.toFixed(2)).toBe('5.00');
    // La oferta se conserva: oferta y modo ≠ rider = ya elegida.
    expect(row.delivery?.offeredModes).toEqual(['home', 'pickup_point']);
    expect(row.delivery?.offeredAt).not.toBeNull();
    // El pago sigue pagado: solo se devuelve la entrega, y la fianza no se toca.
    expect(row.payment).toMatchObject({
      status: 'paid',
      depositStatus: 'held',
    });
    expect(row.payment?.deliveryAmount.toFixed(2)).toBe('0.00');

    expect(await noticesOf(owner.id)).toEqual([
      {
        type: 'delivery_chosen',
        message:
          'bruno ha elegido recogida en tu domicilio para Taladro percutor Bosch.',
        reservationId: reservation.id,
      },
    ]);
    expect(await noticesOf(renter.id)).toEqual([]);
  });

  it('punto de recogida: guarda el punto y avisa con ese modo', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);
    const point = await prisma.pickupPoint.findFirstOrThrow();

    const response = await choose(reservation.id, renterToken, {
      mode: 'pickup_point',
      pickupPointId: point.id,
    });

    expect(response.status).toBe(200);
    expect(response.body.refundedAmount).toBe('5.00');
    expect(response.body.delivery.mode).toBe('pickup_point');
    expect(response.body.delivery.pickupPoint).toMatchObject({ id: point.id });
    const row = await stored(reservation.id);
    expect(row.deliveryMode).toBe('pickup_point');
    expect(row.delivery?.pickupPointId).toBe(point.id);
    expect((await noticesOf(owner.id))[0].message).toBe(
      `bruno ha elegido el punto de recogida ${point.name} para Taladro percutor Bosch.`,
    );
  });

  it('un pickupPointId de más con recogida en casa se ignora', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);
    const point = await prisma.pickupPoint.findFirstOrThrow();

    await choose(reservation.id, renterToken, {
      mode: 'home',
      pickupPointId: point.id,
    });

    expect((await stored(reservation.id)).delivery?.pickupPointId).toBeNull();
  });

  it('sin pago (flujo antiguo, aceptada) elige y devuelve 0,00 sin tocar la pasarela', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      status: 'accepted',
      payment: false,
    });

    const response = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(response.status).toBe(200);
    expect(response.body.refundedAmount).toBe('0.00');
    expect(response.body.deliveryOffer.refundedDeliveryAmount).toBeNull();
    expect(refund).not.toHaveBeenCalled();
  });

  it('si la pasarela falla, 502 y no cambia nada', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);
    vi.mocked(refund).mockRejectedValueOnce(new Error('Stripe caído'));

    const response = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(response.status).toBe(502);
    const row = await stored(reservation.id);
    expect(row.deliveryMode).toBe('rider');
    expect(row.delivery?.offeredAt).not.toBeNull();
    expect(row.payment?.deliveryAmount.toFixed(2)).toBe('5.00');
    expect(await noticesOf(owner.id)).toEqual([]);

    // Se puede volver a intentar.
    expect(
      (await choose(reservation.id, renterToken, { mode: 'home' })).status,
    ).toBe(200);
  });

  it('dos elecciones a la vez devuelven la tarifa una sola vez', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);

    const responses = await Promise.all([
      choose(reservation.id, renterToken, { mode: 'home' }),
      choose(reservation.id, renterToken, { mode: 'home' }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(vi.mocked(refund)).toHaveBeenCalledTimes(1);
  });

  it('después de elegir, el trabajo no vuelve a aparecer a los riders ni se puede aceptar', async () => {
    const { item, renter, renterToken, ritaToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id);
    await choose(reservation.id, renterToken, { mode: 'home' });

    const jobs = await get('/trabajos', ritaToken);
    const accept = await request(app)
      .post(`/api/trabajos/${reservation.id}/aceptar`)
      .set('Authorization', `Bearer ${ritaToken}`);

    expect(jobs.body.jobs).toEqual([]);
    expect(accept.status).toBe(404);
    expect((await stored(reservation.id)).delivery?.riderId).toBeNull();
  });

  it('mientras no se elige, el trabajo tampoco está para los riders', async () => {
    const { item, renter, ritaToken } = await setUp();
    await createOffered(item.id, renter.id);

    expect((await get('/trabajos', ritaToken)).body.jobs).toEqual([]);
  });
});

describe('GET /reservas/:id/otra-entrega/puntos', () => {
  function points(id: string, token?: string) {
    const call = request(app).get(`/api/reservas/${id}/otra-entrega/puntos`);
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  }

  it('un objeto sin ese modo activado, con la oferta «punto de recogida»: devuelve los puntos y se puede elegir el primero', async () => {
    const { item, renter, renterToken } = await setUp();
    expect(item.pickupPointDelivery).toBe(false);
    const reservation = await createOffered(item.id, renter.id, {
      modes: ['pickup_point'],
    });

    const response = await points(reservation.id, renterToken);

    expect(response.status).toBe(200);
    const list = response.body.pickupPoints as {
      id: string;
      name: string;
      address: string;
      neighborhood: string;
      distanceKm: number | null;
    }[];
    expect(list.length).toBeGreaterThan(0);
    expect(list[0]).toEqual({
      id: expect.any(String),
      name: expect.any(String),
      address: expect.any(String),
      neighborhood: expect.any(String),
      distanceKm: expect.anything(),
    });
    // Del más cercano al más lejano, como en US-05.01.
    const distances = list.map(({ distanceKm }) => distanceKm ?? 0);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));

    const chosen = await choose(reservation.id, renterToken, {
      mode: 'pickup_point',
      pickupPointId: list[0]!.id,
    });
    expect(chosen.status).toBe(200);
    expect(chosen.body.delivery.pickupPoint.id).toBe(list[0]!.id);
  });

  it('es la misma lista y el mismo orden que las opciones del objeto con el modo activado (US-05.01)', async () => {
    const { owner, renter, renterToken } = await setUp();
    const withPoints = await createTestItem(owner.id, {
      title: 'Sierra circular',
      pickupPointDelivery: true,
    });
    const reservation = await createOffered(withPoints.id, renter.id);

    const options = await request(app).get(
      `/api/objetos/${withPoints.id}/entrega`,
    );
    const response = await points(reservation.id, renterToken);

    expect(response.body.pickupPoints).toEqual(options.body.pickupPoints);
  });

  it('errores: 401, 404, 403 y 409', async () => {
    const { item, renter, renterToken, ownerToken, carlaToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      modes: ['pickup_point'],
    });

    expect((await points(reservation.id)).status).toBe(401);
    expect((await points('no-es-uuid', renterToken)).status).toBe(404);
    expect(
      (await points('00000000-0000-4000-8000-000000000000', renterToken))
        .status,
    ).toBe(404);
    for (const token of [ownerToken, carlaToken]) {
      const forbidden = await points(reservation.id, token);
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error).toBe(
        'Solo el arrendatario puede elegir la entrega de esta reserva.',
      );
    }

    const noPickup = await createOffered(item.id, renter.id, {
      startDate: day(5),
      modes: ['home'],
    });
    const refused = await points(noPickup.id, renterToken);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe(
      'El propietario no te ofrece un punto de recogida en esta reserva.',
    );

    const noOffer = await createOffered(item.id, renter.id, {
      startDate: day(6),
      offered: false,
    });
    const none = await points(noOffer.id, renterToken);
    expect(none.status).toBe(409);
    expect(none.body.error).toBe(NO_OFFER);

    await choose(reservation.id, renterToken, {
      mode: 'pickup_point',
      pickupPointId: (await prisma.pickupPoint.findFirstOrThrow()).id,
    });
    expect((await points(reservation.id, renterToken)).status).toBe(409);
  });
});

describe('GET /usuarios/me/reservas: lo de elegir la entrega', () => {
  it('el arrendatario ve la oferta y canChooseDelivery', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      modes: ['pickup_point'],
    });

    const response = await get('/usuarios/me/reservas', renterToken);

    const sent = response.body.sent.find(
      ({ id }: { id: string }) => id === reservation.id,
    );
    expect(sent.deliveryOffer.modes).toEqual(['pickup_point']);
    expect(sent.deliveryOffer.refundedDeliveryAmount).toBeNull();
    expect(typeof sent.deliveryOffer.offeredAt).toBe('string');
    expect(sent.canChooseDelivery).toBe(true);
  });

  it('el propietario ve la oferta pero no puede elegir', async () => {
    const { item, renter, ownerToken } = await setUp();
    await createOffered(item.id, renter.id);

    const response = await get('/usuarios/me/reservas', ownerToken);

    expect(response.body.received[0].deliveryOffer.modes).toHaveLength(2);
    expect(response.body.received[0].canChooseDelivery).toBe(false);
  });

  it('canChooseDelivery es falso sin oferta, con rider asignado o ya elegida', async () => {
    const { item, renter, renterToken, ownerToken } = await setUp();
    await createOffered(item.id, renter.id, { offered: false });
    const chosen = await createOffered(item.id, renter.id, {
      startDate: day(5),
    });
    await choose(chosen.id, renterToken, { mode: 'home' });

    const response = await get('/usuarios/me/reservas', renterToken);

    expect(
      response.body.sent.map(
        ({ canChooseDelivery }: { canChooseDelivery: boolean }) =>
          canChooseDelivery,
      ),
    ).toEqual([false, false]);
    // La elegida sigue llevando su oferta, para que el propietario vea qué se eligió.
    const mine = response.body.sent.find(
      ({ id }: { id: string }) => id === chosen.id,
    );
    expect(mine.deliveryOffer.modes).toEqual(['home', 'pickup_point']);
    // También al recargar se sabe cuánto se devolvió.
    expect(mine.deliveryOffer.refundedDeliveryAmount).toBe('5.00');
    expect(mine.delivery.mode).toBe('home');
    const received = await get('/usuarios/me/reservas', ownerToken);
    const seen = received.body.received.find(
      ({ id }: { id: string }) => id === chosen.id,
    );
    expect(seen).toMatchObject({
      deliveryOffer: { modes: ['home', 'pickup_point'] },
      noRider: false,
      canOfferDelivery: false,
    });
  });

  it('una reserva sin oferta lleva canChooseDelivery falso', async () => {
    const { item, renter, renterToken } = await setUp();
    await createTestReservation(item.id, renter.id, { status: 'pending' });

    const response = await get('/usuarios/me/reservas', renterToken);

    expect(response.body.sent[0]).toMatchObject({
      deliveryOffer: null,
      canChooseDelivery: false,
    });
  });
});

describe('cancelación automática si no se elige antes del inicio', () => {
  // Con el inicio ya pasado (la oferta se hizo cuando empezaba hoy o mañana).
  const PAST = { startDate: day(-1), endDate: day(-1) };

  it('GET /usuarios/me/reservas cancela, devuelve todo y avisa a los dos, una sola vez', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);

    const first = await get('/usuarios/me/reservas', renterToken);
    const second = await get('/usuarios/me/reservas', renterToken);

    expect(first.body.sent[0]).toMatchObject({
      id: reservation.id,
      status: 'cancelled',
      cancellationReason: 'delivery_not_chosen',
      cancellation: null,
      canChooseDelivery: false,
    });
    expect(second.body.sent[0].status).toBe('cancelled');
    // Todo: tarifa más alquiler (20 €) en un solo reembolso, y la fianza retenida se suelta.
    expect(vi.mocked(refund).mock.calls).toEqual([['alquiler_ref', 2000]]);
    expect(vi.mocked(release).mock.calls).toEqual([['fianza_ref']]);
    const row = await stored(reservation.id);
    expect(row.status).toBe('cancelled');
    expect(row.payment).toMatchObject({
      status: 'refunded',
      depositStatus: 'released',
    });
    // Sin penalización de US-04.05: no hay fila de cancelación.
    expect(row.cancellation).toBeNull();

    expect(await noticesOf(renter.id)).toEqual([
      {
        type: 'delivery_not_chosen',
        message:
          'Se ha cancelado tu solicitud de Taladro percutor Bosch porque no elegiste la entrega. Te hemos devuelto todo.',
        reservationId: reservation.id,
      },
    ]);
    expect(await noticesOf(owner.id)).toEqual([
      {
        type: 'delivery_not_chosen',
        message:
          'Se ha cancelado la solicitud de Taladro percutor Bosch porque bruno no ha elegido la entrega.',
        reservationId: reservation.id,
      },
    ]);
  });

  it('GET /notificaciones también cancela, y lo puede disparar el propietario', async () => {
    const { item, renter, owner, ownerToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);

    const response = await get('/notificaciones', ownerToken);

    expect(response.body.notifications[0]).toMatchObject({
      type: 'delivery_not_chosen',
      link: `/mis-solicitudes?pestana=recibidas&solicitud=${reservation.id}`,
    });
    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(await noticesOf(owner.id)).toHaveLength(1);
    expect(await noticesOf(renter.id)).toHaveLength(1);
  });

  it('lecturas a la vez de las dos partes cancelan y devuelven una sola vez', async () => {
    const { item, renter, renterToken, ownerToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);

    await Promise.all([
      get('/usuarios/me/reservas', renterToken),
      get('/notificaciones', ownerToken),
      get('/notificaciones', renterToken),
      get('/usuarios/me/reservas', ownerToken),
    ]);

    expect(vi.mocked(refund)).toHaveBeenCalledTimes(1);
    expect(
      await prisma.notification.count({
        where: { reservationId: reservation.id, type: 'delivery_not_chosen' },
      }),
    ).toBe(2);
  });

  it('alquiler de un día: la fianza retenida se libera', async () => {
    const { item, renter, renterToken } = await setUp();
    await createOffered(item.id, renter.id, {
      ...PAST,
      depositStatus: 'held',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(vi.mocked(release).mock.calls).toEqual([['fianza_ref']]);
  });

  it('alquiler largo: la fianza cobrada se devuelve, antes que el alquiler', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      startDate: day(-2),
      endDate: day(5),
      depositStatus: 'collected',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(vi.mocked(refund).mock.calls).toEqual([
      ['fianza_ref', undefined],
      ['alquiler_ref', 2000],
    ]);
    expect(release).not.toHaveBeenCalled();
    expect((await stored(reservation.id)).payment).toMatchObject({
      status: 'refunded',
      depositStatus: 'returned',
    });
  });

  it('con la fianza aún pendiente no se retiene para soltarla enseguida: queda liberada sin tocar la pasarela', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      ...PAST,
      depositStatus: 'pending',
    });

    await get('/usuarios/me/reservas', renterToken);

    expect(release).not.toHaveBeenCalled();
    expect(vi.mocked(refund).mock.calls).toEqual([['alquiler_ref', 2000]]);
    const row = await stored(reservation.id);
    expect(row.status).toBe('cancelled');
    expect(row.payment).toMatchObject({
      depositStatus: 'released',
      depositReference: null,
    });
  });

  it('sin pago el aviso no dice que se ha devuelto nada', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    await createOffered(item.id, renter.id, {
      ...PAST,
      status: 'accepted',
      payment: false,
    });

    await get('/usuarios/me/reservas', renterToken);

    const [notice] = await noticesOf(renter.id);
    expect(notice!.message).toBe(
      'Se ha cancelado tu solicitud de Taladro percutor Bosch porque no elegiste la entrega.',
    );
    expect(await noticesOf(owner.id)).toHaveLength(1);
  });

  it('sin pago (flujo antiguo) cancela sin mover dinero', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      ...PAST,
      status: 'accepted',
      payment: false,
    });

    await get('/usuarios/me/reservas', renterToken);

    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(refund).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it('no cancela lo que aún puede elegirse (empieza hoy o más adelante) ni lo que no tiene oferta', async () => {
    const { item, renter, renterToken } = await setUp();
    await createOffered(item.id, renter.id, { startDate: day(0) });
    await createOffered(item.id, renter.id, { startDate: day(3) });
    await createOffered(item.id, renter.id, { ...PAST, offered: false });
    await createOffered(item.id, renter.id, {
      ...PAST,
      mode: 'home',
      offered: false,
    });

    const response = await get('/usuarios/me/reservas', renterToken);

    // Bug #736: las dos pagadas sin oferta que empezaron ayer sí se cancelan, pero por no haberse
    // entregado, no por no elegir (sin motivo ni aviso de US-05.05). Generado con asistencia de IA –
    // revisado por Alex, 14/12/2026
    expect(
      response.body.sent.filter(
        ({ cancellationReason }: { cancellationReason: string | null }) =>
          cancellationReason === 'delivery_not_chosen',
      ),
    ).toHaveLength(0);
    expect(
      response.body.sent.filter(
        ({ startDate, status }: { startDate: string; status: string }) =>
          startDate >= day(0) && status === 'cancelled',
      ),
    ).toHaveLength(0);
    expect(
      await prisma.notification.count({
        where: { type: 'delivery_not_chosen' },
      }),
    ).toBe(0);
  });

  it('si la pasarela falla, la reserva sigue como estaba y la siguiente lectura lo reintenta', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);
    vi.mocked(refund).mockRejectedValueOnce(new Error('Stripe caído'));

    const failed = await get('/usuarios/me/reservas', renterToken);
    expect(failed.status).toBe(200);
    expect(failed.body.sent[0].status).toBe('paid');
    expect((await stored(reservation.id)).payment?.depositStatus).toBe('held');
    expect(await noticesOf(renter.id)).toEqual([]);

    const retried = await get('/usuarios/me/reservas', renterToken);
    expect(retried.body.sent[0].status).toBe('cancelled');
    expect(await noticesOf(renter.id)).toHaveLength(1);
  });

  it('si se suelta la fianza pero falla el reembolso del alquiler, se deshace todo y el reintento converge', async () => {
    const { item, renter, owner, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);
    vi.mocked(refund).mockRejectedValueOnce(new Error('Stripe caído'));

    const failed = await get('/usuarios/me/reservas', renterToken);
    expect(failed.body.sent[0].status).toBe('paid');
    expect((await stored(reservation.id)).payment).toMatchObject({
      status: 'paid',
      depositStatus: 'held',
    });
    expect(await noticesOf(owner.id)).toEqual([]);

    const retried = await get('/usuarios/me/reservas', renterToken);
    const again = await get('/notificaciones', renterToken);

    expect(retried.body.sent[0].status).toBe('cancelled');
    expect(again.status).toBe(200);
    // La suelta de la fianza se repite (la pasarela la trata como éxito) y el reembolso del alquiler
    // solo se concreta una vez: el primer intento falló y el segundo se hizo; después, nada.
    expect(vi.mocked(release)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(refund)).toHaveBeenCalledTimes(2);
    expect((await stored(reservation.id)).payment).toMatchObject({
      status: 'refunded',
      depositStatus: 'released',
    });
    expect(await noticesOf(owner.id)).toHaveLength(1);
    expect(await noticesOf(renter.id)).toHaveLength(1);
  });

  it('una reserva ya elegida no se cancela por no elegir (sí por no entregarse, bug #736) ni se puede volver a elegir u ofrecer', async () => {
    const { item, renter, renterToken, ownerToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, {
      startDate: day(0),
    });
    await choose(reservation.id, renterToken, { mode: 'home' });
    // Pasa el día de inicio: el inicio queda en el pasado.
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { startDate: new Date(day(-1)), endDate: new Date(day(-1)) },
    });

    const read = await get('/usuarios/me/reservas', renterToken);
    await get('/notificaciones', ownerToken);

    // Bug #736: no se cancela por no elegir, pero sí por no haberse entregado antes del inicio
    // (sin motivo): se devuelve el resto del alquiler y se suelta la fianza. Generado con asistencia
    // de IA – revisado por Alex, 14/12/2026
    expect(read.body.sent[0]).toMatchObject({
      status: 'cancelled',
      cancellationReason: null,
      delivery: { mode: 'home' },
    });
    expect((await stored(reservation.id)).status).toBe('cancelled');
    expect(
      vi.mocked(refund).mock.calls.map((call) => call.slice(0, 2)),
    ).toEqual([
      ['alquiler_ref', 500],
      ['alquiler_ref', 1500],
    ]);
    expect(vi.mocked(release).mock.calls).toEqual([['fianza_ref']]);
    expect(
      await prisma.notification.count({
        where: { type: 'delivery_not_chosen' },
      }),
    ).toBe(0);
    const again = await choose(reservation.id, renterToken, { mode: 'home' });
    expect(again.status).toBe(409);
    const offerAgain = await request(app)
      .post(`/api/reservas/${reservation.id}/otra-entrega/ofrecer`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ modes: ['home'] });
    expect(offerAgain.status).toBe(409);
  });

  it('elegir después de cancelada sola es un 409', async () => {
    const { item, renter, renterToken } = await setUp();
    const reservation = await createOffered(item.id, renter.id, PAST);
    await get('/usuarios/me/reservas', renterToken);

    const response = await choose(reservation.id, renterToken, {
      mode: 'home',
    });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe(CANCELLED);
  });
});
