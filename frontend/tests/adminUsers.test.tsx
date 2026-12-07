// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockAdminUser, getAdminUsers, type AdminUser } from '../src/services/adminUserService';
import { renderRoute } from './renderRoute';

const SESSION_KEY = 'rentit.session';
const ADMIN = {
  token: 'token-de-admin',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'a1', username: 'admin', email: 'admin@rentit.test', role: 'admin' },
};

function user(overrides: Partial<AdminUser>): AdminUser {
  return {
    id: 'u0',
    username: 'ana',
    email: 'ana@rentit.test',
    createdAt: '2026-10-01T10:00:00.000Z',
    status: 'active',
    canBlock: true,
    ...overrides,
  };
}

const USERS = [
  user({ id: 'a1', username: 'admin', email: 'admin@rentit.test', canBlock: false }),
  user({ id: 'u1', username: 'laura', email: 'laura@rentit.test', canBlock: false }),
  user({ id: 'u2', username: 'ana' }),
  user({ id: 'u3', username: 'bruno', email: 'bruno@rentit.test' }),
];

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

// La lista responde con `users` (o con `onList`); el POST de bloquear lo responde `onBlock`.
function mockApi({
  users = USERS,
  onList,
  onBlock = () => new Response(null, { status: 204 }),
}: { users?: AdminUser[]; onList?: Handler; onBlock?: Handler } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/bloquear')) return onBlock(url, init);
    if (url.includes('/admin/usuarios')) return onList ? onList(url, init) : Response.json(users);
    if (url.includes('/admin/riders')) return Response.json([]);
    return Response.json({});
  });
}

async function openBlockDialog() {
  const events = userEvent.setup();
  const view = renderRoute('/admin/usuarios');
  await events.click(await screen.findByRole('button', { name: 'Bloquear a bruno' }));
  const dialog = await screen.findByRole('dialog', { name: '¿Bloquear a bruno?' });
  return { events, view, dialog: within(dialog) };
}

function row(name: string) {
  const element = screen
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(`${name}@rentit.test`));
  if (!element) throw new Error(`No se encuentra la fila de ${name}`);
  return within(element);
}

beforeEach(() => localStorage.setItem(SESSION_KEY, JSON.stringify(ADMIN)));
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('servicio de usuarios del admin', () => {
  it('pide la lista, con la búsqueda codificada solo si hay', async () => {
    const fetchMock = mockApi();

    await getAdminUsers('t', '  ana & co ');
    await getAdminUsers('t');

    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/admin\/usuarios\?busqueda=ana%20%26%20co$/,
    );
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/admin\/usuarios$/);
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer t' });
  });

  it('bloquea con POST y el motivo', async () => {
    const fetchMock = mockApi();

    await blockAdminUser('t', 'u 3', 'Estafa');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/admin\/usuarios\/u%203\/bloquear$/);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ reason: 'Estafa' });
  });
});

