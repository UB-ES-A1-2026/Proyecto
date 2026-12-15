// Tarea #768: servicio de verificaciones del panel (US-11.06, #586). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  approveVerification,
  getVerification,
  getVerifications,
  rejectVerification,
} from '../src/services/adminVerificationService';

afterEach(() => vi.restoreAllMocks());

describe('adminVerificationService (US-11.06, #586)', () => {
  it('pide la lista con la sesión del admin', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ verifications: [] }));

    expect(await getVerifications('token-admin')).toEqual({ verifications: [] });
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/admin/verificaciones');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer token-admin',
    );
  });

  it('pide el detalle con el id codificado', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'a/b' }));
    await getVerification('t', 'a/b');
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/admin/verificaciones/a%2Fb');
  });

  it('aprueba con POST y sin cuerpo', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'v1' }));
    await approveVerification('t', 'v1');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/admin/verificaciones/v1/aprobar',
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST');
    expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined();
  });

  it('rechaza con POST y el motivo', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'v1' }));
    await rejectVerification('t', 'v1', 'No se lee');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/admin/verificaciones/v1/rechazar',
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ reason: 'No se lee' });
  });
});
