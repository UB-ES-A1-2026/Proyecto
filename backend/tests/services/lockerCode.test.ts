import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/repositories/prisma.js';
import { startLockerAttempt } from '../../src/services/lockerAttempts.js';
import {
  formatLockerCode,
  generateLockerCode,
  normalizeLockerCode,
} from '../../src/services/lockerCode.js';
import { resetDb } from '../helpers/db.js';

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
  beforeEach(async () => {
    await resetDb();
  });

  async function pointId() {
    return (await prisma.pickupPoint.findFirstOrThrow()).id;
  }

  // Un fallo: se apunta el intento y se queda.
  async function fail(ip: string, point: string, now: Date) {
    return (await startLockerAttempt(ip, point, now)).allowed;
  }

  it('bloquea al sexto intento en 10 minutos, por IP y armario, hasta que salen de la ventana', async () => {
    const [a, b] = (await prisma.pickupPoint.findMany({ take: 2 })).map(
      ({ id }) => id,
    );
    const start = new Date('2026-12-14T10:00:00Z');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(await fail('1.1.1.1', a, start)).toBe(true);
    }

    expect(await fail('1.1.1.1', a, start)).toBe(false);
    expect(await fail('2.2.2.2', a, start)).toBe(true);
    expect(await fail('1.1.1.1', b, start)).toBe(true);
    const later = new Date(start.getTime() + 10 * MINUTE_MS);
    expect(await fail('1.1.1.1', a, later)).toBe(true);
  });

  it('un acierto quita su intento y los fallos de hace más de 10 minutos ya no cuentan', async () => {
    const point = await pointId();
    const start = new Date('2026-12-14T10:00:00Z');
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await fail('1.1.1.1', point, start);
    }
    const success = await startLockerAttempt('1.1.1.1', point, start);
    await success.succeeded();
    expect(await prisma.lockerAttempt.count()).toBe(4);

    const later = new Date(start.getTime() + 10 * MINUTE_MS);
    expect(await fail('1.1.1.1', point, later)).toBe(true);
    expect(await prisma.lockerAttempt.count()).toBe(1);
  });
});
