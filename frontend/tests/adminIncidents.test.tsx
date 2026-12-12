// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IncidentDetail, IncidentSummary } from '../src/services/adminIncidentService';
import { renderRoute } from './renderRoute';

const ADMIN = {
  token: 'token-de-admin',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'a1', username: 'admin', email: 'admin@rentit.test', role: 'admin' },
};

function summary(overrides: Partial<IncidentSummary> = {}): IncidentSummary {
  return {
    id: 'i1',
    item: { id: 'o1', title: 'Taladro percutor Bosch' },
    owner: { id: 'u1', username: 'marta_c' },
    renter: { id: 'u2', username: 'bruno' },
    type: 'damage',
    createdAt: '2026-12-10T12:00:00.000Z',
    status: 'open',
    ...overrides,
  };
}

function detail(overrides: Partial<IncidentDetail> = {}): IncidentDetail {
  return {
    ...summary(),
    description: 'El taladro se ha devuelto con el portabrocas roto.',
    photos: {
      delivery: [
        { id: 'f1', url: 'https://fotos.test/entrega.jpg', createdAt: '2026-12-08T10:15:00.000Z' },
      ],
      return: [
        {
          id: 'f2',
          url: 'https://fotos.test/devolucion.jpg',
          createdAt: '2026-12-10T19:40:00.000Z',
        },
      ],
    },
    resolution: null,
    ...overrides,
  };
}

const LIST = [
  summary(),
  summary({ id: 'i2', item: { id: 'o2', title: 'Tienda de campaña' }, type: 'late_return' }),
  summary({
    id: 'i3',
    item: { id: 'o3', title: 'Carro plegable' },
    type: 'no_return',
    status: 'resolved',
  }),
];

type Options = {
  list?: IncidentSummary[];
  detailBody?: IncidentDetail;
  detailResponse?: Response;
  // Respuestas sucesivas del detalle (la última se repite).
  detailQueue?: IncidentDetail[];
  resolveResponse?: Response | (() => Response);
};

function mockApi(options: Options = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/resolver')) {
      const response = options.resolveResponse;
      if (typeof response === 'function') return response();
      return (
        response ??
        Response.json(
          detail({
            status: 'resolved',
            resolution: {
              decision: 'pay_owner',
              comment: 'Portabrocas roto',
              resolvedAt: '2026-12-11T10:00:00.000Z',
            },
          }),
        )
      );
    }
    if (/\/admin\/incidencias\/[^/]+$/.test(url)) {
      if (options.detailQueue) {
        const next =
          options.detailQueue.length > 1 ? options.detailQueue.shift() : options.detailQueue[0];
        return Response.json(next);
      }
      return options.detailResponse ?? Response.json(options.detailBody ?? detail());
    }
    if (url.endsWith('/admin/incidencias')) {
      return Response.json({ incidents: options.list ?? LIST });
    }
    if (init?.method === 'POST') return Response.json({});
    return Response.json([]);
  });
}

function signIn(session = ADMIN) {
  localStorage.setItem('rentit.session', JSON.stringify(session));
}

