// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
// Trabajos del rider (US-10.01, #292): formato y orden de la lista, sin BD.
// Tarea #775: las devoluciones con rider (US-10.05, #734) y el campo `leg`. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { JobRecord } from '../../src/repositories/riderJobRepository.js';
import type { ReturnJobRecord } from '../../src/repositories/riderReturnRepository.js';
import {
  compareJobs,
  toAvailableJob,
  toAvailableReturnJob,
  toDoneReturnJob,
  toMyJob,
  toMyReturnJob,
  type AvailableJob,
} from '../../src/services/riderJob.js';

function record(delivery: JobRecord['delivery']): JobRecord {
  return {
    id: 'r1',
    status: 'paid',
    renterId: 'u2',
    deliveryMode: 'rider',
    startDate: new Date('2026-11-23T00:00:00.000Z'),
    item: {
      id: 'i1',
      title: 'Taladro',
      ownerId: 'u1',
      neighborhood: 'Gràcia',
      address: 'Carrer de Verdi, 12',
    },
    delivery,
  };
}

function job(
  id: string,
  startDate: string,
  slot: string,
  leg: AvailableJob['leg'] = 'outbound',
): AvailableJob {
  return {
    id,
    leg,
    item: { id: 'i1', title: 'Taladro' },
    startDate,
    slot,
    fee: '5.00',
    pickupNeighborhood: 'Gràcia',
    deliveryNeighborhood: 'Eixample',
  };
}

describe('toAvailableJob y toMyJob', () => {
  it('sin franja es «asap» y la tarifa va con dos decimales', () => {
    const delivery = {
      status: 'assigned' as const,
      slot: null,
      fee: new Prisma.Decimal(3),
      deliveryNeighborhood: 'Eixample',
      deliveryAddress: 'Carrer de Mallorca, 120',
      riderId: 'rider',
      offeredAt: null,
    };

    expect(toAvailableJob(record(delivery))).toEqual({
      id: 'r1',
      leg: 'outbound',
      item: { id: 'i1', title: 'Taladro' },
      startDate: '2026-11-23',
      slot: 'asap',
      fee: '3.00',
      pickupNeighborhood: 'Gràcia',
      deliveryNeighborhood: 'Eixample',
    });
    expect(toMyJob(record(delivery))).toMatchObject({
      pickupAddress: 'Carrer de Verdi, 12',
      deliveryAddress: 'Carrer de Mallorca, 120',
      status: 'assigned',
    });
  });

  it('una reserva sin entrega no rompe el formato', () => {
    expect(toMyJob(record(null))).toMatchObject({
      slot: 'asap',
      fee: null,
      deliveryNeighborhood: null,
      deliveryAddress: null,
      status: 'pending',
    });
  });
});

// La vuelta pedida a las 23:30 del 22/11 en hora de Madrid (22:30 UTC): ya es el día 23 en España.
function returnRecord(
  overrides: Partial<ReturnJobRecord> = {},
): ReturnJobRecord {
  return {
    reservationId: 'r1',
    status: 'pending',
    riderId: null,
    fee: new Prisma.Decimal(5),
    pickupAddress: 'Carrer de Mallorca, 120',
    pickupNeighborhood: 'Eixample',
    requestedAt: new Date('2026-11-22T23:30:00.000Z'),
    deliveredAt: null,
    reservation: {
      renterId: 'u2',
      item: {
        id: 'i1',
        title: 'Taladro',
        ownerId: 'u1',
        neighborhood: 'Gràcia',
        address: 'Carrer de Verdi, 12',
      },
    },
    ...overrides,
  };
}

describe('toAvailableReturnJob, toMyReturnJob y toDoneReturnJob', () => {
  it('una vuelta va «lo antes posible», del barrio del arrendatario al del objeto y sin direcciones', () => {
    expect(toAvailableReturnJob(returnRecord())).toEqual({
      id: 'r1',
      leg: 'return',
      item: { id: 'i1', title: 'Taladro' },
      startDate: '2026-11-23',
      slot: 'asap',
      fee: '5.00',
      pickupNeighborhood: 'Eixample',
      deliveryNeighborhood: 'Gràcia',
    });
  });

  it('en «Mis trabajos» lleva las dos direcciones al revés que la ida y su estado', () => {
    expect(
      toMyReturnJob(returnRecord({ status: 'assigned', riderId: 'rider' })),
    ).toEqual({
      ...toAvailableReturnJob(returnRecord()),
      pickupAddress: 'Carrer de Mallorca, 120',
      deliveryAddress: 'Carrer de Verdi, 12',
      status: 'assigned',
    });
  });

  it('en «Hechas» lleva la hora de entrega', () => {
    const deliveredAt = new Date('2026-11-23T10:00:00.000Z');
    expect(
      toDoneReturnJob(returnRecord({ status: 'delivered', deliveredAt })),
    ).toMatchObject({ leg: 'return', deliveredAt });
  });
});

describe('compareJobs', () => {
  it('la ida y la vuelta de la misma reserva: primero la ida', () => {
    const outbound = job('a', '2026-11-23', 'asap');
    const back = job('a', '2026-11-23', 'asap', 'return');

    expect([back, outbound].sort(compareJobs)).toEqual([outbound, back]);
    expect(compareJobs(outbound, back)).toBe(-1);
  });

  it('ordena por fecha, «asap» primero, luego por franja y por id', () => {
    const jobs = [
      job('c', '2026-11-23', '11:00-13:00'),
      job('b', '2026-11-23', '09:00-11:00'),
      job('a', '2026-11-23', '09:00-11:00'),
      job('d', '2026-11-23', 'asap'),
      job('e', '2026-11-22', '21:00-23:00'),
    ];

    expect(jobs.sort(compareJobs).map(({ id }) => id)).toEqual([
      'e',
      'd',
      'a',
      'b',
      'c',
    ]);
    expect(compareJobs(jobs[0]!, jobs[0]!)).toBe(0);
  });
});
