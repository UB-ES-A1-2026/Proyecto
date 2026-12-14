import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cancelIfAllowed,
  type CancellationRecord,
} from '../../src/repositories/cancellationRepository.js';
import { assignLocker } from '../../src/repositories/lockerRepository.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser } from '../helpers/users.js';

// Bug #739 (revisión de Max en #797): cancelar bloquea la entrega, y pedir taquilla a la vez no puede
// acabar en un interbloqueo. `assignLocker` suelta el uso caducado de la entrega (bloquea esa fila)
// y crea el nuevo, cuya FK `uso_taquilla.entrega_id` pide `FOR KEY SHARE` sobre la entrega; la
// cancelación bloquea la entrega y después quiere soltar ese mismo uso. Con `FOR UPDATE` sobre la
// entrega las dos se esperan mutuamente y PostgreSQL mata una; con `FOR NO KEY UPDATE`, no.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026

const HOUR_MS = 60 * 60 * 1000;

beforeEach(async () => {
  await resetDb();
});

// Reserva pagada con entrega «Pendiente» en un punto de recogida y un uso de taquilla del propietario
// caducado, pero aún activo (nadie ha pedido taquilla en ese punto desde que caducó).
async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const point = await prisma.pickupPoint.findFirstOrThrow({
    include: { lockers: { orderBy: { number: 'asc' } } },
  });
  const item = await createTestItem(owner.id, { pickupPointDelivery: true });
  const reservation = await createTestReservation(item.id, renter.id, {
    status: 'paid',
  });
  const delivery = await prisma.delivery.create({
    data: { reservationId: reservation.id, pickupPointId: point.id },
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: { deliveryMode: 'pickup_point' },
  });
  await prisma.lockerUse.create({
    data: {
      lockerId: point.lockers[0].id,
      deliveryId: delivery.id,
      leg: 'outbound',
      assignedAt: new Date(Date.now() - 3 * HOUR_MS),
      expiresAt: new Date(Date.now() - HOUR_MS),
    },
  });
  return { reservation, item, delivery, point, renter };
}

// Sin penalización y sin pasarela: aquí solo importan los bloqueos.
const freeCancellation: CancellationRecord = {
  penaltyPercent: 0,
  penaltyAmount: new Prisma.Decimal(0),
  refundAmount: new Prisma.Decimal(0),
};

// Cuántas sesiones de esta BD están esperando un bloqueo de fila.
async function sessionsWaitingForALock(): Promise<number> {
  const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
    SELECT count(*)::int AS waiting
    FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return waiting;
}

async function until(condition: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('La condición no se ha cumplido a tiempo');
}

describe('cancelar a la vez que se pide taquilla (bug #739)', () => {
  it('no hay interbloqueo: la taquilla se guarda y la cancelación la suelta', async () => {
    const { reservation, item, delivery, point, renter } = await setUp();

    // Una transacción del test tiene bloqueada la reserva: la cancelación se para justo después de
    // bloquear el objeto y la entrega. Así el orden es siempre el del interbloqueo, sin azar.
    let releaseReservation = () => undefined as void;
    const reservationHeld = new Promise<void>((resolve) => {
      releaseReservation = resolve;
    });
    let reservationLocked = () => undefined as void;
    const locked = new Promise<void>((resolve) => {
      reservationLocked = resolve;
    });
    const holder = prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`SELECT id FROM reserva WHERE id = ${reservation.id}::uuid FOR UPDATE`;
        reservationLocked();
        await reservationHeld;
      },
      { timeout: 20_000 },
    );
    await locked;

    // 1. Cancelar: bloquea objeto y entrega y espera por la reserva.
    const cancellation = cancelIfAllowed(
      { id: reservation.id, itemId: item.id },
      renter.id,
      () => freeCancellation,
      async () => undefined,
    );
    await until(async () => (await sessionsWaitingForALock()) === 1);

    // 2. Pedir taquilla: suelta el uso caducado (bloquea su fila) y crea el nuevo. Con el arreglo
    // acaba; sin él, se queda esperando por la entrega.
    let assignDone = false;
    const assignment = assignLocker(
      delivery.id,
      point.id,
      'outbound',
      new Date(),
      new Date(Date.now() + 2 * HOUR_MS),
    ).finally(() => {
      assignDone = true;
    });
    await until(
      async () => assignDone || (await sessionsWaitingForALock()) === 2,
    );

    // 3. Se suelta la reserva: la cancelación sigue y va a soltar los usos de la entrega.
    releaseReservation();
    await holder;
    const [assigned, cancelled] = await Promise.allSettled([
      assignment,
      cancellation,
    ]);

    expect(assigned.status).toBe('fulfilled');
    expect(cancelled.status).toBe('fulfilled');
    expect(
      (
        await prisma.reservation.findUniqueOrThrow({
          where: { id: reservation.id },
        })
      ).status,
    ).toBe('cancelled');
    // El uso caducado y el nuevo quedan liberados: la cancelación no deja taquillas guardadas.
    const uses = await prisma.lockerUse.findMany({
      where: { deliveryId: delivery.id },
    });
    expect(uses).toHaveLength(2);
    expect(uses.every((use) => use.active === null && use.releasedAt)).toBe(
      true,
    );
  });
});
