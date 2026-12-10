// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import type { Reservation, ReservationStatus } from '../services/reservationService';

// Orden de «Recibidas» (US-04.08, #534): primero lo que hay que responder, luego lo activo y al
// final lo terminado.
const ACTIVE: ReservationStatus[] = ['accepted', 'paid', 'in_progress'];

function group(status: ReservationStatus): number {
  if (status === 'pending') return 0;
  return ACTIVE.includes(status) ? 1 : 2;
}

function time(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
}

// Pendientes: la que caduca antes primero. Resto de grupos: la más reciente primero. No modifica
// la lista de entrada.
export function sortReceived(reservations: Reservation[]): Reservation[] {
  return [...reservations].sort((a, b) => {
    const byGroup = group(a.status) - group(b.status);
    if (byGroup !== 0) return byGroup;
    if (a.status === 'pending') {
      const byExpiry = time(a.expiresAt) - time(b.expiresAt);
      if (byExpiry !== 0 && !Number.isNaN(byExpiry)) return byExpiry;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export function pendingCount(reservations: Reservation[]): number {
  return reservations.filter((reservation) => reservation.status === 'pending').length;
}

// «Tienes {n} solicitudes por responder.»; null si no hay ninguna.
export function pendingNotice(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? 'Tienes 1 solicitud por responder.'
    : `Tienes ${count} solicitudes por responder.`;
}
