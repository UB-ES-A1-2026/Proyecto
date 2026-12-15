// Generado con asistencia de IA (Claude)
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvailableJob, DoneJob, Earnings, MyJob } from '../src/services/riderJobService';
import { renderRoute } from './renderRoute';
import { sseResponse } from './trackingFixtures';

// US-10.01 Rider acepta entregas disponibles, frontend (#293): criterios de la historia (#78).
// US-10.02 Ver las entregas que ya he hecho, frontend (#602): criterios de la historia (#79).
// US-10.04 Ver cuánto he ganado por semana y por mes, frontend (#603): criterios de #595.

const RIDER = {
  token: 'token-de-dani',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: {
    id: 'r1',
    username: 'dani',
    email: 'dani@rentit.test',
    role: 'user',
    isRider: true,
    riderStatus: 'approved',
  },
};

const TIENDA: AvailableJob = {
  id: 'j1',
  leg: 'outbound',
  item: { id: 'i1', title: 'Tienda de campaña para 4 personas' },
  startDate: '2026-11-16',
  slot: 'asap',
  fee: '3.00',
  pickupNeighborhood: 'Gràcia',
  deliveryNeighborhood: 'Les Corts',
};
const TALADRO: AvailableJob = {
  id: 'j2',
  leg: 'outbound',
  item: { id: 'i2', title: 'Taladro percutor Bosch' },
  startDate: '2026-11-21',
  slot: '09:00-11:00',
  fee: '5.00',
  pickupNeighborhood: 'Gràcia',
  deliveryNeighborhood: 'Eixample',
};
const PROYECTOR: AvailableJob = {
  id: 'j3',
  leg: 'outbound',
  item: { id: 'i3', title: 'Proyector Full HD' },
  startDate: '2026-11-17',
  slot: '17:00-19:00',
  fee: '7.00',
  pickupNeighborhood: 'Poblenou',
  deliveryNeighborhood: 'Sarrià',
};

function mine(job: AvailableJob, pickupAddress: string, deliveryAddress: string): MyJob {
  return { ...job, pickupAddress, deliveryAddress, status: 'assigned' };
}
const TALADRO_MIO = mine(TALADRO, 'Carrer de Verdi, 12, 2.º 1.ª', 'Carrer de Mallorca, 120, 3.º');
const TIENDA_MIA = mine(TIENDA, 'Carrer de Torrijos, 40', 'Travessera de les Corts, 50');

// Entregas hechas (US-10.02). Las horas son UTC: en noviembre, Madrid va una hora por delante.
function done(job: AvailableJob, deliveredAt: string): DoneJob {
  return { ...job, deliveredAt };
}
const TALADRO_HECHO = done(TALADRO, '2026-11-16T09:12:00.000Z');
const PROYECTOR_HECHO = done(PROYECTOR, '2026-11-15T16:40:00.000Z');
// A las 23:30 UTC del 14 ya es el 15 en Madrid: va con las de «Ayer».
const TIENDA_HECHA = done(TIENDA, '2026-11-14T23:30:00.000Z');
const ESCALERA_HECHA = done(
  { ...TIENDA, id: 'j4', item: { id: 'i4', title: 'Escalera plegable' } },
  '2026-11-03T11:05:00.000Z',
);

const NO_EARNINGS: Earnings = {
  week: { amount: '0.00', deliveries: 0 },
  month: { amount: '0.00', deliveries: 0 },
  total: { amount: '0.00', deliveries: 0 },
  byMonth: [],
};
const EARNINGS: Earnings = {
  week: { amount: '7.00', deliveries: 1 },
  month: { amount: '12.00', deliveries: 2 },
  total: { amount: '29.00', deliveries: 5 },
  byMonth: [
    { month: '2026-11', amount: '12.00', deliveries: 2 },
    { month: '2026-10', amount: '17.00', deliveries: 3 },
  ],
};

type Reply = Response | (() => Response | Promise<Response>);

