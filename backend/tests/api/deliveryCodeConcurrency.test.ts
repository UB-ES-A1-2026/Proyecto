import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { findReservationForTracking } from '../../src/repositories/deliveryTrackingRepository.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Bug #740: el código de 6 cifras con intentos a la vez. Nunca se comprueban más de 5 códigos,
// aunque las peticiones lleguen juntas o hayan leído la entrega antes de que se bloqueara.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026

// La lectura de la entrega de verdad, pero se puede parar una vez: así se reproduce sin depender
// del azar una petición que ha leído «0 intentos» y compara cuando las demás ya lo han bloqueado.
const gate: { hold: Promise<void> | null; reached: () => void } = {
  hold: null,
  reached: () => undefined,
};
vi.mock(
  '../../src/repositories/deliveryTrackingRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/deliveryTrackingRepository.js')
      >();
    return {
      ...actual,
      findReservationForTracking: vi.fn(async (id: string) => {
        const reservation = await actual.findReservationForTracking(id);
        const hold = gate.hold;
        if (hold) {
          gate.hold = null;
          gate.reached();
          await hold;
        }
        return reservation;
      }),
    };
  },
);

const CODE = '048213';
const LOCKED = 'El código se ha bloqueado tras 5 intentos fallidos.';

beforeEach(async () => {
  await resetDb();
  gate.hold = null;
  vi.mocked(findReservationForTracking).mockClear();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria, bruno el arrendatario y rita la rider, con la entrega ya «En camino».
async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rider = await createTestUser({
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const item = await createTestItem(owner.id, { riderDelivery: true });
  const reservation = await createTestReservation(item.id, renter.id, {
    status: 'paid',
  });
  const now = new Date();
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: 'rider',
      delivery: {
        create: {
          riderId: rider.id,
          deliveryCode: CODE,
          status: 'on_the_way',
          assignedAt: now,
          pickedUpAt: now,
          onTheWayAt: now,
        },
      },
    },
  });
  await confirmDeliveryPhotos(reservation.id, owner.id);
  return { reservation, riderToken: await loginAs('rita@rentit.test') };
}

function deliver(id: string, code: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/estado`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'delivered', code });
}

// Códigos de 6 cifras distintos y todos incorrectos.
function wrongCodes(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    String(100000 + index * 7),
  ).filter((code) => code !== CODE);
}

async function storedDelivery(reservationId: string) {
  return prisma.delivery.findUniqueOrThrow({ where: { reservationId } });
}

describe('POST /api/entregas/:id/estado con intentos de código a la vez (bug #740)', () => {
  it('una petición que leyó la entrega antes del bloqueo ya no puede entregar con el código bueno', async () => {
    const { reservation, riderToken } = await setUp();
    let release = () => undefined as void;
    gate.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reached = new Promise<void>((resolve) => {
      gate.reached = resolve;
    });

    // La del código bueno lee «0 intentos» y se queda parada.
    const right = deliver(reservation.id, CODE, riderToken).then((r) => r);
    await reached;
    // Mientras, llegan a la vez 8 códigos incorrectos: 5 cuentan y el resto ya se rechaza.
    const wrong = await Promise.all(
      wrongCodes(8).map((code) => deliver(reservation.id, code, riderToken)),
    );
    release();
    const response = await right;

    expect(wrong.map(({ status }) => status).sort()).toEqual([
      400, 400, 400, 400, 400, 409, 409, 409,
    ]);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: LOCKED, field: 'code' });
    const delivery = await storedDelivery(reservation.id);
    expect(delivery.status).toBe('on_the_way');
    expect(delivery.codeAttempts).toBe(5);
    const stored = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(stored.status).toBe('paid');
  });

  it('con una ráfaga de códigos distintos a la vez, nunca se comprueban más de 5', async () => {
    const { reservation, riderToken } = await setUp();

    const responses = await Promise.all(
      [...wrongCodes(30), CODE].map((code) =>
        deliver(reservation.id, code, riderToken),
      ),
    );

    // Cada código incorrecto comprobado es un 400; el bueno, si llega antes del bloqueo, un 200; el
    // resto, 409 bloqueado. Con 30 incorrectos siempre se agotan los 5 intentos.
    const failed = responses.filter(({ status }) => status === 400);
    const delivered = responses.filter(({ status }) => status === 200);
    const locked = responses.filter(({ status }) => status === 409);
    expect(failed).toHaveLength(5);
    expect(delivered.length).toBeLessThanOrEqual(1);
    expect(locked).toHaveLength(responses.length - 5 - delivered.length);
    const delivery = await storedDelivery(reservation.id);
    expect(delivery.codeAttempts).toBe(5);
    expect(delivery.status).toBe(
      delivered.length === 1 ? 'delivered' : 'on_the_way',
    );
  });

  it('cada fallo dice los intentos que quedan contados en la BD, no los leídos antes', async () => {
    const { reservation, riderToken } = await setUp();

    const responses = await Promise.all(
      wrongCodes(3).map((code) => deliver(reservation.id, code, riderToken)),
    );

    expect(responses.map(({ body }) => body.error).sort()).toEqual([
      'El código no es correcto. Te quedan 2 intentos.',
      'El código no es correcto. Te quedan 3 intentos.',
      'El código no es correcto. Te quedan 4 intentos.',
    ]);
    expect((await storedDelivery(reservation.id)).codeAttempts).toBe(3);
  });
});
