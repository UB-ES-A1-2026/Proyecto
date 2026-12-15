// Generado con asistencia de IA (Claude) – revisado por Max, 12/12/2026
// Mejora #716 (lista y conversación juntas): generado con asistencia de IA – revisado por Max, 13/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationSummary } from '../src/services/conversationService';
import { renderRoute } from './renderRoute';
import { sseResponse } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const ANA = { id: 'u1', username: 'ana' };
const BRUNO = { id: 'u2', username: 'bruno' };

// Ya vienen de la más reciente a la más antigua, como las devuelve la API.
const CONVERSATIONS: ConversationSummary[] = [
  {
    id: 'c2',
    item: { id: 'i2', title: 'Bicicleta de paseo' },
    otherUser: { id: 'u3', username: 'carla', photo: 'https://s3.test/ver/carla.png' },
    lastMessage: {
      text: '¿Te va bien el sábado?',
      sentAt: '2036-12-05T10:30:00',
      author: { id: 'u3', username: 'carla' },
    },
  },
  {
    id: 'c1',
    item: { id: 'i1', title: 'Taladro percutor Bosch' },
    otherUser: { ...ANA, photo: null },
    lastMessage: {
      text: 'Sobre las cinco de la tarde.',
      sentAt: '2036-12-01T18:10:00',
      author: BRUNO,
    },
  },
];

const CONVERSATION = {
  id: 'c1',
  item: { id: 'i1', title: 'Taladro percutor Bosch' },
  otherUser: ANA,
  messages: [
    {
      id: 'm1',
      text: 'Sobre las cinco de la tarde.',
      sentAt: '2036-12-01T18:10:00',
      author: BRUNO,
    },
  ],
};