describe('sección «Usuarios» del panel (US-11.01)', () => {
  it('lista los usuarios y solo ofrece «Bloquear» donde la API lo permite', async () => {
    mockApi();

    renderRoute('/admin/usuarios');

    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument();
    expect(await screen.findByText('4 usuarios')).toBeInTheDocument();
    expect(row('admin').getByText('(tú)', { exact: false })).toBeInTheDocument();
    expect(row('bruno').getByText('bruno@rentit.test')).toBeInTheDocument();
    expect(row('bruno').getByText('1 oct 2026')).toBeInTheDocument();
    expect(row('bruno').getByText('Activo')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Bloquear a / })).toHaveLength(2);
    expect(row('laura').queryByRole('button')).not.toBeInTheDocument();
    expect(row('admin').queryByRole('button')).not.toBeInTheDocument();
  });

  it('tiene la opción «Usuarios» en el menú lateral', async () => {
    mockApi();

    renderRoute('/admin');

    const menu = within(screen.getByRole('navigation', { name: 'Administración' }));
    expect(menu.getByRole('link', { name: 'Usuarios' })).toHaveAttribute('href', '/admin/usuarios');
  });

  it('busca por nombre o correo y avisa si no hay resultados', async () => {
    const fetchMock = mockApi({
      onList: (url) => Response.json(url.includes('busqueda=zzzz') ? [] : USERS),
    });
    const events = userEvent.setup();
    renderRoute('/admin/usuarios');
    await screen.findByText('4 usuarios');

    const search = screen.getByRole('searchbox', { name: 'Buscar usuarios' });
    expect(search).toHaveAttribute('maxlength', '100');
    await events.type(search, 'zzzz');

    expect(
      await screen.findByText('No hay usuarios que coincidan con la búsqueda.'),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('busqueda=zzzz'))).toBe(true);

    await events.clear(search);
    expect(await screen.findByText('4 usuarios')).toBeInTheDocument();
  });

  it('enseña carga y, si no hay usuarios, un texto vacío', async () => {
    mockApi({ users: [] });

    renderRoute('/admin/usuarios');

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(await screen.findByText('Todavía no hay usuarios.')).toBeInTheDocument();
  });

  it('avisa si la lista no se puede cargar', async () => {
    mockApi({ onList: () => Response.json({ error: 'Fallo' }, { status: 500 }) });

    renderRoute('/admin/usuarios');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar los usuarios. Inténtalo de nuevo más tarde.',
    );
  });

  it('avisa si no hay conexión con el servidor', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('/admin/usuarios')) throw new TypeError('Failed to fetch');
      return Response.json([]);
    });

    renderRoute('/admin/usuarios');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor.',
    );
  });

  it('cierra la sesión si la API responde 401 al listar', async () => {
    mockApi({ onList: () => Response.json({ error: 'Sesión caducada.' }, { status: 401 }) });

    const { router } = renderRoute('/admin/usuarios');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('ventana «¿Bloquear a {usuario}?»', () => {
  it('sin motivo no bloquea, avisa junto al campo y lleva el foco a él', async () => {
    const onBlock = vi.fn(() => new Response(null, { status: 204 }));
    mockApi({ onBlock });
    const { events, dialog } = await openBlockDialog();

    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    const field = dialog.getByRole('textbox', { name: 'Motivo' });
    expect(dialog.getByText('Explica el motivo del bloqueo.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/Explica el motivo del bloqueo\./);
    expect(field).toHaveFocus();
    expect(onBlock).not.toHaveBeenCalled();

    // Solo espacios tampoco es un motivo.
    await events.type(field, '   ');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));
    expect(onBlock).not.toHaveBeenCalled();
  });

  it('limita el motivo a 500 caracteres', async () => {
    mockApi();
    const { dialog } = await openBlockDialog();

    expect(dialog.getByRole('textbox', { name: 'Motivo' })).toHaveAttribute('maxlength', '500');
    expect(dialog.getByText('De 1 a 500 caracteres.')).toBeInTheDocument();
  });

  it('bloquea: cierra la ventana, avisa y la fila pasa a «Bloqueado» sin botón', async () => {
    const onBlock = vi.fn(() => new Response(null, { status: 204 }));
    mockApi({ onBlock });
    const { events, dialog } = await openBlockDialog();

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), '  Varias estafas.  ');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    expect(await screen.findByText('Usuario bloqueado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row('bruno').getByText('Bloqueado')).toBeInTheDocument();
    expect(row('bruno').queryByRole('button')).not.toBeInTheDocument();
    expect(row('ana').getByRole('button', { name: 'Bloquear a ana' })).toBeInTheDocument();
    const [, init] = onBlock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ reason: 'Varias estafas.' });
  });

  it('Cancelar cierra la ventana sin bloquear', async () => {
    const onBlock = vi.fn(() => new Response(null, { status: 204 }));
    mockApi({ onBlock });
    const { events, dialog } = await openBlockDialog();

    await events.click(dialog.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onBlock).not.toHaveBeenCalled();
    expect(row('bruno').getByText('Activo')).toBeInTheDocument();
  });

  it('un 400 de la API sale junto al campo', async () => {
    mockApi({
      onBlock: () =>
        Response.json(
          { error: 'Explica el motivo del bloqueo.', field: 'reason' },
          { status: 400 },
        ),
    });
    const { events, dialog } = await openBlockDialog();

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    const field = await dialog.findByRole('textbox', { name: 'Motivo' });
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(dialog.getByText('Explica el motivo del bloqueo.')).toBeInTheDocument();
  });

  it.each([
    [403, 'No puedes bloquear a otro administrador.'],
    [404, 'Usuario no encontrado.'],
    [409, 'Este usuario ya está bloqueado.'],
  ])('un %i muestra el mensaje de la API y deja la ventana abierta', async (status, message) => {
    mockApi({ onBlock: () => Response.json({ error: message }, { status }) });
    const { events, dialog } = await openBlockDialog();

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(message);
    if (status === 409) {
      // Otro admin ya lo bloqueó: la fila lo refleja y pierde el botón.
      await waitFor(() => expect(row('bruno').getByText('Bloqueado')).toBeInTheDocument());
      expect(row('bruno').queryByRole('button')).not.toBeInTheDocument();
    } else {
      expect(row('bruno').getByText('Activo')).toBeInTheDocument();
    }
  });

  it('un 404 vuelve a pedir la lista', async () => {
    const onList = vi.fn(() => Response.json(USERS));
    mockApi({ onList, onBlock: () => Response.json({ error: 'No existe.' }, { status: 404 }) });
    const { events, dialog } = await openBlockDialog();
    expect(onList).toHaveBeenCalledTimes(1);

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    await waitFor(() => expect(onList).toHaveBeenCalledTimes(2));
  });

  it('avisa si no hay conexión y se puede reintentar', async () => {
    let offline = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/bloquear')) {
        if (offline) throw new TypeError('Failed to fetch');
        return new Response(null, { status: 204 });
      }
      return Response.json(url.includes('/admin/usuarios') ? USERS : []);
    });
    const { events, dialog } = await openBlockDialog();

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor.',
    );

    offline = false;
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByText('Usuario bloqueado.')).toBeInTheDocument();
  });

  it('un 401 cierra la sesión', async () => {
    mockApi({ onBlock: () => Response.json({ error: 'Sesión caducada.' }, { status: 401 }) });
    const { events, dialog, view } = await openBlockDialog();

    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));

    await waitFor(() => expect(view.router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('sección «Usuarios»: robustez', () => {
  it('la búsqueda llega a la API como busqueda= con el texto recortado y codificado', async () => {
    const fetchMock = mockApi();
    const events = userEvent.setup();
    renderRoute('/admin/usuarios');
    await screen.findByText('4 usuarios');

    await events.type(screen.getByRole('searchbox', { name: 'Buscar usuarios' }), ' ana & co ');

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).endsWith('/admin/usuarios?busqueda=ana%20%26%20co'),
        ),
      ).toBe(true),
    );
  });

  it('no ofrece «Bloquear» en la fila del propio admin aunque la API diga que se puede', async () => {
    mockApi({
      users: [
        user({ id: 'a1', username: 'admin', email: 'admin@rentit.test', canBlock: true }),
        user({ id: 'u9', username: 'zoe', email: 'zoe@rentit.test', status: 'blocked' }),
      ],
    });

    renderRoute('/admin/usuarios');

    await screen.findByText('2 usuarios');
    expect(row('admin').queryByRole('button')).not.toBeInTheDocument();
    expect(row('zoe').queryByRole('button')).not.toBeInTheDocument();
  });

  it('una respuesta tardía de la lista no deshace un bloqueo hecho antes', async () => {
    let calls = 0;
    let releaseLate: () => void = () => {};
    mockApi({
      onList: async () => {
        calls += 1;
        if (calls === 2) await new Promise<void>((resolve) => (releaseLate = resolve));
        return Response.json(USERS);
      },
    });
    const { events, dialog } = await openBlockDialog();

    // Una búsqueda deja una petición de lista en vuelo (la segunda).
    await events.type(screen.getByRole('searchbox', { name: 'Buscar usuarios' }), 'b');
    await waitFor(() => expect(calls).toBe(2));
    await events.type(dialog.getByRole('textbox', { name: 'Motivo' }), 'Estafa');
    await events.click(dialog.getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByText('Usuario bloqueado.')).toBeInTheDocument();

    releaseLate();

    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(row('bruno').getByText('Bloqueado')).toBeInTheDocument());
    expect(row('bruno').queryByRole('button')).not.toBeInTheDocument();
  });

  it('«Reintentar» vuelve a pedir la lista con la búsqueda actual', async () => {
    let fail = true;
    const fetchMock = mockApi({
      onList: () =>
        fail ? Response.json({ error: 'Fallo' }, { status: 500 }) : Response.json(USERS),
    });
    const events = userEvent.setup();
    renderRoute('/admin/usuarios');
    await events.type(screen.getByRole('searchbox', { name: 'Buscar usuarios' }), 'ana');
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('busqueda=ana'))).toBe(true),
    );
    const retry = await screen.findByRole('button', { name: 'Reintentar' });

    fail = false;
    await events.click(retry);

    expect(await screen.findByText('4 usuarios')).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls[urls.length - 1]).toMatch(/busqueda=ana$/);
  });
});
