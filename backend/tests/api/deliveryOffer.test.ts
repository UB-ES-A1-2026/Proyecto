import type { DeliveryMode, ReservationStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Ofrecer otra entrega cuando ningún rider acepta (US-05.04, #306, tarea #479) y el aviso de «sin
// rider»: un test por cada regla y cada error del contrato.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_MODES = 'Elige al menos un modo de entrega.';
const NO_ADDRESS = 'Añade tu dirección en "Editar" para ofrecer este modo.';
const RIDER_ACCEPTED =
  'Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.';
const ALREADY_OFFERED =
  'Ya has ofrecido otra entrega. Espera a que el arrendatario elija.';
const NOT_OFFERABLE = 'Esta solicitud ya no necesita otra entrega.';

// «AAAA-MM-DD» a `offset` días de hoy en España, como compara el servidor.
function day(offset: number): string {
  const today = new Date(`${todayInSpain()}T00:00:00.000Z`);
  return new Date(today.getTime() + offset * DAY_MS).toISOString().slice(0, 10);
}

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria, bruno el arrendatario, rita una rider aceptada y carla una tercera.
async function setUp(item: { address?: string | null } = {}) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  await createTestUser({ username: 'carla', email: 'carla@rentit.test' });
  const rita = await createTestRider('approved', {
    username: 'rita',
    email: 'rita@rentit.test',
  });
  const object = await createTestItem(owner.id, {
    title: 'Taladro percutor Bosch',
    homeDelivery: true,
    riderDelivery: true,
    ...item,
  });
  return {
    owner,
    renter,
    rita,
    item: object,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
    carlaToken: await loginAs('carla@rentit.test'),
    ritaToken: await loginAs('rita@rentit.test'),
  };
}

// Una solicitud con entrega por rider. Por defecto: pagada, sin rider y que empieza mañana.
async function createRiderReservation(
  itemId: string,
  renterId: string,
  options: Partial<{
    startDate: string;
    status: ReservationStatus;
    mode: DeliveryMode;
    riderId: string;
  }> = {},
) {
  const startDate = options.startDate ?? day(1);
  const reservation = await createTestReservation(itemId, renterId, {
    startDate,
    endDate: startDate,
    status: (options.status ?? 'paid') as 'paid',
  });
  const mode = options.mode ?? 'rider';
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: mode,
      delivery: {
        create:
          mode === 'rider'
            ? {
                slot: '09:00-11:00',
                deliveryAddress: 'Carrer de Mallorca, 120, 3.º',
                deliveryNeighborhood: 'Eixample',
                fee: '5.00',
                deliveryCode: '048213',
                riderId: options.riderId ?? null,
                status: options.riderId ? 'assigned' : 'pending',
                assignedAt: options.riderId ? new Date() : null,
              }
            : {},
      },
    },
  });
  return reservation;
}

function offer(id: string, token: string | undefined, body: object = {}) {
  const call = request(app).post(`/api/reservas/${id}/otra-entrega/ofrecer`);
  return (token ? call.set('Authorization', `Bearer ${token}`) : call).send(
    body,
  );
}

function get(path: string, token: string) {
  return request(app)
    .get(`/api${path}`)
    .set('Authorization', `Bearer ${token}`);
}

async function notificationsOf(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { type: true, message: true, reservationId: true },
  });
}

