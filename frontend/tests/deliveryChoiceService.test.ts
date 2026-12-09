import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { chooseDelivery, getOfferPickupPoints } from '../src/services/deliveryChoiceService';

afterEach(() => vi.restoreAllMocks());

describe('chooseDelivery', () => {
  it('envía el modo y el punto con el token y devuelve la solicitud con lo reembolsado', async () => {
    const chosen = { id: 'r1', status: 'paid', refundedAmount: '5.00' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(chosen));

    await expect(
      chooseDelivery('token-de-prueba', 'r1', { mode: 'pickup_point', pickupPointId: 'p1' }),
    ).resolves.toEqual(chosen);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/elegir');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ mode: 'pickup_point', pickupPointId: 'p1' }));
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('con «Recoger en casa» solo envía el modo', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await chooseDelivery('t', 'r1', { mode: 'home' });

    expect(fetchMock.mock.calls[0][1]?.body).toBe(JSON.stringify({ mode: 'home' }));
  });

  it('codifica el id en la ruta', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await chooseDelivery('t', 'a/b', { mode: 'home' });

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/reservas/a%2Fb/otra-entrega/elegir',
    );
  });

  it.each([
    [400, 'Elige un modo de entrega.', 'mode'],
    [400, 'Ese modo no es uno de los que te ha ofrecido el propietario.', 'mode'],
    [400, 'Elige un punto de recogida.', 'pickupPointId'],
    [403, 'Solo el arrendatario puede elegir la entrega de esta reserva.', undefined],
    [404, 'No hemos encontrado esta reserva.', undefined],
    [409, 'Esta reserva no tiene otra entrega pendiente de elegir.', undefined],
    [409, 'Esta reserva ya ha empezado y no se puede cambiar la entrega.', undefined],
    [409, 'Esta reserva está cancelada y ya no se puede elegir la entrega.', undefined],
    [502, 'No se ha podido devolver la entrega por rider. Inténtalo de nuevo.', undefined],
  ])('lanza un ApiError con el %s de la API: %s', async (status, error, field) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error, field }, { status }));

    await expect(chooseDelivery('t', 'r1', { mode: 'home' })).rejects.toMatchObject({
      status,
      message: error,
      field,
    });
    await expect(chooseDelivery('t', 'r1', { mode: 'home' })).rejects.toBeInstanceOf(ApiError);
  });
});

describe('getOfferPickupPoints', () => {
  it('pide los puntos de la oferta con el token y devuelve la lista', async () => {
    const body = {
      pickupPoints: [
        {
          id: 'p1',
          name: 'Biblioteca',
          address: 'Pl. Lesseps',
          neighborhood: 'Gràcia',
          distanceKm: 1.1,
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));

    await expect(getOfferPickupPoints('token-de-prueba', 'r1')).resolves.toEqual(body);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/puntos');
    expect(init?.method ?? 'GET').toBe('GET');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('codifica el id en la ruta', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ pickupPoints: [] }));

    await getOfferPickupPoints('t', 'a/b');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/reservas/a%2Fb/otra-entrega/puntos',
    );
  });

  it.each([
    [401, 'Sesión caducada'],
    [403, 'Solo el arrendatario puede elegir la entrega de esta reserva.'],
    [404, 'No hemos encontrado esta reserva.'],
    [409, 'El propietario no te ofrece un punto de recogida en esta reserva.'],
    [409, 'Esta reserva no tiene otra entrega pendiente de elegir.'],
  ])('lanza un ApiError con el %s de la API: %s', async (status, error) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error }, { status }));

    await expect(getOfferPickupPoints('t', 'r1')).rejects.toMatchObject({ status, message: error });
    await expect(getOfferPickupPoints('t', 'r1')).rejects.toBeInstanceOf(ApiError);
  });
});
