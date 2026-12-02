// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
import { apiRequest } from './apiClient';
import type { ReservationDelivery } from './deliveryService';
import type { Incident } from './incidentService';

// «expired» (Caducada): el propietario no respondió a tiempo y se liberó el importe bloqueado
// (pago al solicitar, US-07.01 #286).
export type ReservationStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'paid'
  | 'in_progress'
  | 'finished';

// Quién canceló una reserva, cuándo y con qué penalización (US-04.05, #309). Los importes llegan
// como texto porque Prisma serializa Decimal así.
export type Cancellation = {
  by: { id: string; username: string };
  at: string;
  penaltyPercent: number;
  penaltyAmount: string;
  refundAmount: string;
};

// Estado de la fianza que envía la API en «Mis solicitudes» (US-09.01, #456).
export type DepositStatus = 'pending' | 'held' | 'released' | 'charged' | 'collected' | 'returned';

export const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: 'Pendiente',
  held: 'Retenida',
  released: 'Liberada',
  charged: 'Ejecutada',
  // ADR 0003: para el usuario, la fianza cobrada de un alquiler largo también está «Retenida».
  collected: 'Retenida',
  returned: 'Devuelta',
};

export type Reservation = {
  id: string;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  totalPrice: string;
  // Pago al solicitar (US-07.01, #286). Opcionales hasta que el backend los envíe.
  // Fianza del objeto, como texto («15.00»).
  deposit?: string;
  // Coste de la entrega con rider (US-05.01). Mientras no venga, no hay entrega que pagar.
  deliveryAmount?: string;
  // Hasta cuándo puede responder el propietario a una solicitud pendiente (ISO).
  expiresAt?: string | null;
  status: ReservationStatus;
  renter: { id: string; username: string };
  owner: { id: string; username: string };
  createdAt: string;
  // Modo, hora y destino de la entrega (US-05.01, #282); null en las anteriores a la historia.
  delivery?: ReservationDelivery | null;
  // Valoración que la persona de la sesión ha hecho de esta reserva, o null si aún no la ha
  // valorado (US-08.01, #339).
  myRating: Rating | null;
  // Valoración que el propietario ha puesto al inquilino, para que la vea en «Enviadas», o null si
  // aún no lo ha valorado (US-08.02, #298 y #299).
  receivedRating: Rating | null;
  // Solo en las canceladas (US-04.05, #309). Opcional hasta que el backend (#308) lo envíe.
  cancellation?: Cancellation | null;
  // US-09.01 (#456). Opcionales hasta que el backend (PR #461) los envíe. La incidencia del
  // alquiler o null; si quien mira puede pulsar «Abrir incidencia» (solo el propietario); y la
  // fianza (null sin pago o sin fianza).
  incident?: Incident | null;
  canOpenIncident?: boolean;
  // US-09.05 (#469). Opcional hasta que el backend (S3-T13) lo envíe: si quien mira puede pulsar
  // «Ha vuelto en buen estado» (solo el propietario).
  canMarkGoodCondition?: boolean;
  depositStatus?: DepositStatus | null;
};

export type Rating = {
  score: number;
  comment: string | null;
  createdAt: string;
};

export type MyReservations = {
  sent: Reservation[];
  received: Reservation[];
};

export function getMyReservations(token: string): Promise<MyReservations> {
  return apiRequest<MyReservations>('/usuarios/me/reservas', { token });
}

// Lo que costaría cancelar hoy (GET /reservas/:id/cancelacion, contrato propuesto para #308).
// La penalización la calcula el backend, con la misma fecha de España con la que cancela.
export type CancellationPreview = {
  daysUntilStart: number;
  penaltyPercent: number;
  penaltyAmount: string;
  refundAmount: string;
  // Pendiente o aceptada sin pago: gratis.
  free: boolean;
  // Pendiente con el importe bloqueado: al cancelar se libera.
  releasesHold: boolean;
};

export function getCancellationPreview(token: string, id: string): Promise<CancellationPreview> {
  return apiRequest<CancellationPreview>(`/reservas/${encodeURIComponent(id)}/cancelacion`, {
    token,
  });
}

// Cancela la reserva (POST /reservas/:id/cancelar). Responde con la reserva «cancelled» y su
// `cancellation`. Errores: 403, 404, 409 (ya no se puede cancelar) y 502 (falló el reembolso: la
// reserva no cambia).
export function cancelReservation(token: string, id: string): Promise<Reservation> {
  return apiRequest<Reservation>(`/reservas/${encodeURIComponent(id)}/cancelar`, {
    method: 'POST',
    token,
  });
}

// El propietario dice que el objeto ha vuelto en buen estado (POST /reservas/:id/buen-estado, sin
// cuerpo; US-09.05, #469). Libera la fianza al momento y responde con la reserva actualizada, con
// la misma forma que en «Mis solicitudes». Errores: 403 (no es el propietario), 404, 409 (con
// incidencia, pasadas las 48 h o fianza ya liberada) y 502 (falló Stripe: nada cambia).
export function markGoodCondition(token: string, id: string): Promise<Reservation> {
  return apiRequest<Reservation>(`/reservas/${encodeURIComponent(id)}/buen-estado`, {
    method: 'POST',
    token,
  });
}