// Responde según el método y el final de la URL; cada ruta puede tener varias respuestas seguidas.
function mockApi(
  routes: Record<string, Reply | Reply[]>,
  // El canal de tiempo real (mejora #754): por defecto, abierto y callado.
  stream: () => Response = () => sseResponse().response,
) {
  const calls: Record<string, number> = {};
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/eventos/stream')) return stream();
    const key = Object.keys(routes).find((candidate) => {
      const [routeMethod, path] = candidate.split(' ');
      return routeMethod === method && url.endsWith(path);
    });
    // «Hechas» y lo ganado se piden siempre al entrar: sin respuesta propia, no hay nada.
    if (!key && method === 'GET' && url.endsWith('/trabajos/hechos')) {
      return Response.json({ jobs: [] });
    }
    if (!key && method === 'GET' && url.endsWith('/trabajos/ganancias')) {
      return Response.json(NO_EARNINGS);
    }
    if (!key) throw new Error(`Petición inesperada: ${method} ${url}`);
    const replies = ([] as Reply[]).concat(routes[key]);
    const index = Math.min(calls[key] ?? 0, replies.length - 1);
    calls[key] = (calls[key] ?? 0) + 1;
    const reply = replies[index];
    return typeof reply === 'function' ? reply() : reply.clone();
  });
}

function logIn(session: unknown = RIDER) {
  localStorage.setItem('rentit.session', JSON.stringify(session));
}

// La tarjeta de un trabajo, por el título del objeto.
const card = (title: string) =>
  screen.getByRole('heading', { level: 3, name: title }).closest('li') as HTMLElement;
const acceptButton = (title: string) => screen.getByRole('button', { name: `Aceptar ${title}` });

