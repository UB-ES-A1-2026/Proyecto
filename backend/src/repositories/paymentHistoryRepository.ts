// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { prisma } from './prisma.js';

// Historial de pagos del arrendatario (US-07.02, #666): solo lo cobrado (pagado o reembolsado) de
// las reservas en que es arrendatario, del cobro más reciente al más antiguo. Solo lee: nunca las
// referencias de Stripe.
export function findPaymentsOfRenter(renterId: string) {
  return prisma.payment.findMany({
    where: {
      status: { in: ['paid', 'refunded'] },
      reservation: { renterId },
    },
    // Bug #743: del cobro más reciente al más antiguo (antes, por la fecha de la solicitud).
    // Generado con asistencia de IA – revisado por Alex, 14/12/2026
    orderBy: [
      { paidAt: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
      { id: 'asc' },
    ],
    select: {
      id: true,
      rentalAmount: true,
      deliveryAmount: true,
      depositAmount: true,
      depositStatus: true,
      createdAt: true,
      paidAt: true,
      reservation: {
        select: {
          id: true,
          startDate: true,
          endDate: true,
          status: true,
          deliveryMode: true,
          item: { select: { id: true, title: true } },
          delivery: { select: { offeredAt: true, fee: true } },
          cancellation: {
            select: { penaltyAmount: true, refundAmount: true },
          },
          // Tarea #781: la fecha de fin original del alquiler es la anterior a su primera ampliación
          // aceptada (US-04.10, #590).
          extensions: {
            where: { status: 'accepted' },
            orderBy: { previousEndDate: 'asc' },
            take: 1,
            select: { previousEndDate: true },
          },
        },
      },
    },
  });
}

export type RenterPayment = Awaited<
  ReturnType<typeof findPaymentsOfRenter>
>[number];

// Tarea #781: ampliaciones cobradas en «Mis pagos». Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Las ampliaciones aceptadas (cobradas) de las reservas en que es arrendatario (US-04.10, #590). Nunca
// la referencia del cobro.
export function findAcceptedExtensionsOfRenter(renterId: string) {
  return prisma.rentalExtension.findMany({
    where: { status: 'accepted', reservation: { renterId } },
    select: {
      id: true,
      previousEndDate: true,
      newEndDate: true,
      amount: true,
      respondedAt: true,
      createdAt: true,
      reservation: {
        select: {
          id: true,
          status: true,
          item: { select: { id: true, title: true } },
        },
      },
    },
  });
}

// Tarea #761: el pago de un recibo (US-07.03, #594). Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Va por pago.id, nunca por «el pago de la reserva» (US-04.10 creará pagos extra de la misma
// reserva). Lleva lo mismo que «Mis pagos» y además el estado, el arrendatario y los nombres de
// usuario del arrendatario y del propietario. Solo lee: nunca las referencias de Stripe.
export function findPaymentForReceipt(paymentId: string) {
  return prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      rentalAmount: true,
      deliveryAmount: true,
      depositAmount: true,
      depositStatus: true,
      createdAt: true,
      // Bug #743: la fecha del cobro, como «Mis pagos». Generado con asistencia de IA – revisado por Alex, 14/12/2026
      paidAt: true,
      reservation: {
        select: {
          id: true,
          renterId: true,
          startDate: true,
          endDate: true,
          status: true,
          deliveryMode: true,
          renter: { select: { username: true } },
          item: {
            select: {
              id: true,
              title: true,
              owner: { select: { username: true } },
            },
          },
          delivery: { select: { offeredAt: true, fee: true } },
          cancellation: {
            select: { penaltyAmount: true, refundAmount: true },
          },
          // Las fechas originales del recibo (como «Mis pagos»): la de fin de antes de la primera
          // ampliación aceptada (US-04.10, #590). Generado con asistencia de IA – pendiente de revisar por Kai.
          extensions: {
            where: { status: 'accepted' },
            orderBy: { previousEndDate: 'asc' },
            take: 1,
            select: { previousEndDate: true },
          },
        },
      },
    },
  });
}

export type RenterExtensionPayment = Awaited<
  ReturnType<typeof findAcceptedExtensionsOfRenter>
>[number];

export type ReceiptPayment = NonNullable<
  Awaited<ReturnType<typeof findPaymentForReceipt>>
>;
