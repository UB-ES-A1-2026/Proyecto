// Pantalla del armario, simulada (US-05.07, #591; tarea #660), según el wireframe aprobado el 14/12 y
// el contrato de #591. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const POINTS = [
  { id: 'pp-fuster', name: 'Biblioteca Jaume Fuster', address: 'Plaça de Lesseps, 20-22' },
  { id: 'pp-sants', name: 'Mercat de Sants', address: 'Carrer de Sant Jordi, 6' },
];

type Reply = () => Response | Promise<Response>;

function mockApi(open: Reply[] = [], list: Reply = () => Response.json(POINTS)) {
  let index = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if ((init?.method ?? 'GET') === 'GET' && url.endsWith('/armarios')) return list();
    if (init?.method === 'POST' && url.includes('/armarios/')) {
      const reply = open[Math.min(index, open.length - 1)];
      index += 1;
      if (!reply) throw new Error('abrir sin respuesta');
      return reply();
    }
    throw new Error(`petición inesperada: ${url}`);
  });
}

function openCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => init?.method === 'POST' && String(url).endsWith('/abrir'),
  );
}

function apiError(status: number, error: string, field?: string): Reply {
  return () => Response.json(field ? { error, field } : { error }, { status });
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('pantalla del armario (US-05.07, #591)', () => {
  it('/armario lista los armarios sin sesión y lleva a la pantalla de cada uno', async () => {
    const user = userEvent.setup();
    mockApi();

    const { router } = renderRoute('/armario');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Elige el armario' }),
    ).toBeVisible();
    expect(screen.getByText('Rentit · Armario')).toBeVisible();
    // Fuera del Layout de la web: ni navegación ni campana.
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual([
      'Biblioteca Jaume Fuster · Plaça de Lesseps, 20-22',
      'Mercat de Sants · Carrer de Sant Jordi, 6',
    ]);

    await user.click(screen.getByRole('link', { name: 'Mercat de Sants' }));
    expect(router.state.location.pathname).toBe('/armario/pp-sants');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Armario de Mercat de Sants' }),
    ).toBeVisible();
  });

  it('enseña el armario, su dirección y el campo «Código» con su ayuda', async () => {
    mockApi();

    renderRoute('/armario/pp-fuster');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Armario de Biblioteca Jaume Fuster' }),
    ).toBeVisible();
    expect(screen.getAllByText('Plaça de Lesseps, 20-22', { exact: false }).length).toBeGreaterThan(
      0,
    );
    const field = screen.getByRole('textbox', { name: 'Código' });
    expect(field).toHaveValue('');
    expect(field).toHaveAccessibleDescription(
      'Escribe o pega el código de 8 caracteres que ves en la app.',
    );
    expect(screen.getByRole('button', { name: 'Abrir taquilla' })).toBeEnabled();
  });

  it('con ?codigo= el campo sale escrito, pero no abre nada solo', async () => {
    const fetchMock = mockApi();

    renderRoute('/armario/pp-fuster?codigo=K7PMQ2XD');

    expect(await screen.findByRole('textbox', { name: 'Código' })).toHaveValue('K7PM-Q2XD');
    expect(openCalls(fetchMock)).toHaveLength(0);
  });

  it('con el campo vacío: «Escribe el código.» sin llamar a la API', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi();

    renderRoute('/armario/pp-fuster');
    await user.click(await screen.findByRole('button', { name: 'Abrir taquilla' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el código.');
    expect(screen.getByRole('textbox', { name: 'Código' })).toHaveAttribute('aria-invalid', 'true');
    expect(openCalls(fetchMock)).toHaveLength(0);
  });

  it('código no válido: lo dice y conserva lo escrito', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi([apiError(400, 'Este código no es válido.', 'code')]);

    renderRoute('/armario/pp-fuster');
    await user.type(await screen.findByRole('textbox', { name: 'Código' }), 'K7PM-Q2XB');
    await user.click(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este código no es válido.');
    expect(screen.getByRole('textbox', { name: 'Código' })).toHaveValue('K7PM-Q2XB');
    const [[url, init]] = openCalls(fetchMock);
    expect(String(url)).toMatch(/\/armarios\/pp-fuster\/abrir$/);
    expect(JSON.parse(String(init?.body))).toEqual({ code: 'K7PM-Q2XB' });
  });

  it('demasiados intentos (429)', async () => {
    const user = userEvent.setup();
    mockApi([apiError(429, 'Demasiados intentos. Espera 10 minutos y vuelve a probar.')]);

    renderRoute('/armario/pp-fuster');
    await user.type(await screen.findByRole('textbox', { name: 'Código' }), 'K7PM-Q2XD');
    await user.click(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Demasiados intentos. Espera 10 minutos y vuelve a probar.',
    );
  });

  it('sin conexión: «No hemos podido conectar con el servidor.»', async () => {
    const user = userEvent.setup();
    mockApi([() => Promise.reject(new TypeError('Failed to fetch'))]);

    renderRoute('/armario/pp-fuster');
    await user.type(await screen.findByRole('textbox', { name: 'Código' }), 'K7PM-Q2XD');
    await user.click(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido conectar con el servidor.',
    );
  });

  it('un error del servidor: «Ha ocurrido un error inesperado.»', async () => {
    const user = userEvent.setup();
    mockApi([apiError(500, 'Fallo interno')]);

    renderRoute('/armario/pp-fuster');
    await user.type(await screen.findByRole('textbox', { name: 'Código' }), 'K7PM-Q2XD');
    await user.click(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
  });

  it('un armario que no existe (URL a mano): «Este armario no existe.» en lugar del formulario', async () => {
    mockApi();

    renderRoute('/armario/no-existe');

    expect(await screen.findByRole('alert')).toHaveTextContent('Este armario no existe.');
    expect(screen.queryByRole('textbox', { name: 'Código' })).not.toBeInTheDocument();
  });

  it('un 404 al abrir también enseña «Este armario no existe.»', async () => {
    const user = userEvent.setup();
    mockApi([apiError(404, 'Este armario no existe.')]);

    renderRoute('/armario/pp-fuster');
    await user.type(await screen.findByRole('textbox', { name: 'Código' }), 'K7PM-Q2XD');
    await user.click(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este armario no existe.');
    expect(screen.queryByRole('textbox', { name: 'Código' })).not.toBeInTheDocument();
  });

  it('si no carga la lista sin conexión, lo dice', async () => {
    mockApi([], () => Promise.reject(new TypeError('Failed to fetch')));

    renderRoute('/armario');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido conectar con el servidor.',
    );
  });

  it('con el código bueno (doble clic): «Abriendo…», una sola llamada y «Taquilla 3 abierta»; «Terminar» vacía el campo', async () => {
    const user = userEvent.setup();
    let resolve: (response: Response) => void = () => {};
    const fetchMock = mockApi([() => new Promise<Response>((done) => (resolve = done))]);

    const { router } = renderRoute('/armario/pp-fuster?codigo=k7pmq2xd');
    await screen.findByRole('textbox', { name: 'Código' });
    await user.dblClick(screen.getByRole('button', { name: 'Abrir taquilla' }));

    expect(screen.getByRole('button', { name: 'Abriendo…' })).toBeDisabled();
    resolve(Response.json({ lockerNumber: 3, pickupPoint: { name: 'Biblioteca Jaume Fuster' } }));

    const title = await screen.findByRole('heading', { level: 1, name: 'Taquilla 3 abierta' });
    expect(title).toHaveFocus();
    expect(screen.getByText('Recoge el objeto y cierra la puerta.')).toBeVisible();
    expect(screen.getByText('Armario de Biblioteca Jaume Fuster')).toBeVisible();
    expect(openCalls(fetchMock)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Terminar' }));
    expect(await screen.findByRole('textbox', { name: 'Código' })).toHaveValue('');
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(router.state.location.pathname).toBe('/armario/pp-fuster');
  });
});
