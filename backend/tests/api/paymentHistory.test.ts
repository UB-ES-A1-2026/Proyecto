// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// US-07.02 Ver el historial de mis pagos (#73) · tarea #666: GET /api/usuarios/me/pagos.

type ReservationStatus = NonNullable<
  Parameters<typeof createTestReservation>[2]
>['status'];

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function getPayments(token?: string) {
  const call = request(app).get('/api/usuarios/me/pagos');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// Ana publica; Bruno alquila. Devuelve los ids y el token de Bruno.
async function setUp() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(ana.id, {
    title: 'Taladro percutor Bosch',
  });
  return { ana, bruno, item, brunoToken: await loginAs('bruno@rentit.test') };
}

async function paidReservation(
  itemId: string,
  renterId: string,
  options: Partial<{
    status: ReservationStatus;
    startDate: string;
    paymentStatus: 'authorized' | 'paid' | 'released' | 'refunded';
    rental: string;
    delivery: string;
    deposit: string | null;
    createdAt: Date;
    paidAt: Date;
  }> = {},
) {
  const reservation = await createTestReservation(itemId, renterId, {
    status: options.status ?? 'paid',
    startDate: options.startDate ?? '2036-12-01',
    endDate: options.startDate ?? '2036-12-03',
  });
  const payment = await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: options.rental ?? '24.00',
      deliveryAmount: options.delivery ?? '0.00',
      depositAmount: options.deposit ?? '0.00',
      depositStatus: options.deposit ? 'held' : null,
      status: options.paymentStatus ?? 'paid',
      rentalReference: `pi_alquiler_${reservation.id}`,
      depositReference: options.deposit ? `pi_fianza_${reservation.id}` : null,
      ...(options.createdAt ? { createdAt: options.createdAt } : {}),
      // Bug #743: la fecha del cobro, que se guarda al aceptar (solo en los cobrados).
      paidAt:
        (options.paymentStatus ?? 'paid') === 'paid' ||
        options.paymentStatus === 'refunded'
          ? (options.paidAt ?? new Date())
          : null,
    },
  });
  return { reservation, payment };
}

