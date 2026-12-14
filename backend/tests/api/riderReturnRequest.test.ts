// Tarea #770: pedir y cancelar un rider para devolver el objeto (US-05.10, #733). Un test por cada
// caso del contrato (comentario «Contrato de la API» de #733).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DeliveryMode } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { quoteRiderFee } from '../../src/services/deliveryFee.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// El canal en tiempo real de verdad, pero espiado: así se comprueba a quién avisa y con qué.
vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

const NOT_RETURNABLE =
  'Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider.';
const ALREADY_REQUESTED = 'Ya has pedido un rider para devolver el objeto.';
const RIDER_ACCEPTED =
  'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.';
const NOTHING_TO_CANCEL = 'No has pedido ningún rider para devolver el objeto.';
const PICKUP_ADDRESS = 'Carrer de Verdi 10, 2n 1a';

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria, bruno el arrendatario y rita la rider de la ida, que ya le ha entregado
// el objeto: la reserva está «En curso». oscar es otro rider, para la vuelta aceptada.
async function setUp({
  mode = 'rider',
  status = 'in_progress',
  fee = '5.00',
}: {
  mode?: DeliveryMode;
  status?: 'paid' | 'in_progress' | 'finished';
  fee?: string | null;
} = {}) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rider = await createTestUser({
    username: 'rita',
    email: 'rita@rentit.test',
    isRider: true,
  });
  const returnRider = await createTestUser({
    username: 'oscar',
    email: 'oscar@rentit.test',
    isRider: true,
  });
  const item = await createTestItem(owner.id, {
    title: 'Máquina de raclette',
    homeDelivery: true,
    riderDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.id, {
    status,
  });
  const withRider = mode === 'rider';
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create: withRider
          ? {
              riderId: rider.id,
              deliveryCode: '048213',
              deliveryAddress: PICKUP_ADDRESS,
              deliveryNeighborhood: 'Sants',
              fee,
              status: status === 'paid' ? 'assigned' : 'delivered',
              assignedAt: new Date(),
              deliveredAt: status === 'paid' ? null : new Date(),
            }
          : { status: 'delivered', deliveredAt: new Date() },
      },
    },
  });

  return {
    reservation,
    owner,
    renter,
    rider,
    returnRider,
    renterToken: await loginAs('bruno@rentit.test'),
    ownerToken: await loginAs('ana@rentit.test'),
    riderToken: await loginAs('rita@rentit.test'),
    returnRiderToken: await loginAs('oscar@rentit.test'),
  };
}

function track(id: string, token: string) {
  return request(app)
    .get(`/api/entregas/${id}`)
    .set('Authorization', `Bearer ${token}`);
}

