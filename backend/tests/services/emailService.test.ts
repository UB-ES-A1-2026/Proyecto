// Envío de correos de mejor esfuerzo (US-06.04, #472).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/mailGateway.js', () => ({
  sendMail: vi.fn(async () => {}),
}));
vi.mock('../../src/repositories/reservationEmailRepository.js', () => ({
  findReservationForEmail: vi.fn(),
}));

import { findReservationForEmail } from '../../src/repositories/reservationEmailRepository.js';
import {
  SEND_TIMEOUT_MS,
  sendReservationEmail,
} from '../../src/services/emailService.js';
import { sendMail } from '../../src/services/mailGateway.js';

const reservation = {
  id: 'r1',
  startDate: new Date('2026-12-08'),
  endDate: new Date('2026-12-10'),
  item: {
    title: 'Taladro',
    owner: { username: 'ana', email: 'ana@rentit.test' },
  },
  renter: { username: 'bruno', email: 'bruno@rentit.test' },
};

beforeEach(() => {
  vi.mocked(sendMail).mockReset().mockResolvedValue(undefined);
  vi.mocked(findReservationForEmail).mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('sendReservationEmail', () => {
  it('con una reserva que no existe no envía nada ni lanza', async () => {
    vi.mocked(findReservationForEmail).mockResolvedValue(null);

    await expect(
      sendReservationEmail('accepted', 'x'),
    ).resolves.toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('si falla la lectura de la BD, lo registra y no lanza', async () => {
    vi.mocked(findReservationForEmail).mockRejectedValue(new Error('BD caída'));

    await expect(
      sendReservationEmail('returned', 'r1'),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('returned'),
      'BD caída',
    );
  });

  it('si falla el envío, lo registra sin la clave ni el contenido y no lanza', async () => {
    vi.mocked(findReservationForEmail).mockResolvedValue(reservation);
    vi.mocked(sendMail).mockRejectedValue(new Error('Resend caído'));

    await expect(
      sendReservationEmail('received', 'r1'),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('manda «aceptada» al arrendatario y «entregada» y «devuelta» al propietario', async () => {
    vi.mocked(findReservationForEmail).mockResolvedValue(reservation);

    await sendReservationEmail('accepted', 'r1');
    await sendReservationEmail('received', 'r1');
    await sendReservationEmail('returned', 'r1');

    const recipients = vi
      .mocked(sendMail)
      .mock.calls.map(([m]) => [m.kind, m.to, m.recipientUsername]);
    expect(recipients).toEqual([
      ['accepted', 'bruno@rentit.test', 'bruno'],
      ['received', 'ana@rentit.test', 'ana'],
      ['returned', 'ana@rentit.test', 'ana'],
    ]);
  });
});

describe('límite de tiempo del envío', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('si el envío no termina, se corta a los 5 s, se registra y no lanza', async () => {
    vi.useFakeTimers();
    vi.mocked(findReservationForEmail).mockResolvedValue(reservation);
    vi.mocked(sendMail).mockReturnValue(new Promise<void>(() => {}));

    const done = sendReservationEmail('accepted', 'r1');
    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
    await expect(done).resolves.toBeUndefined();

    expect(SEND_TIMEOUT_MS).toBe(5000);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('accepted'),
      'tiempo agotado',
    );
  });

  it('si el envío termina a tiempo, no deja el temporizador pendiente', async () => {
    vi.useFakeTimers();
    vi.mocked(findReservationForEmail).mockResolvedValue(reservation);

    await sendReservationEmail('accepted', 'r1');

    expect(vi.getTimerCount()).toBe(0);
    expect(console.error).not.toHaveBeenCalled();
  });
});
