// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { getWeeklyRentals } from '../../src/services/adminWeeklyRentalsService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// «Alquileres por semana» del Resumen (US-11.07, #596, tarea #669): contrato del comentario de
// Kai en #596.

const ADMIN_ONLY = { error: 'Solo un admin puede ver el resumen del panel.' };
// Jueves 10/12/2026 a las 11:00 en España: la semana actual empieza el lunes 7/12.
const THURSDAY = new Date('2026-12-10T10:00:00.000Z');
const MONDAYS = [
  '2026-10-19',
  '2026-10-26',
  '2026-11-02',
  '2026-11-09',
  '2026-11-16',
  '2026-11-23',
  '2026-11-30',
  '2026-12-07',
];

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  vi.useRealTimers();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function getWeeks(token?: string) {
  const call = request(app).get('/api/admin/resumen/semanas');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// Ana publica, bruno alquila y el admin mira el Resumen. Solo se falsea Date: así «hoy» es fijo y
// las peticiones siguen funcionando.
async function setUp(now: Date = THURSDAY) {
  vi.useFakeTimers({ toFake: ['Date'], now });
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const admin = await createTestAdmin();
  const item = await createTestItem(ana.id);
  const rent = (
    startDate: string,
    status: Parameters<typeof createTestReservation>[2]['status'] = 'paid',
  ) =>
    createTestReservation(item.id, bruno.id, {
      startDate,
      endDate: startDate,
      status,
    });
  return { admin, rent, token: await loginAs('admin@rentit.test') };
}

function rentalsByWeek(weeks: { weekStart: string; rentals: number }[]) {
  return Object.fromEntries(
    weeks.map(({ weekStart, rentals }) => [weekStart, rentals]),
  );
}

describe('GET /api/admin/resumen/semanas', () => {
  it('returns 401 without a session', async () => {
    const response = await getWeeks();

    expect(response.status).toBe(401);
  });

  it('returns 403 to a user who is not an admin', async () => {
    await createTestUser();

    const response = await getWeeks(await loginAs('ana@rentit.test'));

    expect(response.status).toBe(403);
    expect(response.body).toEqual(ADMIN_ONLY);
  });

  it('returns 403 when the user is no longer an admin, even with a valid session', async () => {
    const { admin, token } = await setUp();
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: 'user' },
    });

    const response = await getWeeks(token);

    expect(response.status).toBe(403);
    expect(response.body).toEqual(ADMIN_ONLY);
  });

  it('without reservations returns the 8 weeks at 0, from the oldest to the current one', async () => {
    const { token } = await setUp();

    const response = await getWeeks(token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      weeks: MONDAYS.map((weekStart) => ({ weekStart, rentals: 0 })),
    });
  });

  it('only counts paid, in progress and finished reservations', async () => {
    const { rent, token } = await setUp();
    for (const status of [
      'pending',
      'accepted',
      'rejected',
      'cancelled',
      'paid',
      'in_progress',
      'finished',
    ] as const) {
      await rent('2026-12-01', status);
    }
    const expired = await rent('2026-12-01', 'pending');
    await prisma.reservation.update({
      where: { id: expired.id },
      data: { status: 'expired' },
    });

    const response = await getWeeks(token);

    expect(rentalsByWeek(response.body.weeks)).toEqual({
      ...Object.fromEntries(MONDAYS.map((monday) => [monday, 0])),
      '2026-11-30': 3,
    });
  });

  it('a paid reservation that is cancelled stops counting', async () => {
    const { rent, token } = await setUp();
    const reservation = await rent('2026-12-08');
    expect(
      rentalsByWeek((await getWeeks(token)).body.weeks)['2026-12-07'],
    ).toBe(1);

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'cancelled' },
    });

    expect(
      rentalsByWeek((await getWeeks(token)).body.weeks)['2026-12-07'],
    ).toBe(0);
  });

  it('counts each rental in the week it starts: Sunday and Monday fall in different weeks', async () => {
    const { rent, token } = await setUp();
    await rent('2026-11-29'); // domingo
    await rent('2026-11-30'); // lunes
    await rent('2026-11-30');

    const weeks = rentalsByWeek((await getWeeks(token)).body.weeks);

    expect(weeks['2026-11-23']).toBe(1);
    expect(weeks['2026-11-30']).toBe(2);
  });

  it('leaves out what starts before the first Monday and after this Sunday, and keeps both ends', async () => {
    const { rent, token } = await setUp();
    await rent('2026-10-12'); // lunes de hace 8 semanas: ya no sale
    await rent('2026-10-18'); // domingo antes del primer lunes
    await rent('2026-10-19'); // primer lunes
    await rent('2026-12-13'); // domingo de esta semana
    await rent('2026-12-14'); // la semana que viene, aunque ya esté pagada

    const { weeks } = (await getWeeks(token)).body;

    expect(rentalsByWeek(weeks)).toEqual({
      ...Object.fromEntries(MONDAYS.map((monday) => [monday, 0])),
      '2026-10-19': 1,
      '2026-12-07': 1,
    });
    const total = weeks.reduce(
      (sum: number, { rentals }: { rentals: number }) => sum + rentals,
      0,
    );
    expect(total).toBe(2);
  });
});

describe('getWeeklyRentals: la semana se decide con la hora de España', () => {
  async function currentWeek(now: Date): Promise<string> {
    const { admin } = await setUp(now);
    const { weeks } = await getWeeklyRentals(admin.id, now);
    expect(weeks).toHaveLength(8);
    return weeks[7]!.weekStart;
  }

  it('el domingo a las 23:30 UTC ya es lunes en España (invierno, UTC+1)', async () => {
    expect(await currentWeek(new Date('2026-12-13T23:30:00.000Z'))).toBe(
      '2026-12-14',
    );
  });

  it('el domingo a las 22:30 UTC aún es domingo en España (invierno)', async () => {
    expect(await currentWeek(new Date('2026-12-13T22:30:00.000Z'))).toBe(
      '2026-12-07',
    );
  });

  it('en verano (UTC+2) el domingo a las 22:30 UTC ya es lunes en España', async () => {
    expect(await currentWeek(new Date('2026-07-12T22:30:00.000Z'))).toBe(
      '2026-07-13',
    );
  });

  it('cruza bien el cambio de hora de octubre: las 8 semanas van de 7 en 7 días', async () => {
    const { admin } = await setUp(new Date('2026-11-05T10:00:00.000Z'));
    const { weeks } = await getWeeklyRentals(
      admin.id,
      new Date('2026-11-05T10:00:00.000Z'),
    );

    expect(weeks.map(({ weekStart }) => weekStart)).toEqual([
      '2026-09-14',
      '2026-09-21',
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
    ]);
  });
});
