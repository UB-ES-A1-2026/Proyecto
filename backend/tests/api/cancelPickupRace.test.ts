import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { findReservationForTracking } from '../../src/repositories/deliveryTrackingRepository.js';
import { prisma } from '../../src/repositories/prisma.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Bug #739, la carrera inversa: si la cancelación se confirma mientras el rider marca «Recogida»,
// la entrega de una reserva cancelada no puede avanzar. Nunca quedan «Cancelada» y «Recogida» a la
// vez: o se cancela y la entrega sigue asignada, o se recoge y la cancelación da 409.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026

// La lectura de la entrega de verdad, pero se puede parar una vez: así se reproduce sin depender
// del azar un rider que ha leído la reserva «pagada» y avanza cuando ya se ha cancelado.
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

beforeEach(async () => {
  await resetDb();
  gate.hold = null;
  vi.mocked(findReservationForTracking).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function daysFromToday(days: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// ana es la propietaria, bruno el arrendatario y rita la rider, ya asignada. Reserva pagada a 5
// días, con las fotos de la entrega confirmadas.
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
  const reservation = await prisma.reservation.create({
    data: {
      itemId: item.id,
      renterId: renter.id,
      startDate: new Date(daysFromToday(5)),
      endDate: new Date(daysFromToday(6)),
      totalPrice: 20,
      status: 'paid',
      deliveryMode: 'rider',
      delivery: {
        create: {
          riderId: rider.id,
          deliveryCode: '048213',
          status: 'assigned',
          assignedAt: new Date(),
        },
      },
      payment: {
        create: {
          rentalAmount: 20,
          deliveryAmount: 3,
          depositAmount: 30,
          status: 'paid',
          depositStatus: 'held',
          rentalReference: 'alquiler_ref',
          depositReference: 'fianza_ref',
        },
      },
    },
  });
  await confirmDeliveryPhotos(reservation.id, owner.id);
  return {
    reservation,
    ownerToken: await loginAs('ana@rentit.test'),
    riderToken: await loginAs('rita@rentit.test'),
  };
}

function cancel(id: string, token: string) {
  return request(app)
    .post(`/api/reservas/${id}/cancelar`)
    .set('Authorization', `Bearer ${token}`);
}

function pickUp(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/estado`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'picked_up' });
}

async function stored(id: string) {
  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id },
    include: { delivery: true },
  });
  return { status: reservation.status, delivery: reservation.delivery?.status };
}

describe('cancelar y marcar «Recogida» a la vez (bug #739)', () => {
  it('el rider que leyó la reserva pagada no la recoge si se cancela mientras tanto: 409', async () => {
    const { reservation, ownerToken, riderToken } = await setUp();
    let release = () => undefined as void;
    gate.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reached = new Promise<void>((resolve) => {
      gate.reached = resolve;
    });

    // El rider lee la reserva «pagada» y se queda parado; mientras, el propietario cancela.
    const pick = pickUp(reservation.id, riderToken).then((r) => r);
    await reached;
    expect((await cancel(reservation.id, ownerToken)).status).toBe(200);
    release();
    const response = await pick;

    expect(response.status).toBe(409);
    expect(await stored(reservation.id)).toEqual({
      status: 'cancelled',
      delivery: 'assigned',
    });
  });

  it('a la vez, nunca quedan «Cancelada» y «Recogida» a la vez', async () => {
    for (let round = 0; round < 5; round += 1) {
      await resetDb();
      const { reservation, ownerToken, riderToken } = await setUp();

      const [cancelled, picked] = await Promise.all([
        cancel(reservation.id, ownerToken),
        pickUp(reservation.id, riderToken),
      ]);

      // Exactamente una de las dos gana.
      expect([cancelled.status, picked.status].sort()).toEqual([200, 409]);
      const final = await stored(reservation.id);
      expect(final).toEqual(
        cancelled.status === 200
          ? { status: 'cancelled', delivery: 'assigned' }
          : { status: 'paid', delivery: 'picked_up' },
      );
    }
  });
});