beforeEach(() => {
  // Solo se finge la fecha: «hoy» es el 16 de noviembre de 2026.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('Trabajos disponibles (criterios 1 y 2)', () => {
  it('agrupa por día y cada trabajo enseña el objeto, los barrios, la franja y la tarifa, sin direcciones', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA, PROYECTOR, TALADRO] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: TIENDA.item.title });
    const tienda = card(TIENDA.item.title);
    expect(tienda).toHaveTextContent('Recogida Gràcia Entrega Les Corts');
    expect(tienda).toHaveTextContent('Lo antes posible');
    expect(tienda).toHaveTextContent(/Tarifa 3,00\s€/);
    expect(
      within(tienda).getByRole('button', { name: `Aceptar ${TIENDA.item.title}` }),
    ).toHaveTextContent('Aceptar');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Hoy',
      'Mañana',
      'Sábado, 21 de noviembre',
    ]);
    expect(card(TALADRO.item.title)).toHaveTextContent('De 09:00 a 11:00');
    expect(screen.queryByText(/Carrer/)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Disponibles (3)' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Mis trabajos (0)' })).toBeInTheDocument();
  });

  it('pide la lista con la sesión del rider', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: TIENDA.item.title });
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-dani');
    }
  });

  it('sin trabajos lo dice con el texto de la historia', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    expect(await screen.findByText('No hay trabajos disponibles ahora mismo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument();
  });

  it('si falla la carga lo dice y «Reintentar» la vuelve a pedir', async () => {
    logIn();
    mockApi({
      'GET /trabajos': [
        Response.json({ error: 'Error interno.' }, { status: 500 }),
        Response.json({ jobs: [TIENDA] }),
      ],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se han podido cargar los trabajos.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByRole('heading', { level: 3, name: TIENDA.item.title }),
    ).toBeInTheDocument();
  });

  it('si la API lo rechaza (403), enseña su motivo', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json(
        { error: 'Solo los riders aceptados pueden ver los trabajos.' },
        { status: 403 },
      ),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo los riders aceptados pueden ver los trabajos.',
    );
  });

  it('con la sesión caducada (401) vuelve al login', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ error: 'Sesión caducada.' }, { status: 401 }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    const { router } = renderRoute('/trabajos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});

describe('Aceptar cada trabajo por separado (criterio 3)', () => {
  it('acepta solo ese trabajo, lo pasa a «Mis trabajos» y se queda en la lista para aceptar más', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TIENDA, TALADRO, PROYECTOR] }),
        Response.json({ jobs: [TIENDA, PROYECTOR] }),
      ],
      'GET /trabajos/mios': [Response.json({ jobs: [] }), Response.json({ jobs: [TALADRO_MIO] })],
      'POST /trabajos/j2/aceptar': Response.json({ job: TALADRO_MIO }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    await user.click(acceptButton(TALADRO.item.title));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Has aceptado «Taladro percutor Bosch». Lo tienes en Mis trabajos, con las direcciones.',
    );
    expect(router.state.location.pathname).toBe('/trabajos');
    expect(
      screen.queryByRole('heading', { level: 3, name: TALADRO.item.title }),
    ).not.toBeInTheDocument();
    expect(acceptButton(TIENDA.item.title)).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Disponibles (2)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis trabajos (1)' })).toBeInTheDocument();

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(String(posts[0][0])).toMatch(/\/trabajos\/j2\/aceptar$/);
    expect(new Headers(posts[0][1]?.headers).get('Authorization')).toBe('Bearer token-de-dani');

    // El enlace del aviso lleva a «Mis trabajos», con la dirección completa.
    await user.click(screen.getByRole('link', { name: 'Mis trabajos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/trabajos/mios'));
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    const taladro = card(TALADRO.item.title);
    expect(taladro).toHaveTextContent('Recogida Carrer de Verdi, 12, 2.º 1.ª (Gràcia)');
    expect(taladro).toHaveTextContent('Entrega Carrer de Mallorca, 120, 3.º (Eixample)');
    expect(taladro).toHaveTextContent(/Tarifa 5,00\s€/);
    expect(taladro).toHaveTextContent('Asignada');
    expect(within(taladro).getByRole('link', { name: 'Ver seguimiento' })).toHaveAttribute(
      'href',
      '/entregas/j2',
    );
  });

  it('se pueden aceptar varios seguidos y el aviso es del último', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA, TALADRO] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/j1/aceptar': Response.json({ job: TIENDA_MIA }),
      'POST /trabajos/j2/aceptar': Response.json({ job: TALADRO_MIO }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }));
    expect(await screen.findByRole('status')).toHaveTextContent('Has aceptado «Tienda');
    await user.click(acceptButton(TALADRO.item.title));

    expect(await screen.findByRole('status')).toHaveTextContent('Has aceptado «Taladro');
    expect(await screen.findByText('No hay trabajos disponibles ahora mismo.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis trabajos (2)' })).toBeInTheDocument();
  });

  it('mientras acepta, ese botón dice «Aceptando…» y los demás siguen activos', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA, TALADRO] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/j1/aceptar': () => new Promise<Response>(() => undefined),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }));

    const busy = screen.getByRole('button', { name: `Aceptando ${TIENDA.item.title}…` });
    expect(busy).toBeDisabled();
    expect(busy).toHaveTextContent('Aceptando…');
    expect(acceptButton(TALADRO.item.title)).toBeEnabled();
  });

  it('si falla, lo dice y el trabajo sigue en la lista para reintentar', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/j1/aceptar': Response.json({ error: 'Error interno.' }, { status: 500 }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido aceptar el trabajo. Inténtalo de nuevo.',
    );
    expect(acceptButton(TIENDA.item.title)).toBeEnabled();
  });

  it('con la sesión caducada (401) al aceptar vuelve al login', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/j1/aceptar': Response.json({ error: 'Sesión caducada.' }, { status: 401 }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});

describe('Ya asignado a otro rider (criterio 4)', () => {
  it('avisa, quita el trabajo de la lista y la vuelve a pedir', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TIENDA, TALADRO] }),
        Response.json({ jobs: [TALADRO] }),
      ],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/j1/aceptar': Response.json(
        { error: 'Ya asignado a otro rider.' },
        { status: 409 },
      ),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tienda de campaña para 4 personas: Ya asignado a otro rider.',
    );
    expect(router.state.location.pathname).toBe('/trabajos');
    expect(
      screen.queryByRole('heading', { level: 3, name: TIENDA.item.title }),
    ).not.toBeInTheDocument();
    expect(acceptButton(TALADRO.item.title)).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(
          ([url, init]) => (init?.method ?? 'GET') === 'GET' && String(url).endsWith('/trabajos'),
        ),
      ).toHaveLength(2),
    );
  });
});

