// POST /api/reservas/:id/ampliacion/aceptar y /rechazar (US-04.10 Aceptar o rechazar una ampliación
// del alquiler, #590): contrato en el comentario «Contrato de la API» de #590.
// Tarea #781: tests de aceptar y rechazar la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  capture,
  PaymentGatewayError,
  release,
  releaseOrRefund,
} from '../../src/services/paymentGateway.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    capture: vi.fn(actual.capture),
    release: vi.fn(actual.release),
    // Tarea #781: el bloqueo de la ampliación se suelta o se reembolsa. Generado con asistencia de IA – revisado por Alex, 14/12/2026
    releaseOrRefund: vi.fn(actual.releaseOrRefund),
  };
});

const HOUR = 60 * 60 * 1000;
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const NOT_OWNER =
  'Solo el propietario del objeto puede responder a esta ampliación.';
const NOT_FOUND = 'No hemos encontrado este alquiler.';
const NO_PENDING = 'No hay ninguna ampliación pendiente en este alquiler.';
const EXPIRED = 'Esta ampliación ha caducado y ya no se puede aceptar.';
const NOT_AVAILABLE = 'El objeto no está disponible en esas fechas.';
const CAPTURE_FAILED =
  'No se ha podido cobrar la ampliación. Inténtalo de nuevo.';
const RELEASE_FAILED =
  'No se ha podido liberar el importe bloqueado. Inténtalo de nuevo.';

// «AAAA-MM-DD» a N días de hoy en España.
function day(offset: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

// «16 de diciembre de 2026», como en el aviso.
function longDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return `${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]} de ${date.getUTCFullYear()}`;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function respond(
  action: 'aceptar' | 'rechazar',
  token: string | null,
  id: string,
) {
  const call = request(app).post(`/api/reservas/${id}/ampliacion/${action}`);
  return (token ? call.set('Authorization', `Bearer ${token}`) : call).send();
}

// ana tiene el patinete (10 €/día) y bruno lo tiene alquilado: empezó ayer y acaba mañana. bruno ha
// pedido quedárselo hasta el día +3 (2 días, 20 €), hace una hora.
async function setUp(
  options: {
    reservationStatus?: 'in_progress' | 'finished';
    startDate?: string;
    endDate?: string;
    // undefined: bloqueo con referencia de la pasarela; null: sin pasarela (demo).
    extensionReference?: string | null;
    expiresAt?: Date;
  } = {},
) {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const carla = await createTestUser({
    username: 'carla',
    email: 'carla@rentit.test',
  });
  const item = await createTestItem(ana.id, {
    title: 'Patinete eléctrico plegable',
    dailyPrice: 10,
    deposit: 60,
  });
  const endDate = options.endDate ?? day(1);
  const reservation = await createTestReservation(item.id, bruno.id, {
    startDate: options.startDate ?? day(-1),
    endDate,
    totalPrice: 30,
    status: options.reservationStatus ?? 'in_progress',
  });
  await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: 30,
      depositAmount: 60,
      status: 'paid',
      depositStatus: 'collected',
      rentalReference: `simulado_${randomUUID()}`,
    },
  });
  const extensionReference =
    options.extensionReference === undefined
      ? `simulado_ampliacion_${randomUUID()}`
      : options.extensionReference;
  const now = Date.now();
  const extension = await prisma.rentalExtension.create({
    data: {
      reservationId: reservation.id,
      previousEndDate: new Date(`${endDate}T00:00:00.000Z`),
      newEndDate: new Date(`${day(3)}T00:00:00.000Z`),
      amount: 20,
      paymentReference: extensionReference,
      createdAt: new Date(now - HOUR),
      expiresAt: options.expiresAt ?? new Date(now + 47 * HOUR),
    },
  });
  return {
    ana,
    bruno,
    carla,
    item,
    reservation,
    extension,
    extensionReference,
    anaToken: await loginAs('ana@rentit.test'),
  };
}

