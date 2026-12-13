import { apiRequest } from './apiClient';
import type { Reservation } from './reservationService';

// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
// Bug #747: la API devuelve la solicitud entera (como en «Mis solicitudes»), no solo el estado.
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
export type DecidedReservation = Reservation;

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
