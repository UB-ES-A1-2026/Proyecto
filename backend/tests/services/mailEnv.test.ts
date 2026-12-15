// Variables de entorno del correo (US-06.04, #472).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_URL,
  DEFAULT_MAIL_FROM,
  parseAppUrl,
  parseMailFrom,
  parseResendApiKey,
} from '../../src/config/env.js';

describe('RESEND_API_KEY', () => {
  it('es opcional', () => {
    expect(parseResendApiKey(undefined)).toBeUndefined();
    expect(parseResendApiKey('   ')).toBeUndefined();
  });

  it('acepta claves que empiezan por re_ y recorta espacios', () => {
    expect(parseResendApiKey(' re_abc123 ')).toBe('re_abc123');
  });

  it('rechaza otras claves sin repetir su valor', () => {
    expect(() => parseResendApiKey('sk_test_secreto')).toThrow(/re_/);
    expect(() => parseResendApiKey('sk_test_secreto')).not.toThrow(/secreto/);
  });
});

describe('MAIL_FROM', () => {
  it('por defecto usa el remitente de pruebas de Resend', () => {
    expect(parseMailFrom(undefined)).toBe(DEFAULT_MAIL_FROM);
    expect(parseMailFrom('  ')).toBe('Rentit <onboarding@resend.dev>');
  });

  it('usa el valor indicado', () => {
    expect(parseMailFrom('Rentit <avisos@rentit.es>')).toBe(
      'Rentit <avisos@rentit.es>',
    );
  });
});

describe('APP_URL', () => {
  it('por defecto apunta al frontend local', () => {
    expect(parseAppUrl(undefined)).toBe(DEFAULT_APP_URL);
    expect(DEFAULT_APP_URL).toBe('http://localhost:5173');
  });

  it('quita la barra final', () => {
    expect(parseAppUrl('https://rentit.vercel.app/')).toBe(
      'https://rentit.vercel.app',
    );
    expect(parseAppUrl('http://localhost:5173')).toBe('http://localhost:5173');
  });

  it('rechaza lo que no es un origen HTTP o HTTPS', () => {
    expect(() => parseAppUrl('rentit')).toThrow(/APP_URL/);
    expect(() => parseAppUrl('ftp://rentit.es')).toThrow(/APP_URL/);
    expect(() => parseAppUrl('https://rentit.es/app')).toThrow(/APP_URL/);
  });
});
