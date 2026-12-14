import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation, dayInSpain } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Qué genera una notificación (US-06.03, #71, tarea S3-T7 #466): cada acción avisa a quien
// tiene que avisar, y nunca a quien la acaba de hacer.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

// Fechas lejanas: las acciones comparan con la fecha real de hoy.
// Empieza hoy: el objeto solo se entrega desde la fecha de inicio (bug #737).
const START = dayInSpain(0);
const END = dayInSpain(2);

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
  return {
    owner,
    renter,
    item,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
  };
}

function post(path: string, token: string, body: object = {}) {
  return request(app)
    .post(`/api${path}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

async function notificationsOf(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { type: true, message: true, reservationId: true, read: true },
  });
}

// Una reserva con su entrega, en el estado que pida el test.
async function withDelivery(
  reservationId: string,
  mode: 'home' | 'rider',
  delivery: {
    status: 'pending' | 'assigned' | 'delivered';
    riderId?: string;
  },
) {
  const now = new Date();
  await prisma.reservation.update({
    where: { id: reservationId },
    data: {
      deliveryMode: mode,
      delivery: {
        create: {
          status: delivery.status,
          riderId: delivery.riderId ?? null,
          assignedAt: delivery.riderId ? now : null,
          deliveredAt: delivery.status === 'delivered' ? now : null,
          ...(mode === 'rider' && {
            slot: '09:00-11:00',
            deliveryAddress: 'Carrer de Mallorca, 120, 3.º',
            deliveryNeighborhood: 'Eixample',
            fee: '5.00',
            deliveryCode: '048213',
          }),
        },
      },
    },
  });
}

describe('solicitudes', () => {
  it('al solicitar, avisa al propietario y no al arrendatario', async () => {
    const { owner, renter, item, renterToken } = await setUp();

    const response = await post('/reservas', renterToken, {
      itemId: item.id,
      startDate: START,
      endDate: END,
      confirmationTokenId: 'ctoken_ok',
      deliveryMode: 'home',
    });

    expect(response.status).toBe(201);
    expect(await notificationsOf(owner.id)).toEqual([
      {
        type: 'request_received',
        message: `bruno te ha enviado una solicitud de ${item.title}`,
        reservationId: response.body.id,
        read: false,
      },
    ]);
    expect(await notificationsOf(renter.id)).toEqual([]);
  });

  it('al aceptar, avisa al arrendatario y a quien tenía otra solicitud en las mismas fechas', async () => {
    const { owner, renter, item, ownerToken } = await setUp();
    const other = await createTestUser({
      username: 'carla',
      email: 'carla@rentit.test',
    });
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
    });
    const competitor = await createTestReservation(item.id, other.id, {
      startDate: START,
      endDate: START,
    });

    const response = await post(
      `/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(renter.id)).toEqual([
      expect.objectContaining({
        type: 'request_accepted',
        message: `Han aceptado tu solicitud de ${item.title}`,
        reservationId: reservation.id,
      }),
    ]);
    expect(await notificationsOf(other.id)).toEqual([
      expect.objectContaining({
        type: 'request_rejected',
        message: `Han rechazado tu solicitud de ${item.title}`,
        reservationId: competitor.id,
      }),
    ]);
    expect(await notificationsOf(owner.id)).toEqual([]);
  });

  it('al rechazar, avisa al arrendatario', async () => {
    const { owner, renter, item, ownerToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
    });

    const response = await post(
      `/reservas/${reservation.id}/rechazar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(renter.id)).toEqual([
      expect.objectContaining({
        type: 'request_rejected',
        message: `Han rechazado tu solicitud de ${item.title}`,
      }),
    ]);
    expect(await notificationsOf(owner.id)).toEqual([]);
  });

  it('si cancela el arrendatario, avisa al propietario', async () => {
    const { owner, renter, item, renterToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
    });

    const response = await post(
      `/reservas/${reservation.id}/cancelar`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(owner.id)).toEqual([
      expect.objectContaining({
        type: 'request_cancelled',
        message: `bruno ha cancelado la solicitud de ${item.title}`,
      }),
    ]);
    expect(await notificationsOf(renter.id)).toEqual([]);
  });

  it('si cancela el propietario, avisa al arrendatario', async () => {
    const { owner, renter, item, ownerToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'accepted',
    });

    const response = await post(
      `/reservas/${reservation.id}/cancelar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(renter.id)).toEqual([
      expect.objectContaining({
        type: 'request_cancelled',
        message: `ana ha cancelado la solicitud de ${item.title}`,
      }),
    ]);
    expect(await notificationsOf(owner.id)).toEqual([]);
  });

  it('una acción que falla no avisa a nadie', async () => {
    const { renter, item, renterToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
    });

    // El arrendatario no puede aceptar su propia solicitud.
    const response = await post(
      `/reservas/${reservation.id}/aceptar`,
      renterToken,
    );

    expect(response.status).toBe(403);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe('entrega', () => {
  it('cuando un rider acepta la entrega, avisa a los dos', async () => {
    const { owner, renter, item } = await setUp();
    const rider = await createTestRider('approved');
    const riderToken = await loginAs('rider@rentit.test');
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'paid',
    });
    await withDelivery(reservation.id, 'rider', { status: 'pending' });

    const response = await post(
      `/trabajos/${reservation.id}/aceptar`,
      riderToken,
    );

    expect(response.status).toBe(200);
    const expected = [
      expect.objectContaining({
        type: 'delivery_status',
        message: `Un rider ha aceptado la entrega de ${item.title}`,
      }),
    ];
    expect(await notificationsOf(owner.id)).toEqual(expected);
    expect(await notificationsOf(renter.id)).toEqual(expected);
    expect(await notificationsOf(rider.id)).toEqual([]);
  });

  it('cuando el rider recoge el objeto, avisa a los dos y no al rider', async () => {
    const { owner, renter, item } = await setUp();
    const rider = await createTestUser({
      username: 'rita',
      email: 'rita@rentit.test',
    });
    const riderToken = await loginAs('rita@rentit.test');
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'paid',
    });
    // Sin las fotos de la entrega confirmadas la entrega no avanza (US-09.02).
    await confirmDeliveryPhotos(reservation.id, owner.id);
    await withDelivery(reservation.id, 'rider', {
      status: 'assigned',
      riderId: rider.id,
    });

    const response = await post(
      `/entregas/${reservation.id}/estado`,
      riderToken,
      {
        status: 'picked_up',
      },
    );

    expect(response.status).toBe(200);
    const expected = [
      expect.objectContaining({
        type: 'delivery_status',
        message: `El rider ha recogido ${item.title}`,
      }),
    ];
    expect(await notificationsOf(owner.id)).toEqual(expected);
    expect(await notificationsOf(renter.id)).toEqual(expected);
    expect(await notificationsOf(rider.id)).toEqual([]);
  });

  it('cuando va de camino y cuando lo entrega, avisa a los dos', async () => {
    const { owner, renter, item } = await setUp();
    const rider = await createTestUser({
      username: 'rita',
      email: 'rita@rentit.test',
    });
    const riderToken = await loginAs('rita@rentit.test');
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'paid',
    });
    // Sin las fotos de la entrega confirmadas la entrega no avanza (US-09.02).
    await confirmDeliveryPhotos(reservation.id, owner.id);
    await withDelivery(reservation.id, 'rider', {
      status: 'assigned',
      riderId: rider.id,
    });

    for (const body of [
      { status: 'picked_up' },
      { status: 'on_the_way' },
      { status: 'delivered', code: '048213' },
    ]) {
      const response = await post(
        `/entregas/${reservation.id}/estado`,
        riderToken,
        body,
      );
      expect(response.status).toBe(200);
    }

    const messages = [
      `El rider ha recogido ${item.title}`,
      `${item.title} va de camino`,
      `Se ha entregado ${item.title}`,
    ];
    for (const user of [owner, renter]) {
      expect(
        (await notificationsOf(user.id)).map(({ message }) => message),
      ).toEqual(messages);
    }
    expect(await notificationsOf(rider.id)).toEqual([]);
  });

  it('«Ya tengo el objeto» avisa solo al propietario', async () => {
    const { owner, renter, item, renterToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'paid',
    });
    // Sin las fotos de la entrega confirmadas la entrega no avanza (US-09.02).
    await confirmDeliveryPhotos(reservation.id, owner.id);
    await withDelivery(reservation.id, 'home', { status: 'pending' });

    const response = await post(
      `/entregas/${reservation.id}/recibida`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(owner.id)).toEqual([
      expect.objectContaining({
        type: 'delivery_status',
        message: `bruno ya tiene tu ${item.title}`,
        reservationId: reservation.id,
      }),
    ]);
    expect(await notificationsOf(renter.id)).toEqual([]);
  });

  it('«He devuelto el objeto» avisa solo al propietario', async () => {
    const { owner, renter, item, renterToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'in_progress',
    });
    await withDelivery(reservation.id, 'home', { status: 'delivered' });

    const response = await post(
      `/entregas/${reservation.id}/devuelta`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(await notificationsOf(owner.id)).toEqual([
      expect.objectContaining({
        type: 'delivery_status',
        message: `bruno ha devuelto tu ${item.title}`,
      }),
    ]);
    expect(await notificationsOf(renter.id)).toEqual([]);
  });
});

