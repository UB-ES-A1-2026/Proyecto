// Generado con asistencia de IA (Claude) – revisado por Max, 12/12/2026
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