describe('aviso de «sin rider» al leer', () => {
  it('GET /notificaciones crea el aviso una sola vez, aunque se lea dos veces', async () => {
    const { owner, item, renter, ownerToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);

    const first = await get('/notificaciones', ownerToken);
    const second = await get('/notificaciones', ownerToken);

    expect(first.status).toBe(200);
    expect(first.body.unreadCount).toBe(1);
    expect(first.body.notifications[0]).toMatchObject({
      type: 'delivery_no_rider',
      message: 'Ningún rider ha aceptado la entrega de Taladro percutor Bosch',
      reservationId: reservation.id,
      link: `/mis-solicitudes?pestana=recibidas&solicitud=${reservation.id}`,
    });
    expect(second.body.notifications).toHaveLength(1);
    expect(await notificationsOf(owner.id)).toHaveLength(1);
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.noRiderNoticeAt).not.toBeNull();
  });

  it('GET /usuarios/me/reservas también lo crea, una sola vez entre las dos lecturas', async () => {
    const { owner, item, renter, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id);

    await get('/usuarios/me/reservas', ownerToken);
    await get('/notificaciones', ownerToken);
    await get('/usuarios/me/reservas', ownerToken);

    expect(await notificationsOf(owner.id)).toHaveLength(1);
  });

  it('dos lecturas a la vez crean un solo aviso', async () => {
    const { owner, item, renter, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id);

    await Promise.all([
      get('/notificaciones', ownerToken),
      get('/notificaciones', ownerToken),
      get('/usuarios/me/reservas', ownerToken),
    ]);

    expect(await notificationsOf(owner.id)).toHaveLength(1);
  });

  it('con la solicitud aceptada y sin pagar también avisa', async () => {
    const { owner, item, renter, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id, { status: 'accepted' });

    await get('/notificaciones', ownerToken);

    expect(await notificationsOf(owner.id)).toHaveLength(1);
  });

  it('no avisa con más de 24 h de margen, y avisa cuando falta un día', async () => {
    const { owner, item, renter, ownerToken } = await setUp();
    const far = await createRiderReservation(item.id, renter.id, {
      startDate: day(2),
    });

    await get('/notificaciones', ownerToken);
    expect(await notificationsOf(owner.id)).toEqual([]);

    // El día siguiente ya queda a menos de 24 h: se simula acercando la fecha.
    await prisma.reservation.update({
      where: { id: far.id },
      data: { startDate: new Date(day(1)), endDate: new Date(day(1)) },
    });
    await get('/notificaciones', ownerToken);
    expect(await notificationsOf(owner.id)).toHaveLength(1);
  });

  it('no avisa si ya empezó, si hay rider, si no es por rider, si está cancelada o pendiente', async () => {
    const { owner, item, renter, rita, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id, { startDate: day(-1) });
    await createRiderReservation(item.id, renter.id, {
      startDate: day(1),
      riderId: rita.id,
    });
    await createRiderReservation(item.id, renter.id, { mode: 'home' });
    await createRiderReservation(item.id, renter.id, { status: 'cancelled' });
    await createRiderReservation(item.id, renter.id, { status: 'pending' });

    await get('/notificaciones', ownerToken);
    await get('/usuarios/me/reservas', ownerToken);

    // Bug #736: la que empezó ayer sin rider se cancela sola (aviso «solicitud cancelada»), pero
    // nunca da el de «sin rider». Generado con asistencia de IA – revisado por Alex, 14/12/2026
    expect(
      (await notificationsOf(owner.id)).filter(
        ({ type }) => type !== 'request_cancelled',
      ),
    ).toEqual([]);
  });

  it('solo avisa al propietario: ni al arrendatario ni a un tercero', async () => {
    const { renter, item, renterToken, carlaToken } = await setUp();
    await createRiderReservation(item.id, renter.id);

    expect(
      (await get('/notificaciones', renterToken)).body.notifications,
    ).toEqual([]);
    expect(
      (await get('/notificaciones', carlaToken)).body.notifications,
    ).toEqual([]);
  });
});

describe('GET /usuarios/me/reservas con lo de «sin rider»', () => {
  it('el propietario ve noRider, canOfferDelivery y canOfferHome en «Recibidas»', async () => {
    const { item, renter, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id);

    const response = await get('/usuarios/me/reservas', ownerToken);

    expect(response.body.received[0]).toMatchObject({
      noRider: true,
      canOfferDelivery: true,
      canOfferHome: true,
      deliveryOffer: null,
    });
  });

  it('canOfferHome es falso si el objeto no tiene dirección', async () => {
    const { item, renter, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id);
    await prisma.item.update({
      where: { id: item.id },
      data: { address: null },
    });

    const response = await get('/usuarios/me/reservas', ownerToken);

    expect(response.body.received[0]).toMatchObject({
      noRider: true,
      canOfferDelivery: true,
      canOfferHome: false,
    });
  });

  it('con más de 24 h, con rider o sin ser por rider, noRider y canOfferDelivery son falsos', async () => {
    const { item, renter, rita, ownerToken } = await setUp();
    await createRiderReservation(item.id, renter.id, { startDate: day(5) });
    await createRiderReservation(item.id, renter.id, { riderId: rita.id });
    await createRiderReservation(item.id, renter.id, { mode: 'home' });

    const { received } = (await get('/usuarios/me/reservas', ownerToken)).body;

    expect(received).toHaveLength(3);
    for (const reservation of received) {
      expect(reservation).toMatchObject({
        noRider: false,
        canOfferDelivery: false,
      });
    }
  });

  it('el arrendatario no recibe esos campos, solo deliveryOffer', async () => {
    const { item, renter, renterToken } = await setUp();
    await createRiderReservation(item.id, renter.id);

    const [sent] = (await get('/usuarios/me/reservas', renterToken)).body.sent;

    expect(sent.deliveryOffer).toBeNull();
    expect(sent).not.toHaveProperty('noRider');
    expect(sent).not.toHaveProperty('canOfferDelivery');
    expect(sent).not.toHaveProperty('canOfferHome');
  });
});

