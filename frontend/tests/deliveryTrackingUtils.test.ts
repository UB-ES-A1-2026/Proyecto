// Generado con asistencia de IA (Claude)
import { describe, expect, it, vi } from 'vitest';
import {
  buildReturnSteps,
  buildSteps,
  compactLockerCode,
  describeMode,
  formatDateRange,
  formatFee,
  formatDeliveryCode,
  formatLockerCode,
  formatLockerTime,
  isLockerExpired,
  isReturnedToLocker,
  isReturnLeg,
  formatStepTime,
  lockerKioskPath,
  lockerStepLabel,
  lockerView,
  nextRiderStep,
  returnedStepLabel,
} from '../src/utils/deliveryTracking';
import {
  DEPOSITED_LOCKER,
  LOCKER,
  lockerTracking,
  RETURN_LOCKER,
  RETURNED_LOCKER,
  returnTracking,
  pickupTracking,
  ASSIGNED_RETURN_TRIP,
  returnTrip,
  tracking,
} from './trackingFixtures';

function summary(steps: ReturnType<typeof buildSteps>) {
  return steps.map((step) => `${step.label}:${step.state}${step.at ? ':hora' : ''}`);
}

describe('buildSteps (US-05.02)', () => {
  it('con rider: los cuatro estados, con hora los alcanzados y el actual marcado', () => {
    expect(summary(buildSteps(tracking()))).toEqual([
      'Asignada:done:hora',
      'Recogida:done:hora',
      'En camino:current:hora',
      'Entregada:todo',
    ]);
  });

  it('con rider y sin rider asignado todavía, empieza en «Buscando rider»', () => {
    const steps = buildSteps(tracking({ deliveryStatus: 'pending', history: [] }));
    expect(summary(steps)).toEqual([
      'Buscando rider:current',
      'Asignada:todo',
      'Recogida:todo',
      'En camino:todo',
      'Entregada:todo',
    ]);
  });

  it('sin rider: «Pendiente de entrega» y «Entregada»', () => {
    expect(summary(buildSteps(pickupTracking()))).toEqual([
      'Pendiente de entrega:current:hora',
      'Entregada:todo',
    ]);
  });

  it('entregado sin rider: sigue con los estados del alquiler', () => {
    const steps = buildSteps(
      pickupTracking({
        deliveryStatus: 'delivered',
        reservationStatus: 'in_progress',
        history: [
          { status: 'delivered', at: '2026-11-25T08:15:00.000Z' },
          { status: 'in_progress', at: '2026-11-25T08:15:00.000Z' },
        ],
      }),
    );
    expect(summary(steps)).toEqual([
      'Entregada:done:hora',
      'En curso:current:hora',
      'Finalizada:todo',
    ]);
  });

  it('finalizado: todo hecho, también «Finalizada»', () => {
    const steps = buildSteps(
      tracking({
        deliveryStatus: 'delivered',
        reservationStatus: 'finished',
        deliveryCode: null,
        history: [
          ...tracking().history,
          { status: 'delivered', at: '2026-11-18T10:00:00.000Z' },
          { status: 'in_progress', at: '2026-11-18T10:00:00.000Z' },
          { status: 'finished', at: '2026-11-20T18:40:00.000Z' },
        ],
      }),
    );
    expect(steps.every((step) => step.state === 'done' && step.at)).toBe(true);
    expect(steps.map((step) => step.label)).toEqual([
      'Asignada',
      'Recogida',
      'En camino',
      'Entregada',
      'En curso',
      'Finalizada',
    ]);
  });
});

