// Variable AUTH_RATE_LIMIT_MAX (bug #744). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTH_RATE_LIMIT_MAX,
  parseAuthRateLimitMax,
} from '../../src/config/env.js';

describe('AUTH_RATE_LIMIT_MAX', () => {
  it('por defecto deja 10 intentos', () => {
    expect(parseAuthRateLimitMax(undefined)).toBe(DEFAULT_AUTH_RATE_LIMIT_MAX);
    expect(parseAuthRateLimitMax('  ')).toBe(10);
  });

  it('acepta un número entero, y 0 para no limitar', () => {
    expect(parseAuthRateLimitMax(' 25 ')).toBe(25);
    expect(parseAuthRateLimitMax('0')).toBe(0);
  });

  it.each(['-1', '2.5', 'muchos'])('rechaza %s', (value) => {
    expect(() => parseAuthRateLimitMax(value)).toThrow(/AUTH_RATE_LIMIT_MAX/);
  });
});
