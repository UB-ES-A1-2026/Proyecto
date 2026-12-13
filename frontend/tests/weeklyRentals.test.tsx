// «Alquileres por semana» del Resumen (US-11.07, #658): criterios de #596, wireframe
// docs/wireframes/US-11.07-grafico-semanas y contrato de #596.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WeeklyRentals } from '../src/services/adminWeeklyRentalsService';
import { renderRoute } from './renderRoute';

const SESSION_KEY = 'rentit.session';

const ADMIN = {
  token: 'token-de-admin',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'a1', username: 'admin', email: 'admin@rentit.test', role: 'admin' },
};

const MONDAYS = [
  '2026-10-19',
  '2026-10-26',
  '2026-11-02',
  '2026-11-09',
  '2026-11-16',
  '2026-11-23',
  '2026-11-30',
  '2026-12-07',
];

function weeks(values: number[]): WeeklyRentals {
  return { weeks: MONDAYS.map((weekStart, index) => ({ weekStart, rentals: values[index] })) };
}

const DATA = weeks([2, 3, 1, 4, 3, 5, 6, 2]);

type Handler = () => Response | Promise<Response>;

// El resto del Resumen responde vacío: aquí solo importa el panel nuevo.
function mockApi(weekly: Handler = () => Response.json(DATA)) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/admin/resumen/semanas')) return weekly();
    if (url.includes('/admin/riders')) return Response.json([]);
    if (url.includes('/admin/incidencias')) return Response.json({ incidents: [] });
    if (url.includes('/objetos'))
      return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
    return Response.json({ status: 'ok' });
  });
}

function panel() {
  return within(screen.getByRole('region', { name: 'Alquileres por semana' }));
}

