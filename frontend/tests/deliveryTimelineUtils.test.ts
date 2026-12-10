import { describe, expect, it } from 'vitest';
import { formatHoursLeft, hasStarted, hoursUntilStart } from '../src/utils/deliveryTimeline';

describe('hoursUntilStart', () => {
  it('cuenta hasta las 00:00 del día de inicio en Madrid (invierno, UTC+1)', () => {
    // 8 dic 00:00 en Madrid = 7 dic 23:00 UTC; faltan 18 h desde las 05:00 UTC.
    expect(hoursUntilStart('2026-12-08', new Date('2026-12-07T05:00:00Z'))).toBe(18);
  });

  it('cuenta hasta las 00:00 del día de inicio en Madrid (verano, UTC+2)', () => {
    // 8 jul 00:00 en Madrid = 7 jul 22:00 UTC; faltan 10 h desde las 12:00 UTC.
    expect(hoursUntilStart('2026-07-08', new Date('2026-07-07T12:00:00Z'))).toBe(10);
  });

  it('redondea hacia abajo y acepta una fecha con hora', () => {
    // Faltan 17,5 h: se dice 17 h, nunca 18 h.
    expect(hoursUntilStart('2026-12-08T00:00:00.000Z', new Date('2026-12-07T05:30:00Z'))).toBe(17);
  });

  it('nunca da 24 h si falta menos de un día', () => {
    expect(hoursUntilStart('2026-12-08', new Date('2026-12-06T23:00:01Z'))).toBe(23);
  });

  it('devuelve null cuando falta menos de una hora', () => {
    expect(hoursUntilStart('2026-12-08', new Date('2026-12-07T22:30:00Z'))).toBeNull();
    expect(hoursUntilStart('2026-12-08', new Date('2026-12-07T22:00:00Z'))).toBe(1);
  });

  it('respeta el cambio de hora: el día del cambio (29 mar) empieza a las 23:00 UTC del 28', () => {
    expect(hoursUntilStart('2026-03-29', new Date('2026-03-28T13:00:00Z'))).toBe(10);
    // Y el día siguiente, ya en verano, a las 22:00 UTC del 29.
    expect(hoursUntilStart('2026-03-30', new Date('2026-03-29T12:00:00Z'))).toBe(10);
  });

  it.each([
    ['el inicio ya ha empezado', '2026-12-08', '2026-12-08T10:00:00Z'],
    ['justo en el inicio', '2026-12-08', '2026-12-07T23:00:00Z'],
    ['una fecha que no es válida', 'pronto', '2026-12-07T05:00:00Z'],
  ])('devuelve null si %s', (_, startDate, now) => {
    expect(hoursUntilStart(startDate, new Date(now))).toBeNull();
  });

  it('usa la fecha actual si no se le da otra', () => {
    expect(hoursUntilStart('2999-01-01')).toBeGreaterThan(24);
  });
});

describe('formatHoursLeft', () => {
  it('escribe las horas con su unidad', () => {
    expect(formatHoursLeft(18)).toBe('18 h');
  });
});

describe('hasStarted', () => {
  it('es cierto desde las 00:00 de Madrid del día de inicio', () => {
    expect(hasStarted('2026-12-08', new Date('2026-12-07T23:00:00Z'))).toBe(true);
    expect(hasStarted('2026-12-08', new Date('2026-12-07T22:59:59Z'))).toBe(false);
  });

  it('es falso si la fecha no es válida', () => {
    expect(hasStarted('pronto')).toBe(false);
  });
});
