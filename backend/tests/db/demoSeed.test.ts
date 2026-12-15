import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEMO_DEMAND_ITEM,
  DEMO_EXTENSIONS,
  DEMO_ITEMS,
  DEMO_MODERATIONS,
  DEMO_OFFERED_DELIVERIES,
  DEMO_RESERVATIONS,
  DEMO_RIDER_DELIVERIES,
  DEMO_RIDER_JOBS,
  DEMO_CONVERSATION,
} from '../../prisma/demoData.js';
import {
  DEMO_ADMIN,
  DEMO_USERS,
  DEV_ADMIN_EMAIL,
  DEV_USERS,
  DEV_PASSWORD,
  demandNeighbours,
  PRODUCTION_DEMO_RIDERS,
  demoPasswordError,
  upsertDemoDemand,
  upsertDemoExtensions,
  upsertDemoItems,
  upsertDemoModerations,
  upsertDemoNotifications,
  upsertDemoOfferedDeliveries,
  upsertDemoNeighbourReservations,
  upsertDemoReservations,
  upsertDemoRiders,
  upsertUsers,
  assignDemoRider,
  deliverDemoRiderRentals,
  upsertDemoRiderJobs,
  upsertDemoRiderDeliveries,
  upsertDemoConversation,
  upsertDemoFavorites,
  DEMO_BLOCK_REASON,
  blockedDemoUser,
  upsertDemoBlock,
  DEMO_VERIFICATION_KEY,
  DEMO_VERIFICATION_REJECTION,
  demoVerifications,
  upsertDemoVerifications,
  upsertDemoVerifiedOwner,
} from '../../prisma/demoSeed.js';
import { prisma } from '../../src/repositories/prisma.js';
import { notifyOwnersWithoutRider } from '../../src/services/noRiderService.js';
import { quoteRiderFee } from '../../src/services/deliveryFee.js';
import { DELIVERY_SLOTS } from '../../src/services/deliverySlots.js';
import { MAX_HOLD_RENTAL_DAYS } from '../../src/services/depositService.js';
import { canMarkGoodCondition } from '../../src/services/goodConditionService.js';
import {
  canOpenIncident,
  canRenterOpenIncident,
} from '../../src/services/incidentService.js';
import { isKnownNeighborhood } from '../../src/services/neighborhoods.js';
import {
  canRequestExtension,
  isExtensionOverdue,
} from '../../src/services/rentalExtension.js';
import { resetDb } from '../helpers/db.js';
import { createTestAdmin } from '../helpers/users.js';

// Datos de demo (#97): las cuentas y los objetos se crean bien, no se duplican al repetir el
// seed y la contraseña de la demo nunca puede ser la pública del seed de desarrollo.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026

const DEMO_PASSWORD = 'una-contraseña-larga';
// Los tres alquileres «En curso» del seed: el de la incidencia del propietario (US-09.01), el que se
// devuelve en el armario (US-05.08) y el de la incidencia del arrendatario (US-09.04).
const CARPA = 'Carpa plegable 3x3 para fiestas';
const HAMACA = 'Hamaca de playa plegable';
// Tarea #679 (US-05.09): finalizada al dejarlo en la taquilla de la vuelta.
const SACO = 'Saco de dormir de plumas';
const CAFETERA = 'Cafetera italiana para 6 tazas';
const PATINETE = 'Patinete eléctrico plegable';
// Tarea #770: en curso con la ida hecha por dani, para pedir un rider de vuelta (US-05.10).
const RACLETTE = 'Máquina de raclette para 6';

async function seedDemo(password = DEMO_PASSWORD) {
  const ownerIds = await upsertUsers(prisma, DEMO_USERS, password, 4);
  await upsertDemoItems(prisma, ownerIds);
  return ownerIds;
}

beforeEach(async () => {
  await resetDb();
});

describe('demoPasswordError', () => {
  it('rechaza una contraseña vacía, corta o la del seed de desarrollo', () => {
    expect(demoPasswordError(undefined)).toMatch('DEMO_PASSWORD');
    expect(demoPasswordError('')).toMatch('DEMO_PASSWORD');
    expect(demoPasswordError('corta')).toMatch('al menos 12');
    expect(demoPasswordError(DEV_PASSWORD)).not.toBeNull();
  });

  it('acepta una contraseña de 12 caracteres o más', () => {
    expect(demoPasswordError(DEMO_PASSWORD)).toBeNull();
  });
});

describe('seed de la demo', () => {
  it('crea las 3 cuentas con la contraseña indicada, guardada solo como hash', async () => {
    await seedDemo();

    const users = await prisma.user.findMany({ orderBy: { username: 'asc' } });
    expect(users.map(({ email }) => email)).toEqual([
      'jordi@demo.rentit.test',
      'laura@demo.rentit.test',
      'marta@demo.rentit.test',
    ]);
    for (const user of users) {
      expect(user.passwordHash).not.toContain(DEMO_PASSWORD);
      expect(await bcrypt.compare(DEMO_PASSWORD, user.passwordHash)).toBe(true);
    }
  });

  it('crea todos los objetos del catálogo con su propietario, categoría y estado', async () => {
    const ownerIds = await seedDemo();

    const items = await prisma.item.findMany({ include: { category: true } });
    expect(items).toHaveLength(DEMO_ITEMS.length);

    for (const demo of DEMO_ITEMS) {
      const item = items.find(({ title }) => title === demo.title);
      expect(item?.ownerId).toBe(ownerIds[demo.owner]);
      expect(item?.category.name).toBe(demo.category);
      expect(item?.status).toBe(demo.status);
      expect(item?.dailyPrice.toNumber()).toBe(demo.dailyPrice);
    }
  });

  it('cada cuenta de la demo publica algo y hay al menos un objeto pausado', async () => {
    const ownerIds = await seedDemo();

    for (const ownerId of ownerIds) {
      expect(
        await prisma.item.count({ where: { ownerId, status: 'published' } }),
      ).toBeGreaterThan(0);
    }
    expect(
      await prisma.item.count({ where: { status: 'paused' } }),
    ).toBeGreaterThan(0);
  });

  it('se puede repetir: no duplica nada y actualiza la contraseña', async () => {
    await seedDemo();
    await seedDemo('otra-contraseña-larga');

    expect(await prisma.user.count()).toBe(DEMO_USERS.length);
    expect(await prisma.item.count()).toBe(DEMO_ITEMS.length);

    const laura = await prisma.user.findUniqueOrThrow({
      where: { email: 'laura@demo.rentit.test' },
    });
    expect(
      await bcrypt.compare('otra-contraseña-larga', laura.passwordHash),
    ).toBe(true);
  });

  // US-05.01 (#281) – revisado por Alex Matos, 11/11/2026
  it('todos los objetos con entrega en casa o por rider llevan dirección, con barrio de la lista', async () => {
    await seedDemo();

    const items = await prisma.item.findMany();
    for (const item of items) {
      expect(isKnownNeighborhood(item.neighborhood), item.title).toBe(true);
      if (item.homeDelivery || item.riderDelivery) {
        expect(item.address, item.title).toBeTruthy();
      }
      expect(
        item.homeDelivery || item.riderDelivery || item.pickupPointDelivery,
        item.title,
      ).toBe(true);
    }
  });

  // Bios de ejemplo para el perfil público (US-01.4, #300) – revisado por Alex Matos, 11/11/2026
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  it('el altavoz solo acepta rider por la tarde y los demás, las seis franjas; repetir el seed lo deja así (US-05.06)', async () => {
    await seedDemo();
    const speaker = await prisma.item.findFirstOrThrow({
      where: { title: 'Altavoz Bluetooth JBL' },
    });
    expect(speaker.riderDelivery).toBe(true);
    expect(speaker.riderSlots).toEqual(['17:00-19:00', '19:00-21:00']);
    const others = await prisma.item.findMany({
      where: { title: { not: 'Altavoz Bluetooth JBL' } },
      select: { riderSlots: true },
    });
    expect(others.length).toBeGreaterThan(0);
    for (const { riderSlots } of others) {
      expect(riderSlots).toEqual([...DELIVERY_SLOTS]);
    }

    await prisma.item.update({
      where: { id: speaker.id },
      data: { riderSlots: ['09:00-11:00'] },
    });
    await seedDemo();

    expect(
      (await prisma.item.findUniqueOrThrow({ where: { id: speaker.id } }))
        .riderSlots,
    ).toEqual(['17:00-19:00', '19:00-21:00']);
  });

  it('las 3 cuentas de la demo llevan una bio corta que cabe en el perfil', async () => {
    await seedDemo();

    const users = await prisma.user.findMany();
    expect(users).toHaveLength(DEMO_USERS.length);
    for (const user of users) {
      expect(user.bio).toBeTruthy();
      expect(user.bio!.length).toBeLessThanOrEqual(500);
    }
  });

  it('repetir el seed deja la bio de ejemplo aunque se hubiera editado', async () => {
    await seedDemo();
    await prisma.user.updateMany({ data: { bio: 'Cambiada' } });

    await seedDemo();

    const laura = await prisma.user.findUniqueOrThrow({
      where: { email: 'laura@demo.rentit.test' },
    });
    expect(laura.bio).toBe(DEMO_USERS[0].bio);
    expect(await prisma.user.count()).toBe(DEMO_USERS.length);
  });

  it('el seed de desarrollo da bio a ana y bruno, no al admin, y no duplica', async () => {
    await upsertUsers(prisma, DEV_USERS, DEV_PASSWORD, 4);
    await upsertUsers(prisma, DEV_USERS, DEV_PASSWORD, 4);

    const bios = Object.fromEntries(
      (await prisma.user.findMany()).map(({ username, bio }) => [
        username,
        bio,
      ]),
    );
    expect(Object.keys(bios).sort()).toEqual(['admin', 'ana', 'bruno']);
    expect(bios.ana).toBeTruthy();
    expect(bios.bruno).toBeTruthy();
    expect(bios.admin).toBeNull();
  });

  it('falla con un mensaje claro si falta un propietario', async () => {
    await expect(upsertDemoItems(prisma, [])).rejects.toThrow(
      'Falta el propietario',
    );
  });
});

