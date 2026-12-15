// Cómo se ve cada aviso de la campana (US-06.03, mejora #717): su marca, su título corto y la hora
// relativa. Wireframe: docs/wireframes/US-06.03-notificaciones (pantalla 2).
// Mejora #717: lista compacta. Generado con asistencia de IA – revisado por Max, 13/12/2026
import type { IconName } from '../components/Icon';
import type { NotificationType } from '../services/notificationService';

export type NotificationKind = { title: string; icon: IconName };

const KINDS: Record<NotificationType, NotificationKind> = {
  request_received: { title: 'Nueva solicitud', icon: 'mail' },
  request_accepted: { title: 'Solicitud aceptada', icon: 'check_circle' },
  request_rejected: { title: 'Solicitud rechazada', icon: 'cancel' },
  request_cancelled: { title: 'Solicitud cancelada', icon: 'do_not_disturb_on' },
  delivery_status: { title: 'Entrega', icon: 'directions_bike' },
  rating_received: { title: 'Nueva valoración', icon: 'star' },
  incident_opened: { title: 'Incidencia abierta', icon: 'warning' },
  incident_resolved: { title: 'Incidencia resuelta', icon: 'task_alt' },
  delivery_no_rider: { title: 'Sin rider', icon: 'hourglass_top' },
  delivery_offered: { title: 'Otra entrega', icon: 'swap_horiz' },
  delivery_chosen: { title: 'Entrega elegida', icon: 'task_alt' },
  delivery_not_chosen: { title: 'Entrega sin elegir', icon: 'cancel' },
  deposit_released: { title: 'Fianza devuelta', icon: 'payments' },
  // Tarea #779: ampliación (US-04.06 y US-04.10). Generado con asistencia de IA – revisado por Max, 14/12/2026
  extension_requested: { title: 'Ampliación pedida', icon: 'event' },
  extension_accepted: { title: 'Ampliación aceptada', icon: 'check_circle' },
  extension_rejected: { title: 'Ampliación rechazada', icon: 'cancel' },
  // Tarea #765: verificación de identidad (US-01.5; las dos últimas las crea US-11.06). Generado con
  // asistencia de IA – revisado por Max, 14/12/2026
  verification_requested: { title: 'Verificación pedida', icon: 'id_card' },
  verification_approved: { title: 'Identidad verificada', icon: 'verified' },
  verification_rejected: { title: 'Verificación rechazada', icon: 'cancel' },
};

// Un tipo que la web todavía no conoce se enseña igual, con un título genérico.
const FALLBACK: NotificationKind = { title: 'Aviso', icon: 'notifications' };

export function notificationKind(type: string): NotificationKind {
  return Object.hasOwn(KINDS, type) ? KINDS[type as NotificationType] : FALLBACK;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTHS = [
  'ene.',
  'feb.',
  'mar.',
  'abr.',
  'may.',
  'jun.',
  'jul.',
  'ago.',
  'sept.',
  'oct.',
  'nov.',
  'dic.',
];

function startOfDay(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

// «ahora», «hace 5 min», «hace 3 h», «ayer» y, después, «25 nov.» («25 nov. 2025» si es de otro
// año), en la hora de quien lo mira.
export function formatRelativeTime(iso: string, now: number): string {
  const time = Date.parse(iso);
  const elapsed = now - time;
  if (elapsed < MINUTE) return 'ahora';
  if (elapsed < HOUR) return `hace ${Math.floor(elapsed / MINUTE)} min`;
  if (elapsed < DAY) return `hace ${Math.floor(elapsed / HOUR)} h`;
  const today = startOfDay(now);
  const yesterday = startOfDay(today - 1);
  if (time >= yesterday) return 'ayer';
  const date = new Date(time);
  const short = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === new Date(now).getFullYear()
    ? short
    : `${short} ${date.getFullYear()}`;
}
