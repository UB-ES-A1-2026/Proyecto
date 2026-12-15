// «Mis pagos» (US-07.02, #657), con el contrato publicado en #73. Generado con asistencia de IA
// (Claude) – pendiente de revisar por Kai.
import { apiDownload, apiRequest } from './apiClient';
import type { DepositStatus, ReservationStatus } from './reservationService';

// Un pago ya cobrado de la persona con sesión. El dinero llega como texto con dos decimales
// («28.50»), como el resto de importes de la API.
export type PaymentRecord = {
  // Tarea #782 (US-04.10, #590): «extension» es una ampliación aceptada y cobrada, con su propia
  // entrada: su id es el de la ampliación, las fechas son los días de más y no tiene entrega, fianza
  // ni cancelación. Generado con asistencia de IA – revisado por Max, 14/12/2026
  kind: 'rental' | 'extension';
  id: string;
  reservationId: string;
  item: { id: string; title: string };
  // Fechas del alquiler, «YYYY-MM-DD».
  startDate: string;
  endDate: string;
  // Cuándo pagó (ISO).
  paidAt: string;
  reservationStatus: ReservationStatus;
  rentalAmount: string;
  deliveryAmount: string;
  // Alquiler + entrega: lo que se cobró. La fianza va aparte.
  totalAmount: string;
  // null si el objeto no tenía fianza.
  deposit: { amount: string; status: DepositStatus } | null;
  // Tarifa del rider devuelta al elegir otra entrega (US-05.05); null si no se devolvió nada.
  deliveryRefundAmount: string | null;
  // Solo en las reservas canceladas después de pagar.
  cancellation: { penaltyAmount: string; refundAmount: string } | null;
};

// GET /usuarios/me/pagos: del pago más reciente al más antiguo; [] sin pagos. 401 sin sesión.
export function getMyPayments(token: string): Promise<PaymentRecord[]> {
  return apiRequest<PaymentRecord[]>('/usuarios/me/pagos', { token });
}

// Tarea #762 (US-07.03, #594): GET /pagos/:id/recibo devuelve el PDF. 401 sin sesión, 403 si no es
// el arrendatario, 404 si no existe o no está cobrado. Generado con asistencia de IA – revisado por Max, 14/12/2026
export function downloadPaymentReceipt(token: string, paymentId: string): Promise<Blob> {
  return apiDownload(`/pagos/${encodeURIComponent(paymentId)}/recibo`, { token });
}
