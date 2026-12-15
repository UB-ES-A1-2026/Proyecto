import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { authorizeDeposit } from '../../src/services/paymentGateway.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Bug #737: el objeto no se entrega antes de la fecha de inicio, y la fianza se retiene antes de
// entregarlo («Ya tengo el objeto» en el domicilio o en el armario, y «Recogida» con rider). Si no
// se puede retener, 402 y no cambia nada. La pasarela simulada de verdad, pero espiada.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return { ...actual, authorizeDeposit: vi.fn(actual.authorizeDeposit) };
});

const authorizeDepositMock = vi.mocked(authorizeDeposit);
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NOT_STARTED = 'El alquiler empieza el';
const DEPOSIT_FAILED =
  'No se ha podido retener la fianza, así que el objeto todavía no se puede entregar. Inténtalo de nuevo en unos minutos.';

beforeEach(async () => {
  await resetDb();
  authorizeDepositMock.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// «AAAA-MM-DD» de dentro de `days` días en España.
function inDays(days: number): string {
  const today = new Date(`${todayInSpain()}T00:00:00.000Z`);
  return new Date(today.getTime() + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

type Setup = {
  mode: 'home' | 'pickup_point' | 'rider';
  startInDays: number;
  days?: number;
  deposit?: { depositStatus: 'pending' | 'held'; rentalReference?: string };
};

// ana es la propietaria y bruno el arrendatario (rita, la rider, con rider). Reserva pagada, con
// las fotos de la entrega ya confirmadas y la fianza como se pida.
async function setUp({ mode, startInDays, days = 1, deposit }: Setup) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rider = await createTestUser({
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const item = await createTestItem(owner.id, {
    homeDelivery: true,
    riderDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.id, {
    status: 'paid',
    startDate: inDays(startInDays),
    endDate: inDays(startInDays + days - 1),
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create:
          mode === 'rider'
            ? {
                riderId: rider.id,
                deliveryCode: '048213',
                status: 'assigned',
                assignedAt: new Date(),
              }
            : {},
      },
      ...(deposit && {
        payment: {
          create: {
            rentalAmount: 15,
            depositAmount: 30,
            status: 'paid',
            rentalReference: deposit.rentalReference ?? 'pi_alquiler',
            depositStatus: deposit.depositStatus,
            depositReference:
              deposit.depositStatus === 'held' ? 'pi_fianza' : null,
          },
        },
      }),
    },
  });
  await confirmDeliveryPhotos(reservation.id, owner.id);
  return {
    reservation,
    renterToken: await loginAs('bruno@rentit.test'),
    riderToken: await loginAs('rita@rentit.test'),
  };
}

function received(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/recibida`)
    .set('Authorization', `Bearer ${token}`);
}

function pickedUp(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/estado`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'picked_up' });
}

async function state(reservationId: string) {
  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
    include: { payment: true, delivery: true },
  });
  return {
    status: reservation.status,
    delivery: reservation.delivery?.status,
    deposit: reservation.payment?.depositStatus,
  };
}

describe('entregar el objeto antes de la fecha de inicio (bug #737)', () => {
  it.each(['home', 'pickup_point'] as const)(
    '«Ya tengo el objeto» (%s) antes del inicio: 409 y no cambia nada',
    async (mode) => {
      const { reservation, renterToken } = await setUp({
        mode,
        startInDays: 3,
        deposit: { depositStatus: 'pending' },
      });

      const response = await received(reservation.id, renterToken);

      expect(response.status).toBe(409);
      expect(response.body.error).toMatch(
        /^El alquiler empieza el \d+ de \w+ de \d{4}: hasta ese día no se puede entregar el objeto\.$/,
      );
      expect(await state(reservation.id)).toEqual({
        status: 'paid',
        delivery: 'pending',
        deposit: 'pending',
      });
      expect(authorizeDepositMock).not.toHaveBeenCalled();
    },
  );

  it('con rider, «Recogida» antes del inicio: 409 y la entrega sigue asignada', async () => {
    const { reservation, riderToken } = await setUp({
      mode: 'rider',
      startInDays: 1,
      deposit: { depositStatus: 'pending' },
    });

    const response = await pickedUp(reservation.id, riderToken);

    expect(response.status).toBe(409);
    expect(response.body.error).toContain(NOT_STARTED);
    expect(await state(reservation.id)).toEqual({
      status: 'paid',
      delivery: 'assigned',
      deposit: 'pending',
    });
  });
});