// Solicitud de otra persona para el objeto, con su bloqueo.
async function createPendingRequest(
  itemId: string,
  renterId: string,
  startDate: string,
  endDate: string,
) {
  const reservation = await createTestReservation(itemId, renterId, {
    startDate,
    endDate,
    totalPrice: 20,
    status: 'pending',
  });
  const reference = `simulado_${randomUUID()}`;
  await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: 20,
      // Sin fianza: se bloquea el día antes de empezar.
      depositAmount: 0,
      status: 'authorized',
      rentalReference: reference,
    },
  });
  return { reservation, reference };
}

function findExtension(id: string) {
  return prisma.rentalExtension.findUniqueOrThrow({ where: { id } });
}

function findReservation(id: string) {
  return prisma.reservation.findUniqueOrThrow({ where: { id } });
}

beforeEach(async () => {
  await resetDb();
  vi.mocked(capture).mockClear();
  vi.mocked(release).mockClear();
  vi.mocked(releaseOrRefund).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('POST /api/reservas/:id/ampliacion/aceptar', () => {
  it('200: cobra el bloqueo, cambia la fecha de fin y el precio, y avisa al arrendatario', async () => {
    const { bruno, reservation, extension, extensionReference, anaToken } =
      await setUp();
    const before = Date.now();

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    const stored = await findExtension(extension.id);
    expect(stored.status).toBe('accepted');
    expect(stored.respondedAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const updated = await findReservation(reservation.id);
    expect(isoDate(updated.endDate)).toBe(day(3));
    expect(updated.totalPrice.toFixed(2)).toBe('50.00');
    expect(updated.status).toBe('in_progress');
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(extensionReference);
    expect(release).not.toHaveBeenCalled();
    // El pago del alquiler no cambia.
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(payment.rentalAmount.toFixed(2)).toBe('30.00');
    expect(payment.status).toBe('paid');

    const notices = await prisma.notification.findMany({
      where: { userId: bruno.id },
    });
    expect(notices).toEqual([
      expect.objectContaining({
        type: 'extension_accepted',
        message: `ana ha aceptado que te quedes Patinete eléctrico plegable hasta el ${longDate(day(3))}`,
        reservationId: reservation.id,
      }),
    ]);

    // La reserva con la forma de «Recibidas».
    expect(response.body).toMatchObject({
      id: reservation.id,
      endDate: day(3),
      totalPrice: '50.00',
      status: 'in_progress',
      canRequestExtension: false,
      noRider: false,
      extension: {
        id: extension.id,
        previousEndDate: day(1),
        newEndDate: day(3),
        amount: '20.00',
        status: 'accepted',
        expiresAt: null,
      },
    });
    expect(JSON.stringify(response.body)).not.toContain(extensionReference);
  });

  it('rechaza las solicitudes pendientes que se solapan con los días nuevos, suelta su bloqueo y las avisa; las demás no cambian', async () => {
    const { item, carla, reservation, anaToken } = await setUp();
    const dani = await createTestUser({
      username: 'dani',
      email: 'dani@rentit.test',
    });
    const overlapping = await createPendingRequest(
      item.id,
      carla.id,
      day(3),
      day(5),
    );
    const later = await createPendingRequest(item.id, dani.id, day(4), day(6));

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    expect((await findReservation(overlapping.reservation.id)).status).toBe(
      'rejected',
    );
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { reservationId: overlapping.reservation.id },
        })
      ).status,
    ).toBe('released');
    expect(release).toHaveBeenCalledWith(overlapping.reference);
    expect(
      await prisma.notification.findMany({ where: { userId: carla.id } }),
    ).toEqual([
      expect.objectContaining({
        type: 'request_rejected',
        message: 'Han rechazado tu solicitud de Patinete eléctrico plegable',
        reservationId: overlapping.reservation.id,
      }),
    ]);

    expect((await findReservation(later.reservation.id)).status).toBe(
      'pending',
    );
    expect(release).not.toHaveBeenCalledWith(later.reference);
    expect(
      await prisma.notification.count({ where: { userId: dani.id } }),
    ).toBe(0);
  });

  it.each(['paid', 'accepted', 'in_progress'] as const)(
    '409 si otra reserva %s ocupa los días nuevos: sigue pendiente y no cambia nada',
    async (status) => {
      const { item, carla, reservation, extension, anaToken } = await setUp();
      await createTestReservation(item.id, carla.id, {
        startDate: day(3),
        endDate: day(4),
        status,
      });

      const response = await respond('aceptar', anaToken, reservation.id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NOT_AVAILABLE, field: 'endDate' });
      expect((await findExtension(extension.id)).status).toBe('pending');
      const unchanged = await findReservation(reservation.id);
      expect(isoDate(unchanged.endDate)).toBe(day(1));
      expect(unchanged.totalPrice.toFixed(2)).toBe('30.00');
      expect(capture).not.toHaveBeenCalled();
      expect(release).not.toHaveBeenCalled();
    },
  );

  it('sin 409 si la otra reserva empieza el día después de la nueva fecha de fin', async () => {
    const { item, carla, reservation, anaToken } = await setUp();
    await createTestReservation(item.id, carla.id, {
      startDate: day(4),
      endDate: day(5),
      status: 'paid',
    });

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(200);
  });

  it.each([
    ['han pasado las 48 h', { expiresAt: new Date(Date.now() - 1000) }],
    [
      'la fecha de fin del alquiler ya ha pasado',
      { startDate: day(-3), endDate: day(-1) },
    ],
    [
      'la reserva ya no está en curso',
      { reservationStatus: 'finished' as const },
    ],
  ])(
    '409 si está vencida porque %s: queda caducada y se suelta el bloqueo, sin cobrar',
    async (_reason, options) => {
      const { reservation, extension, extensionReference, anaToken } =
        await setUp(options);
      const before = await findReservation(reservation.id);

      const response = await respond('aceptar', anaToken, reservation.id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: EXPIRED });
      const stored = await findExtension(extension.id);
      expect(stored.status).toBe('expired');
      expect(stored.respondedAt).not.toBeNull();
      expect(releaseOrRefund).toHaveBeenCalledWith(extensionReference);
      expect(capture).not.toHaveBeenCalled();
      const after = await findReservation(reservation.id);
      expect(after.endDate).toEqual(before.endDate);
      expect(after.totalPrice.toFixed(2)).toBe('30.00');
      expect(await prisma.notification.count()).toBe(0);
    },
  );

  it('409 si no hay ninguna ampliación pendiente: nunca pedida o ya respondida', async () => {
    const { reservation, extension, anaToken } = await setUp();
    await prisma.rentalExtension.update({
      where: { id: extension.id },
      data: { status: 'rejected', respondedAt: new Date() },
    });

    const answered = await respond('aceptar', anaToken, reservation.id);
    expect(answered.status).toBe(409);
    expect(answered.body).toEqual({ error: NO_PENDING });

    await prisma.rentalExtension.delete({ where: { id: extension.id } });
    const never = await respond('aceptar', anaToken, reservation.id);
    expect(never.status).toBe(409);
    expect(never.body).toEqual({ error: NO_PENDING });
    expect(capture).not.toHaveBeenCalled();
  });

  it('409 y nada cambia si la fecha de fin de la reserva ya no es la de cuando se pidió', async () => {
    const { reservation, extension, anaToken } = await setUp();
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { endDate: new Date(`${day(2)}T00:00:00.000Z`) },
    });

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NO_PENDING });
    expect((await findExtension(extension.id)).status).toBe('pending');
    expect(isoDate((await findReservation(reservation.id)).endDate)).toBe(
      day(2),
    );
    expect(capture).not.toHaveBeenCalled();
  });

  it('502 si el cobro falla: se deshace todo, sigue pendiente y las solicitudes que solapan también', async () => {
    const { item, carla, bruno, reservation, extension, anaToken } =
      await setUp();
    const overlapping = await createPendingRequest(
      item.id,
      carla.id,
      day(2),
      day(3),
    );
    vi.mocked(capture).mockRejectedValueOnce(
      new PaymentGatewayError('Stripe no responde'),
    );

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(502);
    expect(response.body).toEqual({ error: CAPTURE_FAILED });
    const stored = await findExtension(extension.id);
    expect(stored.status).toBe('pending');
    expect(stored.respondedAt).toBeNull();
    const unchanged = await findReservation(reservation.id);
    expect(isoDate(unchanged.endDate)).toBe(day(1));
    expect(unchanged.totalPrice.toFixed(2)).toBe('30.00');
    expect((await findReservation(overlapping.reservation.id)).status).toBe(
      'pending',
    );
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { reservationId: overlapping.reservation.id },
        })
      ).status,
    ).toBe('authorized');
    expect(release).not.toHaveBeenCalled();
    expect(
      await prisma.notification.count({
        where: { userId: { in: [bruno.id, carla.id] } },
      }),
    ).toBe(0);
  });

  it('alquiler sin referencia de pasarela (demo): acepta sin llamar a la pasarela', async () => {
    const { reservation, extension, anaToken } = await setUp({
      extensionReference: null,
    });

    const response = await respond('aceptar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    expect((await findExtension(extension.id)).status).toBe('accepted');
    expect(capture).not.toHaveBeenCalled();
  });

  it('aceptar dos veces a la vez: una 200 y otra 409, y un solo cobro', async () => {
    const { reservation, extensionReference, anaToken } = await setUp();

    const responses = await Promise.all([
      respond('aceptar', anaToken, reservation.id),
      respond('aceptar', anaToken, reservation.id),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(extensionReference);
    const updated = await findReservation(reservation.id);
    expect(isoDate(updated.endDate)).toBe(day(3));
    expect(updated.totalPrice.toFixed(2)).toBe('50.00');
  });

  it('aceptar y rechazar a la vez: una 200 y otra 409, y nunca se cobra y se libera a la vez', async () => {
    const { reservation, extension, anaToken } = await setUp();

    const responses = await Promise.all([
      respond('aceptar', anaToken, reservation.id),
      respond('rechazar', anaToken, reservation.id),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const stored = await findExtension(extension.id);
    const updated = await findReservation(reservation.id);
    if (stored.status === 'accepted') {
      expect(capture).toHaveBeenCalledTimes(1);
      expect(releaseOrRefund).not.toHaveBeenCalled();
      expect(isoDate(updated.endDate)).toBe(day(3));
    } else {
      expect(stored.status).toBe('rejected');
      expect(releaseOrRefund).toHaveBeenCalledTimes(1);
      expect(capture).not.toHaveBeenCalled();
      expect(isoDate(updated.endDate)).toBe(day(1));
    }
  });
});

describe('GET /api/usuarios/me/reservas después de responder', () => {
  it('las dos partes ven la fecha de fin nueva y la ampliación aceptada; tras rechazar, la fecha de siempre', async () => {
    const { reservation, anaToken } = await setUp();
    const brunoToken = await loginAs('bruno@rentit.test');

    await respond('aceptar', anaToken, reservation.id);
    const [sent, received] = await Promise.all([
      request(app)
        .get('/api/usuarios/me/reservas')
        .set('Authorization', `Bearer ${brunoToken}`),
      request(app)
        .get('/api/usuarios/me/reservas')
        .set('Authorization', `Bearer ${anaToken}`),
    ]);

    expect(sent.body.sent[0]).toMatchObject({
      id: reservation.id,
      endDate: day(3),
      totalPrice: '50.00',
      extension: { status: 'accepted', newEndDate: day(3) },
      // Ya respondida: puede pedir otra.
      canRequestExtension: true,
    });
    expect(received.body.received[0]).toMatchObject({
      id: reservation.id,
      endDate: day(3),
      extension: { status: 'accepted' },
    });
  });

  it('tras rechazar, el arrendatario ve la ampliación rechazada y la fecha de fin de siempre', async () => {
    const { reservation, anaToken } = await setUp();
    const brunoToken = await loginAs('bruno@rentit.test');

    await respond('rechazar', anaToken, reservation.id);
    const sent = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${brunoToken}`);

    expect(sent.body.sent[0]).toMatchObject({
      endDate: day(1),
      extension: { status: 'rejected' },
    });
  });
});

describe('POST /api/reservas/:id/ampliacion/rechazar', () => {
  it('200: suelta el bloqueo, la fecha de fin no cambia y avisa al arrendatario', async () => {
    const { bruno, reservation, extension, extensionReference, anaToken } =
      await setUp();

    const response = await respond('rechazar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    const stored = await findExtension(extension.id);
    expect(stored.status).toBe('rejected');
    expect(stored.respondedAt).not.toBeNull();
    expect(releaseOrRefund).toHaveBeenCalledWith(extensionReference);
    expect(capture).not.toHaveBeenCalled();
    const unchanged = await findReservation(reservation.id);
    expect(isoDate(unchanged.endDate)).toBe(day(1));
    expect(unchanged.totalPrice.toFixed(2)).toBe('30.00');
    expect(
      await prisma.notification.findMany({ where: { userId: bruno.id } }),
    ).toEqual([
      expect.objectContaining({
        type: 'extension_rejected',
        message:
          'ana no puede ampliar el alquiler de Patinete eléctrico plegable',
        reservationId: reservation.id,
      }),
    ]);
    expect(response.body).toMatchObject({
      id: reservation.id,
      endDate: day(1),
      extension: { id: extension.id, status: 'rejected', expiresAt: null },
    });
  });

  it('200 también si ya estaba vencida: el dinero se libera igual', async () => {
    const { reservation, extension, extensionReference, anaToken } =
      await setUp({ expiresAt: new Date(Date.now() - 1000) });

    const response = await respond('rechazar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    expect((await findExtension(extension.id)).status).toBe('rejected');
    expect(releaseOrRefund).toHaveBeenCalledWith(extensionReference);
  });

  it('502 si la pasarela no suelta el bloqueo: sigue pendiente y sin aviso', async () => {
    const { bruno, reservation, extension, anaToken } = await setUp();
    vi.mocked(releaseOrRefund).mockRejectedValueOnce(
      new PaymentGatewayError('Stripe no responde'),
    );

    const response = await respond('rechazar', anaToken, reservation.id);

    expect(response.status).toBe(502);
    expect(response.body).toEqual({ error: RELEASE_FAILED });
    const stored = await findExtension(extension.id);
    expect(stored.status).toBe('pending');
    expect(stored.respondedAt).toBeNull();
    expect(
      await prisma.notification.count({ where: { userId: bruno.id } }),
    ).toBe(0);
  });

  it('409 si no hay ninguna pendiente; rechazar dos veces solo libera una', async () => {
    const { reservation, anaToken } = await setUp();

    const first = await respond('rechazar', anaToken, reservation.id);
    const second = await respond('rechazar', anaToken, reservation.id);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({ error: NO_PENDING });
    expect(releaseOrRefund).toHaveBeenCalledTimes(1);
  });

  it('sin referencia de pasarela (demo): rechaza sin llamar a la pasarela', async () => {
    const { reservation, anaToken } = await setUp({
      extensionReference: null,
    });

    const response = await respond('rechazar', anaToken, reservation.id);

    expect(response.status).toBe(200);
    expect(releaseOrRefund).not.toHaveBeenCalled();
  });
});

describe.each(['aceptar', 'rechazar'] as const)(
  'POST /api/reservas/:id/ampliacion/%s: quién puede',
  (action) => {
    it('403 para el arrendatario y para un tercero, sin tocar nada', async () => {
      const { reservation, extension } = await setUp();

      for (const email of ['bruno@rentit.test', 'carla@rentit.test']) {
        const response = await respond(
          action,
          await loginAs(email),
          reservation.id,
        );
        expect(response.status).toBe(403);
        expect(response.body).toEqual({ error: NOT_OWNER });
      }
      expect((await findExtension(extension.id)).status).toBe('pending');
      expect(capture).not.toHaveBeenCalled();
      expect(releaseOrRefund).not.toHaveBeenCalled();
    });

    it('404 con un id que no es un UUID o una reserva que no existe', async () => {
      const { anaToken } = await setUp();

      for (const id of ['no-es-un-uuid', randomUUID()]) {
        const response = await respond(action, anaToken, id);
        expect(response.status).toBe(404);
        expect(response.body).toEqual({ error: NOT_FOUND });
      }
    });

    it('401 sin sesión', async () => {
      const { reservation, extension } = await setUp();

      const response = await respond(action, null, reservation.id);

      expect(response.status).toBe(401);
      expect((await findExtension(extension.id)).status).toBe('pending');
    });
  },
);
