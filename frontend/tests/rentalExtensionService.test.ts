// Tarea #779: servicio de «Pedir más días» (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import {
  acceptExtension,
  rejectExtension,
  requestExtension,
} from '../src/services/rentalExtensionService';

afterEach(() => vi.restoreAllMocks());

describe('requestExtension', () => {
  it('envía la nueva fecha de fin con el token y devuelve la reserva con la ampliación', async () => {
    const updated = {
      id: 'r1',
      status: 'in_progress',
      extension: { status: 'pending', newEndDate: '2026-12-16', amount: '20.00' },
      canRequestExtension: false,
    };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(updated, { status: 201 }));

    await expect(requestExtension('token-de-prueba', 'r1', '2026-12-16')).resolves.toEqual(updated);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/ampliacion');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ endDate: '2026-12-16' }));
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('codifica el id en la ruta', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await requestExtension('t', 'a/b', '2026-12-16');

    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/reservas/a%2Fb/ampliacion');
  });

  it.each([
    [400, 'Elige la nueva fecha de fin.', 'endDate'],
    [400, 'La nueva fecha de fin tiene que ser posterior a la actual.', 'endDate'],
    [400, 'El periodo es demasiado largo: revisa la fecha de fin.', 'endDate'],
    [402, 'No se ha podido bloquear el importe. Inténtalo de nuevo.', undefined],
    [403, 'Solo quien tiene alquilado el objeto puede pedir más días.', undefined],
    [404, 'No hemos encontrado este alquiler.', undefined],
    [409, 'Solo se pueden pedir más días de un alquiler en curso.', undefined],
    [409, 'Ya has pedido más días para este alquiler.', undefined],
    [409, 'El objeto no está disponible en esas fechas.', 'endDate'],
    [502, 'No se ha podido bloquear el importe. Inténtalo de nuevo.', undefined],
  ])('lanza un ApiError con el %s de la API: %s', async (status, error, field) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error, field }, { status }));

    const request = requestExtension('t', 'r1', '2026-12-16');
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({ status, message: error, field });
  });
});

// Tarea #782: responder a la ampliación (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
describe('acceptExtension y rejectExtension', () => {
  it.each([
    ['acceptExtension', acceptExtension, 'aceptar'],
    ['rejectExtension', rejectExtension, 'rechazar'],
  ] as const)(
    '%s hace POST sin cuerpo con el token y devuelve la reserva',
    async (_n, call, path) => {
      const updated = { id: 'r1', extension: { status: 'accepted' } };
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(updated));

      await expect(call('token-de-prueba', 'r1')).resolves.toEqual(updated);

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`http://localhost:3000/api/reservas/r1/ampliacion/${path}`);
      expect(init?.method).toBe('POST');
      expect(init?.body).toBeUndefined();
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    },
  );

  it('codifica el id en la ruta', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await acceptExtension('t', 'a/b');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/reservas/a%2Fb/ampliacion/aceptar',
    );
  });

  it('propaga el error de la API con su campo', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: 'El objeto no está disponible en esas fechas.', field: 'endDate' },
        { status: 409 },
      ),
    );

    await expect(acceptExtension('t', 'r1')).rejects.toMatchObject({
      status: 409,
      field: 'endDate',
    });
  });
});