describe('valoraciones', () => {
  it.each([
    ['el arrendatario', 'bruno@rentit.test', 'owner', 'bruno'],
    ['el propietario', 'ana@rentit.test', 'renter', 'ana'],
  ] as const)(
    'si valora %s, avisa a la otra parte',
    async (_who, email, rated, author) => {
      const { owner, renter, item } = await setUp();
      const reservation = await createTestReservation(item.id, renter.id, {
        status: 'finished',
      });
      const token = await loginAs(email);

      const response = await post(
        `/reservas/${reservation.id}/valoracion`,
        token,
        {
          score: 5,
          comment: null,
        },
      );

      expect(response.status).toBe(201);
      const ratedUser = rated === 'owner' ? owner : renter;
      const authorUser = rated === 'owner' ? renter : owner;
      expect(await notificationsOf(ratedUser.id)).toEqual([
        expect.objectContaining({
          type: 'rating_received',
          message: `${author} te ha valorado por el alquiler de ${item.title}`,
          reservationId: reservation.id,
        }),
      ]);
      expect(await notificationsOf(authorUser.id)).toEqual([]);
    },
  );
});

describe('repetir o fallar', () => {
  it('si el rider acepta dos veces el mismo trabajo, solo avisa una vez a cada uno', async () => {
    const { renter, item } = await setUp();
    await createTestRider('approved');
    const riderToken = await loginAs('rider@rentit.test');
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
      status: 'paid',
    });
    await withDelivery(reservation.id, 'rider', { status: 'pending' });

    expect(
      (await post(`/trabajos/${reservation.id}/aceptar`, riderToken)).status,
    ).toBe(200);
    expect(
      (await post(`/trabajos/${reservation.id}/aceptar`, riderToken)).status,
    ).toBe(200);

    expect(await prisma.notification.count()).toBe(2);
  });

  it('valorar dos veces no repite el aviso', async () => {
    const { renter, item, renterToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      status: 'finished',
    });
    const body = { score: 4, comment: null };

    await post(`/reservas/${reservation.id}/valoracion`, renterToken, body);
    const again = await post(
      `/reservas/${reservation.id}/valoracion`,
      renterToken,
      body,
    );

    expect(again.status).toBe(409);
    expect(await prisma.notification.count()).toBe(1);
  });

  it('aceptar una solicitud ya aceptada (409) no vuelve a avisar', async () => {
    const { renter, item, ownerToken } = await setUp();
    const reservation = await createTestReservation(item.id, renter.id, {
      startDate: START,
      endDate: END,
    });

    await post(`/reservas/${reservation.id}/aceptar`, ownerToken);
    const again = await post(`/reservas/${reservation.id}/aceptar`, ownerToken);

    expect(again.status).toBe(409);
    expect(await prisma.notification.count()).toBe(1);
  });
});