beforeEach(() => localStorage.setItem(SESSION_KEY, JSON.stringify(ADMIN)));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('«Alquileres por semana» en el Resumen (US-11.07, #658)', () => {
  // Criterio 1
  it('el Resumen tiene «Alquileres por semana» con las últimas 8 semanas', async () => {
    mockApi();
    renderRoute('/admin');

    const chart = await screen.findByRole('img', { name: 'Alquileres por semana' });
    expect(screen.getByRole('heading', { level: 2, name: 'Alquileres por semana' })).toBeVisible();
    expect(chart.querySelectorAll('.weekly-chart-label')).toHaveLength(8);
    expect(
      [...chart.querySelectorAll('.weekly-chart-label')].map((label) => label.textContent),
    ).toEqual(['19/10', '26/10', '2/11', '9/11', '16/11', '23/11', '30/11', '7/12']);
    expect(panel().getByText(/26 en total/)).toBeInTheDocument();
  });

  it('pide las semanas con el token de la sesión', async () => {
    const fetchMock = mockApi();
    renderRoute('/admin');

    await screen.findByRole('img', { name: 'Alquileres por semana' });
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/admin/resumen/semanas'),
    );
    expect(call?.[1]).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer token-de-admin' },
    });
  });

  // Criterio 2
  it('cada barra muestra su número encima y su altura cuadra con él', async () => {
    mockApi();
    renderRoute('/admin');

    const chart = await screen.findByRole('img', { name: 'Alquileres por semana' });
    expect(
      [...chart.querySelectorAll('.weekly-chart-value')].map((value) => value.textContent),
    ).toEqual(['2', '3', '1', '4', '3', '5', '6', '2']);
    // La mayor (6) llega a la altura máxima; la de 3, a la mitad.
    const bars = [...chart.querySelectorAll('rect[rx]')];
    expect(bars).toHaveLength(8);
    expect(Number(bars[6].getAttribute('height'))).toBe(132);
    expect(Number(bars[1].getAttribute('height'))).toBe(66);
  });

  it('una semana con 0 no tiene barra pero sí su número', async () => {
    mockApi(() => Response.json(weeks([0, 3, 0, 0, 0, 0, 0, 1])));
    renderRoute('/admin');

    const chart = await screen.findByRole('img', { name: 'Alquileres por semana' });
    expect(chart.querySelectorAll('rect[rx]')).toHaveLength(2);
    expect(chart.querySelectorAll('.weekly-chart-value')[0]).toHaveTextContent('0');
  });

  it('una semana con pocos alquileres al lado de una con muchos sigue teniendo barra', async () => {
    mockApi(() => Response.json(weeks([1, 0, 0, 0, 0, 0, 1234, 0])));
    renderRoute('/admin');

    const chart = await screen.findByRole('img', { name: 'Alquileres por semana' });
    const bars = [...chart.querySelectorAll('rect[rx]')];
    expect(Number(bars[0].getAttribute('height'))).toBeGreaterThan(0);
  });

  // Criterio 3
  it('el gráfico se describe al lector de pantalla con el total y la semana con más', async () => {
    mockApi();
    renderRoute('/admin');

    const chart = await screen.findByRole('img', { name: 'Alquileres por semana' });
    expect(chart).toHaveAccessibleDescription(
      'Gráfico de barras: 26 alquileres en las últimas 8 semanas, del 19/10 al 13/12. La semana con más es la del 30/11, con 6 alquileres. Las cifras de cada semana están en la tabla de debajo.',
    );
  });

  it('«Ver las cifras en una tabla» enseña las mismas cifras por semana', async () => {
    mockApi();
    const user = userEvent.setup();
    renderRoute('/admin');

    await screen.findByRole('img', { name: 'Alquileres por semana' });
    await user.click(panel().getByText('Ver las cifras en una tabla'));
    const table = panel().getByRole('table', { name: 'Alquileres por semana' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent('Del 19/10 al 25/102');
    expect(rows[6]).toHaveTextContent('Del 30/11 al 6/126');
    expect(rows[7]).toHaveTextContent('Del 7/12 al 13/12 (esta semana)2');
  });

  // Criterio 4
  it('sin alquileres en las 8 semanas se muestra «Todavía no hay alquileres.»', async () => {
    mockApi(() => Response.json(weeks([0, 0, 0, 0, 0, 0, 0, 0])));
    renderRoute('/admin');

    expect(await screen.findByText('Todavía no hay alquileres.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Alquileres por semana' })).not.toBeInTheDocument();
    expect(screen.queryByText('Ver las cifras en una tabla')).not.toBeInTheDocument();
  });

  it('mientras carga, lo anuncia al lector de pantalla', async () => {
    let answer: (response: Response) => void = () => {};
    mockApi(() => new Promise<Response>((resolve) => (answer = resolve)));
    renderRoute('/admin');

    await waitFor(() =>
      expect(panel().getByRole('status')).toHaveTextContent('Cargando el gráfico…'),
    );
    answer(Response.json(DATA));
    expect(await screen.findByRole('img', { name: 'Alquileres por semana' })).toBeInTheDocument();
  });

  it('si la petición falla, avisa en el panel y el resto del Resumen sigue', async () => {
    mockApi(() => Response.json({ error: 'Error interno.' }, { status: 500 }));
    renderRoute('/admin');

    expect(await screen.findByText('No hemos podido cargar el gráfico.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Solicitudes por revisar' }),
    ).toBeVisible();
  });

  it('con un 403 (ya no es admin) también avisa en el panel', async () => {
    mockApi(() =>
      Response.json({ error: 'Solo un admin puede ver el resumen del panel.' }, { status: 403 }),
    );
    renderRoute('/admin');

    expect(await screen.findByText('No hemos podido cargar el gráfico.')).toBeInTheDocument();
  });

  it('si la respuesta no tiene la forma del contrato, avisa en lugar de pintar algo', async () => {
    mockApi(() => Response.json({ status: 'ok' }));
    renderRoute('/admin');

    expect(await screen.findByText('No hemos podido cargar el gráfico.')).toBeInTheDocument();
  });

  it('con la sesión caducada (401), cierra la sesión', async () => {
    mockApi(() => Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 }));
    renderRoute('/admin');

    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
  });
});
