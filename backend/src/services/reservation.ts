// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 02/11/2026
import type { CancellationReason, ReservationStatus } from '@prisma/client';
import type { ReservationWithDetail } from '../repositories/detailIncludes.js';
import { shownDeposit } from './paymentLimits.js';
import {
  buildDeliveryView,
  type DeliveryView,
  type DeliveryViewer,
} from './deliveryView.js';

// Representación de una reserva en la API: la devuelven POST /api/reservas (#120),
// GET /api/usuarios/me/reservas (#123) y aceptar/rechazar (#125). De las personas solo salen
// id y username, nunca el correo.

// Quién canceló la reserva, cuándo y con qué penalización (US-04.05, #308). Los importes, como
// texto con 2 decimales, igual que el resto de la API.
export interface CancellationDetail {
  by: { id: string; username: string };
  at: Date;
  penaltyPercent: number;
  penaltyAmount: string;
  refundAmount: string;
}

export interface ReservationDetail {
  id: string;
  // Tarea #778: dailyPrice, con 2 decimales, para «Pedir más días» (US-04.06). Generado con asistencia de IA – revisado por Alex, 14/12/2026
  item: { id: string; title: string; dailyPrice: string };
  startDate: string;
  endDate: string;
  totalPrice: string;
  // Fianza del objeto y coste de la entrega (US-07.01, #72): para el desglose antes de pagar.
  deposit: string;
  deliveryAmount: string;
  status: ReservationStatus;
  // Hasta cuándo puede responder el propietario; null si ya no está pendiente.
  expiresAt: Date | null;
  // Por qué se canceló sin que lo pidiera nadie (US-11.03); null en el resto.
  cancellationReason: CancellationReason | null;
  renter: { id: string; username: string };
  owner: { id: string; username: string };
  // null en las reservas anteriores a US-05.01 (#281), que no tienen modo de entrega.
  delivery: DeliveryView | null;
  createdAt: Date;
  // null salvo en las canceladas con su fila de cancelación.
  cancellation: CancellationDetail | null;
}

// «AAAA-MM-DD»: la columna es DATE y Prisma la devuelve como medianoche en UTC.
function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// `viewer` es quien pide la reserva y decide qué direcciones de la entrega salen (US-05.01, #281).
export function toReservationDetail(
  reservation: ReservationWithDetail,
  viewer: DeliveryViewer,
): ReservationDetail {
  const { delivery } = reservation;

  return {
    id: reservation.id,
    item: {
      id: reservation.item.id,
      title: reservation.item.title,
      dailyPrice: reservation.item.dailyPrice.toFixed(2),
    },
    startDate: toIsoDate(reservation.startDate),
    endDate: toIsoDate(reservation.endDate),
    totalPrice: reservation.totalPrice.toFixed(2),
    // Bug #742: la fianza que no se retiene (menos de 0,50 €) no sale en el desglose.
    deposit: shownDeposit(reservation.item.deposit),
    // Sin pago (reservas del flujo antiguo) o sin entrega todavía (US-05.01): 0.
    deliveryAmount: reservation.payment
      ? reservation.payment.deliveryAmount.toFixed(2)
      : '0.00',
    status: reservation.status,
    expiresAt: reservation.status === 'pending' ? reservation.expiresAt : null,
    cancellationReason: reservation.cancellationReason,
    renter: reservation.renter,
    owner: reservation.item.owner,
    delivery: buildDeliveryView({
      mode: reservation.deliveryMode,
      status: reservation.status,
      viewer,
      slot: delivery?.slot ?? null,
      pickupPoint: delivery?.pickupPoint
        ? {
            id: delivery.pickupPoint.id,
            name: delivery.pickupPoint.name,
            address: delivery.pickupPoint.address,
            neighborhood: delivery.pickupPoint.neighborhood,
          }
        : null,
      fee: delivery?.fee?.toFixed(2) ?? null,
      deliveryNeighborhood: delivery?.deliveryNeighborhood ?? null,
      deliveryAddress: delivery?.deliveryAddress ?? null,
      ownerAddress: reservation.item.address,
    }),
    createdAt: reservation.createdAt,
    cancellation:
      reservation.status === 'cancelled' && reservation.cancellation
        ? {
            by: reservation.cancellation.cancelledBy,
            at: reservation.cancellation.cancelledAt,
            penaltyPercent: reservation.cancellation.penaltyPercent,
            penaltyAmount: reservation.cancellation.penaltyAmount.toFixed(2),
            refundAmount: reservation.cancellation.refundAmount.toFixed(2),
          }
        : null,
  };
}
