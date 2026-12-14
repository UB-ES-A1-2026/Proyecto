// Tarea #761: recibo en PDF de un pago (US-07.03, #594), con el contrato publicado en la historia.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DepositStatus, PaymentStatus } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  findPaymentForReceipt,
  type ReceiptPayment,
} from '../repositories/paymentHistoryRepository.js';
import { toPaymentHistoryEntry } from './paymentHistoryService.js';
import { buildPdf, wrapText, type PdfLine } from './receiptPdf.js';

export const RECEIPT_NOT_FOUND_MESSAGE = 'No hemos encontrado este pago.';
export const RECEIPT_FORBIDDEN_MESSAGE =
  'Solo el arrendatario de este pago puede descargar su recibo.';

// Los mismos pagos que «Mis pagos»: solo lo cobrado.
const RECEIPT_STATUSES: readonly PaymentStatus[] = ['paid', 'refunded'];

// Las mismas etiquetas que DEPOSIT_STATUS_LABELS del front.
const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: 'Pendiente',
  held: 'Retenida',
  released: 'Liberada',
  charged: 'Ejecutada',
  collected: 'Retenida',
  returned: 'Devuelta',
};

const LEFT = 56;
const RIGHT = 539;
const AMOUNT_X = 300;
const LINE_HEIGHT = 16;
const TEXT_SIZE = 11;
const TITLE_WIDTH = 70;

const euros = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
});
const madridDate = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

// «28,50 €» con un espacio normal (Intl pone uno duro) para que el texto del PDF se pueda buscar.
function formatEuros(amount: string): string {
  return euros.format(Number(amount)).replace(/\s/g, ' ');
}

// «AAAA-MM-DD» → «dd/mm/aaaa». Las fechas del alquiler son días, sin hora.
function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

// Un instante → «dd/mm/aaaa» en hora de España.
function formatMadridDate(date: Date): string {
  return madridDate.format(date);
}

// 8 primeros caracteres del id del pago en mayúsculas; nunca las referencias de Stripe.
export function receiptReference(paymentId: string): string {
  return paymentId.slice(0, 8).toUpperCase();
}

// Las líneas del recibo, de arriba abajo (función pura). Los importes salen de
// toPaymentHistoryEntry: son los mismos que en «Mis pagos».
export function receiptLines(
  payment: ReceiptPayment,
  generatedAt: Date,
): PdfLine[] {
  const entry = toPaymentHistoryEntry(payment);
  const { reservation } = payment;
  const lines: PdfLine[] = [];
  let y = 780;

  const text = (value: string, bold = false, size = TEXT_SIZE) => {
    lines.push({ text: value, x: LEFT, y, size, bold });
    y -= LINE_HEIGHT;
  };
  const amount = (label: string, value: string, bold = false) => {
    lines.push({ text: label, x: LEFT, y, size: TEXT_SIZE, bold });
    lines.push({
      text: formatEuros(value),
      x: AMOUNT_X,
      y,
      size: TEXT_SIZE,
      bold,
    });
    y -= LINE_HEIGHT;
  };
  const rule = () => {
    y += 4;
    lines.push({ line: [LEFT, y, RIGHT, y] });
    y -= LINE_HEIGHT;
  };

  text('Rentit', true, 22);
  y -= 12;
  text('Recibo de pago', true, 14);
  y -= 4;
  text(`Referencia: ${receiptReference(payment.id)}`);
  // Bug #743: la fecha del cobro (paidAt, o la de la solicitud si faltara), la misma que «Mis pagos».
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  text(`Fecha del pago: ${formatMadridDate(entry.paidAt)}`);
  rule();

  text(`Arrendatario: ${reservation.renter.username}`);
  text(`Propietario: ${reservation.item.owner.username}`);
  for (const line of wrapText(`Objeto: ${entry.item.title}`, TITLE_WIDTH)) {
    text(line);
  }
  text(
    `Fechas del alquiler: del ${formatDay(entry.startDate)} al ${formatDay(entry.endDate)}`,
  );
  rule();

  text('Desglose', true);
  amount('Alquiler', entry.rentalAmount);
  amount('Entrega', entry.deliveryAmount);
  amount('Total', entry.totalAmount, true);
  y -= 6;
  text(
    entry.deposit
      ? `Fianza: ${formatEuros(entry.deposit.amount)} · ${DEPOSIT_STATUS_LABELS[entry.deposit.status]}`
      : 'Sin fianza',
  );
  if (entry.deliveryRefundAmount) {
    text(
      `Te devolvimos ${formatEuros(entry.deliveryRefundAmount)} de la entrega por rider.`,
    );
  }
  if (entry.cancellation) {
    y -= 6;
    text('Reserva cancelada', true);
    amount('Penalización', entry.cancellation.penaltyAmount);
    amount('Reembolso', entry.cancellation.refundAmount);
  }
  rule();

  text(
    `Recibo generado por Rentit el ${formatMadridDate(generatedAt)}. Sin IVA ni datos fiscales: es un recibo de la demo.`,
    false,
    9,
  );
  return lines;
}

export interface PaymentReceipt {
  filename: string;
  pdf: Buffer;
}

// Solo lee: no llama a la pasarela ni a los procesos de fianzas ni cambia nada en la BD.
// El 403 se comprueba antes que el estado, para no dar pistas del estado de un pago ajeno.
export async function getPaymentReceipt(
  paymentId: string,
  userId: string,
  now: Date = new Date(),
): Promise<PaymentReceipt> {
  const payment = await findPaymentForReceipt(paymentId);
  if (!payment) {
    throw new AppError(404, RECEIPT_NOT_FOUND_MESSAGE);
  }
  if (payment.reservation.renterId !== userId) {
    throw new AppError(403, RECEIPT_FORBIDDEN_MESSAGE);
  }
  if (!RECEIPT_STATUSES.includes(payment.status)) {
    throw new AppError(404, RECEIPT_NOT_FOUND_MESSAGE);
  }
  return {
    filename: `recibo-rentit-${receiptReference(payment.id)}.pdf`,
    pdf: buildPdf(receiptLines(payment, now)),
  };
}
