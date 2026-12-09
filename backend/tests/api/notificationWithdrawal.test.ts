import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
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

// Aviso en la campana al retirar un objeto desde el panel (US-06.03, #71, tarea S3-T20 #491):
// lo recibe el arrendatario de cada solicitud que la retirada cancela.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

async function setUp() {
  const owner = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const carla = await createTestUser({
    username: 'carla',
    email: 'carla@rentit.test',
  });
  const admin = await createTestAdmin();
  const item = await createTestItem(owner.id);
  return { owner, bruno, carla, admin, item };
}

async function withdrawAsAdmin(adminEmail: string, itemId: string) {
  return request(app)
    .post(`/api/admin/objetos/${itemId}/retirar`)
    .set('Authorization', `Bearer ${await loginAs(adminEmail)}`)
    .send({ reason: 'scam' });
}

function notificationsOf(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    select: { type: true, message: true, reservationId: true },
  });
}

describe('retirar un objeto avisa a quien pierde su solicitud', () => {
  it('cada arrendatario con una solicitud pendiente o aceptada recibe un aviso con su enlace', async () => {
    const { bruno, carla, item, admin } = await setUp();
    const pending = await createTestReservation(item.id, bruno.id, {
      startDate: '2027-03-10',
      endDate: '2027-03-12',
    });
    const accepted = await createTestReservation(item.id, carla.id, {
      startDate: '2027-04-10',
      endDate: '2027-04-12',
      status: 'accepted',
    });

    const response = await withdrawAsAdmin(admin.email, item.id);

    expect(response.status).toBe(204);
    const message = `Se ha retirado ${item.title} y tu solicitud se ha cancelado.`;
    expect(await notificationsOf(bruno.id)).toEqual([
      { type: 'request_cancelled', message, reservationId: pending.id },
    ]);
    expect(await notificationsOf(carla.id)).toEqual([
      { type: 'request_cancelled', message, reservationId: accepted.id },
    ]);

    const list = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${await loginAs(bruno.email)}`);
    expect(list.body.notifications[0].link).toBe(
      `/mis-solicitudes?pestana=enviadas&solicitud=${pending.id}`,
    );
  });

  it('no avisa por las solicitudes que la retirada no cancela', async () => {
    const { bruno, carla, item, admin } = await setUp();
    await createTestReservation(item.id, bruno.id, { status: 'finished' });
    await createTestReservation(item.id, carla.id, {
      status: 'rejected',
      startDate: '2027-05-10',
      endDate: '2027-05-12',
    });

    const response = await withdrawAsAdmin(admin.email, item.id);

    expect(response.status).toBe(204);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('no avisa al admin ni al propietario', async () => {
    const { owner, bruno, item, admin } = await setUp();
    await createTestReservation(item.id, bruno.id);

    await withdrawAsAdmin(admin.email, item.id);

    expect(await notificationsOf(admin.id)).toEqual([]);
    expect(await notificationsOf(owner.id)).toEqual([]);
    expect(await prisma.notification.count()).toBe(1);
  });

  it('una retirada rechazada (ya retirado) no avisa otra vez', async () => {
    const { bruno, item, admin } = await setUp();
    await createTestReservation(item.id, bruno.id);

    await withdrawAsAdmin(admin.email, item.id);
    const again = await withdrawAsAdmin(admin.email, item.id);

    expect(again.status).toBe(409);
    expect(await notificationsOf(bruno.id)).toHaveLength(1);
  });
});
