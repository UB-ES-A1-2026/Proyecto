// Elegir la otra entrega que ofrece el propietario (US-05.05, #446, tarea #480). Funciones puras:
// cuándo se puede elegir, cuándo se cancela sola la reserva y qué dinero hay que mover.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
import { Prisma } from '@prisma/client';
import type {
  DeliveryMode,
  DeliveryStatus,
  DepositStatus,
  PaymentStatus,
  ReservationStatus,
} from '@prisma/client';
import { AppError } from '../errors/appError.js';
import type { GatewayCall } from './cancellationPolicy.js';
import { NO_RIDER_STATUSES } from './noRider.js';
import { toCents } from './paymentGateway.js';

export const NO_MODE_MESSAGE = 'Elige un modo de entrega.';
export const MODE_NOT_OFFERED_MESSAGE =
  'Ese modo no es uno de los que te ha ofrecido el propietario.';
export const NO_PICKUP_POINT_MESSAGE = 'Elige un punto de recogida.';

// Lo que hace falta leer de la reserva para decidir.
export interface ChoiceState {
  status: ReservationStatus;
  deliveryMode: DeliveryMode | null;
  startDate: Date;
  delivery: {
    status: DeliveryStatus;
    riderId: string | null;
    offeredAt: Date | null;
    offeredModes: DeliveryMode[];
  } | null;
}

export interface ChoiceSnapshot extends ChoiceState {
  payment: {
    status: PaymentStatus;
    rentalAmount: Prisma.Decimal;
    deliveryAmount: Prisma.Decimal;
    depositStatus: DepositStatus | null;
    rentalReference: string | null;
    depositReference: string | null;
  } | null;
}

// Por qué no se puede elegir: no hay oferta pendiente (o ya se eligió), la reserva ya empezó o
// está cancelada.
export type ChoiceRefusal = 'no_offer' | 'started' | 'cancelled';

const CLOSED_STATUSES: readonly ReservationStatus[] = [
  'cancelled',
  'rejected',
  'expired',
];
const STARTED_STATUSES: readonly ReservationStatus[] = [
  'in_progress',
  'finished',
];

// ¿Hay una oferta que elegir? Aceptada o pagada, por rider, sin rider y con modos ofrecidos. Con
// la oferta ya elegida, el modo deja de ser «rider» (la oferta se conserva, para que el propietario
// vea qué se ha elegido), así que deja de haber oferta pendiente.
export function hasPendingOffer(reservation: ChoiceState): boolean {
  const { delivery } = reservation;
  return (
    NO_RIDER_STATUSES.includes(reservation.status) &&
    reservation.deliveryMode === 'rider' &&
    delivery !== null &&
    delivery.riderId === null &&
    delivery.offeredAt !== null &&
    delivery.offeredModes.length > 0
  );
}

// El arrendatario elige mientras no haya empezado el alquiler: hasta el propio día de inicio
// (a partir del día siguiente, la reserva se cancela sola). `today` es medianoche UTC del día de
// España.
export function choiceRefusal(
  reservation: ChoiceState,
  today: Date,
): ChoiceRefusal | null {
  if (CLOSED_STATUSES.includes(reservation.status)) return 'cancelled';
  if (STARTED_STATUSES.includes(reservation.status)) return 'started';
  if (!hasPendingOffer(reservation)) return 'no_offer';
  if (reservation.startDate < today) return 'started';
  return null;
}

// ¿Se cancela sola? Hay oferta sin elegir y el inicio ya ha pasado (decisión de Marc, 02/12).
export function isUnchosenDue(reservation: ChoiceState, today: Date): boolean {
  return (
    hasPendingOffer(reservation) &&
    reservation.delivery?.status === 'pending' &&
    reservation.startDate < today
  );
}

// El cuerpo de «elegir»: el modo (obligatorio) y el punto de recogida (solo con ese modo).
export function readChoiceBody(body: unknown): {
  mode: string;
  pickupPointId: string | null;
} {
  const { mode, pickupPointId } = (body ?? {}) as Record<string, unknown>;
  if (typeof mode !== 'string' || mode.trim() === '') {
    throw new AppError(400, NO_MODE_MESSAGE, 'mode');
  }
  return {
    mode,
    pickupPointId: typeof pickupPointId === 'string' ? pickupPointId : null,
  };
}

// Cancelación automática: el arrendatario recupera todo (alquiler, entrega y fianza), sin la
// penalización de US-04.05.
export interface UnchosenPlan {
  refundAmount: Prisma.Decimal;
  paymentStatus?: PaymentStatus;
  depositStatus?: DepositStatus;
  gatewayCalls: GatewayCall[];
}

export function planUnchosenCancellation(
  reservation: ChoiceSnapshot,
): UnchosenPlan {
  const { payment } = reservation;
  // Sin pago (flujo antiguo) o sin cobrar: no hay dinero que devolver.
  if (!payment || payment.status !== 'paid') {
    return { refundAmount: new Prisma.Decimal(0), gatewayCalls: [] };
  }

  const gatewayCalls: GatewayCall[] = [];
  let depositStatus: DepositStatus | undefined;
  // La fianza de los alquileres de un día está retenida (se suelta); la de los más largos, cobrada
  // (se devuelve); si aún no se había retenido, no hay nada que mover.
  switch (payment.depositStatus) {
    case 'held':
      depositStatus = 'released';
      if (payment.depositReference) {
        gatewayCalls.push({
          action: 'release',
          reference: payment.depositReference,
        });
      }
      break;
    case 'collected':
      depositStatus = 'returned';
      if (payment.depositReference) {
        gatewayCalls.push({
          action: 'refund',
          reference: payment.depositReference,
        });
      }
      break;
    case 'pending':
      depositStatus = 'released';
      break;
    default:
      break;
  }

  const refundAmount = payment.rentalAmount.plus(payment.deliveryAmount);
  // El reembolso del alquiler, lo último antes de confirmar.
  if (refundAmount.gt(0) && payment.rentalReference) {
    gatewayCalls.push({
      action: 'refund',
      reference: payment.rentalReference,
      amountCents: toCents(refundAmount),
    });
  }
  return {
    refundAmount,
    paymentStatus: refundAmount.gt(0) ? 'refunded' : undefined,
    depositStatus,
    gatewayCalls,
  };
}