describe('Mis trabajos', () => {
  it('sin ninguno lo dice', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos/mios');

    expect(await screen.findByText('Todavía no has aceptado ningún trabajo.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis trabajos (0)' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  // Bug #745: cambiar de pestaña no vuelve a montar la página. Generado con asistencia de IA –
  // revisado por Max, 14/12/2026.
  it('cambiar de pestaña no vuelve a pedir los trabajos ni quita el aviso (bug #745)', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TIENDA, TALADRO] }),
        Response.json({ jobs: [TIENDA] }),
      ],
      'GET /trabajos/mios': [Response.json({ jobs: [] }), Response.json({ jobs: [TALADRO_MIO] })],
      'POST /trabajos/j2/aceptar': Response.json({ job: TALADRO_MIO }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');
    await user.click(await screen.findByRole('button', { name: `Aceptar ${TALADRO.item.title}` }));
    await screen.findByRole('status');
    const gets = () => fetchMock.mock.calls.filter(([, init]) => !init?.method).length;
    const before = gets();

    await user.click(screen.getByRole('link', { name: 'Mis trabajos (1)' }));
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    // Las pestañas no vuelven a cero mientras tanto.
    expect(screen.getByRole('link', { name: 'Disponibles (1)' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Disponibles (1)' }));

    expect(screen.getByRole('status')).toHaveTextContent('Has aceptado «Taladro percutor Bosch».');
    expect(gets()).toBe(before);
  });

  it('la pestaña «Disponibles» vuelve a la lista para aceptar', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [TALADRO_MIO] }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos/mios');

    await user.click(await screen.findByRole('link', { name: 'Disponibles (1)' }));

    expect(
      await screen.findByRole('button', { name: `Aceptar ${TIENDA.item.title}` }),
    ).toBeInTheDocument();
  });
});

function wideScreen() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
}

