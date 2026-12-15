// US-04.03 Aceptar una solicitud (#62), bug #846: el cobro va bien y falla el commit.
// Al aceptar se cobra lo último dentro de la transacción. Si el cobro va bien y el commit falla
// (p. ej. se corta la conexión), la solicitud sigue pendiente con el dinero ya cobrado. Aquí se
// corta de verdad la conexión justo después de cobrar y se comprueba que rechazar o caducar la
// solicitud devuelve el importe entero, en vez de fallar con un 502 o quedarse sin caducar.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 15/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  capture,
  release,
  releaseOrRefund,
} from '../../src/services/paymentGateway.js';
import { RELEASE_FAILED_MESSAGE } from '../../src/services/reservationDecisionService.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Una pasarela con memoria que se porta como Stripe: un PaymentIntent cobrado ya no se puede
// cancelar (release lanza) y releaseOrRefund lo reembolsa.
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
const REFERENCE = 'pi_solicitud_cobrada';

function daysFromToday(days: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana publica el objeto y bruno lo ha solicitado, con el importe bloqueado en la pasarela.
async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(owner.id);
  const reservation = await prisma.reservation.create({
    data: {
      itemId: item.id,
      renterId: renter.id,
      startDate: new Date(daysFromToday(5)),
      endDate: new Date(daysFromToday(7)),
      totalPrice: 15,
      status: 'pending',
      expiresAt: new Date(Date.now() + 40 * HOUR),
    },
  });
  await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: 15,
      depositAmount: 30,
      depositStatus: 'pending',
      rentalReference: REFERENCE,
    },
  });
  return { reservation, ownerToken: await loginAs('ana@rentit.test') };
}

function decide(action: 'aceptar' | 'rechazar', id: string, token: string) {
  return request(app)
    .post(`/api/reservas/${id}/${action}`)
    .set('Authorization', `Bearer ${token}`);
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
  const response = await decide(
    'aceptar',
    data.reservation.id,
    data.ownerToken,
  );
  expect(response.status).toBe(500);
  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: data.reservation.id },
  });
  expect(reservation.status).toBe('pending');
  expect(gatewayState.captured.has(REFERENCE)).toBe(true);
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

describe('la solicitud se cobra y falla el commit', () => {
  it('rechazarla devuelve el importe cobrado y la deja en «rechazada»', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);

    const response = await decide(
      'rechazar',
      data.reservation.id,
      data.ownerToken,
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('rejected');
    expect(releaseOrRefund).toHaveBeenCalledWith(REFERENCE);
    expect(gatewayState.refunded.has(REFERENCE)).toBe(true);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { reservationId: data.reservation.id },
    });
    expect(payment.status).toBe('released');
  });

  it('rechazarla ya no responde 502 «no se ha podido liberar»', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);

    const response = await decide(
      'rechazar',
      data.reservation.id,
      data.ownerToken,
    );

    expect(response.body.error).not.toBe(RELEASE_FAILED_MESSAGE);
    expect(release).not.toHaveBeenCalled();
  });

  it('si caduca al consultar «Mis solicitudes», se devuelve el importe cobrado', async () => {
    const data = await setUp();
    await acceptWithFailedCommit(data);
    await prisma.reservation.update({
      where: { id: data.reservation.id },
      data: { expiresAt: new Date(Date.now() - HOUR) },
    });

    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${data.ownerToken}`);

    expect(response.status).toBe(200);
    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: data.reservation.id },
    });
    expect(reservation.status).toBe('expired');
    expect(gatewayState.refunded.has(REFERENCE)).toBe(true);
  });
});

// Un bloqueo que no llegó a cobrarse se suelta como siempre (no se reembolsa nada).
describe('sin cobro previo', () => {
  it('rechazar suelta el bloqueo sin reembolsar', async () => {
    const data = await setUp();

    const response = await decide(
      'rechazar',
      data.reservation.id,
      data.ownerToken,
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('rejected');
    expect(gatewayState.released.has(REFERENCE)).toBe(true);
    expect(gatewayState.refunded.size).toBe(0);
  });

  it('caducar suelta el bloqueo sin reembolsar', async () => {
    const data = await setUp();
    await prisma.reservation.update({
      where: { id: data.reservation.id },
      data: { expiresAt: new Date(Date.now() - HOUR) },
    });

    await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${data.ownerToken}`);

    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: data.reservation.id },
    });
    expect(reservation.status).toBe('expired');
    expect(gatewayState.released.has(REFERENCE)).toBe(true);
    expect(gatewayState.refunded.size).toBe(0);
  });
});
