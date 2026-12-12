// Franjas de «Entrega por rider» (US-02.05, #613): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
import { describe, expect, it } from 'vitest';
import { formatRiderSlots, sortRiderSlots, validateDelivery } from '../src/utils/delivery';

const RIDER_ONLY = { homeDelivery: false, riderDelivery: true, pickupPointDelivery: false };

describe('formatRiderSlots (US-02.05)', () => {
  it.each([
    [['17:00-19:00', '19:00-21:00'], 'de 17:00 a 21:00'],
    [['09:00-11:00', '17:00-19:00', '19:00-21:00'], 'de 09:00 a 11:00 y de 17:00 a 21:00'],
    [
      ['19:00-21:00', '09:00-11:00', '13:00-15:00'],
      'de 09:00 a 11:00, de 13:00 a 15:00 y de 19:00 a 21:00',
    ],
    [['11:00-13:00'], 'de 11:00 a 13:00'],
  ])('%j → «%s»', (slots, text) => {
    expect(formatRiderSlots(slots)).toBe(text);
  });

  it('sin lista (objeto antiguo) las acepta todas', () => {
    expect(formatRiderSlots(undefined)).toBe('de 09:00 a 21:00');
    expect(formatRiderSlots(null)).toBe('de 09:00 a 21:00');
  });
});

describe('sortRiderSlots (US-02.05)', () => {
  it('ordena por la hora y descarta lo que no es una franja', () => {
    expect(sortRiderSlots(['19:00-21:00', 'asap', '09:00-11:00'])).toEqual([
      '09:00-11:00',
      '19:00-21:00',
    ]);
  });
});

describe('validateDelivery con franjas (US-02.05)', () => {
  it('con rider exige al menos una franja', () => {
    expect(validateDelivery(RIDER_ONLY, 'Carrer de Verdi, 12', [])).toEqual({
      riderSlots: 'Elige al menos una franja de entrega.',
    });
    expect(validateDelivery(RIDER_ONLY, 'Carrer de Verdi, 12', ['09:00-11:00'])).toEqual({});
  });

  it('sin rider no mira las franjas', () => {
    expect(
      validateDelivery({ ...RIDER_ONLY, riderDelivery: false, pickupPointDelivery: true }, '', []),
    ).toEqual({});
  });
});
