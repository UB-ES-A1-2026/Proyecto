import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

// Corazón de favoritos (US-02.06, #598), con el contrato de la sección «API» de #55.
// Generado con asistencia de IA (Claude) – pendiente de revisión

// El panel de filtros pide las categorías al montarse: se simula para que fetch solo vea la API
// que comprueban estos tests.
vi.mock('../src/services/categoryService', () => ({
  getCategories: () => Promise.resolve([]),
}));

const SESSION_KEY = 'rentit.session';
const PENDING_KEY = 'rentit.pendingFavorite';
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

function card(id: string, title: string) {
  return {
    id,
    title,
    dailyPrice: '6.00',
    neighborhood: 'Gràcia',
    category: { id: 'herramientas', name: 'Bricolaje' },
    photo: null,
  };
}

const SEARCH = {
  items: [
    card('item-a', 'Taladro percutor Bosch'),
    card('item-b', 'Taladro inalámbrico Makita'),
    card('item-c', 'Taladro de columna'),
  ],
  page: 1,
  pageSize: 20,
  total: 3,
};

// item-b ya está en favoritos; item-c es de bruno.
const FAVORITE_IDS = { itemIds: ['item-b'] };
const MY_ITEMS = [{ ...card('item-c', 'Taladro de columna'), status: 'published', deposit: 20 }];

const DETAIL = {
  id: 'item-a',
  title: 'Taladro percutor Bosch',
  description: 'Taladro con función percutora.',
  dailyPrice: '6.00',
  deposit: '20.00',
  neighborhood: 'Gràcia',
  status: 'published',
  category: { id: 'herramientas', name: 'Bricolaje' },
  photos: [],
  homeDelivery: true,
  riderDelivery: false,
  pickupPointDelivery: false,
  owner: { id: 'user-ana', username: 'ana', photo: null },
  createdAt: '2026-10-30T12:00:00.000Z',
};

type Handler = (url: string, init?: RequestInit) => Response | undefined;

// Responde como la API; `override` puede cambiar una respuesta concreta.
function mockApi(override: Handler = () => undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = override(url, init);
    if (custom) return custom;
    if (url.endsWith('/usuarios/me/favoritos/ids')) return Response.json(FAVORITE_IDS);
    if (url.endsWith('/usuarios/me/objetos')) return Response.json(MY_ITEMS);
    if (url.includes('/favorito')) return new Response(null, { status: 204 });
    if (url.includes('/objetos?')) return Response.json(SEARCH);
    if (/\/objetos\/item-[a-c]$/.test(url)) {
      const id = url.slice(url.lastIndexOf('/') + 1);
      return Response.json({ ...DETAIL, id, owner: id === 'item-c' ? BRUNO.user : DETAIL.owner });
    }
    return Response.json([]);
  });
}

function signIn(session: object = BRUNO) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function favoriteCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .filter(([input]) => /\/objetos\/[^/]+\/favorito$/.test(String(input)))
    .map(([input, init]) => `${init?.method} ${String(input).replace(/^.*\/api/, '')}`);
}

