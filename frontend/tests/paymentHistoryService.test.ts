// Servicio de «Mis pagos» (US-07.02, #657), con el contrato de #73. Generado con asistencia de IA
// (Claude) – pendiente de revisar por Kai.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { downloadPaymentReceipt, getMyPayments } from '../src/services/paymentHistoryService';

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

// Tarea #762 (US-07.03). Generado con asistencia de IA – revisado por Max, 14/12/2026
describe('downloadPaymentReceipt', () => {
  it('pide GET /pagos/<id>/recibo con el token y devuelve el PDF', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }),
      );

    const blob = await downloadPaymentReceipt('token-de-ana', 'a/b');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/pagos\/a%2Fb\/recibo$/);
    expect(init).toMatchObject({ headers: { Authorization: 'Bearer token-de-ana' } });
    expect(await blob.text()).toBe('%PDF-1.4');
  });

  it('con un 403 lanza el error de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: 'Solo el arrendatario de este pago puede descargar su recibo.' },
        { status: 403 },
      ),
    );

    await expect(downloadPaymentReceipt('t', 'p1')).rejects.toMatchObject({ status: 403 });
  });
});
