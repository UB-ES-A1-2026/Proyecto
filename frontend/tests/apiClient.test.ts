import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiDownload, apiRequest } from '../src/services/apiClient';

describe('apiRequest', () => {
  it('envía el token en la cabecera Authorization y el body en JSON', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ok: true }));

    await apiRequest('/auth/login', { method: 'POST', body: { email: 'a@b.c' }, token: 'abc' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/auth/login');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer abc',
    });
    expect(init?.body).toBe('{"email":"a@b.c"}');
  });

  it('convierte la respuesta { error, field } en un ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Email incorrecto', field: 'email' }, { status: 400 }),
    );

    const error = await apiRequest('/auth/login').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'Email incorrecto', field: 'email' });
  });

  it('devuelve undefined en un 204', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    await expect(apiRequest('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('lanza un ApiError con estado 0 si no hay conexión', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(apiRequest('/health')).rejects.toMatchObject({ status: 0 });
  });
});

// Tarea #762 (US-07.03): descargas como Blob. Generado con asistencia de IA – revisado por Max, 14/12/2026
describe('apiDownload', () => {
  it('devuelve el Blob y envía el token en Authorization', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }),
      );

    const blob = await apiDownload('/pagos/p1/recibo', { token: 'abc' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/pagos/p1/recibo');
    expect(init).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer abc' } });
    // Sin toBeInstanceOf: en CI el Blob de la respuesta y el de jsdom pueden ser de «mundos» distintos.
    expect(blob.type).toBe('application/pdf');
    expect(await blob.text()).toBe('%PDF-1.4');
  });

  it('convierte la respuesta { error } en un ApiError con su estado', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'No hemos encontrado este pago.' }, { status: 404 }),
    );

    const error = await apiDownload('/pagos/x/recibo').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: 'No hemos encontrado este pago.' });
  });

  it('con un error sin cuerpo JSON lanza el mensaje genérico', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('boom', { status: 500 }));

    await expect(apiDownload('/pagos/x/recibo')).rejects.toMatchObject({
      status: 500,
      message: 'Ha ocurrido un error inesperado.',
    });
  });

  it('lanza un ApiError con estado 0 si no hay conexión', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(apiDownload('/pagos/x/recibo')).rejects.toMatchObject({ status: 0 });
  });
});
