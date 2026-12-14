// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';
import { withIdleStream } from './trackingFixtures';

// US-09.04 Abrir una incidencia como arrendatario, frontend (#XXX): criterios de la historia (#449).
// Mismo componente que la del propietario (tests/openIncident.test.tsx), pero en «Enviadas».

const BRUNO = {
  token: 'token-de-bruno',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const INCIDENT = {
  id: 'i1',
  type: 'not_arrived',
  description: 'El rider no ha venido.',
  status: 'open',
  createdAt: '2026-12-08T10:00:00.000Z',
};

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2026-12-08',
    endDate: '2026-12-10',
    totalPrice: '18.00',
    status: 'in_progress',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-12-01T12:00:00.000Z',
    myRating: null,
    receivedRating: null,
    incident: null,
    canOpenIncident: true,
    depositStatus: 'held',
    ...overrides,
  };
}

const OPENED = reservation({
  canOpenIncident: false,
  incident: { id: 'i1', type: 'not_arrived', status: 'open', createdAt: INCIDENT.createdAt },
});

type Reply = Response | (() => Response | Promise<Response>);

// Responde según el método y el final de la URL; una ruta puede tener varias respuestas seguidas.
function mockApi(routes: Record<string, Reply | Reply[]>) {
  const calls = new Map<string, number>();
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    withIdleStream((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const key = Object.keys(routes).find((candidate) => {
        const [routeMethod, path] = candidate.split(' ');
        return routeMethod === method && url.endsWith(path);
      });
      if (!key) throw new Error(`Petición inesperada: ${method} ${url}`);
      const replies = ([] as Reply[]).concat(routes[key]);
      const index = calls.get(key) ?? 0;
      calls.set(key, index + 1);
      const reply = replies[Math.min(index, replies.length - 1)];
      return typeof reply === 'function' ? reply() : reply.clone();
    }),
  );
}

// Solo «Enviadas»: el usuario de la sesión es el arrendatario.
function sent(...reservations: Reservation[]) {
  return Response.json({ sent: reservations, received: [] });
}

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

beforeEach(() => {
  localStorage.setItem('rentit.session', JSON.stringify(BRUNO));
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const REGION = { name: 'Solicitud elegida' };

async function openForm(user: ReturnType<typeof userEvent.setup>) {
  const detail = await screen.findByRole('region', REGION);
  await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));
  return detail;
}

describe('«Abrir incidencia» en Enviadas (criterios 1 y 4)', () => {
  it('sale en el detalle de un alquiler «En curso» del arrendatario con canOpenIncident', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByText('Propietario: ana')).toBeInTheDocument();
    expect(within(detail).getByRole('button', { name: 'Abrir incidencia' })).toBeInTheDocument();
  });

  it('también sale en la tarjeta desplegable de las pantallas estrechas', async () => {
    mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    expect(screen.getByRole('button', { name: 'Abrir incidencia' })).toBeInTheDocument();
  });

  it('si el propietario ya abrió una, no sale el botón y se ve «Incidencia abierta» sin la fianza', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': sent(
        reservation({
          canOpenIncident: false,
          incident: { id: 'i9', type: 'damage', status: 'open', createdAt: INCIDENT.createdAt },
        }),
      ),
    });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    const notice = within(detail).getByText(/Incidencia abierta · Daño/);
    expect(notice).not.toHaveTextContent('Fianza');
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  it('no sale en un alquiler que no está en curso (canOpenIncident falso)', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': sent(reservation({ status: 'paid', canOpenIncident: false })),
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', REGION);
    expect(screen.queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });
});

