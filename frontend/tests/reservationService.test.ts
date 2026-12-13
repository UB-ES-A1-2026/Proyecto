import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { getMyReservations, markGoodCondition } from '../src/services/reservationService';

afterEach(() => vi.restoreAllMocks());

describe('getMyReservations', () => {
  it('solicita las reservas del usuario incluyendo el token', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ sent: [], received: [] }));

    await expect(getMyReservations('token-de-prueba')).resolves.toEqual({
      sent: [],
      received: [],
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/usuarios/me/reservas');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });
});

describe('markGoodCondition (US-09.05, #469)', () => {
  it('hace POST a /reservas/:id/buen-estado sin cuerpo, con el token, y devuelve la reserva', async () => {
    const updated = { id: 'r 1', status: 'finished', depositStatus: 'released' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(updated));

    await expect(markGoodCondition('token-de-prueba', 'r 1')).resolves.toEqual(updated);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r%201/buen-estado');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('rechaza con ApiError con el mensaje y el estado de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: 'No se ha podido liberar la fianza. Inténtalo de nuevo.' },
        { status: 502 },
      ),
    );

    const failure = await markGoodCondition('t', 'r1').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 502,
      message: 'No se ha podido liberar la fianza. Inténtalo de nuevo.',
    });
  });
});
