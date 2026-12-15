// Variables AUTH_RATE_LIMIT_* (bug #744). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTH_RATE_LIMIT_EMAIL_MAX,
  DEFAULT_AUTH_RATE_LIMIT_IP_EMAIL_MAX,
  DEFAULT_AUTH_RATE_LIMIT_MAX,
  DEFAULT_AUTH_SIGNUP_RATE_LIMIT_MAX,
  parseRateLimit,
} from '../../src/config/env.js';

describe('AUTH_RATE_LIMIT_*', () => {
  it('sin valor usa el de cada capa: 100 por IP, 100 altas por IP, 5 por IP y correo, 50 por correo', () => {
    expect(DEFAULT_AUTH_RATE_LIMIT_MAX).toBe(100);
    expect(DEFAULT_AUTH_SIGNUP_RATE_LIMIT_MAX).toBe(100);
    expect(DEFAULT_AUTH_RATE_LIMIT_IP_EMAIL_MAX).toBe(5);
    expect(DEFAULT_AUTH_RATE_LIMIT_EMAIL_MAX).toBe(50);
    expect(parseRateLimit('AUTH_RATE_LIMIT_MAX', undefined, 20)).toBe(20);
    expect(parseRateLimit('AUTH_RATE_LIMIT_MAX', '  ', 20)).toBe(20);
  });

  it('acepta un número entero, y 0 para no limitar', () => {
    expect(parseRateLimit('AUTH_RATE_LIMIT_MAX', ' 25 ', 20)).toBe(25);
    expect(parseRateLimit('AUTH_RATE_LIMIT_MAX', '0', 20)).toBe(0);
  });

  it.each(['-1', '2.5', 'muchos'])(
    'rechaza %s con el nombre de la variable',
    (value) => {
      expect(() =>
        parseRateLimit('AUTH_RATE_LIMIT_EMAIL_MAX', value, 50),
      ).toThrow(/AUTH_RATE_LIMIT_EMAIL_MAX/);
    },
  );
});
