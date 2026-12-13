// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 13/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAdminSummary } from '../src/services/adminSummaryService';
import { ApiError } from '../src/services/apiClient';

afterEach(() => vi.restoreAllMocks());

describe('adminSummaryService (US-11.02, #635)', () => {
  it('pide las cifras del resumen con la sesión del admin', async () => {
    const summary = { rentals: 9, rentalsInProgress: 2, rentalVolume: '486.50' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(summary));

    const result = await getAdminSummary('token-admin');

    expect(result).toEqual(summary);
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/admin/resumen');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('GET');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer token-admin',
    );
  });

  it('propaga el 403 de una cuenta que no es de admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Solo un admin puede ver el resumen del panel.' }, { status: 403 }),
    );

    const error = await getAdminSummary('token-usuario').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      message: 'Solo un admin puede ver el resumen del panel.',
    });
  });
});
