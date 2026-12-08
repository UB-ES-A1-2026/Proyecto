import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Si no se puede guardar el aviso de la campana (US-06.03, #71), la acción que lo provoca se
// completa igual: el aviso es secundario.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

vi.mock(
  '../../src/repositories/notificationRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/notificationRepository.js')
      >();
    return {
      ...actual,
      insertNotifications: vi.fn().mockRejectedValue(new Error('BD caída')),
    };
  },
);

beforeEach(async () => {
  await resetDb();
});

describe('si guardar el aviso falla', () => {
  it('la solicitud se crea igual y se registra en el log', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const owner = await createTestUser();
    await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
    const item = await createTestItem(owner.id, { homeDelivery: true });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'bruno@rentit.test', password: TEST_PASSWORD });

    const response = await request(app)
      .post('/api/reservas')
      .set('Authorization', `Bearer ${login.body.token as string}`)
      .send({
        itemId: item.id,
        startDate: '2027-03-10',
        endDate: '2027-03-12',
        confirmationTokenId: 'ctoken_ok',
        deliveryMode: 'home',
      });

    expect(response.status).toBe(201);
    expect(await prisma.reservation.count()).toBe(1);
    expect(await prisma.notification.count()).toBe(0);
    expect(consoleError).toHaveBeenCalledWith(
      'No se han podido crear las notificaciones:',
      'BD caída',
    );
    consoleError.mockRestore();
  });

  it('el admin retira el objeto igual y la solicitud queda cancelada', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const owner = await createTestUser();
    const renter = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    const admin = await createTestAdmin();
    const item = await createTestItem(owner.id);
    const reservation = await createTestReservation(item.id, renter.id);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: admin.email, password: TEST_PASSWORD });

    const response = await request(app)
      .post(`/api/admin/objetos/${item.id}/retirar`)
      .set('Authorization', `Bearer ${login.body.token as string}`)
      .send({ reason: 'scam' });

    expect(response.status).toBe(204);
    const stored = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(stored.status).toBe('cancelled');
    expect(await prisma.notification.count()).toBe(0);
    expect(consoleError).toHaveBeenCalledWith(
      'No se han podido crear las notificaciones:',
      'BD caída',
    );
    consoleError.mockRestore();
  });
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
  it('la incidencia se abre igual (US-09.01) y la fianza sigue retenida', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const owner = await createTestUser();
    const renter = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    const item = await createTestItem(owner.id, { homeDelivery: true });
    const reservation = await createTestReservation(item.id, renter.id, {
      status: 'in_progress',
    });
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: {
        deliveryMode: 'home',
        delivery: {
          create: { status: 'delivered', deliveredAt: new Date() },
        },
        payment: {
          create: {
            rentalAmount: 15,
            depositAmount: 30,
            status: 'paid',
            depositStatus: 'held',
            depositReference: 'pi_fianza',
          },
        },
      },
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ana@rentit.test', password: TEST_PASSWORD });

    const response = await request(app)
      .post(`/api/reservas/${reservation.id}/incidencia`)
      .set('Authorization', `Bearer ${login.body.token as string}`)
      .send({ type: 'damage', description: 'Ha vuelto roto.' });

    expect(response.status).toBe(201);
    expect(
      await prisma.incident.count({ where: { reservationId: reservation.id } }),
    ).toBe(1);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(payment.depositStatus).toBe('held');
    expect(await prisma.notification.count()).toBe(0);
    expect(consoleError).toHaveBeenCalledWith(
      'No se han podido crear las notificaciones:',
      'BD caída',
    );
    consoleError.mockRestore();
  });
  // «Ha vuelto en buen estado» (US-09.05): la fianza queda liberada aunque no se guarde el aviso.
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
  it('«Ha vuelto en buen estado» libera la fianza igual', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const owner = await createTestUser();
    const renter = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    const item = await createTestItem(owner.id, { homeDelivery: true });
    const { id } = await createTestReservation(item.id, renter.id, {
      status: 'finished',
    });
    await prisma.reservation.update({
      where: { id },
      data: {
        deliveryMode: 'home',
        delivery: {
          create: {
            status: 'delivered',
            deliveredAt: new Date(Date.now() - 72 * 60 * 60 * 1000),
            returnedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
          },
        },
        payment: {
          create: {
            rentalAmount: 15,
            depositAmount: 30,
            status: 'paid',
            depositStatus: 'pending',
          },
        },
      },
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: owner.email, password: TEST_PASSWORD });

    const response = await request(app)
      .post(`/api/reservas/${id}/buen-estado`)
      .set('Authorization', `Bearer ${login.body.token as string}`);

    expect(response.status).toBe(200);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { reservationId: id },
    });
    expect(payment.depositStatus).toBe('released');
    expect(consoleError).toHaveBeenCalledWith(
      'No se han podido crear las notificaciones:',
      'BD caída',
    );
    consoleError.mockRestore();
  });
});