describe('utilidades del seguimiento', () => {
  it('el rider solo puede marcar el estado siguiente', () => {
    expect(nextRiderStep('assigned')).toBe('picked_up');
    expect(nextRiderStep('picked_up')).toBe('on_the_way');
    expect(nextRiderStep('on_the_way')).toBe('delivered');
    expect(nextRiderStep('delivered')).toBeNull();
    expect(nextRiderStep('pending')).toBeNull();
  });

  it('formatea la hora, el código y las fechas', () => {
    expect(formatStepTime('2026-11-18T09:02:00.000Z')).toMatch(/^18\/11\/2026, \d{2}:02$/);
    expect(formatDeliveryCode('482193')).toBe('482 193');
    expect(formatDeliveryCode('12')).toBe('12');
    expect(formatDateRange('2026-11-18', '2026-11-20')).toBe('18–20 nov. 2026');
    expect(formatDateRange('2026-11-18', '2026-11-18')).toBe('18 nov. 2026');
    expect(formatDateRange('2026-11-30', '2026-12-02')).toBe('30 nov. 2026–2 dic. 2026');
  });

  it('describe el modo de entrega', () => {
    expect(describeMode({ mode: 'rider', slot: null })).toBe(
      'Entrega por rider · Lo antes posible',
    );
    expect(describeMode({ mode: 'rider', slot: '10:00-12:00' })).toBe(
      'Entrega por rider · Franja 10:00–12:00',
    );
    expect(describeMode({ mode: 'home', slot: null })).toBe('Recoger en casa del propietario');
    expect(describeMode({ mode: 'pickup_point', slot: null })).toBe('Punto de recogida');
  });
});

// Armario del punto de recogida (US-05.03, #641). Generado con asistencia de IA (Claude) – pendiente de
// revisar por Kai.
describe('el armario en la lista de pasos (US-05.03)', () => {
  const inLocker = {
    locker: DEPOSITED_LOCKER,
    history: [{ status: 'in_locker' as const, at: DEPOSITED_LOCKER.depositedAt as string }],
  };

  it('el propietario ve «En el armario · taquilla 3» entre «Pendiente» y «Entregada»', () => {
    const steps = buildSteps(lockerTracking(inLocker));

    expect(summary(steps)).toEqual([
      'Pendiente de entrega:done',
      'En el armario · taquilla 3:current:hora',
      'Entregada:todo',
    ]);
    expect(steps[1].at).toBe(DEPOSITED_LOCKER.depositedAt);
  });

  it('quien alquila lo ve igual (wireframe validado: «Lo ven igual las dos personas»)', () => {
    const steps = buildSteps(lockerTracking({ ...inLocker, role: 'renter' }));

    expect(steps[1].label).toBe('En el armario · taquilla 3');
  });

  it('con la taquilla solo guardada, la lista no cambia', () => {
    expect(summary(buildSteps(lockerTracking({ locker: LOCKER })))).toEqual([
      'Pendiente de entrega:current',
      'Entregada:todo',
    ]);
  });

  it('una vez entregado ya no sale, aunque la API siguiera mandando la taquilla', () => {
    const steps = buildSteps(
      lockerTracking({
        ...inLocker,
        deliveryStatus: 'delivered',
        reservationStatus: 'in_progress',
      }),
    );
    expect(steps.map((step) => step.step)).toEqual(['delivered', 'in_progress', 'finished']);
  });

  it('sin taquilla, la etiqueta es solo «En el armario»', () => {
    expect(lockerStepLabel({ locker: null, role: 'owner' })).toBe('En el armario');
  });

  it('la hora hasta la que se guarda, en HH:MM de Barcelona (UTC+1 en invierno, +2 en verano)', () => {
    expect(formatLockerTime('2026-12-14T11:40:00.000Z')).toBe('12:40');
    expect(formatLockerTime('2026-07-14T11:40:00.000Z')).toBe('13:40');
    expect(formatLockerTime('2026-12-14T23:05:00.000Z')).toBe('00:05');
  });

  it('mire desde donde mire: con el navegador en otra zona horaria sigue siendo la de Barcelona', async () => {
    const previous = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      vi.resetModules();
      const utils = await import('../src/utils/deliveryTracking');
      expect(utils.formatLockerTime('2026-12-14T11:40:00.000Z')).toBe('12:40');
    } finally {
      process.env.TZ = previous;
      vi.resetModules();
    }
  });

  it('la taquilla guardada caduca a su hora; con el objeto dentro o sin taquilla, nunca', () => {
    const expiresAt = Date.parse(LOCKER.expiresAt);
    expect(isLockerExpired(LOCKER, expiresAt - 1)).toBe(false);
    expect(isLockerExpired(LOCKER, expiresAt)).toBe(true);
    expect(isLockerExpired({ ...DEPOSITED_LOCKER }, expiresAt + 1)).toBe(false);
    expect(isLockerExpired(null, expiresAt + 1)).toBe(false);
  });
});

