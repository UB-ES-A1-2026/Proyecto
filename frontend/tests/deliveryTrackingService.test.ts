// Generado con asistencia de IA (Claude)
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advanceDelivery,
  cancelReturnRider,
  collectFromLocker,
  confirmItemReceived,
  confirmLockerDeposit,
  getDeliveryTracking,
  releaseLocker,
  requestLocker,
  requestNewDeliveryCode,
  requestReturnRider,
  returnItem,
  toDeliveryTracking,
} from '../src/services/deliveryTrackingService';
import {
  apiTracking,
  DEPOSITED_LOCKER,
  LOCKER,
  lockerTracking,
  pickupTracking,
  RETURNED_LOCKER,
  RETURN_REQUEST,
  returnTrip,
  returnTracking,
  riderReturnTracking,
  tracking,
} from './trackingFixtures';

afterEach(() => vi.restoreAllMocks());

function mockFetch() {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(apiTracking(tracking())));
}

describe('deliveryTrackingService (US-05.02, API de T13 #288)', () => {
  it('pide el seguimiento de la reserva con el token y lo pasa a la vista', async () => {
    const fetchMock = mockFetch();

    await expect(getDeliveryTracking('token-de-prueba', 'r1')).resolves.toEqual(tracking());

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r1');
    expect(init?.method).toBe('GET');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('el rider avanza al estado siguiente, sin código', async () => {
    const fetchMock = mockFetch();

    await advanceDelivery('token-de-prueba', 'r1', 'on_the_way');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r1/estado');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ status: 'on_the_way' });
  });

  it('para «Entregada» el rider manda el código', async () => {
    const fetchMock = mockFetch();

    await advanceDelivery('token-de-prueba', 'r1', 'delivered', '482193');

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      status: 'delivered',
      code: '482193',
    });
  });

  it('«Ya tengo el objeto» es un POST a «recibida» sin cuerpo', async () => {
    const fetchMock = mockFetch();

    await confirmItemReceived('token-de-prueba', 'r1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r1/recibida');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
  });

  it('«He devuelto el objeto» es un POST a «devuelta» sin cuerpo', async () => {
    const fetchMock = mockFetch();

    await returnItem('token-de-prueba', 'r 1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r%201/devuelta');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
  });

  it('el código nuevo es un POST a «codigo» sin cuerpo y devuelve el seguimiento', async () => {
    const fetchMock = mockFetch();

    const view = await requestNewDeliveryCode('token-de-prueba', 'r 1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r%201/codigo');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(view.deliveryCode).toBe('482193');
  });
});

describe('toDeliveryTracking: de la respuesta de la API a la vista', () => {
  it('solo quedan los pasos con hora, y «asap» es «Lo antes posible»', () => {
    const view = toDeliveryTracking(apiTracking(tracking()));

    expect(view.slot).toBeNull();
    expect(view.deliveryStatus).toBe('on_the_way');
    expect(view.history.map((entry) => entry.status)).toEqual([
      'assigned',
      'picked_up',
      'on_the_way',
    ]);
  });

  it('una franja llega tal cual', () => {
    const view = toDeliveryTracking(apiTracking(tracking({ slot: '10:00-12:00' })));

    expect(view.slot).toBe('10:00-12:00');
  });

  it('al entregar empieza «En curso», y al devolver, «Finalizada»', () => {
    const delivered = '2026-11-25T08:15:00.000Z';
    const returned = '2026-11-26T18:40:00.000Z';
    const view = toDeliveryTracking(
      apiTracking(
        pickupTracking({
          deliveryStatus: 'delivered',
          reservationStatus: 'finished',
          history: [
            { status: 'delivered', at: delivered },
            { status: 'finished', at: returned },
          ],
        }),
      ),
    );

    expect(view.history).toEqual([
      { status: 'delivered', at: delivered },
      { status: 'in_progress', at: delivered },
      { status: 'finished', at: returned },
    ]);
  });
});

