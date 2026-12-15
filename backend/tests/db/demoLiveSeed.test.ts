import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEMO_DEMAND_ITEM,
  DEMO_DEMAND_REQUESTS,
  DEMO_HISTORY,
  DEMO_ITEMS,
  DEMO_LIVE_ITEMS,
  DEMO_NEIGHBOUR_RESERVATIONS,
  DEMO_OFFERED_DELIVERIES,
  DEMO_RECENT_RETURNS,
  DEMO_RESERVATIONS,
  DEMO_RIDER_DELIVERIES,
  DEMO_RIDER_JOBS,
  demoStatePhotoKey,
} from '../../prisma/demoData.js';
import {
  DEMO_ADMIN,
  DEMO_USERS,
  PRODUCTION_DEMO_RIDERS,
  demandNeighbours,
  upsertDemoDemand,
  upsertDemoHistory,
  upsertDemoItems,
  upsertDemoNeighbourReservations,
  upsertDemoOfferedDeliveries,
  upsertDemoRecentReturns,
  upsertDemoReservations,
  upsertDemoRiderDeliveries,
  upsertDemoRiderJobs,
  upsertDemoRiders,
  upsertUsers,
} from '../../prisma/demoSeed.js';
import { prisma } from '../../src/repositories/prisma.js';
import { canMarkGoodCondition } from '../../src/services/goodConditionService.js';
import { isKnownNeighborhood } from '../../src/services/neighborhoods.js';
import { resetDb } from '../helpers/db.js';

// TR-13 · Datos de demo de una app viva (tarea #884): el historial, las valoraciones, las entregas de
// los riders, los objetos nuevos y los alquileres recién devueltos del seed de la demo.
// Generado con asistencia de IA – revisado por Alex, 15/12/2026

