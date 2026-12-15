// Reglas de la ampliación de un alquiler en curso (US-04.06, #65): días de más, importe, cuándo está
// vencida una pendiente y cuándo se puede pedir.
// Tarea #778: tests unitarios de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  canRequestExtension,
  extensionAmount,
  extraDays,
  isExtensionOverdue,
  toExtensionView,
} from '../../src/services/rentalExtension.js';

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);

// 13/12/2026 a las 00:30 en España (23:30 del 12 en UTC): «hoy» ya es el 13.
const NOW = new Date('2026-12-12T23:30:00.000Z');

describe('extraDays', () => {
  it('cuenta los días entre la fecha de fin actual y la nueva', () => {
    expect(extraDays(date('2026-12-14'), date('2026-12-15'))).toBe(1);
    expect(extraDays(date('2026-12-14'), date('2026-12-16'))).toBe(2);
    expect(extraDays(date('2026-12-30'), date('2027-01-02'))).toBe(3);
  });
});

describe('extensionAmount', () => {
  it('multiplica los días de más por el precio por día, con decimales exactos', () => {
    expect(extensionAmount(new Prisma.Decimal('10.00'), 2).toFixed(2)).toBe(
      '20.00',
    );
    expect(extensionAmount(new Prisma.Decimal('7.35'), 3).toFixed(2)).toBe(
      '22.05',
    );
    expect(extensionAmount(new Prisma.Decimal('0.10'), 3).toFixed(2)).toBe(
      '0.30',
    );
  });
});

describe('isExtensionOverdue', () => {
  const pending = {
    status: 'pending' as const,
    expiresAt: new Date('2026-12-14T10:00:00.000Z'),
  };
  const inProgress = {
    status: 'in_progress' as const,
    endDate: date('2026-12-13'),
  };

  it('una pendiente con plazo, alquiler en curso y fecha de fin de hoy en España no está vencida', () => {
    expect(isExtensionOverdue(pending, inProgress, NOW)).toBe(false);
  });

  it('está vencida si han pasado las 48 h', () => {
    expect(
      isExtensionOverdue(
        { ...pending, expiresAt: new Date('2026-12-12T23:30:00.000Z') },
        inProgress,
        NOW,
      ),
    ).toBe(true);
  });

  it('está vencida si la fecha de fin del alquiler ya ha pasado (hoy en España)', () => {
    expect(
      isExtensionOverdue(
        pending,
        { ...inProgress, endDate: date('2026-12-12') },
        NOW,
      ),
    ).toBe(true);
  });

  it('está vencida si la reserva ya no está en curso', () => {
    expect(
      isExtensionOverdue(pending, { ...inProgress, status: 'finished' }, NOW),
    ).toBe(true);
  });

  it('una que ya no está pendiente nunca está vencida', () => {
    expect(
      isExtensionOverdue(
        { ...pending, status: 'accepted' },
        { ...inProgress, status: 'finished' },
        NOW,
      ),
    ).toBe(false);
  });
});

describe('canRequestExtension', () => {
  const reservation = {
    renterId: 'bruno',
    status: 'in_progress' as const,
    endDate: date('2026-12-13'),
    extensions: [] as {
      status: 'pending' | 'accepted' | 'rejected' | 'expired';
      expiresAt: Date;
    }[],
  };

  it('el arrendatario puede pedir más días de un alquiler en curso que acaba hoy o después', () => {
    expect(canRequestExtension('bruno', reservation, NOW)).toBe(true);
  });

  it('el propietario u otra persona no', () => {
    expect(canRequestExtension('ana', reservation, NOW)).toBe(false);
  });

  it('no con la reserva pagada o finalizada', () => {
    expect(
      canRequestExtension('bruno', { ...reservation, status: 'paid' }, NOW),
    ).toBe(false);
    expect(
      canRequestExtension('bruno', { ...reservation, status: 'finished' }, NOW),
    ).toBe(false);
  });

  it('no si la fecha de fin ya ha pasado', () => {
    expect(
      canRequestExtension(
        'bruno',
        { ...reservation, endDate: date('2026-12-12') },
        NOW,
      ),
    ).toBe(false);
  });

  it('no con una ampliación pendiente; sí tras aceptarla, rechazarla o caducar', () => {
    const expiresAt = new Date('2026-12-14T10:00:00.000Z');
    expect(
      canRequestExtension(
        'bruno',
        { ...reservation, extensions: [{ status: 'pending', expiresAt }] },
        NOW,
      ),
    ).toBe(false);
    for (const status of ['accepted', 'rejected', 'expired'] as const) {
      expect(
        canRequestExtension(
          'bruno',
          { ...reservation, extensions: [{ status, expiresAt }] },
          NOW,
        ),
      ).toBe(true);
    }
  });
});

describe('toExtensionView', () => {
  const extension = {
    id: 'e1',
    previousEndDate: date('2026-12-14'),
    newEndDate: date('2026-12-16'),
    amount: new Prisma.Decimal('20'),
    status: 'pending' as const,
    paymentReference: 'pi_secreto',
    expiresAt: new Date('2026-12-15T09:30:00.000Z'),
    respondedAt: null,
    createdAt: new Date('2026-12-13T09:30:00.000Z'),
  };

  it('da las fechas como AAAA-MM-DD, los días de más y el importe con 2 decimales, sin la referencia', () => {
    expect(toExtensionView(extension)).toEqual({
      id: 'e1',
      previousEndDate: '2026-12-14',
      newEndDate: '2026-12-16',
      extraDays: 2,
      amount: '20.00',
      status: 'pending',
      expiresAt: new Date('2026-12-15T09:30:00.000Z'),
      createdAt: new Date('2026-12-13T09:30:00.000Z'),
      respondedAt: null,
    });
  });

  it('el plazo solo sale mientras está pendiente', () => {
    expect(
      toExtensionView({ ...extension, status: 'expired' }).expiresAt,
    ).toBeNull();
  });
});
