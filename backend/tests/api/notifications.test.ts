import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { MAX_NOTIFICATIONS } from '../../src/services/notificationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Notificaciones de la campana (US-06.03, #71, tarea S3-T7 #466): listar las mías y marcar una
// como leída. Cada usuario solo ve y toca las suyas.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria y bruno el arrendatario.
async function rental() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(owner.id);
  const reservation = await createTestReservation(item.id, renter.id);
  return {
    owner,
    renter,
    reservation,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
  };
}

function notify(
  userId: string,
  overrides: Partial<{
    type:
      | 'request_received'
      | 'request_accepted'
      | 'delivery_status'
      | 'rating_received';
    message: string;
    reservationId: string | null;
    read: boolean;
    createdAt: Date;
  }> = {},
) {
  return prisma.notification.create({
    data: {
      userId,
      type: overrides.type ?? 'request_accepted',
      message: overrides.message ?? 'Han aceptado tu solicitud de Taladro',
      reservationId: overrides.reservationId ?? null,
      read: overrides.read ?? false,
      createdAt: overrides.createdAt,
    },
  });
}

function list(token?: string) {
  const call = request(app).get('/api/notificaciones');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

function markRead(id: string, token?: string) {
  const call = request(app).patch(`/api/notificaciones/${id}/leida`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

describe('GET /api/notificaciones', () => {
  it('sin sesión responde 401', async () => {
    const response = await list();

    expect(response.status).toBe(401);
  });

  it('sin notificaciones devuelve la lista vacía y 0 sin leer', async () => {
    const { renterToken } = await rental();

    const response = await list(renterToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ unreadCount: 0, notifications: [] });
  });

  it('devuelve las mías de la más reciente a la más antigua, con el número de no leídas', async () => {
    const { renter, reservation, renterToken } = await rental();
    const old = await notify(renter.id, {
      message: 'Antigua',
      read: true,
      reservationId: reservation.id,
      createdAt: new Date('2026-11-25T09:30:00Z'),
    });
    const recent = await notify(renter.id, {
      message: 'Reciente',
      reservationId: reservation.id,
      createdAt: new Date('2026-12-01T10:20:00Z'),
    });

    const response = await list(renterToken);

    expect(response.status).toBe(200);
    expect(response.body.unreadCount).toBe(1);
    expect(response.body.notifications).toEqual([
      {
        id: recent.id,
        type: 'request_accepted',
        message: 'Reciente',
        read: false,
        createdAt: '2026-12-01T10:20:00.000Z',
        reservationId: reservation.id,
        link: `/mis-solicitudes?pestana=enviadas&solicitud=${reservation.id}`,
      },
      expect.objectContaining({ id: old.id, message: 'Antigua', read: true }),
    ]);
  });

  it('no enseña las notificaciones de otro usuario', async () => {
    const { owner, renterToken } = await rental();
    await notify(owner.id, { type: 'request_received' });

    const response = await list(renterToken);

    expect(response.body).toEqual({ unreadCount: 0, notifications: [] });
  });

  it('lleva a «Recibidas» al propietario, a «Ver entrega» si es de la entrega y a «Mis solicitudes» si no hay reserva', async () => {
    const { owner, reservation, ownerToken } = await rental();
    await notify(owner.id, {
      type: 'request_received',
      reservationId: reservation.id,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    });
    await notify(owner.id, {
      type: 'delivery_status',
      reservationId: reservation.id,
      createdAt: new Date('2026-12-01T09:00:00Z'),
    });
    await notify(owner.id, {
      type: 'rating_received',
      createdAt: new Date('2026-12-01T08:00:00Z'),
    });

    const response = await list(ownerToken);

    expect(
      response.body.notifications.map((n: { link: string }) => n.link),
    ).toEqual([
      `/mis-solicitudes?pestana=recibidas&solicitud=${reservation.id}`,
      `/entregas/${reservation.id}`,
      '/mis-solicitudes',
    ]);
  });

  it(`devuelve como mucho las ${MAX_NOTIFICATIONS} más recientes, pero cuenta todas las no leídas`, async () => {
    const { renter, renterToken } = await rental();
    await prisma.notification.createMany({
      data: Array.from({ length: MAX_NOTIFICATIONS + 5 }, (_, index) => ({
        userId: renter.id,
        type: 'request_accepted' as const,
        message: `Aviso ${index}`,
        createdAt: new Date(Date.UTC(2026, 10, 1, 0, index)),
      })),
    });

    const response = await list(renterToken);

    expect(response.body.notifications).toHaveLength(MAX_NOTIFICATIONS);
    expect(response.body.notifications[0].message).toBe(
      `Aviso ${MAX_NOTIFICATIONS + 4}`,
    );
    expect(response.body.unreadCount).toBe(MAX_NOTIFICATIONS + 5);
  });
});

describe('PATCH /api/notificaciones/:id/leida', () => {
  it('sin sesión responde 401', async () => {
    const { renter } = await rental();
    const notification = await notify(renter.id);

    const response = await markRead(notification.id);

    expect(response.status).toBe(401);
  });

  it('marca la mía como leída y baja el número de no leídas', async () => {
    const { renter, renterToken } = await rental();
    const notification = await notify(renter.id);
    await notify(renter.id);

    const response = await markRead(notification.id, renterToken);

    expect(response.status).toBe(204);
    const stored = await prisma.notification.findUniqueOrThrow({
      where: { id: notification.id },
    });
    expect(stored.read).toBe(true);
    expect((await list(renterToken)).body.unreadCount).toBe(1);
  });

  it('marcar otra vez una ya leída también responde 204', async () => {
    const { renter, renterToken } = await rental();
    const notification = await notify(renter.id, { read: true });

    const response = await markRead(notification.id, renterToken);

    expect(response.status).toBe(204);
  });

  it('la de otro usuario responde 404 y no la toca', async () => {
    const { owner, renterToken } = await rental();
    const notification = await notify(owner.id);

    const response = await markRead(notification.id, renterToken);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'No existe esa notificación.' });
    const stored = await prisma.notification.findUniqueOrThrow({
      where: { id: notification.id },
    });
    expect(stored.read).toBe(false);
  });

  it('un id que no es un UUID responde 404', async () => {
    const { renterToken } = await rental();

    const response = await markRead('no-es-un-uuid', renterToken);

    expect(response.status).toBe(404);
  });
});
