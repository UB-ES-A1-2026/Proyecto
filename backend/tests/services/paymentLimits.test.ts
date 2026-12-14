import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  isChargeable,
  isValidDeposit,
  shownDeposit,
} from '../../src/services/paymentLimits.js';

// Bug #742: límites de Stripe por cobro. Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('paymentLimits', () => {
  it.each([
    [0, false],
    [0.49, false],
    [0.5, true],
    [999_999.99, true],
    [1_000_000, false],
  ])('isChargeable(%s) is %s', (amount, expected) => {
    expect(isChargeable(amount)).toBe(expected);
  });

  it.each([
    [0, true],
    [0.3, false],
    [0.5, true],
    [1_000_000, false],
  ])('isValidDeposit(%s) is %s', (amount, expected) => {
    expect(isValidDeposit(amount)).toBe(expected);
  });

  it('shows a deposit under 0.50 € as 0.00 and keeps the rest', () => {
    expect(shownDeposit(new Prisma.Decimal('0.3'))).toBe('0.00');
    expect(shownDeposit(new Prisma.Decimal('0.5'))).toBe('0.50');
    expect(shownDeposit(new Prisma.Decimal('40'))).toBe('40.00');
  });
});