// Solicitudes de ejemplo (US-04.02 a US-04.04) – revisado por Alex Matos, 03/11/2026
describe('solicitudes de la demo', () => {
  const TODAY = new Date('2026-11-03T22:30:00.000Z');

  async function seedWithReservations() {
    const ownerIds = await seedDemo();
    await upsertDemoReservations(prisma, ownerIds, TODAY);
    return ownerIds;
  }

  it('crea cada solicitud con su objeto, arrendatario, fechas, importe y estado', async () => {
    const userIds = await seedWithReservations();

    const reservations = await prisma.reservation.findMany({
      include: { item: true },
    });
    expect(reservations).toHaveLength(DEMO_RESERVATIONS.length);

    for (const demo of DEMO_RESERVATIONS) {
      const reservation = reservations.find(
        ({ item }) => item.title === demo.item.title,
      );
      expect(reservation?.item.ownerId).toBe(userIds[demo.item.owner]);
      expect(reservation?.renterId).toBe(userIds[demo.renter]);
      expect(reservation?.status).toBe(demo.status);
      expect(reservation?.totalPrice.toFixed(2)).toBe(
        reservation?.item.dailyPrice.times(demo.days).toFixed(2),
      );
      const start = new Date(Date.UTC(2026, 10, 3 + demo.startInDays));
      const end = new Date(
        Date.UTC(2026, 10, 3 + demo.startInDays + demo.days - 1),
      );
      expect(reservation?.startDate).toEqual(start);
      expect(reservation?.endDate).toEqual(end);
    }
  });

  // Bug #743: «Mis pagos» enseña la fecha del cobro; en la demo también la tienen los cobrados.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('los pagos cobrados llevan la fecha del cobro y los bloqueados no', async () => {
    await seedWithReservations();

    const payments = await prisma.payment.findMany();
    expect(payments.some(({ status }) => status === 'authorized')).toBe(true);
    expect(payments.some(({ status }) => status === 'paid')).toBe(true);
    for (const payment of payments) {
      if (payment.status === 'authorized') {
        expect(payment.paidAt).toBeNull();
      } else {
        expect(payment.paidAt).toBeInstanceOf(Date);
      }
    }
  });

  it('nadie solicita su propio objeto y hay pendientes en las dos direcciones', async () => {
    const userIds = await seedWithReservations();

    for (const demo of DEMO_RESERVATIONS) {
      expect(demo.renter).not.toBe(demo.item.owner);
    }
    for (const [owner, renter] of [
      [0, 1],
      [1, 0],
    ]) {
      expect(
        await prisma.reservation.count({
          where: {
            status: 'pending',
            renterId: userIds[renter],
            item: { ownerId: userIds[owner] },
          },
        }),
      ).toBeGreaterThan(0);
    }
  });

  // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
  it('crea los avisos de la campana de cada solicitud, sin leer y leídos, y al repetir no los duplica', async () => {
    const userIds = await seedWithReservations();

    const created = await upsertDemoNotifications(prisma, userIds, TODAY);
    await upsertDemoNotifications(prisma, userIds, TODAY);

    expect(await prisma.notification.count()).toBe(created);
    expect(created).toBeGreaterThanOrEqual(DEMO_RESERVATIONS.length - 1);
    const unread = await prisma.notification.count({ where: { read: false } });
    expect(unread).toBeGreaterThan(0);
    expect(unread).toBeLessThan(created);
    const pending = await prisma.reservation.findFirstOrThrow({
      where: { status: 'pending', renterId: userIds[1] },
      include: { item: { include: { owner: true } } },
    });
    expect(
      await prisma.notification.findFirst({
        where: { reservationId: pending.id },
        select: { userId: true, type: true, message: true, read: true },
      }),
    ).toEqual({
      userId: pending.item.ownerId,
      type: 'request_received',
      message: `${DEMO_USERS[1]!.username} te ha enviado una solicitud de ${pending.item.title}`,
      read: false,
    });
    // El alquiler «En curso» (US-09.01): el propietario sabe que el arrendatario ya lo tiene.
    const inProgress = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: CARPA } },
      include: { item: true, renter: true },
    });
    expect(
      await prisma.notification.findMany({
        where: { reservationId: inProgress.id },
        select: { userId: true, type: true, message: true },
      }),
    ).toEqual([
      {
        userId: inProgress.item.ownerId,
        type: 'delivery_status',
        message: `${inProgress.renter.username} ya tiene tu ${inProgress.item.title}`,
      },
    ]);
  });

  it('se puede repetir: no duplica y vuelve a dejar el estado del catálogo', async () => {
    const userIds = await seedWithReservations();
    await prisma.reservation.updateMany({ data: { status: 'accepted' } });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(await prisma.reservation.count()).toBe(DEMO_RESERVATIONS.length);
    expect(
      await prisma.reservation.count({ where: { status: 'pending' } }),
    ).toBe(
      DEMO_RESERVATIONS.filter(({ status }) => status === 'pending').length,
    );
  });

  it('deja un alquiler finalizado de ana sin valorar, también al repetir el seed', async () => {
    const userIds = await seedWithReservations();
    const finished = await prisma.reservation.findFirstOrThrow({
      where: { status: 'finished', renterId: userIds[0] },
      include: { item: true },
    });
    expect(finished.endDate.getTime()).toBeLessThan(TODAY.getTime());
    // ana la valora al probar la demo…
    await prisma.rating.create({
      data: {
        reservationId: finished.id,
        authorId: finished.renterId,
        ratedUserId: finished.item.ownerId,
        type: 'rental',
        score: 5,
      },
    });

    // …y repetir el seed la deja otra vez sin valorar.
    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(await prisma.rating.count()).toBe(0);
  });

  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
  it('deja un alquiler en curso, entregado y con la fianza cobrada, en el que el propietario puede abrir una incidencia', async () => {
    const userIds = await seedWithReservations();

    // Hay ocho en curso: la carpa (US-09.01), la hamaca (US-05.08), la cafetera (US-09.04), el
    // patinete (US-04.06, tarea #778), la raclette (US-05.10, tarea #770) y la cámara, las mesas y la
    // consola (US-04.10, tarea #781).
    expect(
      await prisma.reservation.count({ where: { status: 'in_progress' } }),
    ).toBe(8);
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: CARPA } },
      include: { item: true, delivery: true, payment: true, incident: true },
    });
    // Empezó ayer y aún no ha acabado.
    expect(rental.startDate.getTime()).toBeLessThan(TODAY.getTime());
    expect(rental.endDate.getTime()).toBeGreaterThan(TODAY.getTime());
    expect(rental.item.ownerId).toBe(userIds[2]);
    expect(rental.renterId).toBe(userIds[1]);
    // El arrendatario ya marcó «Ya tengo el objeto».
    expect(rental.delivery?.status).toBe('delivered');
    expect(rental.delivery?.deliveredAt?.getTime()).toBeLessThan(
      TODAY.getTime(),
    );
    expect(rental.delivery?.returnedAt).toBeNull();
    // Más de MAX_HOLD_RENTAL_DAYS días: la fianza se cobró, como hace settleDueDeposits.
    expect(
      Math.round(
        (rental.endDate.getTime() - rental.startDate.getTime()) / 86_400_000,
      ) + 1,
    ).toBeGreaterThan(MAX_HOLD_RENTAL_DAYS);
    expect(rental.payment).toMatchObject({
      status: 'paid',
      depositStatus: 'collected',
      rentalReference: null,
      depositReference: null,
    });
    expect(canOpenIncident(rental, TODAY)).toBe(true);
  });

  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  it('deja la nevera pagada en el Mercat de Sant Antoni, con fotos y las 4 taquillas libres (US-05.03)', async () => {
    const userIds = await seedWithReservations();

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: 'Nevera portátil de 24 litros' } },
      include: { item: true, delivery: { include: { pickupPoint: true } } },
    });
    expect(rental).toMatchObject({
      status: 'paid',
      deliveryMode: 'pickup_point',
      renterId: userIds[1],
    });
    expect(rental.item.ownerId).toBe(userIds[0]);
    expect(rental.delivery).toMatchObject({
      status: 'pending',
      pickupPoint: { name: 'Mercat de Sant Antoni' },
    });
    expect(
      await prisma.statePhoto.count({
        where: {
          reservationId: rental.id,
          phase: 'delivery',
          confirmedAt: { not: null },
        },
      }),
    ).toBeGreaterThan(0);
    // Es el único alquiler en ese punto: nadie más ocupa sus taquillas.
    expect(
      await prisma.delivery.count({
        where: { pickupPointId: rental.delivery!.pickupPointId },
      }),
    ).toBe(1);
  });

  it('repetir el seed vacía la taquilla de la nevera', async () => {
    const userIds = await seedWithReservations();
    const delivery = await prisma.delivery.findFirstOrThrow({
      where: {
        reservation: { item: { title: 'Nevera portátil de 24 litros' } },
      },
    });
    const locker = await prisma.locker.findFirstOrThrow({
      where: { pickupPointId: delivery.pickupPointId!, number: 1 },
    });
    await prisma.lockerUse.create({
      data: {
        lockerId: locker.id,
        deliveryId: delivery.id,
        leg: 'outbound',
        assignedAt: TODAY,
        expiresAt: new Date(TODAY.getTime() + 2 * 60 * 60 * 1000),
        depositedAt: TODAY,
      },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(
      await prisma.lockerUse.count({ where: { deliveryId: delivery.id } }),
    ).toBe(0);
  });

  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  it('deja la hamaca en curso en el Mercat de la Barceloneta, entregada y sin devolver (US-05.08)', async () => {
    const userIds = await seedWithReservations();

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: HAMACA } },
      include: { item: true, delivery: { include: { pickupPoint: true } } },
    });
    expect(rental.item.ownerId).toBe(userIds[1]);
    expect(rental.renterId).toBe(userIds[0]);
    expect(rental.deliveryMode).toBe('pickup_point');
    expect(rental.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: null,
      pickupPoint: { name: 'Mercat de la Barceloneta' },
    });
    // Es el único alquiler en ese punto: nadie más ocupa sus taquillas.
    expect(
      await prisma.delivery.count({
        where: { pickupPointId: rental.delivery!.pickupPointId },
      }),
    ).toBe(1);
  });

  it('repetir el seed vacía la taquilla de la hamaca y la deja otra vez en curso', async () => {
    const userIds = await seedWithReservations();
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: HAMACA } },
      include: { delivery: true },
    });
    const locker = await prisma.locker.findFirstOrThrow({
      where: { pickupPointId: rental.delivery!.pickupPointId!, number: 1 },
    });
    await prisma.lockerUse.create({
      data: {
        lockerId: locker.id,
        deliveryId: rental.delivery!.id,
        leg: 'inbound',
        assignedAt: TODAY,
        expiresAt: new Date(TODAY.getTime() + 2 * 60 * 60 * 1000),
        depositedAt: TODAY,
        withdrawnAt: TODAY,
        active: null,
      },
    });
    await prisma.reservation.update({
      where: { id: rental.id },
      data: { status: 'finished' },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(
      await prisma.lockerUse.count({
        where: { deliveryId: rental.delivery!.id },
      }),
    ).toBe(0);
    expect(
      await prisma.reservation.findUniqueOrThrow({ where: { id: rental.id } }),
    ).toMatchObject({ status: 'in_progress' });
  });

  it('deja la cafetera en curso, entregada, para que el arrendatario abra una incidencia (US-09.04)', async () => {
    const userIds = await seedWithReservations();

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: CAFETERA } },
      include: { item: true, delivery: true, incident: true },
    });
    expect(rental.item.ownerId).toBe(userIds[0]);
    expect(rental.renterId).toBe(userIds[1]);
    expect(rental.startDate.getTime()).toBeLessThan(TODAY.getTime());
    expect(rental.endDate.getTime()).toBeGreaterThan(TODAY.getTime());
    expect(rental.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: null,
    });
    expect(canRenterOpenIncident(rental)).toBe(true);
  });

  it('repetir el seed borra la incidencia que abrió el arrendatario en la cafetera', async () => {
    const userIds = await seedWithReservations();
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: CAFETERA } },
    });
    await prisma.incident.create({
      data: {
        reservationId: rental.id,
        openedById: rental.renterId,
        type: 'arrived_damaged',
        description: 'Ha llegado sin la junta.',
      },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: rental.id },
      include: { incident: true },
    });
    expect(again.status).toBe('in_progress');
    expect(again.incident).toBeNull();
    expect(canRenterOpenIncident(again)).toBe(true);
  });

  it('deja la mochila pagada dentro de la taquilla 1 de Cotxeres de Sants, sin código (US-05.07)', async () => {
    const userIds = await seedWithReservations();

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: 'Mochila de trekking de 40 litros' } },
      include: { item: true, delivery: { include: { pickupPoint: true } } },
    });
    expect(rental).toMatchObject({ status: 'paid', renterId: userIds[1] });
    expect(rental.item.ownerId).toBe(userIds[0]);
    expect(rental.delivery).toMatchObject({
      status: 'pending',
      pickupPoint: { name: 'Centre Cívic Cotxeres de Sants' },
    });
    const uses = await prisma.lockerUse.findMany({
      where: { deliveryId: rental.delivery!.id },
      include: { locker: true },
    });
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      leg: 'outbound',
      active: true,
      depositedAt: expect.any(Date),
      withdrawnAt: null,
      codeHash: null,
      locker: { number: 1 },
    });
    // Es el único alquiler en ese punto.
    expect(
      await prisma.delivery.count({
        where: { pickupPointId: rental.delivery!.pickupPointId },
      }),
    ).toBe(1);
  });

  // Tarea #679 (US-05.09). Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('deja el saco finalizado al dejarlo en la taquilla 1 de la Biblioteca Poblenou, sin código (US-05.09)', async () => {
    const userIds = await seedWithReservations();

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: SACO } },
      include: {
        item: true,
        payment: true,
        delivery: { include: { pickupPoint: true } },
      },
    });
    expect(rental).toMatchObject({ status: 'finished', renterId: userIds[1] });
    expect(rental.item.ownerId).toBe(userIds[0]);
    expect(rental.payment).toMatchObject({
      status: 'paid',
      depositStatus: 'collected',
    });
    const uses = await prisma.lockerUse.findMany({
      where: { deliveryId: rental.delivery!.id },
      include: { locker: true },
    });
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      leg: 'inbound',
      active: true,
      depositedAt: expect.any(Date),
      withdrawnAt: null,
      codeHash: null,
      locker: { number: 1 },
    });
    // Devuelta al dejarla (bug #738): la hora de la devolución es la del depósito.
    expect(rental.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: uses[0]!.depositedAt,
      pickupPoint: { name: 'Biblioteca Poblenou - Manuel Arranz' },
    });
    // Es el único alquiler con taquilla en ese punto.
    expect(
      await prisma.lockerUse.count({
        where: { locker: { pickupPointId: rental.delivery!.pickupPointId! } },
      }),
    ).toBe(1);
  });

  it('repetir el seed vuelve a dejar el saco dentro y sin código', async () => {
    const userIds = await seedWithReservations();
    const delivery = await prisma.delivery.findFirstOrThrow({
      where: { reservation: { item: { title: SACO } } },
    });
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { withdrawnAt: TODAY, active: null },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    const uses = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery.id },
    });
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      leg: 'inbound',
      active: true,
      withdrawnAt: null,
      codeHash: null,
    });
    expect(
      (
        await prisma.reservation.findFirstOrThrow({
          where: { id: delivery.reservationId },
        })
      ).status,
    ).toBe('finished');
  });

  it('repetir el seed vuelve a dejar la mochila dentro y sin código', async () => {
    const userIds = await seedWithReservations();
    const delivery = await prisma.delivery.findFirstOrThrow({
      where: {
        reservation: { item: { title: 'Mochila de trekking de 40 litros' } },
      },
    });
    await prisma.lockerUse.updateMany({
      where: { deliveryId: delivery.id },
      data: { withdrawnAt: TODAY, active: null },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    const uses = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery.id },
    });
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      active: true,
      withdrawnAt: null,
      codeHash: null,
    });
  });

  it('repetir el seed borra la incidencia del alquiler en curso y lo deja otra vez en curso', async () => {
    const userIds = await seedWithReservations();
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: CARPA } },
      include: { item: true },
    });
    // El propietario abre una incidencia y el arrendatario lo devuelve al probar…
    await prisma.incident.create({
      data: {
        reservationId: rental.id,
        openedById: rental.item.ownerId,
        type: 'damage',
        description: 'Una de las patas llegó doblada.',
      },
    });
    await prisma.reservation.update({
      where: { id: rental.id },
      data: { status: 'finished' },
    });
    await prisma.delivery.update({
      where: { reservationId: rental.id },
      data: { returnedAt: TODAY },
    });

    // …y repetir el seed lo deja como en el catálogo.
    await upsertDemoReservations(prisma, userIds, TODAY);

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: rental.id },
      include: { delivery: true, payment: true, incident: true },
    });
    expect(again.status).toBe('in_progress');
    expect(again.incident).toBeNull();
    expect(again.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: null,
    });
    expect(canOpenIncident(again, TODAY)).toBe(true);
  });

  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 10/12/2026
  it('deja un alquiler devuelto ayer, sin incidencia y con la fianza cobrada, y es el único fuera del armario en el que el propietario puede marcar «Ha vuelto en buen estado»', async () => {
    const userIds = await seedWithReservations();

    const reservations = await prisma.reservation.findMany({
      include: { item: true, delivery: true, payment: true, incident: true },
    });
    const markable = reservations.filter((reservation) =>
      canMarkGoodCondition(reservation, TODAY),
    );
    // Tarea #679: el saco, devuelto en el armario hace una hora, también está en sus 48 h (cuentan
    // desde el depósito, bug #738); es de su e2e, no del de «Ha vuelto en buen estado».
    expect(markable.map(({ item }) => item.title).sort()).toEqual([
      SACO,
      'Trona de viaje plegable',
    ]);
    const rental = markable.find(
      ({ item }) => item.title === 'Trona de viaje plegable',
    )!;
    expect(rental.item.title).toBe('Trona de viaje plegable');
    expect(rental.item.ownerId).toBe(userIds[2]);
    expect(rental.renterId).toBe(userIds[1]);
    expect(rental.status).toBe('finished');
    expect(rental.incident).toBeNull();
    // Entregada y devuelta 12 h antes de cargar el seed (relativo a `now`): dentro de las 48 h.
    expect(rental.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: new Date(TODAY.getTime() - 12 * 60 * 60 * 1000),
    });
    expect(rental.payment).toMatchObject({
      status: 'paid',
      depositStatus: 'collected',
      rentalReference: null,
      depositReference: null,
    });
  });

  it('repetir el seed vuelve a dejar cobrada la fianza del alquiler devuelto ayer', async () => {
    const userIds = await seedWithReservations();
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: 'Trona de viaje plegable' } },
    });
    // El propietario pulsa «Ha vuelto en buen estado» al probar…
    await prisma.payment.update({
      where: { reservationId: rental.id },
      data: { depositStatus: 'returned' },
    });

    // …y repetir el seed lo deja como en el catálogo.
    await upsertDemoReservations(prisma, userIds, TODAY);

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: rental.id },
      include: { delivery: true, payment: true, incident: true },
    });
    expect(again.payment?.depositStatus).toBe('collected');
    expect(canMarkGoodCondition(again, TODAY)).toBe(true);
  });

  it('hay una reserva pagada de cada modo, con la entrega pendiente, y repetir el seed reinicia el seguimiento', async () => {
    const userIds = await seedWithReservations();
    // Las tres del seguimiento; las pagadas de cancelar (US-04.05) no se tocan aquí.
    const paidReservations = await prisma.reservation.findMany({
      where: {
        status: 'paid',
        item: {
          title: {
            in: [
              'Bicicleta de montaña talla M',
              'Cortacésped eléctrico',
              'Hidrolimpiadora Kärcher',
            ],
          },
        },
      },
      include: { delivery: true },
    });
    expect(
      paidReservations.map(({ deliveryMode }) => deliveryMode).sort(),
    ).toEqual(['home', 'pickup_point', 'rider']);
    for (const reservation of paidReservations) {
      expect(reservation.delivery?.status).toBe('pending');
    }
    const paid = paidReservations.find(
      ({ deliveryMode }) => deliveryMode === 'pickup_point',
    )!;
    expect(paid.delivery?.status).toBe('pending');
    // ana la recibe y la devuelve al probar la demo…
    await prisma.reservation.update({
      where: { id: paid.id },
      data: { status: 'finished' },
    });
    await prisma.delivery.update({
      where: { reservationId: paid.id },
      data: { status: 'delivered', deliveredAt: TODAY, returnedAt: TODAY },
    });

    // …y repetir el seed la deja otra vez pagada y con la entrega pendiente.
    await upsertDemoReservations(prisma, userIds, TODAY);

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: paid.id },
      include: { delivery: true },
    });
    expect(again.status).toBe('paid');
    expect(again.delivery).toMatchObject({
      status: 'pending',
      deliveredAt: null,
      returnedAt: null,
      codeAttempts: 0,
    });
  });

  it('las tres pagadas del seguimiento tienen confirmadas las fotos de la entrega y la tabla de paddle no (US-09.02)', async () => {
    const userIds = await seedWithReservations();
    const photosOf = async (title: string) => {
      const reservation = await prisma.reservation.findFirstOrThrow({
        where: { status: 'paid', item: { title } },
        include: { statePhotos: true },
      });
      return { id: reservation.id, photos: reservation.statePhotos };
    };

    for (const title of [
      'Bicicleta de montaña talla M',
      'Cortacésped eléctrico',
      'Hidrolimpiadora Kärcher',
    ]) {
      const { photos } = await photosOf(title);
      expect(photos.length, title).toBeGreaterThan(0);
      for (const photo of photos) {
        expect(photo.phase).toBe('delivery');
        expect(photo.confirmedAt).not.toBeNull();
      }
    }
    const paddle = await photosOf('Tabla de paddle surf hinchable');
    expect(paddle.photos).toEqual([]);

    // Marta sube una foto a la tabla de paddle al probar la demo…
    await prisma.statePhoto.create({
      data: {
        reservationId: paddle.id,
        uploadedById: userIds[2]!,
        phase: 'delivery',
        key: `reservas/${paddle.id}/entrega/probando.jpg`,
        order: 1,
      },
    });
    // …y repetir el seed la quita y deja igual las demás.
    await upsertDemoReservations(prisma, userIds, TODAY);
    expect((await photosOf('Tabla de paddle surf hinchable')).photos).toEqual(
      [],
    );
    expect(
      (await photosOf('Cortacésped eléctrico')).photos.length,
    ).toBeGreaterThan(0);
  });

  // Bug #878: la clave de foto_estado es única en toda la tabla y el seed usa las fotos del objeto;
  // si otra reserva ya tiene esa clave, el seed caía con «Unique constraint» en preproducción.
  // Generado con asistencia de IA – revisado por Alex, 15/12/2026
  describe('fotos del estado con fotos del objeto (bug #878)', () => {
    const NEVERA = 'Nevera portátil de 24 litros';

    // Como en preproducción: el script de fotos de la demo le ha subido dos fotos a la nevera.
    async function giveNeveraPhotos() {
      const item = await prisma.item.findFirstOrThrow({
        where: { title: NEVERA },
      });
      const keys = [`objetos/${item.id}/1.jpg`, `objetos/${item.id}/2.jpg`];
      await prisma.itemPhoto.createMany({
        data: keys.map((key, index) => ({
          itemId: item.id,
          key,
          order: index + 1,
        })),
      });
      return { item, keys };
    }

    it('no falla si otra reserva del objeto ya usa la clave de su foto, y se puede repetir', async () => {
      const userIds = await seedDemo();
      const { item, keys } = await giveNeveraPhotos();
      // Otra reserva de la nevera (p. ej. creada al probar) con una foto del estado que tiene la
      // clave de la primera foto del objeto.
      const other = await prisma.reservation.create({
        data: {
          itemId: item.id,
          renterId: userIds[2]!,
          startDate: new Date('2026-10-01T00:00:00.000Z'),
          endDate: new Date('2026-10-02T00:00:00.000Z'),
          totalPrice: 10,
          deliveryMode: 'pickup_point',
          status: 'finished',
        },
      });
      await prisma.statePhoto.create({
        data: {
          reservationId: other.id,
          uploadedById: userIds[0]!,
          phase: 'delivery',
          key: keys[0]!,
          order: 1,
        },
      });

      await upsertDemoReservations(prisma, userIds, TODAY);
      await upsertDemoReservations(prisma, userIds, TODAY);

      const rental = await prisma.reservation.findFirstOrThrow({
        where: { itemId: item.id, renterId: userIds[1] },
        include: { statePhotos: { orderBy: { order: 'asc' } } },
      });
      // Usa la foto del objeto que nadie tiene y deja la de la otra reserva como estaba.
      expect(rental.statePhotos.map(({ key }) => key)).toEqual([keys[1]]);
      expect(
        await prisma.statePhoto.findUniqueOrThrow({ where: { key: keys[0]! } }),
      ).toMatchObject({ reservationId: other.id });
    });

    it('dos reservas con fotos del mismo objeto no comparten clave, con y sin devolución, y se puede repetir', async () => {
      const userIds = await seedDemo();
      const { item, keys } = await giveNeveraPhotos();
      const nevera = DEMO_RESERVATIONS.find(
        ({ item }) => item.title === NEVERA,
      )!;
      // La de jordi (como en el catálogo), una de marta y otra de marta con fotos de la devolución.
      const reservations = [
        nevera,
        { ...nevera, renter: 2 },
        { ...nevera, renter: 2, returnPhotos: true as const },
      ];

      for (let run = 0; run < 2; run += 1) {
        await upsertDemoReservations(prisma, userIds, TODAY, reservations);
      }

      const photos = await prisma.statePhoto.findMany({
        where: { reservation: { itemId: item.id } },
      });
      expect(photos.length).toBeGreaterThan(0);
      const photoKeys = photos.map(({ key }) => key);
      expect(new Set(photoKeys).size).toBe(photoKeys.length);
      // La primera se queda las fotos del objeto; la otra, la clave de ejemplo.
      expect(photoKeys).toEqual(expect.arrayContaining(keys));
      expect(
        photoKeys.filter((key) => key.endsWith('/entrega/demo.jpg')),
      ).toHaveLength(1);
      expect(
        photoKeys.filter((key) => key.endsWith('/devolucion/demo.jpg')),
      ).toHaveLength(1);
    });

    it('sin fotos del objeto, repetir el seed deja las claves de ejemplo', async () => {
      const userIds = await seedWithReservations();
      await upsertDemoReservations(prisma, userIds, TODAY);

      const rental = await prisma.reservation.findFirstOrThrow({
        where: { item: { title: NEVERA } },
        include: { statePhotos: true },
      });
      expect(rental.statePhotos.map(({ key }) => key)).toEqual([
        `reservas/${rental.id}/entrega/demo.jpg`,
      ]);
    });
  });

  it('la finalizada de ana tiene las fotos de la entrega y de la devolución, y repetir el seed no las duplica (US-09.03)', async () => {
    const userIds = await seedWithReservations();
    await upsertDemoReservations(prisma, userIds, TODAY);

    const finished = await prisma.reservation.findFirstOrThrow({
      where: { status: 'finished', renterId: userIds[0] },
      include: { delivery: true, statePhotos: { orderBy: { phase: 'asc' } } },
    });

    expect(finished.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: new Date(TODAY.getTime() - 24 * 60 * 60 * 1000),
    });
    expect(
      finished.statePhotos.map(({ phase, confirmedAt }) => [
        phase,
        confirmedAt !== null,
      ]),
    ).toEqual([
      ['delivery', true],
      ['return', true],
    ]);
  });

  it('hay una incidencia abierta con la fianza cobrada, y repetir el seed la vuelve a abrir (US-11.04)', async () => {
    const userIds = await seedWithReservations();
    const incident = await prisma.incident.findFirstOrThrow();
    // Un admin la resuelve al probar la demo…
    await prisma.incident.update({
      where: { id: incident.id },
      data: {
        status: 'resolved',
        decision: 'pay_owner',
        resolutionComment: 'Se ve el daño.',
        resolvedById: userIds[0],
        resolvedAt: TODAY,
      },
    });

    // …y repetir el seed la deja otra vez abierta.
    await upsertDemoReservations(prisma, userIds, TODAY);

    const incidents = await prisma.incident.findMany({
      include: {
        reservation: { include: { payment: true, delivery: true, item: true } },
      },
    });
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({
      status: 'open',
      openedById: userIds[1],
      reservation: {
        status: 'finished',
        item: { title: 'Máquina de palomitas' },
        payment: { status: 'paid', depositStatus: 'collected' },
        delivery: { status: 'delivered' },
      },
    });
    expect(
      incidents[0]!.reservation.delivery!.returnedAt!.getTime(),
    ).toBeLessThan(incidents[0]!.createdAt.getTime());
  });

  it('las entregas con rider tienen su código de 6 cifras', async () => {
    await seedWithReservations();

    const riderDeliveries = await prisma.delivery.findMany({
      where: { reservation: { deliveryMode: 'rider' } },
    });

    expect(riderDeliveries.length).toBeGreaterThan(0);
    for (const delivery of riderDeliveries) {
      expect(delivery.deliveryCode).toMatch(/^[0-9]{6}$/);
    }
  });

  it('asigna el rider aceptado a la reserva pagada con rider, también al repetir el seed', async () => {
    const userIds = await seedWithReservations();
    // Las solicitudes resueltas las revisa el admin del seed (US-11.03).
    await createTestAdmin({ email: DEV_ADMIN_EMAIL });
    await upsertDemoRiders(prisma, DEMO_PASSWORD, 4);

    expect(
      await assignDemoRider(prisma, userIds, 'dani@rentit.test', TODAY),
    ).toBe(1);
    const assigned = await prisma.delivery.findFirstOrThrow({
      where: { riderId: { not: null } },
      include: { rider: true, reservation: { include: { item: true } } },
    });
    expect(assigned.reservation.item.title).toBe('Hidrolimpiadora Kärcher');
    expect(assigned.rider?.username).toBe('dani');
    expect(assigned).toMatchObject({ status: 'assigned', assignedAt: TODAY });

    // Repetir el seed reinicia la entrega y la vuelve a asignar: sigue habiendo una sola.
    await upsertDemoReservations(prisma, userIds, TODAY);
    await assignDemoRider(prisma, userIds, 'dani@rentit.test', TODAY);
    expect(
      await prisma.delivery.count({ where: { riderId: { not: null } } }),
    ).toBe(1);
  });

  // Tarea #770 (US-05.10, #733). Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('deja la raclette de ana en curso, con la ida que dani entregó ayer y sin pedir rider de vuelta', async () => {
    const userIds = await seedWithReservations();
    await createTestAdmin({ email: DEV_ADMIN_EMAIL });
    await upsertDemoRiders(prisma, DEMO_PASSWORD, 4);

    expect(
      await deliverDemoRiderRentals(prisma, userIds, 'dani@rentit.test', TODAY),
    ).toBe(1);

    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: RACLETTE } },
      include: {
        item: true,
        delivery: { include: { rider: true } },
        statePhotos: true,
        payment: true,
        riderReturn: true,
      },
    });
    expect(rental.item.ownerId).toBe(userIds[0]);
    expect(rental.renterId).toBe(userIds[1]);
    expect(rental.status).toBe('in_progress');
    expect(rental.deliveryMode).toBe('rider');
    // Empezó ayer y dani la entregó a las 10:00 UTC, como las entregas hechas de US-10.02.
    const yesterday = new Date('2026-11-02T00:00:00.000Z');
    expect(rental.startDate).toEqual(yesterday);
    expect(rental.delivery).toMatchObject({
      status: 'delivered',
      returnedAt: null,
      deliveryNeighborhood: 'Poblenou',
      rider: { username: 'dani' },
      deliveredAt: new Date('2026-11-02T10:00:00.000Z'),
    });
    // La tarifa de la vuelta será la de la ida: 5 € de Gràcia a Poblenou.
    expect(rental.delivery?.fee?.toFixed(2)).toBe('5.00');
    expect(rental.delivery?.assignedAt).not.toBeNull();
    expect(rental.delivery?.pickedUpAt).not.toBeNull();
    expect(rental.delivery?.onTheWayAt).not.toBeNull();
    expect(
      rental.statePhotos.filter(({ phase }) => phase === 'delivery'),
    ).not.toHaveLength(0);
    expect(rental.payment?.status).toBe('paid');
    // Sin vuelta pendiente: saldría en «Disponibles» de todos los riders.
    expect(rental.riderReturn).toBeNull();
  });

  it('repetir el seed borra el rider de vuelta pedido al probar y deja la raclette otra vez en curso', async () => {
    const userIds = await seedWithReservations();
    await createTestAdmin({ email: DEV_ADMIN_EMAIL });
    await upsertDemoRiders(prisma, DEMO_PASSWORD, 4);
    await deliverDemoRiderRentals(prisma, userIds, 'dani@rentit.test', TODAY);
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { item: { title: RACLETTE } },
    });
    const oscar = await prisma.user.findUniqueOrThrow({
      where: { email: 'oscar@rentit.test' },
    });
    await prisma.riderReturn.create({
      data: {
        reservationId: rental.id,
        pickupAddress: 'Carrer de Pallars, 120, 3º 1ª',
        pickupNeighborhood: 'Poblenou',
        fee: '5.00',
        code: '123456',
        status: 'assigned',
        riderId: oscar.id,
        assignedAt: TODAY,
      },
    });
    await prisma.reservation.update({
      where: { id: rental.id },
      data: { status: 'finished' },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);
    await deliverDemoRiderRentals(prisma, userIds, 'dani@rentit.test', TODAY);

    expect(await prisma.riderReturn.count()).toBe(0);
    expect(
      await prisma.reservation.findUniqueOrThrow({ where: { id: rental.id } }),
    ).toMatchObject({ status: 'in_progress' });
    // dani solo es el rider de la hidrolimpiadora si se asigna (assignDemoRider) y de la raclette.
    expect(
      await prisma.delivery.count({ where: { riderId: { not: null } } }),
    ).toBe(1);
  });

  it('falla con un mensaje claro si el rider de la ida de la raclette no existe', async () => {
    const userIds = await seedWithReservations();

    await expect(
      deliverDemoRiderRentals(prisma, userIds, 'nadie@rentit.test', TODAY),
    ).rejects.toThrow('crea antes los riders');
  });

  it('falla con un mensaje claro si el rider de la demo no existe', async () => {
    const userIds = await seedWithReservations();

    await expect(
      assignDemoRider(prisma, userIds, 'nadie@rentit.test', TODAY),
    ).rejects.toThrow('crea antes los riders');
  });

  it('falla con un mensaje claro si no se han creado antes los objetos', async () => {
    const userIds = await upsertUsers(prisma, DEMO_USERS, DEMO_PASSWORD, 4);

    await expect(
      upsertDemoReservations(prisma, userIds, TODAY),
    ).rejects.toThrow('crea antes los objetos');
  });

  // Pagos (US-07.01, #284) – revisado por Francesc Curto, 11/11/2026
  it('las pendientes tienen el importe bloqueado y 48 h para responder, la pagada, la que está en curso y la cancelada su pago y las demás ninguno', async () => {
    await seedWithReservations();

    const reservations = await prisma.reservation.findMany({
      include: { payment: true, item: true, incident: true },
    });
    const twoDays = 48 * 60 * 60 * 1000;
    // Las finalizadas que se acaban de devolver (US-09.05) también tienen pago.
    // Y la devuelta en el armario (US-05.09, tarea #679): dejarla la finalizó (bug #738).
    const returnedTitles = new Set(
      DEMO_RESERVATIONS.filter(
        ({ returned, status, lockerDeposited }) =>
          returned || (status === 'finished' && lockerDeposited),
      ).map(({ item }) => item.title),
    );

    for (const reservation of reservations) {
      const { payment, item } = reservation;
      const returned =
        reservation.status === 'finished' && returnedTitles.has(item.title);

      if (
        reservation.status === 'pending' ||
        reservation.status === 'paid' ||
        reservation.status === 'in_progress' ||
        returned ||
        reservation.status === 'cancelled'
      ) {
        expect(payment?.status).toBe(
          (
            {
              pending: 'authorized',
              paid: 'paid',
              in_progress: 'paid',
              finished: 'paid',
              cancelled: 'refunded',
            } as Record<string, string>
          )[reservation.status],
        );
        expect(payment?.rentalAmount.toFixed(2)).toBe(
          reservation.totalPrice.toFixed(2),
        );
        expect(payment?.depositAmount.toFixed(2)).toBe(item.deposit.toFixed(2));
        // Sin fianza (el carro, 0 €) no hay estado de fianza. La del alquiler en curso y la del
        // devuelto ayer ya se cobraron.
        expect(payment?.depositStatus).toBe(
          item.deposit.gte(0.5)
            ? reservation.status === 'cancelled'
              ? 'released'
              : reservation.status === 'in_progress' || returned
                ? 'collected'
                : 'pending'
            : null,
        );
        // Pagos sin pasarela: la T10 no debe llamar a Stripe con ellos.
        expect(payment?.rentalReference).toBeNull();
      } else if (reservation.incident) {
        // La de la incidencia (US-11.04): pagada y con la fianza cobrada, sin pasarela.
        expect(payment).toMatchObject({
          status: 'paid',
          depositStatus: 'collected',
          rentalReference: null,
          depositReference: null,
        });
      } else {
        expect(payment).toBeNull();
      }

      expect(reservation.expiresAt?.getTime() ?? null).toBe(
        reservation.status === 'pending' ? TODAY.getTime() + twoDays : null,
      );
    }
  });

  it('repetir el seed deja otra vez sin pagar la solicitud aceptada que se pagó al probar', async () => {
    const userIds = await seedWithReservations();
    const accepted = await prisma.reservation.findFirstOrThrow({
      where: { status: 'accepted' },
      include: { item: true },
    });
    await prisma.reservation.update({
      where: { id: accepted.id },
      data: { status: 'paid' },
    });
    await prisma.payment.create({
      data: {
        reservationId: accepted.id,
        rentalAmount: accepted.totalPrice,
        depositAmount: accepted.item.deposit,
        depositStatus: 'pending',
      },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(
      (
        await prisma.reservation.findUniqueOrThrow({
          where: { id: accepted.id },
        })
      ).status,
    ).toBe('accepted');
    expect(
      await prisma.payment.count({ where: { reservationId: accepted.id } }),
    ).toBe(0);
  });

  // Entrega de las solicitudes (US-05.01, #281) – revisado por Alex Matos, 11/11/2026
  it('cada solicitud tiene su entrega, con un modo que el objeto ofrece, y hay uno de cada', async () => {
    await seedWithReservations();

    const reservations = await prisma.reservation.findMany({
      include: { item: true, delivery: { include: { pickupPoint: true } } },
    });
    expect(await prisma.delivery.count()).toBe(DEMO_RESERVATIONS.length);

    for (const reservation of reservations) {
      const offers = {
        home: reservation.item.homeDelivery,
        rider: reservation.item.riderDelivery,
        pickup_point: reservation.item.pickupPointDelivery,
      };
      expect(reservation.deliveryMode, reservation.item.title).not.toBeNull();
      expect(offers[reservation.deliveryMode!], reservation.item.title).toBe(
        true,
      );
      expect(reservation.delivery, reservation.item.title).not.toBeNull();
    }
    expect(
      new Set(reservations.map(({ deliveryMode }) => deliveryMode)),
    ).toEqual(new Set(['home', 'rider', 'pickup_point']));
  });

  it('las entregas por rider llevan la tarifa calculada y las de punto, el punto', async () => {
    await seedWithReservations();

    const deliveries = await prisma.delivery.findMany({
      include: { pickupPoint: true, reservation: { include: { item: true } } },
    });
    for (const delivery of deliveries) {
      const { deliveryMode, item } = delivery.reservation;
      if (deliveryMode === 'rider') {
        expect(delivery.fee?.toFixed(2)).toBe(
          quoteRiderFee(item.neighborhood, delivery.deliveryNeighborhood!).fee,
        );
        expect(delivery.deliveryAddress).toBeTruthy();
        expect(delivery.pickupPoint).toBeNull();
      } else if (deliveryMode === 'pickup_point') {
        expect(delivery.pickupPoint).not.toBeNull();
        expect(delivery.fee).toBeNull();
      } else {
        expect(delivery.pickupPointId).toBeNull();
        expect(delivery.fee).toBeNull();
      }
    }
  });

  it('repetir el seed no duplica las entregas y las deja como en el catálogo', async () => {
    const userIds = await seedWithReservations();
    await prisma.delivery.updateMany({ data: { slot: '19:00-21:00' } });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(await prisma.delivery.count()).toBe(DEMO_RESERVATIONS.length);
    expect(
      await prisma.delivery.count({ where: { slot: '19:00-21:00' } }),
    ).toBe(0);
  });

  // Cancelaciones (US-04.05, #308) – revisado por Alex Matos, 17/11/2026
  it('hay una reserva ya cancelada con su cancelación, y las pagadas para cancelar con y sin penalización', async () => {
    const userIds = await seedWithReservations();

    const cancelled = await prisma.reservation.findMany({
      where: { status: 'cancelled' },
      include: { cancellation: true, item: true },
    });
    expect(cancelled).toHaveLength(1);
    const [reservation] = cancelled;
    expect(reservation?.cancellation?.cancelledById).toBe(userIds[1]);
    expect(reservation?.cancellation?.penaltyPercent).toBe(35);
    // 2 días de la tienda (8 €/día): 16 €, el 35 % son 5,60 € y se devuelven 10,40 €.
    expect(reservation?.cancellation?.penaltyAmount.toFixed(2)).toBe('5.60');
    expect(reservation?.cancellation?.refundAmount.toFixed(2)).toBe('10.40');

    // Las no canceladas no llevan cancelación.
    expect(await prisma.cancellation.count()).toBe(1);

    // Una pagada a 8 días o más (sin penalización) y otra a 3–7 días (35 %), contando desde hoy.
    const paid = await prisma.reservation.findMany({
      where: { status: 'paid' },
    });
    const daysLeft = paid.map(({ startDate }) =>
      Math.round((startDate.getTime() - Date.UTC(2026, 10, 3)) / 86_400_000),
    );
    expect(daysLeft.some((days) => days >= 8)).toBe(true);
    expect(daysLeft.some((days) => days >= 3 && days <= 7)).toBe(true);
  });

  it('una reserva cancelada no ocupa las fechas del objeto', async () => {
    await seedWithReservations();

    const { item, startDate } = await prisma.reservation.findFirstOrThrow({
      where: { status: 'cancelled' },
      include: { item: true },
    });

    expect(item.title).toBe('Tienda de campaña para 4 personas');
    expect(
      await prisma.reservation.count({
        where: {
          itemId: item.id,
          startDate,
          status: { in: ['accepted', 'paid', 'in_progress'] },
        },
      }),
    ).toBe(0);
  });

  it('repetir el seed deja otra vez cancelada y pagada lo que se haya cambiado al probar', async () => {
    const userIds = await seedWithReservations();
    const cancelled = await prisma.reservation.findFirstOrThrow({
      where: { status: 'cancelled' },
    });
    const paid = await prisma.reservation.findFirstOrThrow({
      where: { status: 'paid' },
    });
    // Como si se hubiera cancelado la pagada y «descancelado» la cancelada.
    await prisma.reservation.update({
      where: { id: cancelled.id },
      data: { status: 'accepted' },
    });
    await prisma.cancellation.deleteMany({
      where: { reservationId: cancelled.id },
    });
    await prisma.reservation.update({
      where: { id: paid.id },
      data: { status: 'cancelled' },
    });
    await prisma.cancellation.create({
      data: {
        reservationId: paid.id,
        cancelledById: userIds[0] as string,
        penaltyPercent: 0,
        penaltyAmount: 0,
        refundAmount: 10,
      },
    });

    await upsertDemoReservations(prisma, userIds, TODAY);

    expect(
      (
        await prisma.reservation.findUniqueOrThrow({
          where: { id: cancelled.id },
        })
      ).status,
    ).toBe('cancelled');
    expect(
      (await prisma.reservation.findUniqueOrThrow({ where: { id: paid.id } }))
        .status,
    ).toBe('paid');
    expect(await prisma.cancellation.count()).toBe(1);
    expect(
      await prisma.cancellation.count({
        where: { reservationId: cancelled.id },
      }),
    ).toBe(1);
  });
});

