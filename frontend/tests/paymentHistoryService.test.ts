// Servicio de «Mis pagos» (US-07.02, #657), con el contrato de #73. Generado con asistencia de IA
// (Claude) – pendiente de revisar por Kai.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { getMyPayments } from '../src/services/paymentHistoryService';

afterEach(() => vi.restoreAllMocks());

describe('getMyPayments', () => {
  it('pide GET /usuarios/me/pagos con el token y devuelve la lista', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));

    await expect(getMyPayments('token-de-ana')).resolves.toEqual([]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/usuarios\/me\/pagos$/);
    expect(init).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer token-de-ana' },
    });
  });

  it('con la sesión caducada lanza el 401 de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 }),
    );

    await expect(getMyPayments('token-caducado')).rejects.toMatchObject({
      status: 401,
      message: 'Tu sesión ha caducado.',
    });
    await expect(getMyPayments('token-caducado')).rejects.toBeInstanceOf(ApiError);
  });
});
