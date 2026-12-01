// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { openIncident } from '../src/services/incidentService';

afterEach(() => vi.restoreAllMocks());

describe('openIncident (US-09.01, #468)', () => {
  it('envía el tipo y la descripción a la reserva, con el token, y devuelve la incidencia', async () => {
    const created = {
      id: 'i1',
      type: 'damage',
      description: 'El portabrocas llegó roto.',
      status: 'open',
      createdAt: '2026-12-01T10:00:00.000Z',
    };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(created, { status: 201 }));

    await expect(
      openIncident('token-de-prueba', 'r 1', {
        type: 'damage',
        description: 'El portabrocas llegó roto.',
      }),
    ).resolves.toEqual(created);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r%201/incidencia');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    expect(JSON.parse(String(init?.body))).toEqual({
      type: 'damage',
      description: 'El portabrocas llegó roto.',
    });
  });

  it('rechaza con ApiError con el mensaje, el estado y el campo de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: 'El campo "descripción" no es correcto, revísalo.', field: 'description' },
        { status: 400 },
      ),
    );

    const failure = await openIncident('t', 'r1', { type: 'damage', description: '' }).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 400,
      field: 'description',
      message: 'El campo "descripción" no es correcto, revísalo.',
    });
  });
});
