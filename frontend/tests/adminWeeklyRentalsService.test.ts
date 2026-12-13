// Servicio de «Alquileres por semana» (US-11.07, #658), con el contrato de #596. Generado con
// asistencia de IA (Claude) – pendiente de revisar por Kai.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatWeekDay,
  getWeeklyRentals,
  isWeeklyRentals,
  weekEnd,
} from '../src/services/adminWeeklyRentalsService';

afterEach(() => vi.restoreAllMocks());

describe('getWeeklyRentals', () => {
  it('pide GET /admin/resumen/semanas con el token', async () => {
    const body = { weeks: [{ weekStart: '2026-12-07', rentals: 2 }] };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));

    await expect(getWeeklyRentals('token-de-admin')).resolves.toEqual(body);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/admin\/resumen\/semanas$/);
    expect(init).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer token-de-admin' },
    });
  });

  it('con un 403 lanza el mensaje de la API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Solo un admin puede ver el resumen del panel.' }, { status: 403 }),
    );

    await expect(getWeeklyRentals('token-de-ana')).rejects.toMatchObject({
      status: 403,
      message: 'Solo un admin puede ver el resumen del panel.',
    });
  });
});

describe('isWeeklyRentals', () => {
  it('acepta la forma del contrato', () => {
    expect(isWeeklyRentals({ weeks: [{ weekStart: '2026-11-30', rentals: 0 }] })).toBe(true);
  });

  it.each([
    null,
    { status: 'ok' },
    { weeks: 'no' },
    { weeks: [{ weekStart: '30/11', rentals: 1 }] },
    { weeks: [{ weekStart: '2026-11-30', rentals: -1 }] },
    { weeks: [{ weekStart: '2026-11-30', rentals: 1.5 }] },
    { weeks: [{ weekStart: '2026-11-30' }] },
  ])('rechaza %j', (value) => {
    expect(isWeeklyRentals(value)).toBe(false);
  });
});

describe('fechas de las semanas', () => {
  it('escribe el lunes como «30/11», sin ceros delante', () => {
    expect(formatWeekDay('2026-11-30')).toBe('30/11');
    expect(formatWeekDay('2026-11-02')).toBe('2/11');
  });

  it('el domingo de la semana, también al cambiar de mes y de año', () => {
    expect(weekEnd('2026-11-30')).toBe('2026-12-06');
    expect(weekEnd('2026-12-28')).toBe('2027-01-03');
  });
});