describe('la fianza se retiene antes de entregar el objeto (bug #737)', () => {
  it('«Ya tengo el objeto» el día de inicio retiene la fianza pendiente (1 día: retenida)', async () => {
    const { reservation, renterToken } = await setUp({
      mode: 'home',
      startInDays: 0,
      deposit: { depositStatus: 'pending' },
    });

    expect((await received(reservation.id, renterToken)).status).toBe(200);

    expect(await state(reservation.id)).toEqual({
      status: 'in_progress',
      delivery: 'delivered',
      deposit: 'held',
    });
    expect(authorizeDepositMock).toHaveBeenCalledWith('pi_alquiler', 3000, {
      capture: false,
    });
  });

  it('con rider, «Recogida» el día de inicio cobra la fianza de un alquiler de varios días', async () => {
    const { reservation, riderToken } = await setUp({
      mode: 'rider',
      startInDays: 0,
      days: 3,
      deposit: { depositStatus: 'pending' },
    });

    expect((await pickedUp(reservation.id, riderToken)).status).toBe(200);

    expect(await state(reservation.id)).toEqual({
      status: 'paid',
      delivery: 'picked_up',
      deposit: 'collected',
    });
  });

  it('si la tarjeta no permite retenerla: 402, la fianza sigue pendiente y no se entrega', async () => {
    const { reservation, renterToken, riderToken } = await setUp({
      mode: 'rider',
      startInDays: 0,
      deposit: { depositStatus: 'pending' },
    });
    authorizeDepositMock.mockRejectedValueOnce(new Error('card_declined'));

    const response = await pickedUp(reservation.id, riderToken);

    expect(response.status).toBe(402);
    expect(response.body.error).toBe(DEPOSIT_FAILED);
    expect(await state(reservation.id)).toEqual({
      status: 'paid',
      delivery: 'assigned',
      deposit: 'pending',
    });
    // El arrendatario tampoco puede saltárselo: con rider no marca nada.
    expect((await received(reservation.id, renterToken)).status).toBe(409);
  });

  it('en el armario, si no se puede retener: 402 y el alquiler no empieza', async () => {
    const { reservation, renterToken } = await setUp({
      mode: 'pickup_point',
      startInDays: 0,
      deposit: { depositStatus: 'pending' },
    });
    authorizeDepositMock.mockRejectedValueOnce(new Error('card_declined'));

    const response = await received(reservation.id, renterToken);

    expect(response.status).toBe(402);
    expect(response.body.error).toBe(DEPOSIT_FAILED);
    expect(await state(reservation.id)).toEqual({
      status: 'paid',
      delivery: 'pending',
      deposit: 'pending',
    });
  });

  it('con la fianza ya retenida no vuelve a llamar a la pasarela', async () => {
    const { reservation, renterToken } = await setUp({
      mode: 'home',
      startInDays: 0,
      deposit: { depositStatus: 'held' },
    });

    expect((await received(reservation.id, renterToken)).status).toBe(200);

    expect((await state(reservation.id)).deposit).toBe('held');
    expect(authorizeDepositMock).not.toHaveBeenCalled();
  });

  it('sin fianza (menos de 0,50 € o sin pago) se entrega sin llamar a la pasarela', async () => {
    const { reservation, renterToken } = await setUp({
      mode: 'home',
      startInDays: 0,
    });

    expect((await received(reservation.id, renterToken)).status).toBe(200);
    expect((await state(reservation.id)).status).toBe('in_progress');
    expect(authorizeDepositMock).not.toHaveBeenCalled();
  });
});
