import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFavorites } from '../src/services/favoriteService';
import { renderRoute } from './renderRoute';

// «Mis favoritos» (US-02.07, #588), con el contrato de la sección «API» de #588.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026

// La ficha y la búsqueda piden las categorías al montarse: se simula para que fetch solo vea la
// API que comprueban estos tests.
vi.mock('../src/services/categoryService', () => ({
  getCategories: () => Promise.resolve([]),
}));

const SESSION_KEY = 'rentit.session';
const BRUNO = {
  token: 'token-bruno',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'user-bruno', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};
const RIDER = {
  token: 'token-dani',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: {
    id: 'user-dani',
    username: 'dani',
    email: 'dani@rentit.test',
    role: 'user',
    isRider: true,
    riderStatus: 'approved',
  },
};

const LOAD_ERROR = 'No hemos podido cargar tus favoritos. Inténtalo de nuevo más tarde.';
const SAVE_ERROR = 'No se ha podido guardar. Inténtalo de nuevo.';
const EMPTY = 'Todavía no tienes favoritos. Pulsa el corazón de un objeto para guardarlo aquí.';

function favorite(id: string, title: string, savedAt: string, status = 'published') {
  return {
    id,
    title,
    dailyPrice: '6.00',
    neighborhood: 'Gràcia',
    category: { id: 'bricolaje', name: 'Bricolaje' },
    photo: null,
    status,
    savedAt,
  };
}

// Del último guardado al primero, como los ordena la API.
const FAVORITES = {
  items: [
    favorite('item-a', 'Taladro percutor Bosch', '2026-12-12T18:00:00.000Z'),
    favorite('item-b', 'Cortacésped eléctrico', '2026-12-11T10:00:00.000Z'),
    favorite('item-c', 'Tienda de campaña 4 plazas', '2026-12-10T09:00:00.000Z', 'paused'),
  ],
};

const DETAIL = {
  id: 'item-a',
  title: 'Taladro percutor Bosch',
  description: 'Taladro con función percutora.',
  dailyPrice: '6.00',
  deposit: '20.00',
  neighborhood: 'Gràcia',
  status: 'published',
  category: { id: 'bricolaje', name: 'Bricolaje' },
  photos: [],
  homeDelivery: true,
  riderDelivery: false,
  pickupPointDelivery: false,
  owner: { id: 'user-ana', username: 'ana', photo: null },
  createdAt: '2026-10-30T12:00:00.000Z',
};

function ownProfile(overrides: object = {}) {
  return {
    id: 'user-bruno',
    username: 'bruno',
    bio: null,
    photo: null,
    memberSince: '2026-11-01T10:00:00.000Z',
    rating: { average: null, count: 0 },
    items: [],
    isOwnProfile: true,
    ...overrides,
  };
}

type Handler = (url: string, init?: RequestInit) => Response | undefined;

// Responde como la API; `override` puede cambiar una respuesta concreta.
function mockApi(override: Handler = () => undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = override(url, init);
    if (custom) return custom;
    if (url.endsWith('/usuarios/me/favoritos')) return Response.json(FAVORITES);
    if (url.endsWith('/usuarios/me/favoritos/ids')) {
      return Response.json({ itemIds: FAVORITES.items.map((item) => item.id) });
    }
    if (url.endsWith('/usuarios/me/objetos')) return Response.json([]);
    if (url.endsWith('/usuarios/user-bruno')) return Response.json(ownProfile());
    if (url.includes('/favorito')) return new Response(null, { status: 204 });
    if (url.endsWith('/objetos/item-a')) return Response.json(DETAIL);
    return Response.json([]);
  });
}

function signIn(session: object = BRUNO) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function deleteCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'DELETE')
    .map(([input]) => String(input).replace(/^.*\/api/, ''));
}

function listCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/usuarios/me/favoritos'));
}

// Títulos de las tarjetas, en el orden en que salen.
async function cardTitles() {
  const list = await screen.findByRole('list');
  return within(list)
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);
}

