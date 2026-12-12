// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
// Volver al paso «Entrega» desde «Confirmar y pagar» con el error de la API (US-05.06, #587).
import { describe, expect, it } from 'vitest';
import {
  draftFromSelection,
  EMPTY_DELIVERY_DRAFT,
  isDeliveryErrorField,
} from '../src/utils/deliveryDraft';
import { deliveryErrorsFrom } from '../src/utils/rentalDates';

const RIDER = {
  mode: 'rider' as const,
  slot: '17:00-19:00',
  address: 'Carrer de Sants, 140',
  neighborhood: 'Sants',
  fee: '5.00',
};

const POINT = {
  id: 'punto-1',
  name: 'Biblioteca Jaume Fuster',
  address: 'Plaça de Lesseps, 20-22',
  neighborhood: 'Vallcarca i els Penitents',
};

describe('draftFromSelection (US-05.06, #587)', () => {
  it('con rider conserva la dirección y el barrio, y vacía la hora si es la rechazada', () => {
    expect(draftFromSelection(RIDER, 'slot')).toEqual({
      ...EMPTY_DELIVERY_DRAFT,
      mode: 'rider',
      address: 'Carrer de Sants, 140',
      neighborhood: 'Sants',
    });
    expect(draftFromSelection(RIDER, 'deliveryAddress').slot).toBe('17:00-19:00');
  });

  it('con punto de recogida conserva el punto salvo que sea el rechazado', () => {
    const selection = { mode: 'pickup_point' as const, pickupPoint: POINT };
    expect(draftFromSelection(selection).pickupPointId).toBe('punto-1');
    expect(draftFromSelection(selection, 'pickupPointId').pickupPointId).toBe('');
  });

  it('con recogida en casa solo lleva el modo', () => {
    expect(draftFromSelection({ mode: 'home' }, 'deliveryMode')).toEqual({
      ...EMPTY_DELIVERY_DRAFT,
      mode: 'home',
    });
  });

  it('reconoce los campos de la entrega', () => {
    expect(isDeliveryErrorField('slot')).toBe(true);
    expect(isDeliveryErrorField('startDate')).toBe(false);
    expect(isDeliveryErrorField(undefined)).toBe(false);
  });
});

describe('deliveryErrorsFrom (US-05.06, #587)', () => {
  it('lee los errores de la entrega del estado del historial', () => {
    expect(
      deliveryErrorsFrom({
        deliveryErrors: { slot: 'Esa hora de entrega no está disponible.' },
      }),
    ).toEqual({ slot: 'Esa hora de entrega no está disponible.' });
  });

  it('ignora campos desconocidos, mensajes que no son texto y estados sin errores', () => {
    expect(deliveryErrorsFrom({ deliveryErrors: { startDate: 'x', slot: 3 } })).toBeUndefined();
    expect(deliveryErrorsFrom({ deliveryErrors: null })).toBeUndefined();
    expect(deliveryErrorsFrom({ deliveryDraft: {} })).toBeUndefined();
    expect(deliveryErrorsFrom(null)).toBeUndefined();
  });
});
