// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { describe, expect, it } from 'vitest';
import type { Reservation, ReservationStatus } from '../src/services/reservationService';
import { pendingCount, pendingNotice, sortReceived } from '../src/utils/receivedOrder';

function make(id: string, status: ReservationStatus, createdAt: string, expiresAt?: string) {
  return { id, status, createdAt, expiresAt: expiresAt ?? null } as Reservation;
}

const ids = (list: Reservation[]) => list.map((reservation) => reservation.id);

describe('sortReceived (US-04.08)', () => {
  it('pone primero las pendientes, de la que caduca antes a la que caduca después', () => {
    const sorted = sortReceived([
      make('late', 'pending', '2026-12-05T10:00:00Z', '2026-12-09T10:00:00Z'),
      make('paid', 'paid', '2026-12-06T10:00:00Z'),
      make('soon', 'pending', '2026-12-01T10:00:00Z', '2026-12-08T10:00:00Z'),
    ]);
    expect(ids(sorted)).toEqual(['soon', 'late', 'paid']);
  });

  it('después las activas y al final las terminadas, cada grupo de la más reciente a la más antigua', () => {
    const sorted = sortReceived([
      make('rejected', 'rejected', '2026-12-07T10:00:00Z'),
      make('accepted-old', 'accepted', '2026-12-01T10:00:00Z'),
      make('finished-old', 'finished', '2026-11-01T10:00:00Z'),
      make('in-progress', 'in_progress', '2026-12-04T10:00:00Z'),
      make('paid', 'paid', '2026-12-03T10:00:00Z'),
      make('expired', 'expired', '2026-11-20T10:00:00Z'),
      make('cancelled', 'cancelled', '2026-11-25T10:00:00Z'),
    ]);
    expect(ids(sorted)).toEqual([
      'in-progress',
      'paid',
      'accepted-old',
      'rejected',
      'cancelled',
      'expired',
      'finished-old',
    ]);
  });

  it('una pendiente sin caducidad va detrás de las que sí caducan, y empata por fecha de creación', () => {
    const sorted = sortReceived([
      make('none-old', 'pending', '2026-12-01T10:00:00Z'),
      make('none-new', 'pending', '2026-12-02T10:00:00Z'),
      make('dated', 'pending', '2026-11-01T10:00:00Z', '2026-12-09T10:00:00Z'),
    ]);
    expect(ids(sorted)).toEqual(['dated', 'none-new', 'none-old']);
  });

  it('no modifica la lista original', () => {
    const input = [
      make('a', 'finished', '2026-12-01T10:00:00Z'),
      make('b', 'pending', '2026-11-01T10:00:00Z'),
    ];
    sortReceived(input);
    expect(ids(input)).toEqual(['a', 'b']);
  });
});

describe('aviso de pendientes (US-04.08)', () => {
  it('cuenta solo las pendientes', () => {
    expect(
      pendingCount([
        make('a', 'pending', '2026-12-01T10:00:00Z'),
        make('b', 'paid', '2026-12-01T10:00:00Z'),
      ]),
    ).toBe(1);
  });

  it('plural, singular y nada', () => {
    expect(pendingNotice(3)).toBe('Tienes 3 solicitudes por responder.');
    expect(pendingNotice(1)).toBe('Tienes 1 solicitud por responder.');
    expect(pendingNotice(0)).toBeNull();
  });
});