function cardOf(title: string) {
  return screen.getByRole('heading', { level: 2, name: title }).closest('li') as HTMLElement;
}

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('cómo se llega a «Mis favoritos» (US-02.07, criterio 1)', () => {
  it('desde «Mi perfil», «Mis favoritos» lleva a /favoritos', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/usuarios/user-bruno');

    await user.click(
      await within(await screen.findByRole('main')).findByRole('link', { name: 'Mis favoritos' }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/favoritos'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mis favoritos' }),
    ).toBeInTheDocument();
  });

  it('no sale en el perfil de otra persona', async () => {
    signIn();
    mockApi((url) =>
      url.endsWith('/usuarios/user-ana')
        ? Response.json(ownProfile({ id: 'user-ana', username: 'ana', isOwnProfile: false }))
        : undefined,
    );
    renderRoute('/usuarios/user-ana');

    expect(await screen.findByRole('heading', { level: 1, name: 'ana' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).queryByRole('link', { name: 'Mis favoritos' }),
    ).not.toBeInTheDocument();
  });

  it('no sale en el perfil de un rider', async () => {
    signIn(RIDER);
    mockApi((url) =>
      url.endsWith('/usuarios/user-dani')
        ? Response.json(ownProfile({ id: 'user-dani', username: 'dani' }))
        : undefined,
    );
    renderRoute('/usuarios/user-dani');

    expect(await screen.findByRole('button', { name: 'Editar perfil' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mis favoritos' })).not.toBeInTheDocument();
  });

  it('a un rider, /favoritos le devuelve al inicio (y de ahí a «Trabajos») sin pedir la lista', async () => {
    signIn(RIDER);
    const fetchMock = mockApi();
    const { router } = renderRoute('/favoritos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/trabajos'));
    expect(listCalls(fetchMock)).toHaveLength(0);
  });

  it('sin sesión pasa por «Iniciar sesión», que después vuelve aquí', async () => {
    mockApi();
    const { router } = renderRoute('/favoritos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/favoritos' });
  });
});