async function openFirst(user: ReturnType<typeof userEvent.setup>) {
  renderRoute('/admin/incidencias');
  await user.click(await screen.findByRole('button', { name: 'Taladro percutor Bosch' }));
  await screen.findByText('Descripción');
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('sección «Incidencias» del panel (US-11.04, #471)', () => {
  it('sin sesión lleva al login y sin rol de admin, al inicio', () => {
    mockApi();
    const first = renderRoute('/admin/incidencias');
    expect(first.router.state.location.pathname).toBe('/login');
    first.unmount();

    signIn({ ...ADMIN, user: { ...ADMIN.user, role: 'user' } });
    const second = renderRoute('/admin/incidencias');
    expect(second.router.state.location.pathname).toBe('/');
  });

  it('el menú lleva a «Incidencias» con el número de abiertas', async () => {
    signIn();
    mockApi();

    renderRoute('/admin/incidencias');

    const link = within(screen.getByRole('navigation', { name: 'Administración' })).getByRole(
      'link',
      { name: /Incidencias/ },
    );
    expect(link).toHaveAttribute('href', '/admin/incidencias');
    await waitFor(() => expect(link).toHaveTextContent('Incidencias2 abiertas'));
  });

  it('muestra la lista con sus columnas, tal como la devuelve la API', async () => {
    signIn();
    mockApi();

    renderRoute('/admin/incidencias');

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Taladro percutor Bosch')).toBeInTheDocument();
    expect(within(rows[1]).getByText('marta_c')).toBeInTheDocument();
    expect(within(rows[1]).getByText('bruno')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Daño')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Abierta')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Retraso en la devolución')).toBeInTheDocument();
    expect(within(rows[3]).getByText('No devolución')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Resuelta')).toBeInTheDocument();
    expect(screen.getByText('2 abiertas y 1 resuelta')).toBeInTheDocument();
  });

  // US-09.04 (#449): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
  it('las incidencias del arrendatario se leen con su tipo', async () => {
    signIn();
    mockApi({
      list: [
        summary({ type: 'arrived_damaged' }),
        summary({ id: 'i2', item: { id: 'o2', title: 'Tienda de campaña' }, type: 'not_arrived' }),
      ],
    });

    renderRoute('/admin/incidencias');

    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Ha llegado dañado')).toBeInTheDocument();
    expect(within(rows[2]).getByText('No ha llegado')).toBeInTheDocument();
  });

  it('sin incidencias dice «No hay incidencias.»', async () => {
    signIn();
    mockApi({ list: [] });

    renderRoute('/admin/incidencias');

    expect(await screen.findByText('No hay incidencias.')).toBeInTheDocument();
  });

  it('si la lista no carga, avisa', async () => {
    signIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).endsWith('/admin/incidencias')
        ? Response.json({ error: 'Fallo' }, { status: 500 })
        : Response.json([]),
    );

    renderRoute('/admin/incidencias');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar las incidencias. Inténtalo de nuevo más tarde.',
    );
  });

  it('un 401 cierra la sesión', async () => {
    signIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).endsWith('/admin/incidencias')
        ? Response.json({ error: 'Sesión caducada' }, { status: 401 })
        : Response.json([]),
    );

    const { router } = renderRoute('/admin/incidencias');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });

  it('el detalle enseña la descripción, las fotos y el formulario de decisión', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();

    await openFirst(user);

    expect(
      screen.getByText('El taladro se ha devuelto con el portabrocas roto.', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByAltText('Foto de la entrega')).toHaveAttribute(
      'src',
      'https://fotos.test/entrega.jpg',
    );
    expect(screen.getByAltText('Foto de la devolución')).toHaveAttribute(
      'src',
      'https://fotos.test/devolucion.jpg',
    );
    expect(screen.getByLabelText(/Devolver la fianza al arrendatario/)).not.toBeChecked();
    expect(screen.getByLabelText(/Dar la fianza al propietario/)).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Resolver incidencia' })).toBeInTheDocument();
    const detailCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/incidencias/i1'),
    );
    expect(new Headers(detailCall?.[1]?.headers).get('Authorization')).toBe(
      'Bearer token-de-admin',
    );

    await user.click(screen.getByRole('button', { name: 'Volver a Incidencias' }));
    expect(await screen.findByRole('heading', { name: 'Incidencias' })).toBeInTheDocument();
  });

  it('sin fotos dice «Sin foto de la entrega.» y «Sin foto de la devolución.»', async () => {
    signIn();
    mockApi({ detailBody: detail({ photos: { delivery: [], return: [] } }) });
    const user = userEvent.setup();

    await openFirst(user);

    expect(screen.getByText('Sin foto de la entrega.')).toBeInTheDocument();
    expect(screen.getByText('Sin foto de la devolución.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('una foto sin URL dice «Foto no disponible» en vez de pintar una imagen rota (#506)', async () => {
    signIn();
    mockApi({
      detailBody: detail({
        photos: {
          delivery: [
            { id: 'f1', url: null, createdAt: '2026-12-08T10:15:00.000Z' },
            { id: 'f3', url: null, createdAt: '2026-12-08T10:16:00.000Z' },
          ],
          return: [],
        },
      }),
    });
    const user = userEvent.setup();

    await openFirst(user);

    expect(screen.getAllByText('Foto no disponible')).toHaveLength(2);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('si el detalle no existe, enseña el error de la API', async () => {
    signIn();
    mockApi({
      detailResponse: Response.json({ error: 'La incidencia no existe.' }, { status: 404 }),
    });
    const user = userEvent.setup();

    renderRoute('/admin/incidencias');
    await user.click(await screen.findByRole('button', { name: 'Taladro percutor Bosch' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La incidencia no existe.');
  });

  it('sin decisión ni comentario salen los dos errores y no se abre la ventana', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Resolver incidencia' }));

    expect(screen.getByText('Elige qué pasa con la fianza.')).toBeInTheDocument();
    expect(screen.getByText('Explica la decisión.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/resolver'))).toBe(false);
  });

  it('un comentario de más de 1000 caracteres da «Explica la decisión.»', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByLabelText(/Dar la fianza al propietario/));
    await user.click(screen.getByLabelText('Comentario'));
    await user.paste('a'.repeat(1001));
    await user.click(screen.getByRole('button', { name: 'Resolver incidencia' }));

    expect(screen.getByText('Explica la decisión.')).toBeInTheDocument();
    expect(screen.queryByText('Elige qué pasa con la fianza.')).not.toBeInTheDocument();
  });

  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByLabelText(/Dar la fianza al propietario/));
    await user.type(screen.getByLabelText('Comentario'), 'Portabrocas roto');
    await user.click(screen.getByRole('button', { name: 'Resolver incidencia' }));
    return await screen.findByRole('dialog');
  }

  it('la ventana resume la decisión y «Cancelar» la cierra sin llamar a la API', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));

    expect(dialog.getByText('¿Resolver la incidencia?')).toBeInTheDocument();
    expect(dialog.getByText(/La fianza se cobrará y pasará al propietario/)).toBeInTheDocument();
    expect(dialog.getByText('Dar la fianza al propietario', { exact: false })).toBeInTheDocument();
    expect(dialog.getByText('Portabrocas roto', { exact: false })).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resolver incidencia' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/resolver'))).toBe(false);
  });

  it('al confirmar envía la decisión, sale «Incidencia resuelta.» y se actualizan detalle y lista', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));

    expect(await screen.findByText('Incidencia resuelta.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/i1/resolver'));
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      decision: 'pay_owner',
      comment: 'Portabrocas roto',
    });
    // Resuelta: sin formulario ni botones, y con la decisión guardada.
    expect(screen.queryByRole('button', { name: 'Resolver incidencia' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Comentario')).not.toBeInTheDocument();
    expect(screen.getByText('Dar la fianza al propietario', { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a Incidencias' }));
    expect(await screen.findByText('1 abierta y 2 resueltas')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Tienda de campaña')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Taladro percutor Bosch')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Resuelta')).toBeInTheDocument();
  });

  it('una incidencia ya resuelta no tiene botones y enseña lo decidido', async () => {
    signIn();
    mockApi({
      detailBody: detail({
        status: 'resolved',
        resolution: {
          decision: 'refund_renter',
          comment: 'Estaba así al entregarlo',
          resolvedAt: '2026-12-11T10:00:00.000Z',
        },
      }),
    });
    const user = userEvent.setup();

    await openFirst(user);

    expect(screen.queryByRole('button', { name: 'Resolver incidencia' })).not.toBeInTheDocument();
    expect(screen.queryByText('Incidencia resuelta.')).not.toBeInTheDocument();
    expect(
      screen.getByText('Devolver la fianza al arrendatario', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText('Estaba así al entregarlo', { exact: false })).toBeInTheDocument();
  });

  it.each([
    [404, 'La incidencia no existe.'],
    [502, 'No se ha podido mover la fianza. Inténtalo de nuevo.'],
  ])('un %i de la API se enseña en la ventana y no cambia nada', async (status, message) => {
    signIn();
    mockApi({ resolveResponse: Response.json({ error: message }, { status }) });
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText('Incidencia resuelta.')).not.toBeInTheDocument();
  });

  it('un 409 recarga la incidencia: sale resuelta, sin botones y con el aviso de la API', async () => {
    signIn();
    const resolved = detail({
      status: 'resolved',
      resolution: {
        decision: 'refund_renter',
        comment: 'Lo resolvió otra persona',
        resolvedAt: '2026-12-11T10:00:00.000Z',
      },
    });
    mockApi({
      detailQueue: [detail(), resolved],
      resolveResponse: Response.json({ error: 'La incidencia ya está resuelta.' }, { status: 409 }),
    });
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));

    expect(await screen.findByText('La incidencia ya está resuelta.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Resolver incidencia' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Lo resolvió otra persona', { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a Incidencias' }));
    expect(await screen.findByText('1 abierta y 2 resueltas')).toBeInTheDocument();
  });

  it('con errores, el foco va a la decisión y después al comentario', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Resolver incidencia' }));
    const radio = screen.getByLabelText(/Devolver la fianza al arrendatario/);
    expect(radio).toHaveFocus();
    expect(radio).toHaveAttribute('aria-invalid', 'true');
    expect(radio).toHaveAccessibleDescription(
      expect.stringContaining('Elige qué pasa con la fianza.'),
    );

    await user.click(radio);
    await user.click(screen.getByRole('button', { name: 'Resolver incidencia' }));
    expect(screen.getByLabelText('Comentario')).toHaveFocus();
  });

  it('al resolver, la incidencia ocupa su sitio por fecha entre las resueltas', async () => {
    signIn();
    mockApi({
      list: [
        summary({ id: 'i1', createdAt: '2026-12-10T12:00:00.000Z' }),
        summary({
          id: 'i2',
          item: { id: 'o2', title: 'Tienda de campaña' },
          createdAt: '2026-12-02T12:00:00.000Z',
        }),
        summary({
          id: 'i3',
          item: { id: 'o3', title: 'Carro plegable' },
          status: 'resolved',
          createdAt: '2026-12-12T12:00:00.000Z',
        }),
        summary({
          id: 'i4',
          item: { id: 'o4', title: 'Bici' },
          status: 'resolved',
          createdAt: '2026-11-28T12:00:00.000Z',
        }),
      ],
    });
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));
    await screen.findByText('Incidencia resuelta.');
    await user.click(screen.getByRole('button', { name: 'Volver a Incidencias' }));

    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(rows.map((row) => within(row).getByRole('button').textContent)).toEqual([
      'Tienda de campaña',
      'Carro plegable',
      'Taladro percutor Bosch',
      'Bici',
    ]);
  });

  it('un 400 con campo sale junto a su campo', async () => {
    signIn();
    mockApi({
      resolveResponse: () =>
        Response.json({ error: 'Explica la decisión.', field: 'comment' }, { status: 400 }),
    });
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Explica la decisión.')).toBeInTheDocument();
    expect(screen.getByLabelText('Comentario')).toHaveAttribute('aria-invalid', 'true');
  });

  it('un 401 al resolver cierra la sesión', async () => {
    signIn();
    mockApi({ resolveResponse: Response.json({ error: 'Sesión caducada' }, { status: 401 }) });
    const user = userEvent.setup();
    await openFirst(user);

    const dialog = within(await fillAndSubmit(user));
    await user.click(dialog.getByRole('button', { name: 'Resolver incidencia' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});