describe('Formulario del arrendatario (criterio 2)', () => {
  it('enseña solo los dos tipos del arrendatario y la descripción con su ayuda', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);

    const radios = within(detail).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(within(detail).getByRole('radio', { name: 'Ha llegado dañado' })).not.toBeChecked();
    expect(within(detail).getByRole('radio', { name: 'No ha llegado' })).not.toBeChecked();
    expect(within(detail).queryByRole('radio', { name: 'Daño' })).toBeNull();
    expect(within(detail).queryByRole('radio', { name: 'No devolución' })).toBeNull();
    expect(within(detail).getByLabelText('Descripción')).toHaveAccessibleDescription(
      'De 1 a 2000 caracteres.',
    );
    expect(screen.getByRole('heading', { name: 'Abrir incidencia' })).toHaveFocus();

    await user.click(within(detail).getByRole('button', { name: 'Cancelar' }));

    expect(within(detail).queryByRole('radio')).toBeNull();
    expect(within(detail).getByRole('button', { name: 'Abrir incidencia' })).toHaveFocus();
  });

  it('sin tipo ni descripción enseña los errores de la historia y no abre la ventana', async () => {
    wideScreen();
    const fetchMock = mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));

    expect(within(detail).getByText('Elige el tipo de incidencia.')).toHaveAttribute(
      'role',
      'alert',
    );
    expect(
      within(detail).getByText('El campo "descripción" no es correcto, revísalo.'),
    ).toBeInTheDocument();
    expect(within(detail).getByRole('radio', { name: 'Ha llegado dañado' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  });

  it('con tipo y sin descripción solo marca la descripción', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('radio', { name: 'Ha llegado dañado' }));
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));

    expect(within(detail).queryByText('Elige el tipo de incidencia.')).toBeNull();
    expect(within(detail).getByLabelText('Descripción')).toBeInvalid();
    expect(within(detail).getByLabelText('Descripción')).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Confirmar y abrir (criterio 3)', () => {
  async function fillAndConfirm(user: ReturnType<typeof userEvent.setup>) {
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('radio', { name: 'No ha llegado' }));
    await user.type(within(detail).getByLabelText('Descripción'), ' El rider no ha venido. ');
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));
    return screen.getByRole('dialog', { name: '¿Abrir una incidencia?' });
  }

  it('la ventana resume el alquiler con el propietario, sin hablar de la fianza, y «Volver» conserva lo escrito', async () => {
    wideScreen();
    const fetchMock = mockApi({ 'GET /usuarios/me/reservas': sent(reservation()) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);

    expect(
      within(dialog)
        .getByText(/Taladro percutor Bosch/)
        .closest('p'),
    ).toHaveTextContent('propietario: ana');
    expect(within(dialog).getByText('No ha llegado')).toBeInTheDocument();
    expect(within(dialog).getByText('«El rider no ha venido.»')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'La plataforma mediará: avisaremos a ana y el admin revisará la incidencia.',
      ),
    ).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent(/fianza/i);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('radio', { name: 'No ha llegado' })).toBeChecked();
    expect(screen.getByLabelText('Descripción')).toHaveValue(' El rider no ha venido. ');
  });

  it('al confirmar envía el tipo del arrendatario y el alquiler pasa a «Incidencia abierta»', async () => {
    wideScreen();
    const fetchMock = mockApi({
      'GET /usuarios/me/reservas': [sent(reservation()), sent(OPENED)],
      'POST /reservas/r1/incidencia': Response.json(INCIDENT, { status: 201 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    const detail = screen.getByRole('region', REGION);
    const notice = await within(detail).findByText(/Incidencia abierta · No ha llegado/);
    expect(notice).not.toHaveTextContent('Fianza');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
    expect(within(detail).queryByLabelText('Descripción')).toBeNull();
    await waitFor(() => expect(notice.closest('p')).toHaveFocus());

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(String(post?.[0])).toBe('http://localhost:3000/api/reservas/r1/incidencia');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      type: 'not_arrived',
      description: 'El rider no ha venido.',
    });
    expect(new Headers(post?.[1]?.headers).get('Authorization')).toBe('Bearer token-de-bruno');
    // Después vuelve a pedir la lista.
    await waitFor(() =>
      expect(
        // Sin contar el canal de tiempo real (mejora #754).
        fetchMock.mock.calls.filter(
          ([url, init]) =>
            (init?.method ?? 'GET') === 'GET' && !String(url).endsWith('/eventos/stream'),
        ),
      ).toHaveLength(2),
    );
  });

  it('si falla la nueva petición de la lista, «Incidencia abierta» se queda', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': [
        sent(reservation()),
        Response.json({ error: 'Error interno.' }, { status: 500 }),
      ],
      'POST /reservas/r1/incidencia': Response.json(INCIDENT, { status: 201 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    const detail = screen.getByRole('region', REGION);
    expect(await within(detail).findByText(/Incidencia abierta · No ha llegado/)).toBeVisible();
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  it('si la API dice «Este alquiler ya tiene una incidencia.», lo enseña y al cerrar actualiza la lista', async () => {
    wideScreen();
    const alreadyOpened = reservation({
      canOpenIncident: false,
      incident: { id: 'i9', type: 'damage', status: 'open', createdAt: INCIDENT.createdAt },
    });
    mockApi({
      'GET /usuarios/me/reservas': [sent(reservation()), sent(alreadyOpened)],
      'POST /reservas/r1/incidencia': Response.json(
        { error: 'Este alquiler ya tiene una incidencia.' },
        { status: 409 },
      ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Este alquiler ya tiene una incidencia.',
    );
    expect(within(dialog).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    expect(await screen.findByText(/Incidencia abierta · Daño/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  it('si falla, enseña «No se ha podido abrir la incidencia. Inténtalo de nuevo.» y deja reintentar', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': [sent(reservation()), sent(OPENED)],
      'POST /reservas/r1/incidencia': [
        Response.json({ error: 'Error interno.' }, { status: 500 }),
        Response.json(INCIDENT, { status: 201 }),
      ],
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No se ha podido abrir la incidencia. Inténtalo de nuevo.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    expect(await screen.findByText(/Incidencia abierta · No ha llegado/)).toBeInTheDocument();
  });

  it('con un 400 del tipo pone el mensaje junto al tipo y cierra la ventana', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': sent(reservation()),
      'POST /reservas/r1/incidencia': Response.json(
        { error: 'Elige el tipo de incidencia.', field: 'type' },
        { status: 400 },
      ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Elige el tipo de incidencia.')).toHaveAttribute('role', 'alert');
  });
});
