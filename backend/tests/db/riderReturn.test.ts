// Tarea #770: tabla devolucion_rider (US-05.10, #733), con las reglas que solo están en la BD.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser } from '../helpers/users.js';

async function setUp() {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const rider = await createTestUser({
    username: 'rita',
    email: 'rita@rentit.test',
    isRider: true,
  });
  const item = await createTestItem(owner.id);
  const reservation = await createTestReservation(item.id, renter.id, {
    status: 'in_progress',
  });
  return { reservation, rider };
}

// Una petición recién hecha: «Buscando rider», sin rider.
function pendingReturn(reservationId: string) {
  return {
    reservationId,
    pickupAddress: 'Carrer de Verdi 10, 2n 1a',
    pickupNeighborhood: 'Gràcia',
    fee: new Prisma.Decimal('5.00'),
    code: '123456',
  };
}

beforeEach(async () => {
  await resetDb();
});

describe('devolucion_rider', () => {
  it('se crea pendiente, sin rider, con la hora de la petición y 0 intentos', async () => {
    const { reservation } = await setUp();

    const riderReturn = await prisma.riderReturn.create({
      data: pendingReturn(reservation.id),
    });

    expect(riderReturn).toMatchObject({
      status: 'pending',
      riderId: null,
      codeAttempts: 0,
      assignedAt: null,
      deliveredAt: null,
      chargeReference: null,
    });
    expect(riderReturn.requestedAt).toBeInstanceOf(Date);
    const withReturn = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
      select: { riderReturn: { select: { id: true } } },
    });
    expect(withReturn.riderReturn?.id).toBe(riderReturn.id);
  });

  it('solo admite una vuelta por reserva', async () => {
    const { reservation } = await setUp();
    await prisma.riderReturn.create({ data: pendingReturn(reservation.id) });

    await expect(
      prisma.riderReturn.create({ data: pendingReturn(reservation.id) }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rechaza una tarifa que no sea positiva', async () => {
    const { reservation } = await setUp();

    await expect(
      prisma.riderReturn.create({
        data: { ...pendingReturn(reservation.id), fee: new Prisma.Decimal(0) },
      }),
    ).rejects.toThrow();
  });

  it('exige un código de 6 cifras e intentos entre 0 y 5', async () => {
    const { reservation } = await setUp();

    await expect(
      prisma.riderReturn.create({
        data: { ...pendingReturn(reservation.id), code: '12a456' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.riderReturn.create({
        data: { ...pendingReturn(reservation.id), codeAttempts: 6 },
      }),
    ).rejects.toThrow();
  });

  it('tiene rider justo cuando ya no está pendiente, y la hora en que se asignó', async () => {
    const { reservation, rider } = await setUp();

    // Pendiente con rider.
    await expect(
      prisma.riderReturn.create({
        data: {
          ...pendingReturn(reservation.id),
          riderId: rider.id,
          assignedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
    // Asignada sin rider.
    await expect(
      prisma.riderReturn.create({
        data: { ...pendingReturn(reservation.id), status: 'assigned' },
      }),
    ).rejects.toThrow();
    // Asignada con rider pero sin la hora.
    await expect(
      prisma.riderReturn.create({
        data: {
          ...pendingReturn(reservation.id),
          status: 'assigned',
          riderId: rider.id,
        },
      }),
    ).rejects.toThrow();

    const assigned = await prisma.riderReturn.create({
      data: {
        ...pendingReturn(reservation.id),
        status: 'assigned',
        riderId: rider.id,
        assignedAt: new Date(),
      },
      include: { rider: { select: { username: true } } },
    });
    expect(assigned.rider?.username).toBe('rita');
  });

  it('guarda la hora de entrega justo cuando está entregada', async () => {
    const { reservation, rider } = await setUp();
    const assigned = {
      ...pendingReturn(reservation.id),
      riderId: rider.id,
      assignedAt: new Date(),
    };

    await expect(
      prisma.riderReturn.create({
        data: { ...assigned, status: 'delivered' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.riderReturn.create({
        data: { ...assigned, status: 'on_the_way', deliveredAt: new Date() },
      }),
    ).rejects.toThrow();

    const delivered = await prisma.riderReturn.create({
      data: { ...assigned, status: 'delivered', deliveredAt: new Date() },
    });
    expect(delivered.status).toBe('delivered');
  });

  it('no repite la referencia del cobro', async () => {
    const { reservation, rider } = await setUp();
    const other = await createTestReservation(
      reservation.itemId,
      reservation.renterId,
      { startDate: '2036-12-10', endDate: '2036-12-12', status: 'in_progress' },
    );
    const delivered = {
      riderId: rider.id,
      status: 'delivered' as const,
      assignedAt: new Date(),
      deliveredAt: new Date(),
      chargeReference: 'pi_123',
    };
    await prisma.riderReturn.create({
      data: { ...pendingReturn(reservation.id), ...delivered },
    });

    await expect(
      prisma.riderReturn.create({
        data: { ...pendingReturn(other.id), ...delivered },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('no deja borrar la reserva ni el rider de una vuelta', async () => {
    const { reservation, rider } = await setUp();
    await prisma.riderReturn.create({
      data: {
        ...pendingReturn(reservation.id),
        status: 'assigned',
        riderId: rider.id,
        assignedAt: new Date(),
      },
    });

    await expect(
      prisma.reservation.delete({ where: { id: reservation.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.user.delete({ where: { id: rider.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});
