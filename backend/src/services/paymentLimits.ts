// Bug #742 (US-07.01): límites de Stripe por cobro, en euros. Por debajo de 0,50 € o por encima de
// 999.999,99 €, Stripe rechaza el importe y salía «La pasarela de pago no responde» (502). Se
// validan antes: al publicar y editar (precio y fianza) y al solicitar (el total).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Prisma } from '@prisma/client';

export const MIN_CHARGE_EUROS = 0.5;
export const MAX_CHARGE_EUROS = 999_999.99;

export function isChargeable(amount: number): boolean {
  return amount >= MIN_CHARGE_EUROS && amount <= MAX_CHARGE_EUROS;
}

// La fianza es 0 (sin fianza) o un importe que Stripe pueda retener.
export function isValidDeposit(amount: number): boolean {
  return amount === 0 || isChargeable(amount);
}

// Una fianza de menos de 0,50 € (objetos publicados antes de esta validación) no se retiene
// nunca, así que no se enseña: la ficha y el desglose dicen «Sin fianza».
export function shownDeposit(deposit: Prisma.Decimal): string {
  return deposit.gte(MIN_CHARGE_EUROS) ? deposit.toFixed(2) : '0.00';
}