describe('POST /reservas/:id/otra-entrega/ofrecer', () => {
  it('ofrece los modos: guarda la oferta, avisa al arrendatario y quita el trabajo a los riders', async () => {
    const { owner, renter, item, ownerToken, renterToken, ritaToken } =
      await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);
    expect((await get('/trabajos', ritaToken)).body.jobs).toHaveLength(1);

    const response = await offer(reservation.id, ownerToken, {
      modes: ['home', 'pickup_point'],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: reservation.id,
      status: 'paid',
      noRider: false,
      canOfferDelivery: false,
      canOfferHome: true,
      owner: { id: owner.id, username: 'ana' },
      renter: { id: renter.id, username: 'bruno' },
      delivery: { mode: 'rider' },
      deliveryOffer: { modes: ['home', 'pickup_point'] },
      // La misma forma que en «Mis solicitudes», también con lo de US-09.01.
      incident: null,
      canOpenIncident: false,
    });
    expect(response.body).toHaveProperty('depositStatus');
    expect(response.body.deliveryOffer.offeredAt).toEqual(expect.any(String));

    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.offeredModes).toEqual(['home', 'pickup_point']);
    expect(delivery.offeredAt).not.toBeNull();
    // La entrega sigue siendo por rider: US-05.05 cambiará el modo al elegir.
    expect(delivery.riderId).toBeNull();

    expect(await notificationsOf(renter.id)).toEqual([
      {
        type: 'delivery_offered',
        message: 'ana te ofrece otra entrega para Taladro percutor Bosch',
        reservationId: reservation.id,
      },
    ]);
    expect(await notificationsOf(owner.id)).toEqual([]);

    const bell = await get('/notificaciones', renterToken);
    expect(bell.body.notifications[0].link).toBe(
      `/mis-solicitudes?pestana=enviadas&solicitud=${reservation.id}`,
    );
    expect((await get('/trabajos', ritaToken)).body.jobs).toEqual([]);

    // Ambos lados ven la oferta en «Mis solicitudes».
    const mine = (await get('/usuarios/me/reservas', renterToken)).body.sent[0];
    expect(mine.deliveryOffer.modes).toEqual(['home', 'pickup_point']);
    const received = (await get('/usuarios/me/reservas', ownerToken)).body
      .received[0];
    expect(received).toMatchObject({ noRider: false, canOfferDelivery: false });
  });

  it('con un solo modo guarda solo ese', async () => {
    const { renter, item, ownerToken } = await setUp({ address: null });
    const reservation = await createRiderReservation(item.id, renter.id);

    const response = await offer(reservation.id, ownerToken, {
      modes: ['pickup_point'],
    });

    expect(response.status).toBe(200);
    expect(response.body.deliveryOffer.modes).toEqual(['pickup_point']);
  });

  it('el aviso de «sin rider» no se crea después de ofrecer', async () => {
    const { owner, renter, item, ownerToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);
    await offer(reservation.id, ownerToken, { modes: ['home'] });

    await get('/notificaciones', ownerToken);

    expect(await notificationsOf(owner.id)).toEqual([]);
  });

  it.each([
    [{}],
    [{ modes: [] }],
    [{ modes: ['rider'] }],
    [{ modes: ['home', 'home'] }],
    [{ modes: ['nave'] }],
  ])(
    '400 «Elige al menos un modo de entrega.» con %j, y no cambia nada',
    async (body) => {
      const { renter, item, ownerToken } = await setUp();
      const reservation = await createRiderReservation(item.id, renter.id);

      const response = await offer(reservation.id, ownerToken, body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: NO_MODES, field: 'modes' });
      const delivery = await prisma.delivery.findUniqueOrThrow({
        where: { reservationId: reservation.id },
      });
      expect(delivery.offeredAt).toBeNull();
    },
  );

  it('400 si ofrece «home» y el objeto no tiene dirección, pero «pickup_point» sí se puede', async () => {
    const { renter, item, ownerToken } = await setUp({ address: null });
    const reservation = await createRiderReservation(item.id, renter.id);

    const response = await offer(reservation.id, ownerToken, {
      modes: ['home', 'pickup_point'],
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: NO_ADDRESS, field: 'modes' });
    expect(
      (
        await prisma.delivery.findUniqueOrThrow({
          where: { reservationId: reservation.id },
        })
      ).offeredAt,
    ).toBeNull();
  });

  it('401 sin sesión', async () => {
    const { renter, item } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);

    const response = await offer(reservation.id, undefined, {
      modes: ['home'],
    });

    expect(response.status).toBe(401);
  });

  it('403 al arrendatario y a un tercero', async () => {
    const { renter, item, renterToken, carlaToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);

    for (const token of [renterToken, carlaToken]) {
      const response = await offer(reservation.id, token, { modes: ['home'] });
      expect(response.status).toBe(403);
    }
    expect(
      (
        await prisma.delivery.findUniqueOrThrow({
          where: { reservationId: reservation.id },
        })
      ).offeredAt,
    ).toBeNull();
  });

  it('404 si la reserva no existe o el id no es válido', async () => {
    const { ownerToken } = await setUp();

    const missing = await offer(
      '5b5a8f0e-1111-4222-8333-944455556666',
      ownerToken,
      { modes: ['home'] },
    );
    const invalid = await offer('no-es-un-id', ownerToken, { modes: ['home'] });

    expect(missing.status).toBe(404);
    expect(invalid.status).toBe(404);
  });

  it('409 «Un rider acaba de aceptar…» si ya hay rider, y no cambia nada', async () => {
    const { renter, rita, item, ownerToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id, {
      riderId: rita.id,
    });

    const response = await offer(reservation.id, ownerToken, {
      modes: ['home'],
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RIDER_ACCEPTED });
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(delivery.offeredAt).toBeNull();
    expect(delivery.riderId).toBe(rita.id);
  });

  it('409 si ya había ofrecido otra entrega, y no cambia los modos', async () => {
    const { renter, item, ownerToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);
    await offer(reservation.id, ownerToken, { modes: ['home'] });

    const response = await offer(reservation.id, ownerToken, {
      modes: ['pickup_point'],
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_OFFERED });
    expect(
      (
        await prisma.delivery.findUniqueOrThrow({
          where: { reservationId: reservation.id },
        })
      ).offeredModes,
    ).toEqual(['home']);
  });

  it('409 si la solicitud ya no lo necesita: cancelada, con más de 24 h, ya empezada o no es por rider', async () => {
    const { renter, item, ownerToken } = await setUp();
    const cases = [
      await createRiderReservation(item.id, renter.id, { status: 'cancelled' }),
      await createRiderReservation(item.id, renter.id, { startDate: day(5) }),
      await createRiderReservation(item.id, renter.id, { startDate: day(-1) }),
      await createRiderReservation(item.id, renter.id, { mode: 'home' }),
    ];

    for (const reservation of cases) {
      const response = await offer(reservation.id, ownerToken, {
        modes: ['home'],
      });
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: NOT_OFFERABLE });
    }
    expect(await prisma.notification.count()).toBe(0);
  });

  it('ofrecer y aceptar a la vez: gana uno solo y nunca hay rider y oferta', async () => {
    const { renter, item, ownerToken, ritaToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);

    const [offered, accepted] = await Promise.all([
      offer(reservation.id, ownerToken, { modes: ['home'] }),
      request(app)
        .post(`/api/trabajos/${reservation.id}/aceptar`)
        .set('Authorization', `Bearer ${ritaToken}`),
    ]);

    expect([offered.status, accepted.status].sort()).toEqual([200, 409]);
    const delivery = await prisma.delivery.findUniqueOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(Boolean(delivery.riderId) !== Boolean(delivery.offeredAt)).toBe(
      true,
    );
  });
});

