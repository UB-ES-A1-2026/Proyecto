import { beforeEach, describe, expect, it } from 'vitest';
import {
  isLockerBlocked,
  recordLockerFailure,
  resetLockerAttempts,
} from '../../src/services/lockerAttempts.js';
import {
  formatLockerCode,
  generateLockerCode,
  normalizeLockerCode,
} from '../../src/services/lockerCode.js';

// Código y límite de intentos del armario (US-05.07, #591 · tarea #668).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

const MINUTE_MS = 60 * 1000;

describe('código del armario', () => {
  it('genera 8 caracteres sin 0, O, 1 ni I', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(generateLockerCode()).toMatch(
        /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/,
      );
    }
  });

  it('se enseña como XXXX-XXXX y se normaliza lo que se escribe', () => {
    expect(formatLockerCode('K7PMQ2XD')).toBe('K7PM-Q2XD');
    expect(normalizeLockerCode(' k7pm - q2xd ')).toBe('K7PMQ2XD');
    expect(normalizeLockerCode('K7PM-Q2X0')).toBeNull();
    expect(normalizeLockerCode('K7PM-Q2X')).toBeNull();
    expect(normalizeLockerCode(42)).toBeNull();
  });
});

describe('límite de intentos', () => {
  beforeEach(() => resetLockerAttempts());

  it('bloquea al quinto fallo en 10 minutos durante 10 minutos, por IP y armario', () => {
    const start = new Date('2026-12-14T10:00:00Z');
    for (let attempt = 0; attempt < 4; attempt += 1) {
      recordLockerFailure('1.1.1.1', 'a', start);
    }
    expect(isLockerBlocked('1.1.1.1', 'a', start)).toBe(false);

    recordLockerFailure('1.1.1.1', 'a', start);

    expect(isLockerBlocked('1.1.1.1', 'a', start)).toBe(true);
    expect(isLockerBlocked('2.2.2.2', 'a', start)).toBe(false);
    expect(isLockerBlocked('1.1.1.1', 'b', start)).toBe(false);
    const later = new Date(start.getTime() + 10 * MINUTE_MS);
    expect(isLockerBlocked('1.1.1.1', 'a', later)).toBe(false);
  });

  it('los fallos de hace más de 10 minutos ya no cuentan', () => {
    const start = new Date('2026-12-14T10:00:00Z');
    for (let attempt = 0; attempt < 4; attempt += 1) {
      recordLockerFailure('1.1.1.1', 'a', start);
    }

    const later = new Date(start.getTime() + 10 * MINUTE_MS);
    recordLockerFailure('1.1.1.1', 'a', later);

    expect(isLockerBlocked('1.1.1.1', 'a', later)).toBe(false);
  });
});