describe('lockerView: qué bloque del armario ve el propietario (US-05.03)', () => {
  it.each([
    ['pagada, pendiente y sin taquilla', {}, 'request'],
    ['sin las fotos, también (desactivado)', { deliveryPhotosConfirmed: false }, 'request'],
    ['con la taquilla guardada', { locker: LOCKER }, 'assigned'],
    ['con el objeto dentro: nada (lo dice la lista)', { locker: DEPOSITED_LOCKER }, null],
    [
      'cancelada con el objeto dentro',
      { reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER },
      'collect',
    ],
    ['cancelada sin nada dentro', { reservationStatus: 'cancelled' }, null],
    [
      'cancelada con la taquilla solo guardada',
      { reservationStatus: 'cancelled', locker: LOCKER },
      null,
    ],
    ['ya entregada', { deliveryStatus: 'delivered', reservationStatus: 'in_progress' }, null],
    ['quien alquila, sin el objeto dentro', { role: 'renter' }, null],
    ['el rider', { role: 'rider' }, null],
    ['recoger en casa', { mode: 'home' }, null],
    ['con rider', { mode: 'rider' }, null],
  ] as const)('%s', (_, overrides, expected) => {
    expect(lockerView(lockerTracking(overrides))).toBe(expected);
  });

  it('en curso (ya entregado por otro camino), nada aunque la entrega siga pendiente', () => {
    expect(lockerView(lockerTracking({ reservationStatus: 'in_progress' }))).toBeNull();
  });
});

// La vuelta (US-05.08, #647). Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
describe('el armario de la vuelta (US-05.08)', () => {
  it('devuelto en el armario: un paso entre «En curso» y «Finalizada», el actual', () => {
    const view = returnTracking({
      locker: RETURNED_LOCKER,
      history: [
        ...returnTracking().history,
        { status: 'returned_to_locker', at: RETURNED_LOCKER.depositedAt as string },
      ],
    });

    expect(summary(buildSteps(view))).toEqual([
      'Entregada:done:hora',
      'En curso:done:hora',
      'Devuelto en el armario · esperando a ana:current:hora',
      'Finalizada:todo',
    ]);
    expect(summary(buildSteps({ ...view, role: 'owner' }))[2]).toBe(
      'Devuelto en el armario · taquilla 2:current:hora',
    );
  });

  it('con la taquilla solo guardada, la lista no cambia', () => {
    expect(summary(buildSteps(returnTracking({ locker: RETURN_LOCKER })))).toEqual([
      'Entregada:done:hora',
      'En curso:current:hora',
      'Finalizada:todo',
    ]);
  });

  it('returnedStepLabel: «esperando a…» para quien alquila y el número para el propietario', () => {
    const view = returnTracking({ locker: RETURNED_LOCKER });
    expect(returnedStepLabel(view)).toBe('Devuelto en el armario · esperando a ana');
    expect(returnedStepLabel({ ...view, role: 'owner' })).toBe(
      'Devuelto en el armario · taquilla 2',
    );
    expect(returnedStepLabel({ ...view, role: 'owner', locker: null })).toBe(
      'Devuelto en el armario',
    );
  });

  it('isReturnLeg e isReturnedToLocker', () => {
    expect(isReturnLeg(returnTracking())).toBe(true);
    expect(isReturnLeg(lockerTracking())).toBe(false);
    expect(isReturnedToLocker(returnTracking({ locker: RETURNED_LOCKER }))).toBe(true);
    expect(isReturnedToLocker(returnTracking({ locker: RETURN_LOCKER }))).toBe(false);
    expect(isReturnedToLocker(returnTracking({ locker: { ...DEPOSITED_LOCKER } }))).toBe(false);
    expect(isReturnedToLocker(returnTracking({ mode: 'home', locker: RETURNED_LOCKER }))).toBe(
      false,
    );
  });

  it.each([
    ['quien alquila, sin taquilla', {}, 'request'],
    ['quien alquila, sin fotos: también', { deliveryPhotosConfirmed: false }, 'request'],
    ['quien alquila, con la taquilla guardada', { locker: RETURN_LOCKER }, 'assigned'],
    ['quien alquila, ya devuelto', { locker: RETURNED_LOCKER }, 'returned'],
    ['el propietario, sin nada dentro', { role: 'owner' }, null],
    [
      'el propietario, con la taquilla solo guardada',
      { role: 'owner', locker: RETURN_LOCKER },
      null,
    ],
    ['el propietario, ya devuelto', { role: 'owner', locker: RETURNED_LOCKER }, 'collect'],
    ['el rider', { role: 'rider', locker: RETURNED_LOCKER }, null],
    ['una taquilla de la ida (no debería llegar)', { locker: DEPOSITED_LOCKER }, null],
    ['recoger en casa', { mode: 'home' }, null],
    ['finalizada', { reservationStatus: 'finished' }, null],
  ] as const)('lockerView en la vuelta: %s', (_, overrides, expected) => {
    expect(lockerView(returnTracking(overrides))).toBe(expected);
  });
});

