import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  choiceRefusal,
  isUnchosenDue,
  planUnchosenCancellation,
  readChoiceBody,
  type ChoiceSnapshot,
} from '../../src/services/deliveryChoice.js';

// Elegir la otra entrega (US-05.05, #446): reglas puras.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026

const TODAY = new Date('2026-12-10T00:00:00.000Z');

function snapshot(overrides: Partial<ChoiceSnapshot> = {}): ChoiceSnapshot {
  return {
    status: 'paid',
    deliveryMode: 'rider',
    startDate: new Date('2026-12-11T00:00:00.000Z'),
    delivery: {
      status: 'pending',
      riderId: null,
      offeredAt: new Date('2026-12-09T10:00:00.000Z'),
      offeredModes: ['home'],
    },
    payment: {
      status: 'paid',
      rentalAmount: new Prisma.Decimal(15),
      deliveryAmount: new Prisma.Decimal(5),
      depositStatus: 'held',
      rentalReference: 'alquiler',
      depositReference: 'fianza',
    },
    ...overrides,
  };
}

describe('choiceRefusal', () => {
  it('se puede elegir con la oferta pendiente, hasta el día de inicio', () => {
    expect(choiceRefusal(snapshot(), TODAY)).toBeNull();
    expect(choiceRefusal(snapshot({ startDate: TODAY }), TODAY)).toBeNull();
  });

  it('con el inicio pasado, ha empezado', () => {
    expect(
      choiceRefusal(
        snapshot({ startDate: new Date('2026-12-09T00:00:00.000Z') }),
        TODAY,
      ),
    ).toBe('started');
  });

  it('distingue cancelada, empezada y sin oferta', () => {
    expect(choiceRefusal(snapshot({ status: 'cancelled' }), TODAY)).toBe(
      'cancelled',
    );
    expect(choiceRefusal(snapshot({ status: 'expired' }), TODAY)).toBe(
      'cancelled',
    );
    expect(choiceRefusal(snapshot({ status: 'in_progress' }), TODAY)).toBe(
      'started',
    );
    expect(choiceRefusal(snapshot({ status: 'pending' }), TODAY)).toBe(
      'no_offer',
    );
    expect(choiceRefusal(snapshot({ delivery: null }), TODAY)).toBe('no_offer');
    expect(choiceRefusal(snapshot({ deliveryMode: 'home' }), TODAY)).toBe(
      'no_offer',
    );
  });
});

describe('isUnchosenDue', () => {
  it('solo con oferta sin elegir y el inicio ya pasado', () => {
    const past = new Date('2026-12-09T00:00:00.000Z');
    expect(isUnchosenDue(snapshot({ startDate: past }), TODAY)).toBe(true);
    expect(isUnchosenDue(snapshot(), TODAY)).toBe(false);
    expect(isUnchosenDue(snapshot({ startDate: TODAY }), TODAY)).toBe(false);
    expect(
      isUnchosenDue(snapshot({ startDate: past, deliveryMode: 'home' }), TODAY),
    ).toBe(false);
  });
});

describe('readChoiceBody', () => {
  it('lee modo y punto; sin modo es un 400', () => {
    expect(readChoiceBody({ mode: 'home' })).toEqual({
      mode: 'home',
      pickupPointId: null,
    });
    expect(
      readChoiceBody({ mode: 'pickup_point', pickupPointId: 'a' }),
    ).toEqual({ mode: 'pickup_point', pickupPointId: 'a' });
    expect(() => readChoiceBody(undefined)).toThrow(
      'Elige un modo de entrega.',
    );
  });
});

describe('planUnchosenCancellation', () => {
  it('fianza retenida: la suelta y devuelve alquiler y entrega juntos', () => {
    const plan = planUnchosenCancellation(snapshot());
    expect(plan.refundAmount.toFixed(2)).toBe('20.00');
    expect(plan).toMatchObject({
      paymentStatus: 'refunded',
      depositStatus: 'released',
      gatewayCalls: [
        { action: 'release', reference: 'fianza' },
        { action: 'refund', reference: 'alquiler', amountCents: 2000 },
      ],
    });
  });

  it('fianza cobrada: la devuelve', () => {
    const base = snapshot();
    const plan = planUnchosenCancellation({
      ...base,
      payment: { ...base.payment!, depositStatus: 'collected' },
    });
    expect(plan.depositStatus).toBe('returned');
    expect(plan.gatewayCalls[0]).toEqual({
      action: 'refund',
      reference: 'fianza',
    });
  });

  it('fianza pendiente o sin referencia: queda liberada sin llamar a la pasarela', () => {
    const base = snapshot();
    const pending = planUnchosenCancellation({
      ...base,
      payment: {
        ...base.payment!,
        depositStatus: 'pending',
        depositReference: null,
      },
    });
    expect(pending.depositStatus).toBe('released');
    expect(pending.gatewayCalls).toHaveLength(1);

    const none = planUnchosenCancellation({
      ...base,
      payment: { ...base.payment!, depositStatus: null },
    });
    expect(none.depositStatus).toBeUndefined();

    const noReference = planUnchosenCancellation({
      ...base,
      payment: {
        ...base.payment!,
        depositStatus: 'held',
        depositReference: null,
        rentalReference: null,
      },
    });
    expect(noReference.gatewayCalls).toEqual([]);
  });

  it('sin pago o sin cobrar, no hay nada que devolver', () => {
    for (const payment of [
      null,
      { ...snapshot().payment!, status: 'authorized' as const },
    ]) {
      const plan = planUnchosenCancellation(snapshot({ payment }));
      expect(plan.refundAmount.toFixed(2)).toBe('0.00');
      expect(plan.gatewayCalls).toEqual([]);
    }
  });
});
