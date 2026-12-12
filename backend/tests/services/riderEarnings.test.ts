// Ganancias del rider (US-10.04, #605): cuentas puras, sin BD.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { computeEarnings, mondayOf } from '../../src/services/riderEarnings.js';

function delivered(fee: string, at: string) {
  return { fee: new Prisma.Decimal(fee), deliveredAt: new Date(at) };
}

describe('mondayOf', () => {
  it('returns the Monday of the week, from Monday to Sunday', () => {
    expect(mondayOf('2026-12-14')).toBe('2026-12-14'); // lunes
    expect(mondayOf('2026-12-12')).toBe('2026-12-07'); // sábado
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // domingo
    expect(mondayOf('2026-01-01')).toBe('2025-12-29'); // cambia de año
  });
});

describe('computeEarnings', () => {
  // Sábado 12/12/2026 a las 11:00 en Madrid.
  const NOW = new Date('2026-12-12T10:00:00.000Z');

  it('adds up the week, the month, the total and each month, newest month first', () => {
    const earnings = computeEarnings(
      [
        delivered('5.00', '2026-12-10T10:00:00Z'), // esta semana y este mes
        delivered('3.00', '2026-12-07T08:00:00Z'), // lunes de esta semana
        delivered('7.00', '2026-12-02T10:00:00Z'), // este mes, otra semana
        delivered('5.00', '2026-11-20T10:00:00Z'), // noviembre
        delivered('3.00', '2026-10-03T10:00:00Z'), // octubre
      ],
      NOW,
    );

    expect(earnings).toEqual({
      week: { amount: '8.00', deliveries: 2 },
      month: { amount: '15.00', deliveries: 3 },
      total: { amount: '23.00', deliveries: 5 },
      byMonth: [
        { month: '2026-12', amount: '15.00', deliveries: 3 },
        { month: '2026-11', amount: '5.00', deliveries: 1 },
        { month: '2026-10', amount: '3.00', deliveries: 1 },
      ],
    });
  });

  it('uses the day in Madrid: late on Sunday night in UTC is already Monday', () => {
    // Domingo 6/12 a las 23:30 UTC = lunes 7/12 a las 00:30 en Madrid: cuenta en esta semana.
    // Domingo 6/12 a las 22:30 UTC = 23:30 en Madrid: es de la semana anterior.
    const earnings = computeEarnings(
      [
        delivered('5.00', '2026-12-06T23:30:00Z'),
        delivered('3.00', '2026-12-06T22:30:00Z'),
      ],
      NOW,
    );

    expect(earnings.week).toEqual({ amount: '5.00', deliveries: 1 });
    expect(earnings.month).toEqual({ amount: '8.00', deliveries: 2 });
  });

  it('counts the last night of the month in Madrid in the next month', () => {
    // 30/11 a las 23:30 UTC = 1/12 a las 00:30 en Madrid.
    const earnings = computeEarnings(
      [delivered('7.00', '2026-11-30T23:30:00Z')],
      NOW,
    );

    expect(earnings.byMonth).toEqual([
      { month: '2026-12', amount: '7.00', deliveries: 1 },
    ]);
  });

  it('answers zeros and an empty list without deliveries', () => {
    expect(computeEarnings([], NOW)).toEqual({
      week: { amount: '0.00', deliveries: 0 },
      month: { amount: '0.00', deliveries: 0 },
      total: { amount: '0.00', deliveries: 0 },
      byMonth: [],
    });
  });

  it('skips deliveries without a delivery time and counts a missing fee as zero', () => {
    const earnings = computeEarnings(
      [
        { fee: new Prisma.Decimal('5.00'), deliveredAt: null },
        { fee: null, deliveredAt: new Date('2026-12-10T10:00:00Z') },
      ],
      NOW,
    );

    expect(earnings.total).toEqual({ amount: '0.00', deliveries: 1 });
  });
});