// Tarea #778: seed de pedir más días. Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('pedir más días en la demo (US-04.06, #65)', () => {
  const TODAY = new Date('2026-12-13T10:00:00.000Z');
  const day = (offset: number) =>
    new Date(Date.UTC(2026, 11, 13 + offset)).getTime();

  async function seedExtension() {
    const ownerIds = await seedDemo();
    await upsertDemoReservations(prisma, ownerIds, TODAY);
    const neighbourIds = await upsertUsers(
      prisma,
      demandNeighbours('demo.rentit.test'),
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoNeighbourReservations(
      prisma,
      ownerIds,
      neighbourIds,
      TODAY,
    );
    const rental = await prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title: PATINETE } },
      include: { item: true, delivery: true, payment: true, extensions: true },
    });
    return { ownerIds, neighbourIds, rental };
  }

  it('deja el patinete en curso, de ayer a mañana, en el que el arrendatario puede pedir más días', async () => {
    const { ownerIds, rental } = await seedExtension();

    expect(rental.item.ownerId).toBe(ownerIds[2]);
    expect(rental.renterId).toBe(ownerIds[1]);
    expect(rental.item.dailyPrice.toFixed(2)).toBe('10.00');
    expect(rental.startDate.getTime()).toBe(day(-1));
    expect(rental.endDate.getTime()).toBe(day(1));
    expect(rental.delivery?.status).toBe('delivered');
    // Sin pasarela: la ampliación se guarda sin bloqueo.
    expect(rental.payment?.rentalReference).toBeNull();
    expect(
      canRequestExtension(
        rental.renterId,
        { ...rental, extensions: [] },
        TODAY,
      ),
    ).toBe(true);
  });

  it('vecino3 tiene pagado el patinete los días +4 y +5: el +2 y el +3 quedan libres', async () => {
    const { neighbourIds, rental } = await seedExtension();

    const others = await prisma.reservation.findMany({
      where: { itemId: rental.itemId, id: { not: rental.id } },
    });
    expect(others).toHaveLength(1);
    expect(others[0]).toMatchObject({
      renterId: neighbourIds[2],
      status: 'paid',
    });
    expect(others[0]!.startDate.getTime()).toBe(day(4));
    expect(others[0]!.endDate.getTime()).toBe(day(5));
  });

  it('repetir el seed borra las ampliaciones y sus avisos y lo deja otra vez en curso', async () => {
    const { ownerIds, neighbourIds, rental } = await seedExtension();
    await prisma.rentalExtension.create({
      data: {
        reservationId: rental.id,
        previousEndDate: rental.endDate,
        newEndDate: new Date(day(3)),
        amount: 20,
        expiresAt: new Date(TODAY.getTime() + 48 * 60 * 60 * 1000),
      },
    });
    await prisma.notification.create({
      data: {
        userId: ownerIds[2]!,
        type: 'extension_requested',
        message: 'bruno quiere quedarse Patinete eléctrico plegable hasta el …',
        reservationId: rental.id,
      },
    });

    await upsertDemoReservations(prisma, ownerIds, TODAY);
    await upsertDemoNeighbourReservations(
      prisma,
      ownerIds,
      neighbourIds,
      TODAY,
    );

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: rental.id },
      include: { extensions: true },
    });
    expect(again.status).toBe('in_progress');
    expect(again.extensions).toEqual([]);
    expect(
      await prisma.notification.count({
        where: { reservationId: rental.id, type: 'extension_requested' },
      }),
    ).toBe(0);
    expect(
      await prisma.reservation.count({ where: { itemId: rental.itemId } }),
    ).toBe(2);
  });
});

