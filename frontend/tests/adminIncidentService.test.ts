// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAdminIncident,
  getAdminIncidents,
  resolveAdminIncident,
} from '../src/services/adminIncidentService';
import { ApiError } from '../src/services/apiClient';

afterEach(() => vi.restoreAllMocks());

describe('adminIncidentService (US-11.04, #471)', () => {
  it('pide la lista con la sesión del admin', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ incidents: [] }));

    const result = await getAdminIncidents('token-admin');

    expect(result).toEqual({ incidents: [] });
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/admin/incidencias');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('GET');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer token-admin',
    );
  });

  it('pide el detalle con el id codificado', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'a/b' }));

    await getAdminIncident('token-admin', 'a/b');

    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/admin/incidencias/a%2Fb');
  });

  it('resuelve con POST, la decisión y el comentario', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'i1' }));

    await resolveAdminIncident('token-admin', 'i1', 'pay_owner', 'Portabrocas roto');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/admin/incidencias/i1/resolver');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      decision: 'pay_owner',
      comment: 'Portabrocas roto',
    });
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-admin');
  });

  it('lanza ApiError con el estado, el mensaje y el campo de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Explica la decisión.', field: 'comment' }, { status: 400 }),
    );

    const error = await resolveAdminIncident('t', 'i1', 'pay_owner', '').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'Explica la decisión.', field: 'comment' });
  });
});
