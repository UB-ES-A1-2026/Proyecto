import { describe, expect, it } from 'vitest';
import { isChargeable, isValidDeposit } from '../src/utils/paymentLimits';

// Bug #742: los mismos límites de Stripe que la API. Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('paymentLimits', () => {
  it.each([
    [0, false],
    [0.49, false],
    [0.5, true],
    [999_999.99, true],
    [1_000_000, false],
  ])('isChargeable(%s) es %s', (amount, expected) => {
    expect(isChargeable(amount)).toBe(expected);
  });

  it.each([
    [0, true],
    [0.3, false],
    [0.5, true],
    [1_000_000, false],
  ])('isValidDeposit(%s) es %s', (amount, expected) => {
    expect(isValidDeposit(amount)).toBe(expected);
  });
});