function requestReturn(id: string, token?: string) {
  const call = request(app).post(`/api/entregas/${id}/vuelta`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function cancelReturn(id: string, token?: string) {
  const call = request(app).delete(`/api/entregas/${id}/vuelta`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function markReturned(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/devuelta`)
    .set('Authorization', `Bearer ${token}`);
}

// Lo que hará US-10.05 (#734) al aceptar la vuelta: aquí, directamente en la BD.
async function acceptReturn(reservationId: string, riderId: string) {
  await prisma.riderReturn.update({
    where: { reservationId },
    data: { status: 'assigned', riderId, assignedAt: new Date() },
  });
}

function findReturn(reservationId: string) {
  return prisma.riderReturn.findUnique({ where: { reservationId } });
}

function ownerNotices(ownerId: string) {
  return prisma.notification.findMany({
    where: { userId: ownerId },
    select: { type: true, message: true, reservationId: true },
    orderBy: { createdAt: 'asc' },
  });
}

describe('GET /api/entregas/:id (returnRequest y returnTrip)', () => {
  it('offers the renter a rider for the return, at the fee of the outbound trip', async () => {
    const { reservation, renterToken } = await setUp();

    const response = await track(reservation.id, renterToken);

    expect(response.status).toBe(200);
    expect(response.body.returnRequest).toEqual({
      fee: '5.00',
      pickupAddress: PICKUP_ADDRESS,
    });
    expect(response.body.returnTrip).toBeNull();
  });

  it('quotes the fee when the outbound trip has none saved', async () => {
    const { reservation, renterToken } = await setUp({ fee: null });

    const response = await track(reservation.id, renterToken);

    expect(response.body.returnRequest.fee).toBe(
      quoteRiderFee('Gràcia', 'Sants').fee,
    );
  });

  it('only offers it to the renter', async () => {
    const { reservation, ownerToken, riderToken } = await setUp();

    for (const token of [ownerToken, riderToken]) {
      const response = await track(reservation.id, token);
      expect(response.body.returnRequest).toBeNull();
      expect(response.body.returnTrip).toBeNull();
    }
  });

  it.each([
    ['the reservation is not in progress yet', { status: 'paid' as const }],
    ['the reservation is finished', { status: 'finished' as const }],
    ['the item was delivered at home', { mode: 'home' as const }],
  ])('does not offer it when %s', async (_case, options) => {
    const { reservation, renterToken } = await setUp(options);

    const response = await track(reservation.id, renterToken);

    expect(response.body.returnRequest).toBeNull();
    expect(response.body.returnTrip).toBeNull();
  });

  it('shows the pending return to the three, with the code only to the owner', async () => {
    const { reservation, renterToken, ownerToken, riderToken } = await setUp();
    await requestReturn(reservation.id, renterToken);
    const saved = await findReturn(reservation.id);

    const byRenter = await track(reservation.id, renterToken);
    const byOwner = await track(reservation.id, ownerToken);
    const byRider = await track(reservation.id, riderToken);

    const returnTrip = {
      status: 'pending',
      steps: [
        { status: 'pending', at: saved?.requestedAt.toISOString() },
        { status: 'assigned', at: null },
        { status: 'picked_up', at: null },
        { status: 'on_the_way', at: null },
        { status: 'delivered', at: null },
      ],
      fee: '5.00',
      requestedAt: saved?.requestedAt.toISOString(),
      rider: null,
      mine: false,
      code: null,
    };
    expect(byRenter.body.returnRequest).toBeNull();
    expect(byRenter.body.returnTrip).toEqual(returnTrip);
    expect(byOwner.body.returnRequest).toBeNull();
    expect(byOwner.body.returnTrip).toEqual({
      ...returnTrip,
      code: saved?.code,
    });
    expect(byRider.body.returnTrip).toEqual(returnTrip);
  });

  it('shows who accepted it and when', async () => {
    const { reservation, renterToken, returnRider } = await setUp();
    await requestReturn(reservation.id, renterToken);
    await acceptReturn(reservation.id, returnRider.id);

    const response = await track(reservation.id, renterToken);

    expect(response.body.returnTrip.status).toBe('assigned');
    expect(response.body.returnTrip.rider).toEqual({
      id: returnRider.id,
      username: 'oscar',
    });
    expect(response.body.returnTrip.steps[1]).toEqual({
      status: 'assigned',
      at: expect.any(String),
    });
  });
});

describe('POST /api/entregas/:id/vuelta', () => {
  it('creates the request «Buscando rider» with a new code, and tells the owner', async () => {
    const { reservation, owner, renter, rider, renterToken } = await setUp();

    const response = await requestReturn(reservation.id, renterToken);

    expect(response.status).toBe(201);
    expect(response.body.reservationStatus).toBe('in_progress');
    expect(response.body.returnRequest).toBeNull();
    expect(response.body.returnTrip).toMatchObject({
      status: 'pending',
      fee: '5.00',
      rider: null,
      code: null,
    });
    const saved = await findReturn(reservation.id);
    expect(saved).toMatchObject({
      pickupAddress: PICKUP_ADDRESS,
      pickupNeighborhood: 'Sants',
      status: 'pending',
      riderId: null,
      codeAttempts: 0,
    });
    expect(saved?.fee.toFixed(2)).toBe('5.00');
    expect(saved?.code).toMatch(/^[0-9]{6}$/);
    // Ni se cobra nada ni cambia la ida.
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.status).toBe('delivered');
    expect(delivery.returnedAt).toBeNull();
    expect(await ownerNotices(owner.id)).toEqual([
      {
        type: 'delivery_status',
        message: 'bruno ha pedido un rider para devolverte Máquina de raclette',
        reservationId: reservation.id,
      },
    ]);
    expect(publish).toHaveBeenCalledWith(
      expect.arrayContaining([renter.id, owner.id, rider.id]),
      'entrega.estado',
      {
        reservationId: reservation.id,
        status: 'pending',
        at: saved?.requestedAt.toISOString(),
        leg: 'return',
      },
    );
  });

  it('returns 401 without a session', async () => {
    const { reservation } = await setUp();

    expect((await requestReturn(reservation.id)).status).toBe(401);
  });

  it('returns 403 to the owner and to the rider', async () => {
    const { reservation, ownerToken, riderToken } = await setUp();

    for (const token of [ownerToken, riderToken]) {
      const response = await requestReturn(reservation.id, token);
      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        error: 'Solo el arrendatario puede marcar este paso.',
      });
    }
    expect(await findReturn(reservation.id)).toBeNull();
  });

  it('returns 403 to someone outside the reservation', async () => {
    const { reservation, returnRiderToken } = await setUp();

    const response = await requestReturn(reservation.id, returnRiderToken);

    expect(response.status).toBe(403);
  });

  it.each([
    ['the reservation is not in progress yet', { status: 'paid' as const }],
    ['the reservation is finished', { status: 'finished' as const }],
    ['the item was delivered at home', { mode: 'home' as const }],
  ])('returns 409 when %s', async (_case, options) => {
    const { reservation, renterToken } = await setUp(options);

    const response = await requestReturn(reservation.id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOT_RETURNABLE });
    expect(await findReturn(reservation.id)).toBeNull();
  });

  it('returns 409 on a second request', async () => {
    const { reservation, owner, renterToken } = await setUp();
    await requestReturn(reservation.id, renterToken);

    const response = await requestReturn(reservation.id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_REQUESTED });
    expect(await ownerNotices(owner.id)).toHaveLength(1);
  });

  it('only creates one request on a double click', async () => {
    const { reservation, owner, renterToken } = await setUp();

    const responses = await Promise.all([
      requestReturn(reservation.id, renterToken),
      requestReturn(reservation.id, renterToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.riderReturn.count()).toBe(1);
    expect(await ownerNotices(owner.id)).toHaveLength(1);
  });
});

describe('DELETE /api/entregas/:id/vuelta', () => {
  it('cancels the request while no rider has accepted it, and tells the owner', async () => {
    const { reservation, owner, renter, renterToken } = await setUp();
    await requestReturn(reservation.id, renterToken);
    vi.mocked(publish).mockClear();

    const response = await cancelReturn(reservation.id, renterToken);

    expect(response.status).toBe(200);
    expect(response.body.returnTrip).toBeNull();
    expect(response.body.returnRequest).toEqual({
      fee: '5.00',
      pickupAddress: PICKUP_ADDRESS,
    });
    expect(await findReturn(reservation.id)).toBeNull();
    expect(
      (await ownerNotices(owner.id)).map(({ message }) => message),
    ).toEqual([
      'bruno ha pedido un rider para devolverte Máquina de raclette',
      'bruno ya no necesita rider para devolver Máquina de raclette',
    ]);
    expect(publish).toHaveBeenCalledWith(
      expect.arrayContaining([renter.id, owner.id]),
      'entrega.estado',
      expect.objectContaining({
        reservationId: reservation.id,
        status: 'cancelled',
        leg: 'return',
      }),
    );
  });

  it('lets the renter ask again after cancelling', async () => {
    const { reservation, renterToken } = await setUp();
    await requestReturn(reservation.id, renterToken);
    await cancelReturn(reservation.id, renterToken);

    const response = await requestReturn(reservation.id, renterToken);

    expect(response.status).toBe(201);
    expect(await findReturn(reservation.id)).not.toBeNull();
  });

  it('returns 401 without a session', async () => {
    const { reservation } = await setUp();

    expect((await cancelReturn(reservation.id)).status).toBe(401);
  });

  it('returns 403 to the owner and keeps the request', async () => {
    const { reservation, renterToken, ownerToken } = await setUp();
    await requestReturn(reservation.id, renterToken);

    const response = await cancelReturn(reservation.id, ownerToken);

    expect(response.status).toBe(403);
    expect(await findReturn(reservation.id)).not.toBeNull();
  });

  it('returns 409 once a rider has accepted it', async () => {
    const { reservation, owner, renterToken, returnRider } = await setUp();
    await requestReturn(reservation.id, renterToken);
    await acceptReturn(reservation.id, returnRider.id);

    const response = await cancelReturn(reservation.id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RIDER_ACCEPTED });
    expect((await findReturn(reservation.id))?.riderId).toBe(returnRider.id);
    expect(await ownerNotices(owner.id)).toHaveLength(1);
  });

  it('returns 409 when there is nothing to cancel', async () => {
    const { reservation, renterToken } = await setUp();

    const response = await cancelReturn(reservation.id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NOTHING_TO_CANCEL });
  });

  it('only cancels once on a double click', async () => {
    const { reservation, owner, renterToken } = await setUp();
    await requestReturn(reservation.id, renterToken);

    const responses = await Promise.all([
      cancelReturn(reservation.id, renterToken),
      cancelReturn(reservation.id, renterToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(responses.find(({ status }) => status === 409)?.body.error).toBe(
      NOTHING_TO_CANCEL,
    );
    expect(await ownerNotices(owner.id)).toHaveLength(2);
  });
});

describe('POST /api/entregas/:id/devuelta with a return rider', () => {
  it('cancels the pending request and finishes the rental', async () => {
    const { reservation, renterToken } = await setUp();
    await requestReturn(reservation.id, renterToken);

    const response = await markReturned(reservation.id, renterToken);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('finished');
    expect(response.body.returnedAt).toEqual(expect.any(String));
    expect(response.body.returnTrip).toBeNull();
    expect(response.body.returnRequest).toBeNull();
    expect(await findReturn(reservation.id)).toBeNull();
  });

  it('returns 409 once a rider has accepted it, and changes nothing', async () => {
    const { reservation, renterToken, returnRider } = await setUp();
    await requestReturn(reservation.id, renterToken);
    await acceptReturn(reservation.id, returnRider.id);

    const response = await markReturned(reservation.id, renterToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RIDER_ACCEPTED });
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
      include: { delivery: true },
    });
    expect(saved.status).toBe('in_progress');
    expect(saved.delivery?.returnedAt).toBeNull();
    expect((await findReturn(reservation.id))?.status).toBe('assigned');
  });

  it('never leaves a pending request on a finished rental when both arrive at once', async () => {
    const { reservation, renterToken } = await setUp();

    const [asked, returned] = await Promise.all([
      requestReturn(reservation.id, renterToken),
      markReturned(reservation.id, renterToken),
    ]);

    expect(returned.status).toBe(200);
    expect([201, 409]).toContain(asked.status);
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(saved.status).toBe('finished');
    expect(await findReturn(reservation.id)).toBeNull();
  });
});