describe('Entregas hechas (US-10.02)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('«Hechas» enseña sus entregas por el día en que las entregó, con los barrios, la franja, la hora y la tarifa', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({
        jobs: [TALADRO_HECHO, PROYECTOR_HECHO, TIENDA_HECHA, ESCALERA_HECHA],
      }),
    });
    renderRoute('/trabajos/hechas');

    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    expect(screen.getByRole('link', { name: 'Hechas (4)' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Hoy',
      'Ayer',
      'Martes, 3 de noviembre',
    ]);
    expect(
      within(screen.getByRole('list', { name: 'Entregas de Ayer' }))
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual([PROYECTOR.item.title, TIENDA.item.title]);

    const taladro = card(TALADRO.item.title);
    expect(taladro).toHaveTextContent('Entregada');
    expect(taladro).toHaveTextContent('Recogida Gràcia Entrega Eixample');
    expect(taladro).toHaveTextContent('De 09:00 a 11:00 · Entregada a las 10:12');
    expect(taladro).toHaveTextContent(/Tarifa 5,00\s€/);
    expect(within(taladro).getByRole('link', { name: 'Ver seguimiento' })).toHaveAttribute(
      'href',
      '/entregas/j2',
    );
    expect(card(TIENDA.item.title)).toHaveTextContent('Lo antes posible · Entregada a las 00:30');
    expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument();
  });

  it('el número de entregas sale en la pestaña desde «Disponibles» y se piden con la sesión del rider', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({ jobs: [TALADRO_HECHO, PROYECTOR_HECHO] }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('link', { name: 'Hechas (2)' }));

    expect(
      await screen.findByRole('heading', { level: 3, name: TALADRO.item.title }),
    ).toBeInTheDocument();
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-dani');
    }
  });

  it('sin entregas lo dice con el texto de la historia', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos/hechas');

    expect(await screen.findByText('Todavía no has hecho ninguna entrega.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hechas (0)' })).toBeInTheDocument();
  });

  it('si no cargan, lo dice, las otras pestañas cargan igual y «Reintentar» las vuelve a pedir', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': [
        Response.json({ error: 'Error interno.' }, { status: 500 }),
        Response.json({ jobs: [TALADRO_HECHO] }),
      ],
    });
    const user = userEvent.setup();
    renderRoute('/trabajos/hechas');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus entregas. Inténtalo de nuevo más tarde.',
    );
    expect(screen.getByRole('link', { name: 'Hechas' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Disponibles (1)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByRole('heading', { level: 3, name: TALADRO.item.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hechas (1)' })).toBeInTheDocument();
  });

  it('con la sesión caducada (401) vuelve al login', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({ error: 'Sesión caducada.' }, { status: 401 }),
    });
    renderRoute('/trabajos/hechas');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iniciar sesión' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });

  it('en pantallas anchas, el detalle lleva el día, la hora de entrega y «Ver seguimiento»', async () => {
    wideScreen();
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({ jobs: [TALADRO_HECHO, PROYECTOR_HECHO] }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos/hechas');

    const detail = await screen.findByRole('region', { name: 'Trabajo elegido' });
    expect(detail).toHaveTextContent('Hoy');
    expect(detail).toHaveTextContent('Entregada a las 10:12');
    expect(within(detail).getByRole('link', { name: 'Ver seguimiento' })).toHaveAttribute(
      'href',
      '/entregas/j2',
    );

    await user.click(screen.getByRole('button', { name: PROYECTOR.item.title }));
    expect(screen.getByRole('region', { name: 'Trabajo elegido' })).toHaveTextContent('Ayer');
  });
});

describe('Ganancias (US-10.04)', () => {
  const figure = (label: string) =>
    within(screen.getByRole('region', { name: 'Tus ganancias' }))
      .getByText(label)
      .closest('li') as HTMLElement;

  it('arriba de «Hechas» salen esta semana, este mes y el total, y debajo cada mes con sus entregas', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({ jobs: [TALADRO_HECHO] }),
      'GET /trabajos/ganancias': Response.json(EARNINGS),
    });
    renderRoute('/trabajos/hechas');

    await screen.findByRole('region', { name: 'Tus ganancias' });
    expect(figure('Esta semana')).toHaveTextContent(/Esta semana7,00\s€1 entrega$/);
    expect(figure('Este mes')).toHaveTextContent(/Este mes12,00\s€2 entregas$/);
    expect(figure('Total')).toHaveTextContent(/Total29,00\s€5 entregas$/);

    expect(screen.getByRole('heading', { level: 2, name: 'Por meses' })).toBeInTheDocument();
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'MesEntregasGanado',
      expect.stringMatching(/^Noviembre de 20262\s?12,00\s€$/),
      expect.stringMatching(/^Octubre de 20263\s?17,00\s€$/),
    ]);
    // La lista de entregas sigue debajo.
    expect(card(TALADRO.item.title)).toHaveTextContent('Entregada a las 10:12');
  });

  it('sin entregas, las tres cifras a 0 € y sin «Por meses»', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos/hechas');

    await screen.findByRole('region', { name: 'Tus ganancias' });
    for (const label of ['Esta semana', 'Este mes', 'Total']) {
      expect(figure(label)).toHaveTextContent(/0,00\s€0 entregas$/);
    }
    expect(screen.queryByRole('heading', { name: 'Por meses' })).not.toBeInTheDocument();
    expect(screen.getByText('Todavía no has hecho ninguna entrega.')).toBeInTheDocument();
  });

  it('si no cargan, lo dice y la lista de entregas se sigue viendo', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({ jobs: [TALADRO_HECHO] }),
      'GET /trabajos/ganancias': Response.json({ error: 'Error interno.' }, { status: 500 }),
    });
    renderRoute('/trabajos/hechas');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus ganancias.',
    );
    expect(
      await screen.findByRole('heading', { level: 3, name: TALADRO.item.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tus ganancias' })).not.toBeInTheDocument();
  });

  it('las ganancias solo salen en «Hechas»', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/ganancias': Response.json(EARNINGS),
    });
    renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: TIENDA.item.title });
    expect(screen.queryByRole('region', { name: 'Tus ganancias' })).not.toBeInTheDocument();
  });

  it('con la sesión caducada (401) vuelve al login', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/ganancias': Response.json({ error: 'Sesión caducada.' }, { status: 401 }),
    });
    renderRoute('/trabajos/hechas');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iniciar sesión' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });
});

