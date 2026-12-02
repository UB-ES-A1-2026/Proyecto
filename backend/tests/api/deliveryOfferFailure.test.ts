import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Si fallan los avisos de US-05.04 (#479), la acción sigue: el aviso es secundario.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026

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

vi.mock(
  '../../src/repositories/noRiderRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/noRiderRepository.js')
      >();
    return {
      ...actual,
      findUnnoticedNoRider: vi.fn(actual.findUnnoticedNoRider),
    };
  },
);

const { findUnnoticedNoRider } =
  await import('../../src/repositories/noRiderRepository.js');

beforeEach(async () => {
  await resetDb();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(owner.id, {
    homeDelivery: true,
    riderDelivery: true,
  });
  const start = new Date(
    new Date(`${todayInSpain()}T00:00:00.000Z`).getTime() + 24 * 3600 * 1000,
  );
  const reservation = await createTestReservation(item.id, renter.id, {
    startDate: start.toISOString().slice(0, 10),
    endDate: start.toISOString().slice(0, 10),
    status: 'paid',
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: 'rider',
      delivery: { create: { slot: null, fee: '5.00', deliveryCode: '048213' } },
    },
  });
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: 'ana@rentit.test', password: TEST_PASSWORD });
  return { reservation, token: login.body.token as string };
}

describe('si fallan los avisos', () => {
  it('ofrecer otra entrega se guarda igual si no se puede avisar al arrendatario', async () => {
    const { reservation, token } = await setUp();

    const response = await request(app)
      .post(`/api/reservas/${reservation.id}/otra-entrega/ofrecer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ modes: ['home'] });

    expect(response.status).toBe(200);
    expect(response.body.deliveryOffer.modes).toEqual(['home']);
    expect(console.error).toHaveBeenCalled();
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.offeredAt).not.toBeNull();
  });

  it('la campana responde 200 aunque no se pueda crear el aviso de «sin rider»', async () => {
    const { reservation, token } = await setUp();

    const response = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.notifications).toEqual([]);
    // El aviso no se guardó: la marca se quita para que la siguiente lectura lo reintente.
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.noRiderNoticeAt).toBeNull();
  });

  it('y si falla la propia detección, la lectura también responde 200', async () => {
    const { token } = await setUp();
    vi.mocked(findUnnoticedNoRider).mockRejectedValueOnce(
      new Error('BD caída'),
    );

    const response = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.received).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith(
      'No se ha podido avisar de las entregas sin rider:',
      'BD caída',
    );
  });
});
