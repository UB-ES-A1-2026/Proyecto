// Etiqueta, color e icono de cada estado de una reserva: «Mis solicitudes» y la conversación de
// US-06.01 los comparten.
import type { IconName } from '../components/Icon';
import type { ReservationStatus } from '../services/reservationService';

export const statusLabels: Record<ReservationStatus, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
  expired: 'Caducada',
  paid: 'Pagada',
  in_progress: 'En curso',
  finished: 'Finalizada',
};

export type StatusStyle = { badge: string; icon: IconName };

export const statusStyles: Record<ReservationStatus, StatusStyle> = {
  pending: { badge: 'badge-warning', icon: 'hourglass_top' },
  accepted: { badge: 'badge-success', icon: 'check_circle' },
  rejected: { badge: 'badge-error', icon: 'cancel' },
  cancelled: { badge: 'badge-neutral', icon: 'do_not_disturb_on' },
  expired: { badge: 'badge-neutral', icon: 'schedule' },
  paid: { badge: 'badge-success', icon: 'payments' },
  in_progress: { badge: 'badge-success', icon: 'swap_horiz' },
  finished: { badge: 'badge-neutral', icon: 'task_alt' },
};

export const UNKNOWN_STATUS_STYLE: StatusStyle = { badge: 'badge-neutral', icon: 'info' };
