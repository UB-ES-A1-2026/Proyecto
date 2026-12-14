// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// «Mis pagos» (US-07.02, #666): lo que ha pagado el arrendatario, con el contrato de Kai en #73.
import type { DepositStatus, ReservationStatus } from '@prisma/client';
import {
  findPaymentsOfRenter,
  type RenterPayment,
} from '../repositories/paymentHistoryRepository.js';

export interface PaymentHistoryEntry {
  id: string;
  reservationId: string;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  paidAt: Date;
  reservationStatus: ReservationStatus;
  rentalAmount: string;
  deliveryAmount: string;
  totalAmount: string;
  deposit: { amount: string; status: DepositStatus } | null;
  deliveryRefundAmount: string | null;
  cancellation: { penaltyAmount: string; refundAmount: string } | null;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Tarifa del rider devuelta al elegir otra entrega (US-05.05), igual que
// deliveryOffer.refundedDeliveryAmount de «Mis solicitudes».
function deliveryRefund({ reservation }: RenterPayment): string | null {
  const { delivery } = reservation;
  if (!delivery?.offeredAt || reservation.deliveryMode === 'rider') {
    return null;
  }
  return delivery.fee ? delivery.fee.toFixed(2) : null;
}

export function toPaymentHistoryEntry(
  payment: RenterPayment,
): PaymentHistoryEntry {
  const { reservation } = payment;
  // Suma con Decimal: 0,10 + 0,20 da 0,30.
  const total = payment.rentalAmount.plus(payment.deliveryAmount);
  // Cancelada sin fila en cancelacion (no eligió la otra entrega, US-05.05): se le devolvió todo.
  const cancellation =
    reservation.status !== 'cancelled'
      ? null
      : reservation.cancellation
        ? {
            penaltyAmount: reservation.cancellation.penaltyAmount.toFixed(2),
            refundAmount: reservation.cancellation.refundAmount.toFixed(2),
          }
        : { penaltyAmount: '0.00', refundAmount: total.toFixed(2) };

  return {
    id: payment.id,
    reservationId: reservation.id,
    item: reservation.item,
    startDate: toIsoDate(reservation.startDate),
    endDate: toIsoDate(reservation.endDate),
    // Bug #743: la fecha del cobro. Todos los cobrados la tienen (la migración rellenó los
    // anteriores); la de la solicitud solo por si faltara. Generado con asistencia de IA – revisado por Alex, 14/12/2026
    paidAt: payment.paidAt ?? payment.createdAt,
    reservationStatus: reservation.status,
    rentalAmount: payment.rentalAmount.toFixed(2),
    deliveryAmount: payment.deliveryAmount.toFixed(2),
    totalAmount: total.toFixed(2),
    deposit: payment.depositStatus
      ? {
          amount: payment.depositAmount.toFixed(2),
          status: payment.depositStatus,
        }
      : null,
    deliveryRefundAmount: deliveryRefund(payment),
    cancellation,
  };
}

// Solo lee lo que hay en la BD: no llama a la pasarela ni a los procesos de fianzas o caducidad.
export async function getPaymentHistory(
  renterId: string,
): Promise<PaymentHistoryEntry[]> {
  return (await findPaymentsOfRenter(renterId)).map(toPaymentHistoryEntry);
}