describe('GET /api/usuarios/me/pagos', () => {
  it('responde 401 sin sesión', async () => {
    const response = await getPayments();

    expect(response.status).toBe(401);
  });

  it('sin pagos devuelve una lista vacía', async () => {
    const { brunoToken } = await setUp();

    const response = await getPayments(brunoToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('devuelve un pago cobrado con la forma acordada', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation, payment } = await paidReservation(item.id, bruno.id, {
      startDate: '2036-12-20',
      rental: '24.00',
      delivery: '4.50',
      deposit: '50.00',
    });

    const response = await getPayments(brunoToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        // Tarea #781: los pagos del alquiler llevan kind «rental» (US-04.10).
        kind: 'rental',
        id: payment.id,
        reservationId: reservation.id,
        item: { id: item.id, title: 'Taladro percutor Bosch' },
        startDate: '2036-12-20',
        endDate: '2036-12-20',
        paidAt: payment.paidAt!.toISOString(),
        reservationStatus: 'paid',
        rentalAmount: '24.00',
        deliveryAmount: '4.50',
        totalAmount: '28.50',
        deposit: { amount: '50.00', status: 'held' },
        deliveryRefundAmount: null,
        cancellation: null,
      },
    ]);
  });

  it('solo salen los suyos como arrendatario: ni los de otro ni lo que cobra como propietario', async () => {
    const { ana, bruno, item, brunoToken } = await setUp();
    const carla = await createTestUser({
      username: 'carla',
      email: 'carla@rentit.test',
    });
    const brunosItem = await createTestItem(bruno.id, { title: 'Proyector' });
    const own = await paidReservation(item.id, bruno.id);
    await paidReservation(item.id, carla.id, { startDate: '2036-11-01' });
    await paidReservation(brunosItem.id, ana.id, { startDate: '2036-10-01' });

    const response = await getPayments(brunoToken);

    expect(response.body.map(({ id }: { id: string }) => id)).toEqual([
      own.payment.id,
    ]);
  });

  it('salen los pagados y los reembolsados, pero no los autorizados ni los liberados', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const statuses = ['authorized', 'paid', 'released', 'refunded'] as const;
    const ids: Record<string, string> = {};
    for (const [index, paymentStatus] of statuses.entries()) {
      const { payment } = await paidReservation(item.id, bruno.id, {
        paymentStatus,
        status: paymentStatus === 'authorized' ? 'pending' : 'paid',
        startDate: `2036-0${index + 1}-10`,
      });
      ids[paymentStatus] = payment.id;
    }

    const response = await getPayments(brunoToken);

    expect(response.body.map(({ id }: { id: string }) => id).sort()).toEqual(
      [ids.paid, ids.refunded].sort(),
    );
  });

  // Bug #743: el orden es el del cobro, no el de la solicitud (aquí van al revés a propósito).
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('ordena del cobro más reciente al más antiguo', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const old = await paidReservation(item.id, bruno.id, {
      startDate: '2036-03-01',
      createdAt: new Date('2026-12-09T10:00:00Z'),
      paidAt: new Date('2026-11-01T10:00:00Z'),
    });
    const recent = await paidReservation(item.id, bruno.id, {
      startDate: '2036-02-01',
      createdAt: new Date('2026-11-01T09:00:00Z'),
      paidAt: new Date('2026-12-10T10:00:00Z'),
    });
    const middle = await paidReservation(item.id, bruno.id, {
      startDate: '2036-04-01',
      createdAt: new Date('2026-11-19T10:00:00Z'),
      paidAt: new Date('2026-11-20T10:00:00Z'),
    });

    const response = await getPayments(brunoToken);

    expect(response.body.map(({ id }: { id: string }) => id)).toEqual([
      recent.payment.id,
      middle.payment.id,
      old.payment.id,
    ]);
  });

  // Bug #743: solicitada el 10/12 y aceptada (cobrada) el 12/12: sale el 12/12.
  it('la fecha es la del cobro, no la de la solicitud', async () => {
    const { bruno, item, brunoToken } = await setUp();
    await paidReservation(item.id, bruno.id, {
      createdAt: new Date('2026-12-10T09:00:00Z'),
      paidAt: new Date('2026-12-12T18:30:00Z'),
    });

    const response = await getPayments(brunoToken);

    expect(response.body[0].paidAt).toBe('2026-12-12T18:30:00.000Z');
  });

  it('suma el total con decimales exactos y da la fianza null si no hay', async () => {
    const { bruno, item, brunoToken } = await setUp();
    await paidReservation(item.id, bruno.id, {
      rental: '0.10',
      delivery: '0.20',
      deposit: null,
    });

    const [entry] = (await getPayments(brunoToken)).body;

    expect(entry.totalAmount).toBe('0.30');
    expect(entry.deposit).toBeNull();
  });

  it('una cancelada con cancelación lleva su penalización y su reembolso', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation } = await paidReservation(item.id, bruno.id, {
      status: 'cancelled',
      paymentStatus: 'refunded',
      rental: '40.00',
    });
    await prisma.cancellation.create({
      data: {
        reservationId: reservation.id,
        cancelledById: bruno.id,
        penaltyPercent: 35,
        penaltyAmount: '14.00',
        refundAmount: '26.00',
      },
    });

    const [entry] = (await getPayments(brunoToken)).body;

    expect(entry.reservationStatus).toBe('cancelled');
    expect(entry.cancellation).toEqual({
      penaltyAmount: '14.00',
      refundAmount: '26.00',
    });
  });

  it('una cancelada por no elegir otra entrega, sin cancelación, devuelve todo sin penalización', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation } = await paidReservation(item.id, bruno.id, {
      status: 'cancelled',
      paymentStatus: 'refunded',
      rental: '20.00',
      delivery: '4.50',
    });
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { cancellationReason: 'delivery_not_chosen' },
    });

    const [entry] = (await getPayments(brunoToken)).body;

    expect(entry.cancellation).toEqual({
      penaltyAmount: '0.00',
      refundAmount: '24.50',
    });
  });

  it('lleva la tarifa del rider devuelta al elegir otra entrega', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation } = await paidReservation(item.id, bruno.id, {
      delivery: '4.50',
    });
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { deliveryMode: 'home' },
    });
    await prisma.delivery.create({
      data: {
        reservationId: reservation.id,
        fee: '4.50',
        offeredModes: ['home'],
        offeredAt: new Date(),
      },
    });

    const [entry] = (await getPayments(brunoToken)).body;

    expect(entry.deliveryRefundAmount).toBe('4.50');
  });

  it('no devuelve referencias de Stripe y pedirlo no cambia nada en pago ni en reserva', async () => {
    const { bruno, item, brunoToken } = await setUp();
    await paidReservation(item.id, bruno.id, { deposit: '30.00' });
    const before = {
      payments: await prisma.payment.findMany(),
      reservations: await prisma.reservation.findMany(),
    };

    const response = await getPayments(brunoToken);

    const body = JSON.stringify(response.body);
    expect(body).not.toContain('pi_alquiler_');
    expect(body).not.toContain('pi_fianza_');
    expect(body).not.toMatch(/reference/i);
    expect(await prisma.payment.findMany()).toEqual(before.payments);
    expect(await prisma.reservation.findMany()).toEqual(before.reservations);
  });
});

