// Bug #742 (US-07.01): límites de Stripe por cobro, en euros, los mismos que valida la API
// (backend/src/services/paymentLimits.ts). Generado con asistencia de IA – revisado por Alex, 14/12/2026
export const MIN_CHARGE_EUROS = 0.5;
export const MAX_CHARGE_EUROS = 999_999.99;

export function isChargeable(amount: number): boolean {
  return amount >= MIN_CHARGE_EUROS && amount <= MAX_CHARGE_EUROS;
}

// La fianza es 0 (sin fianza) o un importe que Stripe pueda retener.
export function isValidDeposit(amount: number): boolean {
  return amount === 0 || isChargeable(amount);
}