async function findCard(title: string) {
  const link = await screen.findByRole('link', { name: title });
  return link.closest('li') as HTMLElement;
}

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('corazón de favoritos en las tarjetas (US-02.06)', () => {
  it('sale vacío o relleno según los favoritos, y no sale en los objetos propios', async () => {
    signIn();
    mockApi();
    renderRoute('/buscar?q=taladro');

    const unsaved = await findCard('Taladro percutor Bosch');
    expect(
      await within(unsaved).findByRole('button', { name: 'Guardar en favoritos' }),
    ).toBeInTheDocument();
    const saved = await findCard('Taladro inalámbrico Makita');
    expect(within(saved).getByRole('button', { name: 'Quitar de favoritos' })).toBeInTheDocument();
    const own = await findCard('Taladro de columna');
    expect(within(own).queryByRole('button')).not.toBeInTheDocument();
  });

  it('al pulsarlo guarda (PUT) y se rellena sin salir de la página; al volver a pulsarlo, quita (DELETE)', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/buscar?q=taladro');

    const target = await findCard('Taladro percutor Bosch');
    await user.click(await within(target).findByRole('button', { name: 'Guardar en favoritos' }));

    expect(
      await within(target).findByRole('button', { name: 'Quitar de favoritos' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/buscar');

    await user.click(within(target).getByRole('button', { name: 'Quitar de favoritos' }));
    expect(
      await within(target).findByRole('button', { name: 'Guardar en favoritos' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(favoriteCalls(fetchMock)).toEqual([
        'PUT /objetos/item-a/favorito',
        'DELETE /objetos/item-a/favorito',
      ]),
    );
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(new Headers(put?.[1]?.headers).get('Authorization')).toBe('Bearer token-bruno');
  });

  it('si falla, avisa y el corazón vuelve como estaba', async () => {
    signIn();
    mockApi((_url, init) =>
      init?.method === 'PUT'
        ? Response.json({ error: 'Error interno.' }, { status: 500 })
        : undefined,
    );
    const user = userEvent.setup();
    renderRoute('/buscar?q=taladro');

    const target = await findCard('Taladro percutor Bosch');
    await user.click(await within(target).findByRole('button', { name: 'Guardar en favoritos' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido guardar. Inténtalo de nuevo.',
    );
    expect(
      within(target).getByRole('button', { name: 'Guardar en favoritos' }),
    ).toBeInTheDocument();
  });

  it('si la sesión ha caducado (401), la cierra', async () => {
    signIn();
    mockApi((_url, init) =>
      init?.method === 'PUT'
        ? Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 })
        : undefined,
    );
    const user = userEvent.setup();
    renderRoute('/buscar?q=taladro');

    const target = await findCard('Taladro percutor Bosch');
    await user.click(await within(target).findByRole('button', { name: 'Guardar en favoritos' }));

    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a un rider no le sale el corazón ni se piden favoritos', async () => {
    signIn(RIDER);
    const fetchMock = mockApi((url) =>
      url.endsWith('/usuarios/user-ana')
        ? Response.json({
            id: 'user-ana',
            username: 'ana',
            bio: null,
            photo: null,
            memberSince: '2026-10-18T10:00:00.000Z',
            rating: { average: null, count: 0 },
            items: [card('item-a', 'Taladro percutor Bosch')],
            isOwnProfile: false,
          })
        : undefined,
    );
    renderRoute('/usuarios/user-ana');

    const target = await findCard('Taladro percutor Bosch');
    expect(within(target).queryByRole('button')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/favoritos'))).toBe(
      false,
    );
  });
});

describe('sin sesión (US-02.06, criterio 3)', () => {
  it('el corazón lleva a «Iniciar sesión», que después vuelve a la misma página', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/buscar?q=taladro');

    const target = await findCard('Taladro percutor Bosch');
    await user.click(within(target).getByRole('button', { name: 'Guardar en favoritos' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/buscar?q=taladro' });
    expect(sessionStorage.getItem(PENDING_KEY)).toBe('item-a');
    expect(favoriteCalls(fetchMock)).toEqual([]);
  });

  it('al volver con sesión, el objeto queda guardado sin volver a pulsar', async () => {
    sessionStorage.setItem(PENDING_KEY, 'item-a');
    signIn();
    const fetchMock = mockApi();
    renderRoute('/buscar?q=taladro');

    const target = await findCard('Taladro percutor Bosch');
    expect(
      await within(target).findByRole('button', { name: 'Quitar de favoritos' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(favoriteCalls(fetchMock)).toEqual(['PUT /objetos/item-a/favorito']));
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('si el objeto pendiente es suyo, no se guarda', async () => {
    sessionStorage.setItem(PENDING_KEY, 'item-c');
    signIn();
    const fetchMock = mockApi();
    renderRoute('/buscar?q=taladro');

    const unsaved = await findCard('Taladro percutor Bosch');
    await within(unsaved).findByRole('button', { name: 'Guardar en favoritos' });
    expect(favoriteCalls(fetchMock)).toEqual([]);
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
  });
});

describe('corazón en la ficha (US-02.06)', () => {
  it('sale junto al título y guarda el objeto', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    renderRoute('/objetos/item-a');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Taladro percutor Bosch' }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Guardar en favoritos' }));

    expect(await screen.findByRole('button', { name: 'Quitar de favoritos' })).toBeInTheDocument();
    expect(favoriteCalls(fetchMock)).toEqual(['PUT /objetos/item-a/favorito']);
  });

  it('no sale si el objeto es suyo', async () => {
    signIn();
    mockApi();
    renderRoute('/objetos/item-c');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Taladro percutor Bosch' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /favoritos/ })).not.toBeInTheDocument();
  });
});