// Lista y detalle en pantallas anchas (decisión de Kai, 20/11). Generado con asistencia de IA (Claude).
describe('Trabajos con lista y detalle (pantallas anchas)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('elige el primero, lo enseña entero a la derecha y se acepta desde ahí', async () => {
    wideScreen();
    logIn();
    mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TIENDA, TALADRO] }),
        Response.json({ jobs: [TALADRO] }),
      ],
      'GET /trabajos/mios': [Response.json({ jobs: [] }), Response.json({ jobs: [TIENDA_MIA] })],
      'POST /trabajos/j1/aceptar': Response.json({ job: TIENDA_MIA }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    const tienda = await screen.findByRole('button', { name: TIENDA.item.title });
    expect(tienda).toHaveAttribute('aria-pressed', 'true');
    const detail = screen.getByRole('region', { name: 'Trabajo elegido' });
    expect(detail).toHaveTextContent('Recogida Gràcia Entrega Les Corts');
    expect(detail).toHaveTextContent('Hoy');

    await user.click(screen.getByRole('button', { name: TALADRO.item.title }));
    expect(screen.getByRole('region', { name: 'Trabajo elegido' })).toHaveTextContent(
      'Recogida Gràcia Entrega Eixample',
    );

    await user.click(screen.getByRole('button', { name: TIENDA.item.title }));
    await user.click(
      within(screen.getByRole('region', { name: 'Trabajo elegido' })).getByRole('button', {
        name: `Aceptar ${TIENDA.item.title}`,
      }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent('Has aceptado «Tienda');
    // Sale de la lista y se elige el siguiente.
    expect(screen.getByRole('button', { name: TALADRO.item.title })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('en «Mis trabajos» el detalle lleva las direcciones y «Ver seguimiento»', async () => {
    wideScreen();
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [TALADRO_MIO] }),
    });
    renderRoute('/trabajos/mios');

    const detail = await screen.findByRole('region', { name: 'Trabajo elegido' });
    expect(detail).toHaveTextContent('Recogida Carrer de Verdi, 12, 2.º 1.ª (Gràcia)');
    expect(within(detail).getByRole('link', { name: 'Ver seguimiento' })).toHaveAttribute(
      'href',
      '/entregas/j2',
    );
  });
});

// La API del backend (#292) puede no tener la tarifa, el barrio o las direcciones de un trabajo
// antiguo: se enseña lo que haya, sin «null». Generado con asistencia de IA (Claude).
describe('Trabajos con datos incompletos', () => {
  it('sin tarifa no sale «Tarifa» y sin barrio de entrega sale «—»', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({
        jobs: [{ ...TIENDA, fee: null, deliveryNeighborhood: null }],
      }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: TIENDA.item.title });
    const tienda = card(TIENDA.item.title);
    expect(tienda).not.toHaveTextContent('Tarifa');
    expect(tienda).toHaveTextContent('Recogida Gràcia Entrega —');
    expect(tienda).not.toHaveTextContent('null');
  });

  it('en «Mis trabajos», sin dirección sale el barrio, y el estado «pending» con su texto', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({
        jobs: [{ ...TALADRO_MIO, pickupAddress: null, deliveryAddress: null, status: 'pending' }],
      }),
    });
    renderRoute('/trabajos/mios');

    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    const taladro = card(TALADRO.item.title);
    expect(taladro).toHaveTextContent('Recogida Gràcia Entrega Eixample');
    expect(taladro).toHaveTextContent('Pendiente de entrega');
    expect(taladro).not.toHaveTextContent('null');
  });
});

