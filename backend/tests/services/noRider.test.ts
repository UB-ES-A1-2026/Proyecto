// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
// Entrega sin rider (US-05.04, #479): la ventana de 24 h y los modos ofrecidos, sin BD.
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/errors/appError.js';
import {
  isNoRider,
  noRiderWindow,
  parseOfferedModes,
  type NoRiderCandidate,
} from '../../src/services/noRider.js';

// 2 de diciembre de 2026, 10:00 en España.
const NOW = new Date('2026-12-02T09:00:00.000Z');

function candidate(
  overrides: Partial<NoRiderCandidate> = {},
): NoRiderCandidate {
  return {
    status: 'paid',
    deliveryMode: 'rider',
    startDate: new Date('2026-12-03T00:00:00.000Z'),
    delivery: { riderId: null, offeredAt: null },
    ...overrides,
  };
}

describe('noRiderWindow', () => {
  it('va de hoy a mañana en España', () => {
    expect(noRiderWindow(NOW)).toEqual({
      from: '2026-12-02',
      to: '2026-12-03',
    });
  });

  it('usa el día de España: a las 00:30 allí todavía es ayer en UTC', () => {
    expect(noRiderWindow(new Date('2026-12-01T23:30:00.000Z'))).toEqual({
      from: '2026-12-02',
      to: '2026-12-03',
    });
  });

  it('cruza el fin de mes', () => {
    expect(noRiderWindow(new Date('2026-12-31T12:00:00.000Z'))).toEqual({
      from: '2026-12-31',
      to: '2027-01-01',
    });
  });
});

describe('isNoRider', () => {
  it('es verdad con la solicitud pagada, por rider, sin rider y que empieza mañana', () => {
    expect(isNoRider(candidate(), NOW)).toBe(true);
  });

  it('también con la aceptada y con inicio hoy', () => {
    expect(
      isNoRider(
        candidate({
          status: 'accepted',
          startDate: new Date('2026-12-02T00:00:00.000Z'),
        }),
        NOW,
      ),
    ).toBe(true);
  });

  it('no con más de 24 h de margen', () => {
    expect(
      isNoRider(
        candidate({ startDate: new Date('2026-12-04T00:00:00.000Z') }),
        NOW,
      ),
    ).toBe(false);
  });

  it('no si ya empezó', () => {
    expect(
      isNoRider(
        candidate({ startDate: new Date('2026-12-01T00:00:00.000Z') }),
        NOW,
      ),
    ).toBe(false);
  });

  it.each(['pending', 'cancelled', 'in_progress', 'finished'] as const)(
    'no en una solicitud %s',
    (status) => {
      expect(isNoRider(candidate({ status }), NOW)).toBe(false);
    },
  );

  it('no si no es por rider o no tiene entrega', () => {
    expect(isNoRider(candidate({ deliveryMode: 'home' }), NOW)).toBe(false);
    expect(isNoRider(candidate({ deliveryMode: null }), NOW)).toBe(false);
    expect(isNoRider(candidate({ delivery: null }), NOW)).toBe(false);
  });

  it('no con rider asignado ni con otra entrega ya ofrecida', () => {
    expect(
      isNoRider(
        candidate({ delivery: { riderId: 'u9', offeredAt: null } }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isNoRider(
        candidate({ delivery: { riderId: null, offeredAt: NOW } }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe('parseOfferedModes', () => {
  it.each([[['home']], [['pickup_point']], [['home', 'pickup_point']]])(
    'acepta %j',
    (modes) => {
      expect(parseOfferedModes({ modes })).toEqual(modes);
    },
  );

  it.each([
    [undefined],
    [null],
    [{}],
    [{ modes: [] }],
    [{ modes: 'home' }],
    [{ modes: ['rider'] }],
    [{ modes: ['home', 'rider'] }],
    [{ modes: ['home', 'home'] }],
    [{ modes: ['volando'] }],
    [{ modes: [1] }],
  ])('rechaza %j con el 400 de «modes»', (body) => {
    expect(() => parseOfferedModes(body)).toThrow(AppError);
    try {
      parseOfferedModes(body);
    } catch (error) {
      expect(error).toMatchObject({
        status: 400,
        message: 'Elige al menos un modo de entrega.',
        field: 'modes',
      });
    }
  });
});
