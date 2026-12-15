// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import {
  INCIDENT_TYPE_LABELS,
  incidentTypesFor,
  openIncident,
} from '../src/services/incidentService';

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

// US-09.04 (#449): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
describe('incidentTypesFor (US-09.04)', () => {
  it('el propietario elige sus tres tipos, en el orden del formulario', () => {
    expect(incidentTypesFor('received')).toEqual([
      { value: 'damage', label: 'Daño' },
      { value: 'late_return', label: 'Retraso en la devolución' },
      { value: 'no_return', label: 'No devolución' },
    ]);
  });

  it('el arrendatario elige «Ha llegado dañado» o «No ha llegado»', () => {
    expect(incidentTypesFor('sent')).toEqual([
      { value: 'arrived_damaged', label: 'Ha llegado dañado' },
      { value: 'not_arrived', label: 'No ha llegado' },
    ]);
  });

  it('todos los tipos tienen su texto, también para el panel del admin', () => {
    expect(INCIDENT_TYPE_LABELS.arrived_damaged).toBe('Ha llegado dañado');
    expect(INCIDENT_TYPE_LABELS.not_arrived).toBe('No ha llegado');
  });
});