describe('la lista (US-02.07)', () => {
  it('mientras carga, avisa y enseña tarjetas vacías', async () => {
    signIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    renderRoute('/favoritos');

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando tus favoritos…');
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('enseña sus favoritos con la tarjeta de la portada, del último guardado al primero', async () => {
    signIn();
    const fetchMock = mockApi();
    renderRoute('/favoritos');

    expect(await cardTitles()).toEqual([
      'Taladro percutor Bosch',
      'Cortacésped eléctrico',
      'Tienda de campaña 4 plazas',
    ]);
    const first = cardOf('Taladro percutor Bosch');
    expect(within(first).getByText('6,00 € / día')).toBeInTheDocument();
    expect(within(first).getByText('Gràcia · Bricolaje')).toBeInTheDocument();
    expect(within(first).getByRole('button', { name: 'Quitar de favoritos' })).toBeInTheDocument();

    const [request] = listCalls(fetchMock);
    expect(new Headers(request?.[1]?.headers).get('Authorization')).toBe('Bearer token-bruno');
  });

  it('al pulsar un favorito se abre su ficha (criterio 2)', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/favoritos');

    await user.click(await screen.findByRole('link', { name: 'Taladro percutor Bosch' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/objetos/item-a'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Taladro percutor Bosch' }),
    ).toBeInTheDocument();
  });

  it('los pausados salen con «Pausado» y sin enlace a la ficha (criterio 4)', async () => {
    signIn();
    mockApi();
    renderRoute('/favoritos');

    await cardTitles();
    const paused = cardOf('Tienda de campaña 4 plazas');
    expect(within(paused).getByText('Pausado')).toBeInTheDocument();
    expect(within(paused).getByText('Ahora no se puede alquilar.')).toBeInTheDocument();
    expect(within(paused).queryByRole('link')).not.toBeInTheDocument();
    expect(within(paused).getByRole('button', { name: 'Quitar de favoritos' })).toBeInTheDocument();
    expect(within(cardOf('Cortacésped eléctrico')).queryByText('Pausado')).not.toBeInTheDocument();
  });

  it('sin favoritos enseña el aviso y lleva a buscar (criterio 4)', async () => {
    signIn();
    mockApi((url) =>
      url.endsWith('/usuarios/me/favoritos') ? Response.json({ items: [] }) : undefined,
    );
    renderRoute('/favoritos');

    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buscar objetos' })).toHaveAttribute('href', '/buscar');
  });
});

describe('quitar un favorito (US-02.07, criterio 3)', () => {
  it('desaparece de la lista al momento, sin recargar, y se quita en la API (DELETE)', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/favoritos');

    await cardTitles();
    await user.click(
      within(cardOf('Cortacésped eléctrico')).getByRole('button', { name: 'Quitar de favoritos' }),
    );

    expect(await cardTitles()).toEqual(['Taladro percutor Bosch', 'Tienda de campaña 4 plazas']);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Se ha quitado «Cortacésped eléctrico» de tus favoritos.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Mis favoritos' })).toHaveFocus();
    await waitFor(() => expect(deleteCalls(fetchMock)).toEqual(['/objetos/item-b/favorito']));
    expect(listCalls(fetchMock)).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/favoritos');
  });

  it('al quitar el último sale el aviso de la lista vacía', async () => {
    signIn();
    mockApi((url) =>
      url.endsWith('/usuarios/me/favoritos')
        ? Response.json({ items: [FAVORITES.items[0]] })
        : undefined,
    );
    const user = userEvent.setup();
    renderRoute('/favoritos');

    await user.click(await screen.findByRole('button', { name: 'Quitar de favoritos' }));

    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
  });

  it('si falla, la tarjeta vuelve a su sitio con el aviso de US-02.06', async () => {
    signIn();
    mockApi((_url, init) =>
      init?.method === 'DELETE'
        ? Response.json({ error: 'Error interno.' }, { status: 500 })
        : undefined,
    );
    const user = userEvent.setup();
    renderRoute('/favoritos');

    await cardTitles();
    await user.click(
      within(cardOf('Cortacésped eléctrico')).getByRole('button', { name: 'Quitar de favoritos' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_ERROR);
    expect(await cardTitles()).toEqual([
      'Taladro percutor Bosch',
      'Cortacésped eléctrico',
      'Tienda de campaña 4 plazas',
    ]);
  });

  it('si la sesión ha caducado (401), la cierra y pasa por «Iniciar sesión»', async () => {
    signIn();
    mockApi((_url, init) =>
      init?.method === 'DELETE'
        ? Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 })
        : undefined,
    );
    const user = userEvent.setup();
    const { router } = renderRoute('/favoritos');

    await cardTitles();
    await user.click(
      within(cardOf('Cortacésped eléctrico')).getByRole('button', { name: 'Quitar de favoritos' }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('después, el corazón de ese objeto sale vacío en la ficha, sin volver a pedir los favoritos', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    // Los corazones ya se han cargado en la ficha, con el objeto guardado.
    const { router } = renderRoute('/objetos/item-a');
    expect(await screen.findByRole('button', { name: 'Quitar de favoritos' })).toBeInTheDocument();

    await router.navigate('/favoritos');
    await cardTitles();
    await user.click(
      within(cardOf('Taladro percutor Bosch')).getByRole('button', {
        name: 'Quitar de favoritos',
      }),
    );
    await waitFor(() => expect(screen.queryByText('Taladro percutor Bosch')).toBeNull());
    await router.navigate('/objetos/item-a');

    expect(await screen.findByRole('button', { name: 'Guardar en favoritos' })).toBeInTheDocument();
  });
});

describe('si no se puede cargar la lista (US-02.07)', () => {
  it('avisa y «Reintentar» la vuelve a pedir', async () => {
    signIn();
    let failures = 1;
    const fetchMock = mockApi((url) => {
      if (url.endsWith('/usuarios/me/favoritos') && failures > 0) {
        failures -= 1;
        return Response.json({ error: 'Error interno.' }, { status: 500 });
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderRoute('/favoritos');

    expect(await screen.findByRole('alert')).toHaveTextContent(LOAD_ERROR);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await cardTitles()).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(listCalls(fetchMock)).toHaveLength(2);
  });

  it('sin conexión, el aviso de siempre', async () => {
    signIn();
    mockApi((url) => {
      if (url.endsWith('/usuarios/me/favoritos')) throw new TypeError('Failed to fetch');
      return undefined;
    });
    renderRoute('/favoritos');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor. Inténtalo más tarde.',
    );
  });

  it('si la sesión ha caducado (401), la cierra y pasa por «Iniciar sesión»', async () => {
    signIn();
    mockApi((url) =>
      url.endsWith('/usuarios/me/favoritos')
        ? Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 })
        : undefined,
    );
    const { router } = renderRoute('/favoritos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('getFavorites (US-02.07)', () => {
  it('devuelve una lista vacía si la respuesta no trae items', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));

    await expect(getFavorites('token-bruno')).resolves.toEqual([]);
  });
});