describe('demanda de fechas de la demo (US-04.07, #311)', () => {
  it('deja 6 solicitudes pendientes de vecinos distintos que coinciden el día 10', async () => {
    const ownerIds = await seedDemo();
    const neighbourIds = await upsertUsers(
      prisma,
      demandNeighbours('demo.rentit.test'),
      DEMO_PASSWORD,
      4,
    );
    const today = new Date('2026-12-01T10:00:00.000Z');

    // Dos veces: repetir el seed no duplica nada.
    await upsertDemoDemand(prisma, ownerIds, neighbourIds, today);
    await upsertDemoDemand(prisma, ownerIds, neighbourIds, today);

    const requests = await prisma.reservation.findMany({
      where: { renterId: { in: neighbourIds } },
    });
    const day10 = new Date('2026-12-11T00:00:00.000Z').getTime();

    // Todas sobre la bici de bruno o jordi: ningún e2e la retira ni la solicita (las pendientes
    // impedirían retirarla, #110).
    const item = await prisma.item.findFirstOrThrow({
      where: {
        ownerId: ownerIds[DEMO_DEMAND_ITEM.owner],
        title: 'Bicicleta de montaña talla M',
      },
    });

    expect(requests).toHaveLength(6);
    expect(requests.every(({ itemId }) => itemId === item.id)).toBe(true);
    expect(new Set(requests.map(({ renterId }) => renterId)).size).toBe(6);
    expect(requests.every(({ status }) => status === 'pending')).toBe(true);
    expect(
      requests.filter(
        ({ startDate, endDate }) =>
          startDate.getTime() <= day10 && endDate.getTime() >= day10,
      ),
    ).toHaveLength(6);
  });

  it('falla con un mensaje claro si faltan los vecinos', async () => {
    const ownerIds = await seedDemo();

    await expect(upsertDemoDemand(prisma, ownerIds, [])).rejects.toThrow(
      'Falta el vecino 1',
    );
  });
});

// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026
describe('riders de la demo (US-10.03)', () => {
  async function seedRiders() {
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    return upsertDemoRiders(
      prisma,
      DEMO_PASSWORD,
      4,
      PRODUCTION_DEMO_RIDERS,
      DEMO_ADMIN.email,
    );
  }

  it('crea un rider pendiente, dos aceptados y uno rechazado con la contraseña de la demo', async () => {
    expect(await seedRiders()).toBe(4);

    const riders = await prisma.user.findMany({
      where: { isRider: true },
      include: { riderApplication: true },
      orderBy: { username: 'asc' },
    });
    expect(
      riders.map(({ email, riderApplication }) => [
        email,
        riderApplication?.status,
      ]),
    ).toEqual([
      ['bruna@demo.rentit.test', 'rejected'],
      ['nuria@demo.rentit.test', 'pending'],
      ['ona@demo.rentit.test', 'approved'],
      ['pau@demo.rentit.test', 'approved'],
    ]);
    for (const rider of riders) {
      expect(await bcrypt.compare(DEMO_PASSWORD, rider.passwordHash)).toBe(
        true,
      );
    }
  });

  it('repetir el seed no duplica las cuentas ni las solicitudes', async () => {
    await seedRiders();
    await seedRiders();

    expect(await prisma.user.count({ where: { isRider: true } })).toBe(4);
    expect(await prisma.riderApplication.count()).toBe(4);
    expect(await prisma.user.count({ where: { role: 'admin' } })).toBe(1);
  });
});

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
describe('admin de la demo (US-11.03)', () => {
  async function seedAdminAndRiders() {
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    await upsertDemoRiders(
      prisma,
      DEMO_PASSWORD,
      4,
      PRODUCTION_DEMO_RIDERS,
      DEMO_ADMIN.email,
    );
  }

  it('existe con rol admin y la contraseña de la demo, y no es dueño de la demo de objetos', async () => {
    await seedAdminAndRiders();

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@demo.rentit.test' },
    });
    expect(admin).toMatchObject({ username: 'admin', role: 'admin' });
    expect(await bcrypt.compare(DEMO_PASSWORD, admin.passwordHash)).toBe(true);
    expect(DEMO_USERS.map(({ email }) => email)).not.toContain(admin.email);
  });

  it('las solicitudes resueltas las revisó el admin; la pendiente, nadie', async () => {
    await seedAdminAndRiders();

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_ADMIN.email },
    });
    const applications = await prisma.riderApplication.findMany();

    for (const application of applications) {
      if (application.status === 'pending') {
        expect(application.reviewedById).toBeNull();
        expect(application.reviewedAt).toBeNull();
      } else {
        expect(application.reviewedById).toBe(admin.id);
        expect(application.reviewedAt).toBeInstanceOf(Date);
      }
    }
    expect(
      applications.find(({ status }) => status === 'rejected')?.rejectionReason,
    ).toBeTruthy();
  });
});

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/11/2026
describe('objeto retirado por el admin en la demo (US-11.03)', () => {
  async function seedWithModeration() {
    const ownerIds = await seedDemo();
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    await upsertDemoModerations(prisma, ownerIds, DEMO_ADMIN.email);
    return ownerIds;
  }

  it('el objeto queda retirado, con su motivo y el admin de la demo', async () => {
    const ownerIds = await seedWithModeration();

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_ADMIN.email },
    });
    const moderations = await prisma.itemModeration.findMany({
      include: { item: true },
    });
    expect(moderations).toHaveLength(DEMO_MODERATIONS.length);

    for (const demo of DEMO_MODERATIONS) {
      const moderation = moderations.find(
        ({ item }) => item.title === demo.item.title,
      );
      expect(moderation?.item.ownerId).toBe(ownerIds[demo.item.owner]);
      expect(moderation?.item.status).toBe('withdrawn');
      expect(moderation?.adminId).toBe(admin.id);
      expect(moderation?.reason).toBe(demo.reason);
      expect(moderation?.details).toBe(demo.details);
    }
  });

  it('no tiene reservas activas y se puede repetir sin duplicar', async () => {
    const ownerIds = await seedWithModeration();
    await prisma.itemModeration.updateMany({ data: { reason: 'other' } });

    await upsertDemoModerations(prisma, ownerIds, DEMO_ADMIN.email);

    expect(await prisma.itemModeration.count()).toBe(DEMO_MODERATIONS.length);
    expect((await prisma.itemModeration.findFirstOrThrow()).reason).toBe(
      DEMO_MODERATIONS[0]?.reason,
    );
    expect(
      await prisma.reservation.count({
        where: { item: { moderation: { isNot: null } } },
      }),
    ).toBe(0);
  });

  it('falla con un mensaje claro si falta el admin o el objeto', async () => {
    const ownerIds = await seedDemo();
    await expect(
      upsertDemoModerations(prisma, ownerIds, DEMO_ADMIN.email),
    ).rejects.toThrow('No existe el admin');

    await resetDb();
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    await expect(
      upsertDemoModerations(prisma, [], DEMO_ADMIN.email),
    ).rejects.toThrow('crea antes los objetos');
  });
});

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
describe('trabajos de rider de la demo (US-10.01, #292)', () => {
  const TODAY = new Date('2026-11-21T10:00:00.000Z');

  async function seedJobs() {
    const ownerIds = await seedDemo();
    await upsertDemoReservations(prisma, ownerIds, TODAY);
    const neighbourIds = await upsertUsers(
      prisma,
      demandNeighbours('demo.rentit.test'),
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoDemand(prisma, ownerIds, neighbourIds, TODAY);
    await upsertDemoRiderJobs(prisma, ownerIds, neighbourIds, TODAY);
    return { ownerIds, neighbourIds };
  }

  // Los de DEMO_RIDER_JOBS (la hidrolimpiadora también va con rider, pero el seed le asigna dani).
  function availableJobs() {
    return prisma.reservation.findMany({
      where: {
        item: { title: { in: DEMO_RIDER_JOBS.map(({ item }) => item.title) } },
        status: 'paid',
        deliveryMode: 'rider',
        delivery: { riderId: null, status: 'pending' },
      },
      include: { item: true, delivery: true, payment: true },
    });
  }

  it('deja dos trabajos disponibles: pagados, con rider, sin rider y desde mañana', async () => {
    const { ownerIds, neighbourIds } = await seedJobs();

    const jobs = await availableJobs();

    expect(jobs.map(({ item }) => item.title).sort()).toEqual(
      DEMO_RIDER_JOBS.map(({ item }) => item.title).sort(),
    );
    for (const job of jobs) {
      const demo = DEMO_RIDER_JOBS.find(
        ({ item }) => item.title === job.item.title,
      )!;
      expect(job.item.ownerId).toBe(ownerIds[demo.item.owner]);
      expect(job.renterId).toBe(neighbourIds[demo.neighbour]);
      expect(job.item.riderDelivery).toBe(true);
      expect(job.startDate).toEqual(
        new Date(Date.UTC(2026, 10, 21 + demo.startInDays)),
      );
      expect(job.delivery).toMatchObject({
        slot: demo.delivery.slot,
        deliveryAddress: demo.delivery.address,
        deliveryNeighborhood: demo.delivery.neighborhood,
        assignedAt: null,
      });
      expect(job.delivery?.fee?.toFixed(2)).toBe(
        quoteRiderFee(job.item.neighborhood, demo.delivery.neighborhood).fee,
      );
      expect(job.delivery?.deliveryCode).toMatch(/^[0-9]{6}$/);
      expect(job.payment?.status).toBe('paid');
    }
  });

  it('usa objetos que no tiene ninguna otra reserva de la demo', async () => {
    await seedJobs();

    for (const { item } of DEMO_RIDER_JOBS) {
      expect(
        await prisma.reservation.count({
          where: { item: { title: item.title } },
        }),
        item.title,
      ).toBe(1);
    }
  });

  it('repetir el seed vuelve a dejarlos disponibles y no duplica nada', async () => {
    const { ownerIds, neighbourIds } = await seedJobs();
    // Los riders resueltos los revisa el admin de la demo (US-11.03).
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    await upsertDemoRiders(
      prisma,
      DEMO_PASSWORD,
      4,
      PRODUCTION_DEMO_RIDERS,
      DEMO_ADMIN.email,
    );
    const pau = await prisma.user.findUniqueOrThrow({
      where: { email: 'pau@demo.rentit.test' },
    });
    const reservationCount = await prisma.reservation.count();
    // pau acepta los dos trabajos al probar la demo…
    await prisma.delivery.updateMany({
      where: {
        reservation: { renterId: { in: neighbourIds }, status: 'paid' },
      },
      data: { riderId: pau.id, status: 'assigned', assignedAt: TODAY },
    });
    expect(await availableJobs()).toHaveLength(0);

    // …y repetir el seed los deja otra vez sin rider.
    await upsertDemoRiderJobs(prisma, ownerIds, neighbourIds, TODAY);

    expect(await availableJobs()).toHaveLength(DEMO_RIDER_JOBS.length);
    expect(await prisma.reservation.count()).toBe(reservationCount);
  });

  // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
  // Solo el aviso de la máquina de coser. La hidrolimpiadora empieza hoy (bug #737) y aquí no lleva
  // a dani, que solo lo asigna el seed completo (assignDemoRider): también saldría su aviso.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  function coserNotice(title: string) {
    return {
      type: 'delivery_no_rider' as const,
      message: { contains: title },
    };
  }

  it('empiezan mañana sin rider: el propietario recibe el aviso de «sin rider» (US-05.04, #479)', async () => {
    const { ownerIds } = await seedJobs();
    const coser = DEMO_RIDER_JOBS[0]!;
    const owner = ownerIds[coser.item.owner]!;

    expect(coser.startInDays).toBe(1);
    await notifyOwnersWithoutRider(owner, TODAY);
    await notifyOwnersWithoutRider(owner, TODAY);

    const notices = await prisma.notification.findMany({
      where: { userId: owner, ...coserNotice(coser.item.title) },
    });
    expect(notices.map(({ message }) => message)).toEqual([
      `Ningún rider ha aceptado la entrega de ${coser.item.title}`,
    ]);
  });

  it('repetir el seed borra la oferta y el aviso, y vuelve a salir (US-05.04, #479)', async () => {
    const { ownerIds, neighbourIds } = await seedJobs();
    const coser = DEMO_RIDER_JOBS[0]!;
    const owner = ownerIds[coser.item.owner]!;
    await notifyOwnersWithoutRider(owner, TODAY);
    await prisma.delivery.updateMany({
      where: { reservation: { item: { title: coser.item.title } } },
      data: { offeredModes: ['home'], offeredAt: TODAY },
    });

    await upsertDemoRiderJobs(prisma, ownerIds, neighbourIds, TODAY);

    const delivery = await prisma.delivery.findFirstOrThrow({
      where: { reservation: { item: { title: coser.item.title } } },
    });
    expect(delivery).toMatchObject({
      offeredModes: [],
      offeredAt: null,
      noRiderNoticeAt: null,
    });
    expect(
      await prisma.notification.count({
        where: { userId: owner, ...coserNotice(coser.item.title) },
      }),
    ).toBe(0);
    await notifyOwnersWithoutRider(owner, TODAY);
    expect(
      await prisma.notification.count({
        where: { userId: owner, ...coserNotice(coser.item.title) },
      }),
    ).toBe(1);
  });

  it('falla con un mensaje claro si faltan los vecinos', async () => {
    const ownerIds = await seedDemo();

    await expect(upsertDemoRiderJobs(prisma, ownerIds, [])).rejects.toThrow(
      'Faltan usuarios para el trabajo de rider',
    );
  });
});

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
describe('upsertDemoOfferedDeliveries (US-05.05, #480)', () => {
  const TODAY = new Date('2026-11-21T12:00:00.000Z');

  async function seedOffered() {
    const ownerIds = await seedDemo();
    const neighbourIds = await upsertUsers(
      prisma,
      demandNeighbours('demo.rentit.test'),
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoOfferedDeliveries(prisma, ownerIds, neighbourIds, TODAY);
    return { ownerIds, neighbourIds };
  }

  function offeredReservation() {
    return prisma.reservation.findFirstOrThrow({
      where: { item: { title: DEMO_OFFERED_DELIVERIES[0]!.item.title } },
      include: { item: true, delivery: true, payment: true },
    });
  }

  it('deja una reserva pagada, por rider, sin rider y con la otra entrega ofrecida', async () => {
    const { ownerIds, neighbourIds } = await seedOffered();
    const demo = DEMO_OFFERED_DELIVERIES[0]!;

    const reservation = await offeredReservation();

    expect(reservation).toMatchObject({
      status: 'paid',
      deliveryMode: 'rider',
      renterId: neighbourIds[demo.neighbour],
    });
    expect(reservation.item.ownerId).toBe(ownerIds[demo.item.owner]);
    expect(reservation.delivery).toMatchObject({
      offeredModes: ['home', 'pickup_point'],
      riderId: null,
      status: 'pending',
    });
    expect(reservation.delivery?.offeredAt).not.toBeNull();
    expect(reservation.payment?.deliveryAmount.gt(0)).toBe(true);
    expect(
      await prisma.notification.findMany({
        where: { userId: reservation.renterId, type: 'delivery_offered' },
        select: { message: true },
      }),
    ).toEqual([
      {
        message: expect.stringContaining(
          'te ofrece otra entrega para Proyector',
        ),
      },
    ]);
  });

  it('repetir el seed no duplica nada y deshace lo elegido o cancelado al probar', async () => {
    const { ownerIds, neighbourIds } = await seedOffered();
    const before = await offeredReservation();
    await prisma.reservation.update({
      where: { id: before.id },
      data: {
        status: 'cancelled',
        cancellationReason: 'delivery_not_chosen',
        deliveryMode: 'home',
      },
    });
    await prisma.delivery.update({
      where: { reservationId: before.id },
      data: { offeredModes: [], offeredAt: null },
    });
    await prisma.notification.create({
      data: {
        userId: before.renterId,
        reservationId: before.id,
        type: 'delivery_not_chosen',
        message: 'x',
      },
    });

    await upsertDemoOfferedDeliveries(prisma, ownerIds, neighbourIds, TODAY);

    const after = await offeredReservation();
    expect(after.id).toBe(before.id);
    expect(after).toMatchObject({
      status: 'paid',
      deliveryMode: 'rider',
      cancellationReason: null,
    });
    expect(after.delivery?.offeredModes).toEqual(['home', 'pickup_point']);
    expect(
      await prisma.notification.count({
        where: { reservationId: before.id },
      }),
    ).toBe(1);
  });

  it('usa un objeto que no tiene ninguna otra reserva de la demo', async () => {
    await seedOffered();

    expect(
      await prisma.reservation.count({
        where: { item: { title: DEMO_OFFERED_DELIVERIES[0]!.item.title } },
      }),
    ).toBe(1);
  });

  it('falla con un mensaje claro si faltan los vecinos', async () => {
    const ownerIds = await seedDemo();

    await expect(
      upsertDemoOfferedDeliveries(prisma, ownerIds, []),
    ).rejects.toThrow('Faltan usuarios para la otra entrega');
  });
});

// Tarea #781: seed de responder a la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('ampliaciones por responder en la demo (US-04.10, #590)', () => {
  const NOW = new Date('2026-12-13T10:00:00.000Z');
  const HOUR = 60 * 60 * 1000;
  const day = (offset: number) =>
    new Date(Date.UTC(2026, 11, 13 + offset)).getTime();
  const CAMERA = 'Cámara réflex Canon EOS';
  const TABLES = 'Juego de mesa y sillas plegables';
  const CONSOLE = 'Consola Nintendo Switch con dos mandos';

  async function seedExtensions() {
    const ownerIds = await seedDemo();
    await upsertDemoReservations(prisma, ownerIds, NOW);
    await upsertDemoNotifications(prisma, ownerIds, NOW);
    const created = await upsertDemoExtensions(prisma, ownerIds, NOW);
    return { ownerIds, created };
  }

  function rentalOf(title: string) {
    return prisma.reservation.findFirstOrThrow({
      where: { status: 'in_progress', item: { title } },
      include: { item: true, extensions: true },
    });
  }

  it('deja tres alquileres en curso de bruno con su ampliación pendiente, el importe de la API y un bloqueo simulado', async () => {
    const { ownerIds, created } = await seedExtensions();

    expect(created).toBe(DEMO_EXTENSIONS.length);
    const expected = [
      { title: CAMERA, start: -1, end: 1, newEnd: 3, amount: '24.00' },
      { title: TABLES, start: -1, end: 1, newEnd: 2, amount: '8.00' },
      { title: CONSOLE, start: -4, end: -1, newEnd: 1, amount: '18.00' },
    ];
    for (const { title, start, end, newEnd, amount } of expected) {
      const rental = await rentalOf(title);
      expect(rental.item.ownerId).toBe(ownerIds[2]);
      expect(rental.renterId).toBe(ownerIds[1]);
      expect(rental.startDate.getTime()).toBe(day(start));
      expect(rental.endDate.getTime()).toBe(day(end));
      expect(rental.extensions).toHaveLength(1);
      const [extension] = rental.extensions;
      expect(extension).toMatchObject({ status: 'pending', respondedAt: null });
      expect(extension!.previousEndDate.getTime()).toBe(day(end));
      expect(extension!.newEndDate.getTime()).toBe(day(newEnd));
      expect(extension!.amount.toFixed(2)).toBe(amount);
      expect(extension!.paymentReference).toMatch(/^simulado_ampliacion_/);
      expect(
        extension!.expiresAt.getTime() - extension!.createdAt.getTime(),
      ).toBe(48 * HOUR);
    }
  });

  it('la cámara y las mesas siguen pendientes al leer; la consola caduca porque el alquiler ya acabó', async () => {
    await seedExtensions();

    for (const title of [CAMERA, TABLES]) {
      const rental = await rentalOf(title);
      expect(isExtensionOverdue(rental.extensions[0]!, rental, NOW)).toBe(
        false,
      );
    }
    const console = await rentalOf(CONSOLE);
    // Aún dentro de las 48 h: caduca por la fecha de fin.
    expect(console.extensions[0]!.expiresAt.getTime()).toBeGreaterThan(
      NOW.getTime(),
    );
    expect(isExtensionOverdue(console.extensions[0]!, console, NOW)).toBe(true);
  });

  it('ana tiene sin leer el aviso de la cámara, con el texto de la API', async () => {
    const { ownerIds } = await seedExtensions();

    const notices = await prisma.notification.findMany({
      where: { type: 'extension_requested' },
    });
    expect(notices).toEqual([
      expect.objectContaining({
        userId: ownerIds[2],
        reservationId: (await rentalOf(CAMERA)).id,
        read: false,
        message: `${DEMO_USERS[1]!.username} quiere quedarse ${CAMERA} hasta el 16 de diciembre de 2026`,
      }),
    ]);
  });

  it('repetir el seed deshace lo respondido al probar: fecha de fin original, ampliación pendiente y sin avisos de respuesta', async () => {
    const { ownerIds } = await seedExtensions();
    const camera = await rentalOf(CAMERA);
    await prisma.rentalExtension.updateMany({
      where: { reservationId: camera.id },
      data: { status: 'accepted', respondedAt: NOW },
    });
    await prisma.reservation.update({
      where: { id: camera.id },
      data: { endDate: new Date(day(3)), totalPrice: 60 },
    });
    await prisma.notification.create({
      data: {
        userId: ownerIds[1]!,
        type: 'extension_accepted',
        message: 'x',
        reservationId: camera.id,
      },
    });

    await upsertDemoReservations(prisma, ownerIds, NOW);
    await upsertDemoNotifications(prisma, ownerIds, NOW);
    await upsertDemoExtensions(prisma, ownerIds, NOW);

    const again = await rentalOf(CAMERA);
    expect(again.id).toBe(camera.id);
    expect(again.endDate.getTime()).toBe(day(1));
    expect(again.totalPrice.toFixed(2)).toBe(camera.totalPrice.toFixed(2));
    expect(again.extensions).toHaveLength(1);
    expect(again.extensions[0]!.status).toBe('pending');
    expect(
      await prisma.notification.count({
        where: { reservationId: camera.id, type: 'extension_accepted' },
      }),
    ).toBe(0);
    expect(
      await prisma.notification.count({
        where: { type: 'extension_requested' },
      }),
    ).toBe(1);
    expect(await prisma.rentalExtension.count()).toBe(DEMO_EXTENSIONS.length);
  });

  it('los objetos solo tienen ese alquiler en la demo', async () => {
    await seedExtensions();

    for (const title of [CAMERA, TABLES, CONSOLE]) {
      expect(
        await prisma.reservation.count({ where: { item: { title } } }),
      ).toBe(1);
    }
  });

  it('falla con un mensaje claro si no se han creado antes los alquileres', async () => {
    const ownerIds = await seedDemo();

    await expect(upsertDemoExtensions(prisma, ownerIds, NOW)).rejects.toThrow(
      'No existe el alquiler en curso de «Cámara réflex Canon EOS»',
    );
  });
});

// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
describe('conversación de la demo (US-06.01, #487)', () => {
  it('crea la conversación del taladro con sus mensajes en orden, también al repetir el seed', async () => {
    const ownerIds = await seedDemo();
    await upsertDemoConversation(prisma, ownerIds);
    await prisma.message.create({
      data: {
        conversationId: (await prisma.conversation.findFirstOrThrow()).id,
        authorId: ownerIds[0]!,
        text: 'Mensaje escrito al probar',
      },
    });

    const created = await upsertDemoConversation(prisma, ownerIds);

    const conversation = await prisma.conversation.findFirstOrThrow({
      include: {
        item: true,
        messages: { orderBy: { sentAt: 'asc' } },
      },
    });
    expect(created).toBe(DEMO_CONVERSATION.messages.length);
    expect(await prisma.conversation.count()).toBe(1);
    expect(conversation.item.title).toBe(DEMO_CONVERSATION.item.title);
    expect(conversation.item.ownerId).toBe(ownerIds[0]);
    expect(conversation.requesterId).toBe(ownerIds[1]);
    expect(conversation.messages.map(({ text }) => text)).toEqual(
      DEMO_CONVERSATION.messages.map(({ text }) => text),
    );
  });

  it('falla con un mensaje claro si no se han creado antes los objetos', async () => {
    const ownerIds = await upsertUsers(prisma, DEMO_USERS, DEMO_PASSWORD, 4);

    await expect(upsertDemoConversation(prisma, ownerIds)).rejects.toThrow(
      'crea antes los objetos',
    );
  });
});

// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
describe('usuario bloqueado de la demo (US-11.01, #486)', () => {
  async function seedBlocked() {
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    const [nachoId] = await upsertUsers(
      prisma,
      [blockedDemoUser('demo.rentit.test')],
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoBlock(prisma, nachoId!, DEMO_ADMIN.email);
    return nachoId!;
  }

  it('queda bloqueado con el motivo y el admin de la demo, también al repetir el seed', async () => {
    await seedBlocked();
    const nachoId = await seedBlocked();

    const nacho = await prisma.user.findUniqueOrThrow({
      where: { id: nachoId },
      include: { block: { include: { admin: true } } },
    });
    expect(nacho.status).toBe('blocked');
    expect(nacho.block).toMatchObject({ reason: DEMO_BLOCK_REASON });
    expect(nacho.block?.admin.email).toBe(DEMO_ADMIN.email);
    expect(await prisma.userBlock.count()).toBe(1);
  });

  it('falla con un mensaje claro si no existe el admin', async () => {
    const [nachoId] = await upsertUsers(
      prisma,
      [blockedDemoUser('demo.rentit.test')],
      DEMO_PASSWORD,
      4,
    );

    await expect(
      upsertDemoBlock(prisma, nachoId!, DEMO_ADMIN.email),
    ).rejects.toThrow('No existe el admin');
  });
});

describe('favoritos de la demo (US-02.06, #597)', () => {
  it('guarda los tres favoritos del segundo usuario en orden, sin duplicar al repetir el seed', async () => {
    const ownerIds = await seedDemo();
    const now = new Date('2026-12-12T12:00:00Z');

    expect(await upsertDemoFavorites(prisma, ownerIds, now)).toBe(3);
    await upsertDemoFavorites(prisma, ownerIds, now);

    const favorites = await prisma.favorite.findMany({
      where: { userId: ownerIds[1]! },
      orderBy: { createdAt: 'desc' },
      select: { item: { select: { title: true, status: true } } },
    });
    expect(favorites.map(({ item }) => item)).toEqual([
      { title: 'Escalera de aluminio de 3 peldaños', status: 'published' },
      { title: 'Cortacésped eléctrico', status: 'published' },
      { title: 'Tienda de campaña para 4 personas', status: 'paused' },
    ]);
  });

  it('falla con un aviso claro si no se han creado los objetos', async () => {
    const ownerIds = await upsertUsers(prisma, DEMO_USERS, DEMO_PASSWORD, 4);

    await expect(upsertDemoFavorites(prisma, ownerIds)).rejects.toThrow(
      'crea antes los objetos',
    );
  });
});

// Entregas hechas por el rider de la demo (US-10.02, #604).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
describe('entregas hechas del rider de la demo (US-10.02, #604)', () => {
  const TODAY = new Date('2026-12-12T10:00:00.000Z');

  async function seedDeliveries() {
    const ownerIds = await seedDemo();
    await upsertDemoReservations(prisma, ownerIds, TODAY);
    const neighbourIds = await upsertUsers(
      prisma,
      demandNeighbours('demo.rentit.test'),
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoDemand(prisma, ownerIds, neighbourIds, TODAY);
    await createTestAdmin({ email: DEV_ADMIN_EMAIL });
    await upsertDemoRiders(prisma, DEMO_PASSWORD, 4);
    return { ownerIds, neighbourIds };
  }

  function deliveredByDani() {
    return prisma.delivery.findMany({
      where: { rider: { email: 'dani@rentit.test' }, status: 'delivered' },
      include: { reservation: true },
      orderBy: { deliveredAt: 'desc' },
    });
  }

  it('deja seis entregas hechas por el rider, finalizadas y a las 11:00 de Madrid del día de inicio', async () => {
    const { ownerIds, neighbourIds } = await seedDeliveries();

    expect(
      await upsertDemoRiderDeliveries(
        prisma,
        ownerIds,
        neighbourIds,
        'dani@rentit.test',
        TODAY,
      ),
    ).toBe(DEMO_RIDER_DELIVERIES.length);

    const deliveries = await deliveredByDani();
    expect(deliveries).toHaveLength(6);
    expect(deliveries[0]!.deliveredAt).toEqual(
      new Date('2026-12-10T10:00:00.000Z'),
    );
    for (const delivery of deliveries) {
      expect(delivery.reservation.status).toBe('finished');
      expect(delivery.reservation.deliveryMode).toBe('rider');
      expect(delivery.fee?.toNumber()).toBeGreaterThan(0);
      expect(delivery.deliveredAt!.getTime()).toBe(
        delivery.reservation.startDate.getTime() + 10 * 60 * 60 * 1000,
      );
      expect(delivery.returnedAt!.getTime()).toBeGreaterThan(
        delivery.deliveredAt!.getTime(),
      );
    }
  });

  it('no duplica nada al repetir el seed', async () => {
    const { ownerIds, neighbourIds } = await seedDeliveries();

    for (let run = 0; run < 2; run += 1) {
      await upsertDemoRiderDeliveries(
        prisma,
        ownerIds,
        neighbourIds,
        'dani@rentit.test',
        TODAY,
      );
    }

    expect(await deliveredByDani()).toHaveLength(6);
  });

  it('falla con un mensaje claro si el rider no existe', async () => {
    const { ownerIds, neighbourIds } = await seedDeliveries();

    await expect(
      upsertDemoRiderDeliveries(
        prisma,
        ownerIds,
        neighbourIds,
        'nadie@rentit.test',
        TODAY,
      ),
    ).rejects.toThrow('crea antes los riders');
  });
});

// Peticiones de verificación de identidad de la demo (US-01.5, #49; Tarea #764).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('verificaciones de identidad de la demo (US-01.5, #49)', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  const hoursAgo = (hours: number) =>
    new Date(now.getTime() - hours * 60 * 60 * 1000);

  async function seedVerifications(domain: string, forReviewTests: boolean) {
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    const verifications = demoVerifications(domain, forReviewTests);
    const userIds = await upsertUsers(
      prisma,
      verifications.map(({ user }) => user),
      DEMO_PASSWORD,
      4,
    );
    await upsertDemoVerifications(
      prisma,
      verifications,
      userIds,
      DEMO_ADMIN.email,
      now,
    );
    return userIds;
  }

  function rowsOf(username: string) {
    return prisma.identityVerification.findMany({
      where: { user: { username } },
      orderBy: { createdAt: 'asc' },
      include: { reviewedBy: { select: { email: true } } },
    });
  }

  it('en la demo de producción solo están irene (pendiente) y pablo (rechazado)', () => {
    expect(
      demoVerifications('demo.rentit.test', false).map(({ user, status }) => [
        user.email,
        status,
      ]),
    ).toEqual([
      ['irene@demo.rentit.test', 'pending'],
      ['pablo@demo.rentit.test', 'rejected'],
    ]);
    expect(
      demoVerifications('rentit.test', true).map(({ user }) => user.username),
    ).toEqual(['irene', 'pablo', 'lucia', 'marcos', 'sofia']);
  });

  it('deja irene, lucia, marcos y sofia pendientes con la clave fija y pablo rechazado con motivo', async () => {
    await seedVerifications('rentit.test', true);

    const irene = await rowsOf('irene');
    expect(irene).toHaveLength(1);
    expect(irene[0]).toMatchObject({
      status: 'pending',
      documentKey: DEMO_VERIFICATION_KEY,
      reviewedById: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: hoursAgo(24),
    });
    for (const [username, hours] of [
      ['lucia', 3],
      ['marcos', 2],
      ['sofia', 1],
    ] as const) {
      const [row] = await rowsOf(username);
      expect(row).toMatchObject({
        status: 'pending',
        documentKey: DEMO_VERIFICATION_KEY,
        createdAt: hoursAgo(hours),
      });
    }
    const [pablo] = await rowsOf('pablo');
    expect(pablo).toMatchObject({
      status: 'rejected',
      documentKey: null,
      rejectionReason: DEMO_VERIFICATION_REJECTION,
      reviewedAt: hoursAgo(48),
    });
    expect(pablo!.reviewedBy?.email).toBe(DEMO_ADMIN.email);
    // La clave del seed no casa con verificaciones/<id>/<uuid>: US-11.06 no la borra al resolver.
    expect(DEMO_VERIFICATION_KEY).toBe(
      'verificaciones/demo/documento-ejemplo.jpg',
    );
  });

  it('avisa al admin de cada pendiente (sin leer) y a pablo de su rechazo (leído)', async () => {
    await seedVerifications('rentit.test', true);

    const adminNotices = await prisma.notification.findMany({
      where: { user: { email: DEMO_ADMIN.email } },
      orderBy: { createdAt: 'desc' },
      select: { type: true, message: true, read: true, createdAt: true },
    });
    expect(adminNotices).toEqual(
      [
        ['sofia', 1],
        ['marcos', 2],
        ['lucia', 3],
        ['irene', 24],
      ].map(([username, hours]) => ({
        type: 'verification_requested',
        message: `${username} ha pedido verificar su identidad`,
        read: false,
        createdAt: hoursAgo(hours as number),
      })),
    );
    const pabloNotices = await prisma.notification.findMany({
      where: { user: { username: 'pablo' } },
      select: { type: true, message: true, read: true },
    });
    expect(pabloNotices).toEqual([
      {
        type: 'verification_rejected',
        message: `No hemos podido verificar tu identidad: ${DEMO_VERIFICATION_REJECTION}`,
        read: true,
      },
    ]);
  });

  it('repetir el seed deshace lo resuelto al probar y no duplica peticiones ni avisos', async () => {
    const [ireneId, , luciaId] = await seedVerifications('rentit.test', true);
    // Como si un e2e de US-11.06 hubiera aprobado a lucia e irene hubiera vuelto a pedirla.
    await prisma.identityVerification.updateMany({
      where: { userId: luciaId! },
      data: {
        status: 'approved',
        documentKey: null,
        reviewedAt: now,
        rejectionReason: null,
      },
    });
    await prisma.user.update({
      where: { id: luciaId! },
      data: { verified: true },
    });

    await seedVerifications('rentit.test', true);

    expect(await prisma.identityVerification.count()).toBe(5);
    expect(await rowsOf('lucia')).toEqual([
      expect.objectContaining({ status: 'pending' }),
    ]);
    const lucia = await prisma.user.findUniqueOrThrow({
      where: { id: luciaId! },
    });
    expect(lucia.verified).toBe(false);
    expect(await rowsOf('irene')).toHaveLength(1);
    expect(ireneId).toBeDefined();
    expect(await prisma.notification.count()).toBe(5);
  });

  it('falla con un mensaje claro si no existe el admin', async () => {
    const verifications = demoVerifications('demo.rentit.test', false);
    const userIds = await upsertUsers(
      prisma,
      verifications.map(({ user }) => user),
      DEMO_PASSWORD,
      4,
    );

    await expect(
      upsertDemoVerifications(prisma, verifications, userIds, DEMO_ADMIN.email),
    ).rejects.toThrow('No existe el admin');
  });

  it('ana / laura ya están verificadas, con una petición aprobada por el admin y sin clave', async () => {
    await upsertUsers(prisma, [DEMO_ADMIN], DEMO_PASSWORD, 4);
    const [lauraId] = await upsertUsers(prisma, DEMO_USERS, DEMO_PASSWORD, 4);

    await upsertDemoVerifiedOwner(prisma, lauraId!, DEMO_ADMIN.email, now);
    await upsertDemoVerifiedOwner(prisma, lauraId!, DEMO_ADMIN.email, now);

    const laura = await prisma.user.findUniqueOrThrow({
      where: { id: lauraId! },
    });
    expect(laura.verified).toBe(true);
    const rows = await rowsOf('laura');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'approved',
      documentKey: null,
      rejectionReason: null,
    });
    expect(rows[0]!.reviewedBy?.email).toBe(DEMO_ADMIN.email);
    expect(rows[0]!.reviewedAt!.getTime()).toBeLessThan(now.getTime());
  });
});