const PASSWORD = 'una-contraseña-larga';
const TODAY = new Date('2026-12-15T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

// Lo mismo que seed-demo.ts, en el mismo orden, con los catálogos que comparten objetos con el
// historial: así se comprueba que el historial no pisa ninguna de sus reservas.
async function seedLiveDemo() {
  const ownerIds = await upsertUsers(prisma, DEMO_USERS, PASSWORD, 4);
  await upsertDemoItems(prisma, ownerIds);
  await upsertDemoItems(prisma, ownerIds, DEMO_LIVE_ITEMS);
  await upsertDemoReservations(prisma, ownerIds, TODAY);
  const neighbourIds = await upsertUsers(
    prisma,
    demandNeighbours('demo.rentit.test'),
    PASSWORD,
    4,
  );
  await upsertDemoDemand(prisma, ownerIds, neighbourIds, TODAY);
  await upsertDemoRiderJobs(prisma, ownerIds, neighbourIds, TODAY);
  await upsertDemoOfferedDeliveries(prisma, ownerIds, neighbourIds, TODAY);
  await upsertDemoNeighbourReservations(prisma, ownerIds, neighbourIds, TODAY);
  await upsertUsers(prisma, [DEMO_ADMIN], PASSWORD, 4);
  await upsertDemoRiders(
    prisma,
    PASSWORD,
    4,
    PRODUCTION_DEMO_RIDERS,
    DEMO_ADMIN.email,
  );
  await upsertDemoRiderDeliveries(
    prisma,
    ownerIds,
    neighbourIds,
    'pau@demo.rentit.test',
    TODAY,
  );
  const people = [...ownerIds, ...neighbourIds];
  await upsertDemoHistory(prisma, people, 'demo.rentit.test', TODAY);
  await upsertDemoRecentReturns(prisma, people, TODAY);
  return people;
}

// «propietario|título|arrendatario» con los índices de personas de DEMO_HISTORY (vecinos desde el 3).
const pair = (owner: number, title: string, renter: number) =>
  `${owner}|${title}|${renter}`;

beforeEach(async () => {
  await resetDb();
});

describe('catálogo de la demo viva (TR-13)', () => {
  it('ningún alquiler nuevo comparte objeto y arrendatario con otra reserva de la demo ni con otro alquiler nuevo', () => {
    const NEIGHBOUR = 3;
    const existing = new Set([
      ...DEMO_RESERVATIONS.map((r) =>
        pair(r.item.owner, r.item.title, r.renter),
      ),
      ...DEMO_DEMAND_REQUESTS.map((_, index) =>
        pair(DEMO_DEMAND_ITEM.owner, DEMO_DEMAND_ITEM.title, NEIGHBOUR + index),
      ),
      ...[
        ...DEMO_RIDER_JOBS,
        ...DEMO_RIDER_DELIVERIES,
        ...DEMO_OFFERED_DELIVERIES,
        ...DEMO_NEIGHBOUR_RESERVATIONS,
      ].map((r) => pair(r.item.owner, r.item.title, NEIGHBOUR + r.neighbour)),
    ]);
    const live = [...DEMO_HISTORY, ...DEMO_RECENT_RETURNS].map((r) =>
      pair(r.item.owner, r.item.title, r.renter),
    );

    expect(live.filter((key) => existing.has(key))).toEqual([]);
    expect(new Set(live).size).toBe(live.length);
  });

  it('nadie alquila su propio objeto y los objetos nuevos están en barrios de la lista que no tenía la demo', () => {
    for (const rental of [...DEMO_HISTORY, ...DEMO_RECENT_RETURNS]) {
      expect(rental.renter).not.toBe(rental.item.owner);
    }
    const oldNeighborhoods = new Set(DEMO_ITEMS.map((i) => i.neighborhood));
    expect(DEMO_LIVE_ITEMS).toHaveLength(8);
    for (const item of DEMO_LIVE_ITEMS) {
      expect(isKnownNeighborhood(item.neighborhood)).toBe(true);
      expect(oldNeighborhoods.has(item.neighborhood)).toBe(false);
      expect(DEMO_ITEMS.some(({ title }) => title === item.title)).toBe(false);
    }
  });

  it('las entregas por rider del historial son de objetos que ofrecen rider', () => {
    const items = [...DEMO_ITEMS, ...DEMO_LIVE_ITEMS];
    for (const rental of DEMO_HISTORY.filter(({ rider }) => rider)) {
      expect(rental.delivery.mode).toBe('rider');
      const item = items.find(
        ({ owner, title }) =>
          owner === rental.item.owner && title === rental.item.title,
      );
      expect(item?.riderDelivery).toBe(true);
    }
  });
});

describe('seed de la demo viva (TR-13)', () => {
  it('crea el historial: finalizados hace semanas, entregados, con el pago cobrado, la fianza devuelta y sus valoraciones', async () => {
    await seedLiveDemo();

    const finished = await prisma.reservation.findMany({
      where: {
        status: 'finished',
        endDate: { lt: new Date(TODAY.getTime() - 4 * DAY_MS) },
      },
      include: { item: true, delivery: true, payment: true, ratings: true },
    });
    const history = finished.filter(({ item }) =>
      DEMO_HISTORY.some(({ item: h }) => h.title === item.title),
    );
    expect(history.length).toBeGreaterThanOrEqual(DEMO_HISTORY.length);

    for (const rental of history) {
      expect(rental.delivery).toMatchObject({ status: 'delivered' });
      expect(rental.delivery!.returnedAt!.getTime()).toBeLessThan(
        TODAY.getTime(),
      );
      expect(rental.createdAt.getTime()).toBeLessThan(
        rental.startDate.getTime(),
      );
    }
    const withRatings = history.filter(({ ratings }) => ratings.length > 0);
    expect(withRatings.length).toBe(DEMO_HISTORY.length);
    for (const rental of withRatings) {
      expect(rental.payment).toMatchObject({ status: 'paid' });
      expect(rental.payment!.depositStatus).toBe(
        rental.item.deposit.lt(0.5)
          ? null
          : rental.endDate.getTime() === rental.startDate.getTime()
            ? 'released'
            : 'returned',
      );
    }

    // Algunos objetos se han alquilado varias veces.
    const timesByTitle = new Map<string, number>();
    for (const { item } of withRatings) {
      timesByTitle.set(item.title, (timesByTitle.get(item.title) ?? 0) + 1);
    }
    expect(timesByTitle.get('Taladro percutor Bosch')).toBe(3);
  });

  it('las valoraciones van al otro y tienen comentarios variados', async () => {
    const [laura, jordi, marta] = await seedLiveDemo();

    const ratings = await prisma.rating.findMany({
      include: { reservation: { include: { item: true } } },
    });
    for (const rating of ratings) {
      expect(rating.authorId).not.toBe(rating.ratedUserId);
      const ownerId = rating.reservation.item.ownerId;
      if (rating.type === 'rental') {
        expect(rating.ratedUserId).toBe(ownerId);
      } else {
        expect(rating.authorId).toBe(ownerId);
      }
    }
    for (const owner of [laura, jordi, marta]) {
      expect(
        ratings.filter((r) => r.ratedUserId === owner).length,
      ).toBeGreaterThanOrEqual(5);
    }
    const comments = ratings.map(({ comment }) => comment).filter(Boolean);
    expect(new Set(comments).size).toBe(comments.length);
    expect(
      new Set(ratings.map(({ score }) => score)).size,
    ).toBeGreaterThanOrEqual(3);
  });

  it('pau y ona tienen entregas hechas con su tarifa, en varias semanas', async () => {
    await seedLiveDemo();

    for (const username of ['pau', 'ona']) {
      const deliveries = await prisma.delivery.findMany({
        where: { rider: { username }, status: 'delivered' },
      });
      expect(deliveries.length).toBeGreaterThanOrEqual(4);
      for (const delivery of deliveries) {
        expect(delivery.fee?.gt(0)).toBe(true);
        expect(delivery.deliveredAt!.getTime()).toBeLessThan(TODAY.getTime());
      }
      const weeks = new Set(
        deliveries.map(({ deliveredAt }) =>
          Math.floor(deliveredAt!.getTime() / (7 * DAY_MS)),
        ),
      );
      expect(weeks.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('los alquileres recién devueltos tienen sus fotos en claves fijas y el propietario puede marcar «Ha vuelto en buen estado»', async () => {
    await seedLiveDemo();

    for (const rental of DEMO_RECENT_RETURNS) {
      const reservation = await prisma.reservation.findFirstOrThrow({
        where: {
          item: { title: rental.item.title },
          statePhotos: { some: {} },
        },
        include: {
          item: true,
          delivery: true,
          payment: true,
          incident: true,
          statePhotos: { orderBy: { phase: 'asc' } },
        },
      });
      expect(reservation.status).toBe('finished');
      expect(canMarkGoodCondition(reservation, TODAY)).toBe(true);
      expect(
        reservation.statePhotos.map(({ phase, key, confirmedAt }) => [
          phase,
          key,
          confirmedAt !== null,
        ]),
      ).toEqual([
        ['delivery', demoStatePhotoKey(rental.rental, 'entrega'), true],
        ['return', demoStatePhotoKey(rental.rental, 'devolucion'), true],
      ]);
    }
  });

  it('se puede repetir: no duplica objetos, alquileres, pagos, valoraciones ni fotos, y las claves siguen siendo únicas', async () => {
    await seedLiveDemo();
    const count = async () => ({
      items: await prisma.item.count(),
      reservations: await prisma.reservation.count(),
      payments: await prisma.payment.count(),
      ratings: await prisma.rating.count(),
      photos: await prisma.statePhoto.count(),
    });
    const first = await count();

    await seedLiveDemo();

    expect(await count()).toEqual(first);
    expect(first.items).toBe(DEMO_ITEMS.length + DEMO_LIVE_ITEMS.length);
    // Ninguna reserva nueva pisa otra: hay tantas como entradas en los catálogos que siembra.
    expect(first.reservations).toBe(
      DEMO_RESERVATIONS.length +
        DEMO_DEMAND_REQUESTS.length +
        DEMO_RIDER_JOBS.length +
        DEMO_OFFERED_DELIVERIES.length +
        DEMO_NEIGHBOUR_RESERVATIONS.length +
        DEMO_RIDER_DELIVERIES.length +
        DEMO_HISTORY.length +
        DEMO_RECENT_RETURNS.length,
    );
    const keys = await prisma.statePhoto.findMany({ select: { key: true } });
    expect(new Set(keys.map(({ key }) => key)).size).toBe(keys.length);
  });

  it('repetir el seed borra lo que se hizo al probar: la fianza vuelve a estar cobrada y la valoración nueva desaparece', async () => {
    const [laura] = await seedLiveDemo();
    const guitar = await prisma.reservation.findFirstOrThrow({
      where: {
        item: { title: 'Guitarra acústica con funda' },
        renterId: laura,
      },
      include: { payment: true },
    });
    await prisma.payment.update({
      where: { reservationId: guitar.id },
      data: { depositStatus: 'released' },
    });
    await prisma.rating.create({
      data: {
        reservationId: guitar.id,
        authorId: laura!,
        ratedUserId: (
          await prisma.item.findUniqueOrThrow({ where: { id: guitar.itemId } })
        ).ownerId,
        type: 'rental',
        score: 1,
        comment: 'Hecha al probar',
      },
    });

    await seedLiveDemo();

    const again = await prisma.reservation.findUniqueOrThrow({
      where: { id: guitar.id },
      include: { payment: true, ratings: true },
    });
    expect(again.payment?.depositStatus).toBe('collected');
    expect(again.ratings).toEqual([]);
  });

  it('falla con un mensaje claro si no existe el rider de una entrega', async () => {
    const people = await upsertUsers(prisma, DEMO_USERS, PASSWORD, 4);
    await upsertDemoItems(prisma, people);
    await upsertDemoItems(prisma, people, DEMO_LIVE_ITEMS);
    const withRider = DEMO_HISTORY.find(
      ({ rider, renter }) => rider && renter < 3,
    )!;

    await expect(
      upsertDemoHistory(prisma, people, 'demo.rentit.test', TODAY, [withRider]),
    ).rejects.toThrow(/No existe el rider/);
  });
});
