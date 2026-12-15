// Marca, título y hora relativa de los avisos de la campana (US-06.03, mejora #717).
// Generado con asistencia de IA – revisado por Max, 13/12/2026
import { describe, expect, it } from 'vitest';
import { formatRelativeTime, notificationKind } from '../src/utils/notifications';

// Las horas, en la de quien lo mira (como en la web): así no depende de la zona del CI.
function local(year: number, month: number, day: number, hours = 12, minutes = 0): number {
  return new Date(year, month - 1, day, hours, minutes).getTime();
}

function iso(time: number): string {
  return new Date(time).toISOString();
}

describe('notificationKind', () => {
  it.each([
    ['request_received', 'Nueva solicitud', 'mail'],
    ['request_accepted', 'Solicitud aceptada', 'check_circle'],
    ['request_rejected', 'Solicitud rechazada', 'cancel'],
    ['request_cancelled', 'Solicitud cancelada', 'do_not_disturb_on'],
    ['delivery_status', 'Entrega', 'directions_bike'],
    ['rating_received', 'Nueva valoración', 'star'],
    ['incident_opened', 'Incidencia abierta', 'warning'],
    ['incident_resolved', 'Incidencia resuelta', 'task_alt'],
    ['delivery_no_rider', 'Sin rider', 'hourglass_top'],
    ['delivery_offered', 'Otra entrega', 'swap_horiz'],
    ['delivery_chosen', 'Entrega elegida', 'task_alt'],
    ['delivery_not_chosen', 'Entrega sin elegir', 'cancel'],
    ['deposit_released', 'Fianza devuelta', 'payments'],
    // Tarea #779: ampliación (US-04.06 y US-04.10). Generado con asistencia de IA – revisado por Max, 14/12/2026
    ['extension_requested', 'Ampliación pedida', 'event'],
    ['extension_accepted', 'Ampliación aceptada', 'check_circle'],
    ['extension_rejected', 'Ampliación rechazada', 'cancel'],
    // Tarea #765: verificación de identidad (US-01.5). Revisado por Max, 14/12/2026
    ['verification_requested', 'Verificación pedida', 'id_card'],
    ['verification_approved', 'Identidad verificada', 'verified'],
    ['verification_rejected', 'Verificación rechazada', 'cancel'],
  ])('%s → «%s» con %s', (type, title, icon) => {
    expect(notificationKind(type)).toEqual({ title, icon });
  });

  it.each(['tipo_nuevo', '', 'toString', '__proto__'])(
    'un tipo que no conoce (%j) sale como «Aviso» con la campana',
    (type) => {
      expect(notificationKind(type)).toEqual({ title: 'Aviso', icon: 'notifications' });
    },
  );
});

describe('formatRelativeTime', () => {
  const now = local(2026, 12, 13, 18, 30);

  it('menos de un minuto: «ahora», también si el reloj va un poco por detrás', () => {
    expect(formatRelativeTime(iso(now), now)).toBe('ahora');
    expect(formatRelativeTime(iso(now - 59_000), now)).toBe('ahora');
    expect(formatRelativeTime(iso(now + 30_000), now)).toBe('ahora');
  });

  it('menos de una hora: «hace N min»', () => {
    expect(formatRelativeTime(iso(now - 60_000), now)).toBe('hace 1 min');
    expect(formatRelativeTime(iso(now - 5 * 60_000), now)).toBe('hace 5 min');
    expect(formatRelativeTime(iso(now - 59 * 60_000 - 59_000), now)).toBe('hace 59 min');
  });

  it('menos de un día: «hace N h»', () => {
    expect(formatRelativeTime(iso(now - 60 * 60_000), now)).toBe('hace 1 h');
    expect(formatRelativeTime(iso(local(2026, 12, 12, 19, 0)), now)).toBe('hace 23 h');
  });

  it('del día anterior y de hace más de 24 h: «ayer»', () => {
    expect(formatRelativeTime(iso(local(2026, 12, 12, 18, 0)), now)).toBe('ayer');
    expect(formatRelativeTime(iso(local(2026, 12, 12, 0, 0)), now)).toBe('ayer');
  });

  it('antes: la fecha corta, con el año si no es el actual', () => {
    expect(formatRelativeTime(iso(local(2026, 12, 11, 23, 59)), now)).toBe('11 dic.');
    expect(formatRelativeTime(iso(local(2026, 11, 25, 9, 30)), now)).toBe('25 nov.');
    expect(formatRelativeTime(iso(local(2026, 1, 1)), now)).toBe('1 ene.');
    expect(formatRelativeTime(iso(local(2025, 9, 3)), now)).toBe('3 sept. 2025');
  });

  it('a primera hora, lo de hace más de un día ya no es «ayer»', () => {
    const earlyMorning = local(2026, 12, 13, 0, 30);
    expect(formatRelativeTime(iso(local(2026, 12, 11, 23, 0)), earlyMorning)).toBe('11 dic.');
  });
});
