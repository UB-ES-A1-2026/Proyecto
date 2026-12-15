// Tipos y errores comunes de la pasarela de pago (US-07.01, T10 #285).
// Generado con asistencia de IA (Claude) – revisado por Maxim Jaume, 17/11/2026
import type { Prisma } from '@prisma/client';

export type RefundKind = 'delivery_fee';

export class PaymentDeclinedError extends Error {}

// El banco pide verificar el pago (3D Secure): el navegador debe llamar a
// stripe.handleNextAction({ clientSecret }) y repetir la solicitud con paymentIntentId.
export class PaymentActionRequiredError extends Error {
  constructor(
    readonly clientSecret: string,
    readonly paymentIntentId: string,
  ) {
    super('Tu banco pide verificar el pago.');
  }
}

// Fallo de la pasarela que no es un rechazo del banco (red, configuración, Stripe caído).
export class PaymentGatewayError extends Error {}

// El PaymentIntent no existe (o no es de esta cuenta).
export class PaymentNotFoundError extends Error {}

// Estado de un bloqueo ya hecho, para comprobarlo en el segundo paso de 3D Secure.
export interface AuthorizationInfo {
  reference: string;
  status: 'requires_capture' | 'requires_action' | 'other';
  amountCents: number;
  currency: string;
  metadata: Record<string, string>;
}

export interface PaymentGateway {
  authorize(
    amountCents: number,
    confirmationTokenId: string,
    metadata: Record<string, string>,
  ): Promise<{ reference: string }>;
  getAuthorization(paymentIntentId: string): Promise<AuthorizationInfo>;
  capture(reference: string): Promise<void>;
  release(reference: string): Promise<void>;
  // Tarea #781: soltar el bloqueo de una ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Como release, pero si el PaymentIntent ya está cobrado lo reembolsa entero. Para la ampliación
  // (US-04.10): el cobro va dentro de la transacción de aceptar y, si cobra y falla el commit, sigue
  // pendiente con el dinero cobrado; rechazarla o caducarla tiene que devolverlo.
  releaseOrRefund(reference: string): Promise<void>;
  // `kind` distingue un reembolso parcial de otro con el mismo importe en el mismo PaymentIntent
  // (p. ej. la tarifa del rider de US-05.05): entra en la clave de idempotencia y en la búsqueda
  // de un reembolso ya hecho.
  refund(
    reference: string,
    amountCents?: number,
    kind?: RefundKind,
  ): Promise<void>;
  authorizeDeposit(
    rentalReference: string,
    amountCents: number,
    options: DepositOptions,
  ): Promise<{ reference: string }>;
}

// purpose 'incident': el cobro que ordena el admin al resolver una incidencia (US-11.04). Lleva su
// propia clave de idempotencia para no chocar con la del cobro automático de la fianza.
// Tarea #775: 'return_fee', la tarifa de la devolución con rider que paga el arrendatario al
// entregarse (US-10.05, #734). Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #778: purpose 'extension'. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// purpose 'extension': el bloqueo de una ampliación del alquiler (US-04.06, #65), siempre sin cobrar;
// su clave de idempotencia es la de la ampliación, así que pedir otra con la misma fecha no choca.
export type DepositOptions =
  | { capture: boolean; purpose?: 'incident' | 'return_fee' }
  | { capture: false; purpose: 'extension'; extensionId: string };

// Importe de la BD (DECIMAL(10,2)) a céntimos enteros, sin pasar por coma flotante.
export function toCents(amount: Prisma.Decimal): number {
  return amount.times(100).toDecimalPlaces(0).toNumber();
}