// Tarea #776 (US-10.05, #734): las devoluciones con rider en las tres pestañas. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
describe('Devoluciones con rider (US-10.05, #734)', () => {
  afterEach(() => vi.unstubAllGlobals());

  const RACLETTE: AvailableJob = {
    id: 'r9',
    leg: 'return',
    item: { id: 'i9', title: 'Máquina de raclette para 6' },
    startDate: '2026-11-16',
    slot: 'asap',
    fee: '5.00',
    pickupNeighborhood: 'Gràcia',
    deliveryNeighborhood: 'Eixample',
  };

  it('«Disponibles» enseña la etiqueta «Devolución» y la entrega sigue con «Entrega», sin direcciones', async () => {
    logIn();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [RACLETTE, TIENDA] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');

    await screen.findByRole('heading', { level: 3, name: RACLETTE.item.title });
    const devolucion = card(RACLETTE.item.title);
    expect(within(devolucion).getByText('Devolución')).toBeVisible();
    expect(devolucion).toHaveTextContent('Recogida Gràcia Entrega Eixample');
    expect(devolucion).toHaveTextContent('Lo antes posible');
    expect(devolucion).toHaveTextContent(/Tarifa 5,00\s€/);
    expect(within(card(TIENDA.item.title)).queryByText('Devolución')).not.toBeInTheDocument();
    expect(within(card(TIENDA.item.title)).getAllByText('Entrega')).toHaveLength(2);
  });

  it('aceptarla llama a «/vuelta/aceptar», la pasa a «Mis trabajos» con las direcciones y no toca la ida', async () => {
    logIn();
    const fetchMock = mockApi({
      // La ida y la vuelta de la misma reserva: solo desaparece la que se acepta.
      'GET /trabajos': Response.json({ jobs: [RACLETTE, { ...RACLETTE, leg: 'outbound' }] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/r9/vuelta/aceptar': Response.json({
        job: {
          ...mine(RACLETTE, 'Carrer de Verdi, 32, 1.º 2.ª', 'Carrer del Consell de Cent, 210'),
          status: 'assigned',
        },
      }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await screen.findAllByRole('button', { name: `Aceptar ${RACLETTE.item.title}` });
    const returnCard = screen.getByText('Devolución').closest('li') as HTMLElement;
    await user.click(within(returnCard).getByRole('button', { name: /^Aceptar/ }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Has aceptado «Máquina de raclette para 6».',
    );
    expect(screen.queryByText('Devolución')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Aceptar/ })).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/r9/aceptar'))).toBe(false);
    await user.click(screen.getByRole('link', { name: 'Mis trabajos' }));
    expect(await screen.findByText('Devolución')).toBeVisible();
    expect(screen.getByText(/Carrer de Verdi, 32/)).toBeVisible();
  });

  it('si el arrendatario canceló (409) lo dice con el texto de la API y la quita de la lista', async () => {
    logIn();
    mockApi({
      'GET /trabajos': [Response.json({ jobs: [RACLETTE] }), Response.json({ jobs: [] })],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/r9/vuelta/aceptar': Response.json(
        { error: 'El arrendatario ya no necesita esta devolución.' },
        { status: 409 },
      ),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${RACLETTE.item.title}` }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Máquina de raclette para 6: El arrendatario ya no necesita esta devolución.',
    );
    expect(screen.queryByText('Devolución')).not.toBeInTheDocument();
  });

  it('si otro rider se adelantó en la devolución (409) sale «Ya asignado a otro rider.»', async () => {
    logIn();
    mockApi({
      'GET /trabajos': [Response.json({ jobs: [RACLETTE] }), Response.json({ jobs: [] })],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'POST /trabajos/r9/vuelta/aceptar': Response.json(
        { error: 'Ya asignado a otro rider.' },
        { status: 409 },
      ),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    await user.click(await screen.findByRole('button', { name: `Aceptar ${RACLETTE.item.title}` }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya asignado a otro rider.');
  });

  it('«Hechas» enseña la ida y la vuelta de la misma reserva sin repetir claves', async () => {
    logIn();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
      'GET /trabajos/hechos': Response.json({
        jobs: [
          done(RACLETTE, '2026-11-16T09:12:00.000Z'),
          done({ ...RACLETTE, leg: 'outbound' }, '2026-11-14T10:00:00.000Z'),
        ],
      }),
    });
    renderRoute('/trabajos/hechas');

    await screen.findByRole('link', { name: 'Hechas (2)' });
    expect(
      await screen.findAllByRole('heading', { level: 3, name: RACLETTE.item.title }),
    ).toHaveLength(2);
    expect(screen.getByText('Devolución')).toBeVisible();
    expect(screen.getByText(/Devuelta a las/)).toBeVisible();
    expect(screen.getByText(/Entregada a las/)).toBeVisible();
    expect(errors).not.toHaveBeenCalled();
  });

  it('en pantallas anchas, elegir la vuelta no elige también la ida de la misma reserva', async () => {
    logIn();
    wideScreen();
    mockApi({
      'GET /trabajos': Response.json({ jobs: [RACLETTE, { ...RACLETTE, leg: 'outbound' }] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    const user = userEvent.setup();
    renderRoute('/trabajos');

    const picks = await screen.findAllByRole('button', { name: RACLETTE.item.title });
    await user.click(picks[1]);

    expect(picks[1]).toHaveAttribute('aria-pressed', 'true');
    expect(picks[0]).toHaveAttribute('aria-pressed', 'false');
    const detail = screen.getByRole('region', { name: 'Trabajo elegido' });
    expect(within(detail).queryByText('Devolución')).not.toBeInTheDocument();
  });
});

// Mejora #754: «Disponibles» y «Mis trabajos» se ponen al día solos. Generado con asistencia de IA –
// revisado por Max, 14/12/2026.
describe('Actualización en vivo (mejora #754)', () => {
  // Cada cuánto consulta «Disponibles» con la pestaña visible.
  const JOBS_POLLING_MS = 15_000;
  const listCalls = (fetchMock: ReturnType<typeof mockApi>, path: string) =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path)).length;

  async function tick(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  beforeEach(() => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 10, 16, 12, 0));
  });

  it('un trabajo nuevo aparece en «Disponibles» sin recargar ni volver al esqueleto', async () => {
    logIn();
    mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TALADRO] }),
        Response.json({ jobs: [PROYECTOR, TALADRO] }),
      ],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });

    await tick(JOBS_POLLING_MS);

    expect(
      await screen.findByRole('heading', { level: 3, name: PROYECTOR.item.title }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Disponibles (2)' })).toBeInTheDocument();
    // La lista que había no se ha quitado en ningún momento.
    expect(screen.getByRole('heading', { level: 3, name: TALADRO.item.title })).toBeVisible();
    expect(screen.queryByText('Cargando los trabajos…')).not.toBeInTheDocument();
  });

  it('con la pestaña oculta no consulta, y al volver a verla lo hace', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': Response.json({ jobs: [TALADRO] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });
    const initial = listCalls(fetchMock, '/trabajos');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    await tick(JOBS_POLLING_MS * 3);
    expect(listCalls(fetchMock, '/trabajos')).toBe(initial);

    visibility.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(listCalls(fetchMock, '/trabajos')).toBe(initial + 1));
  });

  it('un aviso del canal pone al día «Mis trabajos»', async () => {
    logIn();
    const stream = sseResponse();
    mockApi(
      {
        'GET /trabajos': Response.json({ jobs: [] }),
        'GET /trabajos/mios': [
          Response.json({ jobs: [TALADRO_MIO] }),
          Response.json({ jobs: [TALADRO_MIO, TIENDA_MIA] }),
        ],
      },
      () => stream.response,
    );
    renderRoute('/trabajos/mios');
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });

    stream.send('id: 1\nevent: entrega.estado\ndata: {"reservationId":"j1"}\n\n');

    expect(await screen.findByRole('heading', { level: 3, name: TIENDA.item.title })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Mis trabajos (2)' })).toBeInTheDocument();
  });

  it('si la actualización falla se queda lo que había y no sale ningún error', async () => {
    logIn();
    mockApi({
      'GET /trabajos': [
        Response.json({ jobs: [TALADRO] }),
        Response.json({ error: 'Error interno.' }, { status: 500 }),
      ],
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos');
    await screen.findByRole('heading', { level: 3, name: TALADRO.item.title });

    await tick(JOBS_POLLING_MS);

    expect(screen.getByRole('heading', { level: 3, name: TALADRO.item.title })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('en «Hechas» no consulta «Disponibles»', async () => {
    logIn();
    const fetchMock = mockApi({
      'GET /trabajos': Response.json({ jobs: [] }),
      'GET /trabajos/mios': Response.json({ jobs: [] }),
    });
    renderRoute('/trabajos/hechas');
    await screen.findByText('Todavía no has hecho ninguna entrega.');
    const initial = listCalls(fetchMock, '/trabajos');

    await tick(JOBS_POLLING_MS * 2);

    expect(listCalls(fetchMock, '/trabajos')).toBe(initial);
  });
});