// Armario del punto de recogida (US-05.03, #641; contrato en #68). Generado con asistencia de IA
// (Claude) – pendiente de revisar por Kai.
describe('deliveryTrackingService: el armario (US-05.03)', () => {
  it.each([
    ['pedir taquilla', requestLocker, 'POST', '/taquilla'],
    ['«Ya lo he dejado»', confirmLockerDeposit, 'POST', '/taquilla/depositada'],
    ['soltarla', releaseLocker, 'DELETE', '/taquilla'],
    ['«Ya lo he recogido»', collectFromLocker, 'POST', '/taquilla/recogida'],
  ] as const)('%s: %s sin cuerpo, con el token', async (_, action, method, path) => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(apiTracking(lockerTracking({ locker: LOCKER }))));

    const view = await action('token-de-prueba', 'r 1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`http://localhost:3000/api/entregas/r%201${path}`);
    expect(init?.method).toBe(method);
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    expect(view.locker).toEqual(LOCKER);
  });

  it('sin `locker` en la respuesta (backend anterior), no hay taquilla', () => {
    const { locker: _locker, ...api } = apiTracking(lockerTracking());

    expect(toDeliveryTracking(api).locker).toBeNull();
  });

  it('con el objeto dentro, «En el armario» entra en el historial con la hora de dejarlo', () => {
    const view = toDeliveryTracking(apiTracking(lockerTracking({ locker: DEPOSITED_LOCKER })));

    expect(view.locker).toEqual(DEPOSITED_LOCKER);
    expect(view.history).toContainEqual({ status: 'in_locker', at: DEPOSITED_LOCKER.depositedAt });
  });

  it('con la taquilla solo guardada, no hay paso en el historial', () => {
    const view = toDeliveryTracking(apiTracking(lockerTracking({ locker: LOCKER })));

    expect(view.history.some((entry) => entry.status === 'in_locker')).toBe(false);
  });
});

// La vuelta (US-05.08, #647). Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
describe('toDeliveryTracking: la taquilla de la vuelta (US-05.08)', () => {
  it('con el objeto devuelto, el paso «returned_to_locker» con la hora en que lo dejó', () => {
    const view = toDeliveryTracking(apiTracking(returnTracking({ locker: RETURNED_LOCKER })));

    expect(view.locker).toEqual(RETURNED_LOCKER);
    expect(view.history).toContainEqual({
      status: 'returned_to_locker',
      at: RETURNED_LOCKER.depositedAt,
    });
    expect(view.history.some((entry) => entry.status === 'in_locker')).toBe(false);
  });

  it('sin `leg` en la respuesta, se deduce del estado: en curso es la vuelta y pagada la ida', () => {
    const { leg: _returnLeg, ...returned } = RETURNED_LOCKER;
    const inProgress = apiTracking(returnTracking());
    expect(toDeliveryTracking({ ...inProgress, locker: returned }).locker?.leg).toBe('return');

    const { leg: _outboundLeg, ...outbound } = DEPOSITED_LOCKER;
    const paid = apiTracking(lockerTracking());
    expect(toDeliveryTracking({ ...paid, locker: outbound }).locker?.leg).toBe('outbound');
  });

  it('sin `leg`, una reserva cancelada con el objeto dentro es la ida («En el armario»)', () => {
    const { leg: _leg, ...outbound } = DEPOSITED_LOCKER;
    const cancelled = apiTracking(lockerTracking({ reservationStatus: 'cancelled' }));
    const view = toDeliveryTracking({ ...cancelled, locker: outbound });

    expect(view.locker?.leg).toBe('outbound');
    expect(view.history).toContainEqual({ status: 'in_locker', at: DEPOSITED_LOCKER.depositedAt });
    expect(view.history.some((entry) => entry.status === 'returned_to_locker')).toBe(false);
  });
});

// Devolución con rider (US-05.10, #733). Tarea #771. Generado con asistencia de IA – revisado por Max,
// 14/12/2026.
describe('deliveryTrackingService: la devolución con rider (US-05.10)', () => {
  it.each([
    ['pedir un rider', requestReturnRider, 'POST'],
    ['cancelarlo', cancelReturnRider, 'DELETE'],
  ] as const)('%s: %s …/vuelta sin cuerpo, con el token', async (_, action, method) => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json(
          apiTracking(riderReturnTracking({ returnRequest: null, returnTrip: returnTrip() })),
        ),
      );

    const view = await action('token-de-prueba', 'r 1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/entregas/r%201/vuelta');
    expect(init?.method).toBe(method);
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    expect(view.returnTrip).toEqual(returnTrip());
    expect(view.returnRequest).toBeNull();
  });

  it('pasa returnRequest y returnTrip a la vista tal cual', () => {
    expect(toDeliveryTracking(apiTracking(riderReturnTracking())).returnRequest).toEqual(
      RETURN_REQUEST,
    );
  });

  it('si la API aún no los envía, no hay vuelta con rider', () => {
    const {
      returnRequest: _request,
      returnTrip: _trip,
      ...api
    } = apiTracking(riderReturnTracking());
    const view = toDeliveryTracking(api);
    expect(view.returnRequest).toBeNull();
    expect(view.returnTrip).toBeNull();
  });
});
