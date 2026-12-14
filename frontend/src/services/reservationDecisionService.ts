import { apiRequest } from './apiClient';
import type { Reservation } from './reservationService';

// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
// Bug #747: la API devuelve el detalle de la solicitud (`toReservationDetail`), no solo el estado, pero
// sin lo que añade la lista «Mis solicitudes» (valoraciones, incidencia, fianza, «otra entrega»…):
// eso lo aporta el refresco de la lista.
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
export type DecidedReservation = Pick<
  Reservation,
  | 'id'
  | 'item'
  | 'startDate'
  | 'endDate'
  | 'totalPrice'
  | 'deposit'
  | 'deliveryAmount'
  | 'status'
  | 'expiresAt'
  | 'cancellationReason'
  | 'renter'
  | 'owner'
  | 'delivery'
  | 'createdAt'
  | 'cancellation'
>;

export function acceptReservation(token: string, id: string): Promise<DecidedReservation> {
  return apiRequest<DecidedReservation>(`/reservas/${encodeURIComponent(id)}/aceptar`, {
    method: 'POST',
    token,
  });
}

export function rejectReservation(token: string, id: string): Promise<DecidedReservation> {
  return apiRequest<DecidedReservation>(`/reservas/${encodeURIComponent(id)}/rechazar`, {
    method: 'POST',
    token,
  });
}