// Tarea #781: «Mis pagos» con ampliaciones. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// US-04.10 (#590): una ampliación aceptada (cobrada) es un pago aparte, kind «extension».
describe('GET /api/usuarios/me/pagos con ampliaciones', () => {
  // Alquiler en curso del 2036-12-01 al 2036-12-03 (pagado el 1/11), ampliado después.
  async function rentalInProgress(itemId: string, renterId: string) {
    const reservation = await createTestReservation(itemId, renterId, {
      status: 'in_progress',
      startDate: '2036-12-01',
      endDate: '2036-12-03',
      totalPrice: 24,
    });
    const payment = await prisma.payment.create({
      data: {
        reservationId: reservation.id,
        rentalAmount: '24.00',
        depositAmount: '0.00',
        status: 'paid',
        rentalReference: `pi_alquiler_${reservation.id}`,
        createdAt: new Date('2036-11-01T10:00:00.000Z'),
      },
    });
    return { reservation, payment };
  }

  function extension(
    reservationId: string,
    data: {
      from: string;
      to: string;
      amount: string;
      status: 'pending' | 'accepted' | 'rejected' | 'expired';
      respondedAt?: Date | null;
    },
  ) {
    return prisma.rentalExtension.create({
      data: {
        reservationId,
        previousEndDate: new Date(`${data.from}T00:00:00.000Z`),
        newEndDate: new Date(`${data.to}T00:00:00.000Z`),
        amount: data.amount,
        status: data.status,
        paymentReference: `pi_ampliacion_${data.from}_${data.to}_${reservationId}`,
        expiresAt: new Date('2036-12-05T00:00:00.000Z'),
        createdAt: new Date('2036-12-02T09:00:00.000Z'),
        respondedAt: data.respondedAt ?? null,
      },
    });
  }

  it('la aceptada sale aparte con sus días de más, cobrada al responder, y el alquiler conserva sus fechas originales', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation, payment } = await rentalInProgress(item.id, bruno.id);
    const respondedAt = new Date('2036-12-02T10:05:00.000Z');
    const accepted = await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-05',
      amount: '16.00',
      status: 'accepted',
      respondedAt,
    });
    // Aceptar mueve la fecha de fin de la reserva y suma el importe.
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { endDate: new Date('2036-12-05T00:00:00.000Z'), totalPrice: 40 },
    });

    const response = await getPayments(brunoToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        kind: 'extension',
        id: accepted.id,
        reservationId: reservation.id,
        item: { id: item.id, title: 'Taladro percutor Bosch' },
        startDate: '2036-12-04',
        endDate: '2036-12-05',
        paidAt: respondedAt.toISOString(),
        reservationStatus: 'in_progress',
        rentalAmount: '16.00',
        deliveryAmount: '0.00',
        totalAmount: '16.00',
        deposit: null,
        deliveryRefundAmount: null,
        cancellation: null,
      },
      expect.objectContaining({
        kind: 'rental',
        id: payment.id,
        startDate: '2036-12-01',
        endDate: '2036-12-03',
        totalAmount: '24.00',
      }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain('pi_ampliacion_');
  });

  it('con dos ampliaciones aceptadas, el alquiler acaba en la fecha anterior a la primera', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation, payment } = await rentalInProgress(item.id, bruno.id);
    await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-04',
      amount: '8.00',
      status: 'accepted',
      respondedAt: new Date('2036-12-02T10:00:00.000Z'),
    });
    await extension(reservation.id, {
      from: '2036-12-04',
      to: '2036-12-06',
      amount: '16.00',
      status: 'accepted',
      respondedAt: new Date('2036-12-04T10:00:00.000Z'),
    });
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { endDate: new Date('2036-12-06T00:00:00.000Z') },
    });

    const response = await getPayments(brunoToken);

    expect(
      response.body.map(
        (entry: {
          kind: string;
          id: string;
          startDate: string;
          endDate: string;
        }) => [entry.kind, entry.startDate, entry.endDate],
      ),
    ).toEqual([
      ['extension', '2036-12-05', '2036-12-06'],
      ['extension', '2036-12-04', '2036-12-04'],
      ['rental', '2036-12-01', '2036-12-03'],
    ]);
    expect(response.body[2].id).toBe(payment.id);
  });

  it('las pendientes, rechazadas y caducadas no salen (no se ha cobrado nada)', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation, payment } = await rentalInProgress(item.id, bruno.id);
    await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-04',
      amount: '8.00',
      status: 'rejected',
      respondedAt: new Date('2036-12-02T10:00:00.000Z'),
    });
    await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-05',
      amount: '16.00',
      status: 'expired',
      respondedAt: new Date('2036-12-03T10:00:00.000Z'),
    });
    await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-06',
      amount: '24.00',
      status: 'pending',
    });

    const response = await getPayments(brunoToken);

    expect(response.body).toEqual([
      expect.objectContaining({ kind: 'rental', id: payment.id }),
    ]);
  });

  it('se mezclan con los pagos por fecha de cobro, de la más reciente a la más antigua', async () => {
    const { bruno, item, brunoToken } = await setUp();
    const { reservation, payment: first } = await rentalInProgress(
      item.id,
      bruno.id,
    );
    const accepted = await extension(reservation.id, {
      from: '2036-12-03',
      to: '2036-12-04',
      amount: '8.00',
      status: 'accepted',
      respondedAt: new Date('2036-11-10T10:00:00.000Z'),
    });
    const { payment: later } = await paidReservation(item.id, bruno.id, {
      startDate: '2036-12-20',
      createdAt: new Date('2036-11-20T10:00:00.000Z'),
      paidAt: new Date('2036-11-20T10:00:00.000Z'),
    });

    const response = await getPayments(brunoToken);

    expect(response.body.map(({ id }: { id: string }) => id)).toEqual([
      later.id,
      accepted.id,
      first.id,
    ]);
  });

  it('no salen las ampliaciones de los alquileres de otros ni las de mis objetos', async () => {
    const { ana, bruno, brunoToken } = await setUp();
    const brunosItem = await createTestItem(bruno.id, { title: 'Proyector' });
    const { reservation: anasRental } = await rentalInProgress(
      brunosItem.id,
      ana.id,
    );
    await extension(anasRental.id, {
      from: '2036-12-03',
      to: '2036-12-04',
      amount: '8.00',
      status: 'accepted',
      respondedAt: new Date('2036-12-02T10:00:00.000Z'),
    });

    const response = await getPayments(brunoToken);

    expect(response.body).toEqual([]);
  });
});