// Simula la API: la lista, una conversación y lo que la pantalla de la conversación completa aparte.
function mockApi(list: () => Response = () => Response.json(CONVERSATIONS)) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/eventos/stream')) return sseResponse().response;
    if (url.endsWith('/conversaciones/c1')) return Response.json(CONVERSATION);
    if (url.endsWith('/conversaciones')) return list();
    if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
}

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('«Mensajes»: lista de conversaciones (US-06.02, #526)', () => {
  it('la cabecera tiene «Mensajes» solo con sesión y lleva a /mensajes', async () => {
    mockApi();
    const { router } = renderRoute('/');
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }));

    await userEvent.setup().click(nav.getByRole('link', { name: 'Mensajes' }));

    expect(router.state.location.pathname).toBe('/mensajes');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mensajes' })).toBeInTheDocument();
  });

  it('sin sesión no hay enlace «Mensajes» y /mensajes lleva al login', async () => {
    localStorage.clear();
    const { unmount } = renderRoute('/');
    expect(screen.queryByRole('link', { name: 'Mensajes' })).not.toBeInTheDocument();
    unmount();

    const { router } = renderRoute('/mensajes');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('un rider no ve «Mensajes» en la cabecera', () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({
        ...SESSION,
        user: { ...SESSION.user, isRider: true, riderStatus: 'approved' },
      }),
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
    renderRoute('/');

    expect(screen.queryByRole('link', { name: 'Mensajes' })).not.toBeInTheDocument();
  });

  it('cada fila muestra la otra persona, el objeto y el último mensaje, en el orden de la API', async () => {
    mockApi();
    renderRoute('/mensajes');

    const rows = await screen.findAllByRole('link', { name: /Bicicleta|Taladro/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('carla');
    expect(rows[0]).toHaveTextContent('Bicicleta de paseo');
    expect(rows[0]).toHaveTextContent('¿Te va bien el sábado?');
    expect(rows[0]).not.toHaveTextContent('Tú:');
    expect(rows[1]).toHaveTextContent('ana');
    expect(rows[1]).toHaveTextContent('Taladro percutor Bosch');
    // El último mensaje es mío: se indica.
    expect(rows[1]).toHaveTextContent('Tú: Sobre las cinco de la tarde.');
    expect(rows[1]).toHaveTextContent('1 dic 2036, 18:10');
  });

  it('pide la lista con el token de la sesión', async () => {
    const fetchMock = mockApi();
    renderRoute('/mensajes');
    await screen.findAllByRole('link', { name: /Taladro/ });

    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/conversaciones'));
    expect(call?.[1]?.headers).toMatchObject({ Authorization: 'Bearer token-de-prueba' });
  });

  it('al pulsar una conversación abre la de US-06.01', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/mensajes');

    await user.click(await screen.findByRole('link', { name: /Taladro/ }));

    expect(router.state.location.pathname).toBe('/mensajes/c1');
    expect(await screen.findByRole('log', { name: 'Mensajes con ana' })).toBeInTheDocument();
  });

  it('desde la conversación se vuelve a la lista', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/mensajes/c1');

    await user.click(await screen.findByRole('link', { name: 'Volver a Mensajes' }));

    expect(router.state.location.pathname).toBe('/mensajes');
  });

  it('sin conversaciones dice «Todavía no tienes conversaciones.»', async () => {
    mockApi(() => Response.json([]));
    renderRoute('/mensajes');

    expect(await screen.findByText('Todavía no tienes conversaciones.')).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('si falla la carga, lo dice y deja reintentar', async () => {
    let fail = true;
    mockApi(() =>
      fail ? Response.json({ error: 'Error.' }, { status: 500 }) : Response.json(CONVERSATIONS),
    );
    const user = userEvent.setup();
    renderRoute('/mensajes');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus mensajes. Inténtalo de nuevo más tarde.',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: /Taladro/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sin conexión muestra el mensaje de conexión', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderRoute('/mensajes');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor. Inténtalo más tarde.',
    );
  });

  it('muestra «Cargando» mientras espera la lista', async () => {
    mockApi(() => Response.json(CONVERSATIONS));
    renderRoute('/mensajes');

    expect(screen.getByRole('status')).toHaveTextContent('Cargando tus mensajes…');
    await screen.findAllByRole('link', { name: /Taladro/ });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  // Bug #619: con role="status" en el `ul`, el esqueleto dejaba de ser una lista.
  it('el esqueleto de carga sigue siendo una lista, dentro del aviso «Cargando»', () => {
    mockApi(() => Response.json(CONVERSATIONS));
    renderRoute('/mensajes');

    const status = screen.getByRole('status');
    const skeleton = within(status).getByRole('list', { hidden: true });
    expect(within(skeleton).getAllByRole('listitem', { hidden: true })).toHaveLength(3);
  });

  // Bug #619: la lista mostraba siempre la inicial, aunque la otra persona tuviera foto.
  it('muestra la foto de la otra persona si la tiene y, si no, su inicial', async () => {
    mockApi();
    renderRoute('/mensajes');

    const rows = await screen.findAllByRole('link', { name: /Bicicleta|Taladro/ });
    expect(rows[0].querySelector('img')).toHaveAttribute('src', 'https://s3.test/ver/carla.png');
    expect(rows[1].querySelector('img')).toBeNull();
  });

  it('limpia la sesión y redirige al login si el servidor responde 401', async () => {
    mockApi(() => Response.json({ error: 'Sesión no válida.' }, { status: 401 }));
    const { router } = renderRoute('/mensajes');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });
});

// Mejora #716: en pantallas anchas (desde 1360 px, como «Mis solicitudes»), la lista a la izquierda y
// la conversación a la derecha, en la misma pantalla.
describe('«Mensajes» en pantallas anchas: lista y conversación juntas (mejora #716)', () => {
  const CONVERSATION_C2 = {
    id: 'c2',
    item: { id: 'i2', title: 'Bicicleta de paseo' },
    otherUser: { id: 'u3', username: 'carla' },
    messages: [
      {
        id: 'm2',
        text: '¿Te va bien el sábado?',
        sentAt: '2036-12-05T10:30:00',
        author: { id: 'u3', username: 'carla' },
      },
    ],
  };

  function mockWideApi() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/eventos/stream')) return sseResponse().response;
      if (url.endsWith('/conversaciones/c1/mensajes') && init?.method === 'POST') {
        return Response.json(
          { id: 'm9', text: 'Hola', sentAt: '2036-12-06T09:00:00', author: BRUNO },
          { status: 201 },
        );
      }
      if (url.endsWith('/conversaciones/c1')) return Response.json(CONVERSATION);
      if (url.endsWith('/conversaciones/c2')) return Response.json(CONVERSATION_C2);
      if (url.endsWith('/conversaciones')) return Response.json(CONVERSATIONS);
      if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });
  }

  // La tarjeta del objeto de la conversación también enlaza a él: las filas se buscan en la lista.
  const row = (name: RegExp) =>
    within(screen.getByRole('list', { name: 'Tus conversaciones' })).getByRole('link', { name });

  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('al entrar se ve la lista y, a su lado, la primera conversación, marcada', async () => {
    mockWideApi();
    renderRoute('/mensajes');

    const pane = await screen.findByRole('region', { name: 'Conversación elegida' });
    expect(await within(pane).findByRole('log', { name: 'Mensajes con carla' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Mensajes' })).toBeInTheDocument();
    // El nombre de la otra persona es un h2: la página ya tiene su h1.
    expect(within(pane).getByRole('heading', { level: 2, name: 'carla' })).toBeInTheDocument();
    expect(row(/Bicicleta/)).toHaveAttribute('aria-current', 'true');
    expect(row(/Taladro/)).not.toHaveAttribute('aria-current');
    // Al lado de la lista no hace falta volver.
    expect(screen.queryByRole('link', { name: 'Volver a Mensajes' })).not.toBeInTheDocument();
  });

  it('al entrar pasa a la dirección de la primera y no le quita el foco a la página', async () => {
    mockWideApi();
    const { router } = renderRoute('/mensajes');

    await screen.findByRole('log', { name: 'Mensajes con carla' });

    // Con la dirección fijada, lo abierto no cambia aunque la lista se reordene.
    expect(router.state.location.pathname).toBe('/mensajes/c2');
    // El campo no se lleva el foco: la persona no ha elegido todavía ninguna conversación.
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).not.toHaveFocus();
  });

  it('con la dirección de una conversación la abre aunque la lista falle', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/eventos/stream')) return sseResponse().response;
      if (url.endsWith('/conversaciones/c1')) return Response.json(CONVERSATION);
      if (url.endsWith('/conversaciones')) {
        return Response.json({ error: 'Error.' }, { status: 500 });
      }
      if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });
    renderRoute('/mensajes/c1');

    expect(await screen.findByRole('log', { name: 'Mensajes con ana' })).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus mensajes. Inténtalo de nuevo más tarde.',
    );
  });

  it('al pulsar otra cambia solo la conversación de la derecha y la dirección', async () => {
    mockWideApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/mensajes');
    await screen.findByRole('log', { name: 'Mensajes con carla' });

    await user.click(row(/Taladro/));

    expect(router.state.location.pathname).toBe('/mensajes/c1');
    expect(await screen.findByRole('log', { name: 'Mensajes con ana' })).toBeVisible();
    expect(screen.queryByRole('log', { name: 'Mensajes con carla' })).not.toBeInTheDocument();
    // La lista sigue ahí, con la elegida marcada.
    expect(row(/Taladro/)).toHaveAttribute('aria-current', 'true');
    expect(row(/Bicicleta/)).not.toHaveAttribute('aria-current');
  });

  // Bug #745: cambiar de conversación no vuelve a montar la página. Generado con asistencia de IA –
  // revisado por Max, 14/12/2026.
  it('al cambiar de conversación la lista no se vuelve a pedir ni a montar (bug #745)', async () => {
    const fetchMock = mockWideApi();
    const user = userEvent.setup();
    renderRoute('/mensajes/c2');
    await screen.findByRole('log', { name: 'Mensajes con carla' });
    const list = screen.getByRole('list', { name: 'Tus conversaciones' });
    const listCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/conversaciones')).length;
    const before = listCalls();

    await user.click(row(/Taladro/));
    await screen.findByRole('log', { name: 'Mensajes con ana' });

    // La misma lista (conserva el scroll), sin otra petición ni esqueleto de carga.
    expect(screen.getByRole('list', { name: 'Tus conversaciones' })).toBe(list);
    expect(listCalls()).toBe(before);
    expect(screen.queryByText('Cargando')).not.toBeInTheDocument();
  });

  it('con la dirección de una conversación, abre esa al lado de la lista', async () => {
    mockWideApi();
    renderRoute('/mensajes/c1');

    expect(await screen.findByRole('log', { name: 'Mensajes con ana' })).toBeVisible();
    expect(await screen.findByRole('list', { name: 'Tus conversaciones' })).toBeInTheDocument();
    expect(row(/Bicicleta/)).toBeInTheDocument();
    expect(row(/Taladro/)).toHaveAttribute('aria-current', 'true');
  });

  it('una conversación ajena dice que no existe, a la derecha y sin ninguna marcada', async () => {
    mockWideApi();
    renderRoute('/mensajes/otra');

    const pane = await screen.findByRole('region', { name: 'Conversación elegida' });
    expect(
      await within(pane).findByRole('heading', {
        level: 2,
        name: 'No hemos encontrado esta conversación',
      }),
    ).toBeInTheDocument();
    expect(within(pane).queryByRole('link', { name: 'Volver a Mensajes' })).not.toBeInTheDocument();
    for (const link of within(
      screen.getByRole('list', { name: 'Tus conversaciones' }),
    ).getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('al enviar un mensaje se vuelve a pedir la lista, para que suba esa conversación', async () => {
    const fetchMock = mockWideApi();
    const user = userEvent.setup();
    renderRoute('/mensajes/c1');
    await screen.findByRole('log', { name: 'Mensajes con ana' });
    const listCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/conversaciones')).length;
    const before = listCalls();

    await user.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');

    await waitFor(() => expect(listCalls()).toBe(before + 1));
  });

  it('sin conversaciones sigue diciendo «Todavía no tienes conversaciones.»', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).endsWith('/conversaciones')
        ? Response.json([])
        : Response.json({ error: 'No encontrado.' }, { status: 404 }),
    );
    renderRoute('/mensajes');

    expect(await screen.findByText('Todavía no tienes conversaciones.')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Conversación elegida' })).not.toBeInTheDocument();
  });
});
