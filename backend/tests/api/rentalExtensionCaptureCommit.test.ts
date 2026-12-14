// US-04.10 Aceptar o rechazar una ampliación del alquiler (#590): el cobro va bien y falla el commit.
// Tarea #781: cobro y commit de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Se cobra lo último dentro de la transacción: si el cobro falla, no queda nada a medias. Pero si
// el cobro va bien y el commit falla (p. ej. se corta la conexión), la ampliación sigue pendiente con
// el dinero ya cobrado. Aquí se corta de verdad la conexión de la transacción justo después de
// cobrar, y se comprueba que el dinero nunca se queda cobrado sin los días: reintentar aceptar no
// cobra dos veces, y rechazar o caducar la devuelve.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  capture,
  release,
  releaseOrRefund,
} from '../../src/services/paymentGateway.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Una pasarela con memoria que se porta como Stripe: un PaymentIntent cobrado ya no se puede
// cancelar (release lanza), y cobrarlo otra vez cuenta como éxito.
const gatewayState = vi.hoisted(() => ({
  captured: new Set<string>(),
  refunded: new Set<string>(),
  released: new Set<string>(),
}));

vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    capture: vi.fn(async (reference: string) => {
      gatewayState.captured.add(reference);
    }),
    release: vi.fn(async (reference: string) => {
      if (gatewayState.captured.has(reference)) {
        throw new actual.PaymentGatewayError('Ya está cobrado.');
      }
      gatewayState.released.add(reference);
    }),
    releaseOrRefund: vi.fn(async (reference: string) => {
      if (gatewayState.captured.has(reference)) {
        gatewayState.refunded.add(reference);
      } else {
        gatewayState.released.add(reference);
      }
    }),
  };
});

const HOUR = 60 * 60 * 1000;

function day(offset: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function respond(action: 'aceptar' | 'rechazar', token: string, id: string) {
  return request(app)
    .post(`/api/reservas/${id}/ampliacion/${action}`)
    .set('Authorization', `Bearer ${token}`)
    .send();
}

// ana tiene el patinete (10 €/día) y bruno lo tiene alquilado hasta mañana; ha pedido quedárselo
// hasta el día +3 (20 €, bloqueados).
async function setUp() {
  const ana = await createTestUser();
  await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
  const bruno = await prisma.user.findUniqueOrThrow({
    where: { email: 'bruno@rentit.test' },
  });
  const item = await createTestItem(ana.id, {
    title: 'Patinete eléctrico plegable',
    dailyPrice: 10,
    deposit: 60,
  });
  const reservation = await createTestReservation(item.id, bruno.id, {
    startDate: day(-1),
    endDate: day(1),
    totalPrice: 30,
    status: 'in_progress',
  });
  const reference = `pi_ampliacion_${randomUUID()}`;
  const now = Date.now();
  const extension = await prisma.rentalExtension.create({
    data: {
      reservationId: reservation.id,
      previousEndDate: new Date(`${day(1)}T00:00:00.000Z`),
      newEndDate: new Date(`${day(3)}T00:00:00.000Z`),
      amount: 20,
      paymentReference: reference,
      createdAt: new Date(now - HOUR),
      expiresAt: new Date(now + 47 * HOUR),
    },
  });
  return {
    reservation,
    extension,
    reference,
    anaToken: await loginAs('ana@rentit.test'),
  };
}

// El primer cobro va bien en la pasarela, pero corta la conexión de la transacción que lo espera
// (la única «idle in transaction»): el commit falla después de cobrar.
function failCommitAfterNextCapture() {
  vi.mocked(capture).mockImplementationOnce(async (reference: string) => {
    gatewayState.captured.add(reference);
    await prisma.$queryRaw`
      SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND state = 'idle in transaction'
        AND pid <> pg_backend_pid()`;
  });
}

// Acepta con el commit fallido y comprueba el punto de partida: pendiente y cobrada.
async function acceptWithFailedCommit(data: Awaited<ReturnType<typeof setUp>>) {
  failCommitAfterNextCapture();
  const response = await respond('aceptar', data.anaToken, data.reservation.id);
  expect(response.status).toBe(500);
  const extension = await prisma.rentalExtension.findUniqueOrThrow({
    where: { id: data.extension.id },
  });
  expect(extension.status).toBe('pending');
  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: data.reservation.id },
  });
  expect(reservation.endDate.toISOString().slice(0, 10)).toBe(day(1));
  expect(gatewayState.captured.has(data.reference)).toBe(true);
}

beforeEach(async () => {
  await resetDb();
  gatewayState.captured.clear();
  gatewayState.refunded.clear();
  gatewayState.released.clear();
  vi.mocked(capture).mockClear();
  vi.mocked(release).mockClear();
  vi.mocked(releaseOrRefund).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('la ampliación se cobra y falla el commit', () => {
  it('reintentar aceptar la acepta sin cobrar otra vez y sin devolver nada', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);

    const response = await respond(
      'aceptar',
      data.anaToken,
      data.reservation.id,
    );

    expect(response.status).toBe(200);
    expect(response.body.extension.status).toBe('accepted');
    expect(gatewayState.refunded.size).toBe(0);
  });

  it('rechazarla devuelve el importe cobrado (no se queda cobrado sin los días)', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);

    const response = await respond(
      'rechazar',
      data.anaToken,
      data.reservation.id,
    );

    expect(response.status).toBe(200);
    expect(response.body.extension.status).toBe('rejected');
    expect(gatewayState.refunded.has(data.reference)).toBe(true);
  });

  it('si caduca, se devuelve el importe cobrado', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);
    await prisma.rentalExtension.update({
      where: { id: data.extension.id },
      data: { expiresAt: new Date(Date.now() - HOUR) },
    });

    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${data.anaToken}`);

    expect(response.status).toBe(200);
    const extension = await prisma.rentalExtension.findUniqueOrThrow({
      where: { id: data.extension.id },
    });
    expect(extension.status).toBe('expired');
    expect(gatewayState.refunded.has(data.reference)).toBe(true);
  });

  it('si caduca al intentar aceptarla otra vez, también se devuelve', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);
    await prisma.rentalExtension.update({
      where: { id: data.extension.id },
      data: { expiresAt: new Date(Date.now() - HOUR) },
    });

    const response = await respond(
      'aceptar',
      data.anaToken,
      data.reservation.id,
    );

    expect(response.status).toBe(409);
    expect(gatewayState.refunded.has(data.reference)).toBe(true);
  });
});

// Un bloqueo que no llegó a cobrarse se suelta como siempre (no se reembolsa nada).
describe('sin cobro previo', () => {
  it('rechazar suelta el bloqueo', async () => {
    const data = await setUp();

    const response = await respond(
      'rechazar',
      data.anaToken,
      data.reservation.id,
    );

    expect(response.status).toBe(200);
    expect(gatewayState.released.has(data.reference)).toBe(true);
    expect(gatewayState.refunded.size).toBe(0);
  });
});
