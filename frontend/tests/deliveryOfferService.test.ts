import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { offerDelivery } from '../src/services/deliveryOfferService';

afterEach(() => vi.restoreAllMocks());

describe('offerDelivery', () => {
  it('envía los modos con el token y devuelve la solicitud', async () => {
    const updated = { id: 'r1', status: 'accepted' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(updated));

    await expect(offerDelivery('token-de-prueba', 'r1', ['home', 'pickup_point'])).resolves.toEqual(
      updated,
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/ofrecer');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ modes: ['home', 'pickup_point'] }));
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('codifica el id en la ruta', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await offerDelivery('t', 'a/b', ['home']);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/reservas/a%2Fb/otra-entrega/ofrecer',
    );
  });

  it.each([
    [400, 'Elige al menos un modo de entrega.', 'modes'],
    [403, 'Solo el propietario puede ofrecer otra entrega.', undefined],
    [404, 'No hemos encontrado esta reserva.', undefined],
    [409, 'Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.', undefined],
  ])('lanza un ApiError con el %s de la API', async (status, error, field) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error, field }, { status }));

    await expect(offerDelivery('t', 'r1', ['home'])).rejects.toMatchObject({
      status,
      message: error,
      field,
    });
    await expect(offerDelivery('t', 'r1', ['home'])).rejects.toBeInstanceOf(ApiError);
  });
});