describe('riders con una entrega ofrecida', () => {
  it('no sale en «Trabajos» y no se puede aceptar: «El propietario ha ofrecido otra entrega…»', async () => {
    const { renter, item, ownerToken, ritaToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);
    await offer(reservation.id, ownerToken, { modes: ['pickup_point'] });

    const list = await get('/trabajos', ritaToken);
    const accept = await request(app)
      .post(`/api/trabajos/${reservation.id}/aceptar`)
      .set('Authorization', `Bearer ${ritaToken}`);

    expect(list.body.jobs).toEqual([]);
    expect(accept.status).toBe(409);
    expect(accept.body).toEqual({
      error:
        'El propietario ha ofrecido otra entrega. Este trabajo ya no está disponible.',
    });
    expect(
      (
        await prisma.delivery.findUniqueOrThrow({
          where: { reservationId: reservation.id },
        })
      ).riderId,
    ).toBeNull();
  });

  it('antes de ofrecer, el mismo trabajo sí se puede aceptar', async () => {
    const { renter, item, ritaToken } = await setUp();
    const reservation = await createRiderReservation(item.id, renter.id);

    const accept = await request(app)
      .post(`/api/trabajos/${reservation.id}/aceptar`)
      .set('Authorization', `Bearer ${ritaToken}`);

    expect(accept.status).toBe(200);
  });
});