// Devolución con rider (US-05.10, #733). Tarea #771. Generado con asistencia de IA – revisado por Max,
// 14/12/2026.
describe('buildReturnSteps: los pasos de la vuelta con rider', () => {
  it('pedida y sin rider: «Buscando rider» es el actual, sin hora, y los demás pendientes', () => {
    expect(summary(buildReturnSteps(returnTrip()))).toEqual([
      'Buscando rider:current',
      'Asignada:todo',
      'Recogida:todo',
      'En camino:todo',
      'Devuelta:todo',
    ]);
  });

  it('con rider: «Buscando rider» desaparece y «Asignada» lleva su hora', () => {
    const steps = buildReturnSteps(ASSIGNED_RETURN_TRIP);
    expect(summary(steps)).toEqual([
      'Asignada:current:hora',
      'Recogida:todo',
      'En camino:todo',
      'Devuelta:todo',
    ]);
    expect(steps[0].at).toBe('2026-12-13T17:02:00.000Z');
  });

  it('devuelta: todos hechos, también el último', () => {
    const at = '2026-12-13T18:00:00.000Z';
    const trip = returnTrip({
      status: 'delivered',
      steps: (['assigned', 'picked_up', 'on_the_way', 'delivered'] as const).map((status) => ({
        status,
        at,
      })),
    });
    expect(summary(buildReturnSteps(trip))).toEqual([
      'Asignada:done:hora',
      'Recogida:done:hora',
      'En camino:done:hora',
      'Devuelta:done:hora',
    ]);
  });

  it('un paso alcanzado sin hora en la API sale sin hora', () => {
    expect(buildReturnSteps(returnTrip({ status: 'assigned' }))[0].at).toBeNull();
  });

  it('formatFee: «5.00» → «5,00 €»', () => {
    expect(formatFee('5.00')).toBe('5,00\u00a0€');
    expect(formatFee('7')).toBe('7,00\u00a0€');
  });
});

// Recoger con el código QR (US-05.07, #591; tarea #660). Generado con asistencia de IA – revisado por
// Max, 14/12/2026
describe('lockerView: el código del armario para quien alquila (US-05.07)', () => {
  it.each([
    ['pagada y con el objeto dentro', {}, 'code'],
    ['con la taquilla solo guardada (no debería llegar)', { locker: LOCKER }, null],
    ['sin taquilla (sigue «Ya tengo el objeto»)', { locker: null }, null],
    ['cancelada con el objeto dentro', { reservationStatus: 'cancelled' }, null],
    ['el propietario, con el objeto dentro', { role: 'owner' }, null],
    ['el rider', { role: 'rider' }, null],
  ] as const)('%s', (_, overrides, expected) => {
    expect(
      lockerView(lockerTracking({ role: 'renter', locker: DEPOSITED_LOCKER, ...overrides })),
    ).toBe(expected);
  });

  it('en la vuelta, con el objeto devuelto, no hay código (lo saca el propietario)', () => {
    expect(lockerView(returnTracking({ locker: RETURNED_LOCKER }))).toBe('returned');
  });
});

describe('código del armario (US-05.07)', () => {
  it('quita espacios y guiones y lo pasa a mayúsculas', () => {
    expect(compactLockerCode(' k7pm - q2xd ')).toBe('K7PMQ2XD');
  });

  it('se enseña en dos grupos de 4; si no son 8 caracteres, tal cual', () => {
    expect(formatLockerCode('k7pmq2xd')).toBe('K7PM-Q2XD');
    expect(formatLockerCode('K7PM-Q2XD')).toBe('K7PM-Q2XD');
    expect(formatLockerCode('abc')).toBe('abc');
  });

  it('la URL de la pantalla del armario lleva el código sin guion', () => {
    expect(lockerKioskPath('pp-fuster', 'K7PM-Q2XD')).toBe('/armario/pp-fuster?codigo=K7PMQ2XD');
  });
});
