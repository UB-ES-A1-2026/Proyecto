// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReservationCard } from '../src/components/ReservationCard';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';

// US-09.01 Abrir una incidencia como propietario, frontend (#468): criterios de la historia (#76).

const ANA = {
  token: 'token-de-ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const INCIDENT = {
  id: 'i1',
  type: 'damage',
  description: 'El portabrocas llegó roto.',
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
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
  incident: { id: 'i1', type: 'damage', status: 'open', createdAt: INCIDENT.createdAt },
});

type Reply = Response | (() => Response | Promise<Response>);

// Responde según el método y el final de la URL; una ruta puede tener varias respuestas seguidas.
function mockApi(routes: Record<string, Reply | Reply[]>) {
  const calls = new Map<string, number>();
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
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
  });
}

function list(received: Reservation[], sent: Reservation[] = []) {
  return Response.json({ sent, received });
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
  localStorage.setItem('rentit.session', JSON.stringify(ANA));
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

describe('«Abrir incidencia» en Recibidas (criterios 1 y 6)', () => {
  it('sale en el detalle de una recibida con canOpenIncident', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByRole('button', { name: 'Abrir incidencia' })).toBeInTheDocument();
  });

  it('también sale en la tarjeta desplegable de las pantallas estrechas', async () => {
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    expect(screen.getByRole('button', { name: 'Abrir incidencia' })).toBeInTheDocument();
  });

  it('no sale sin canOpenIncident (con incidencia o fuera de plazo)', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation({ canOpenIncident: false })]),
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', REGION);
    expect(screen.queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  // Cambia con la US-09.04 (#449): en «Enviadas» el arrendatario también la puede abrir, pero solo
  // con canOpenIncident (tests/openIncidentRenter.test.tsx).
  it('tampoco sale en las enviadas sin canOpenIncident', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list(
        [],
        [
          reservation({
            owner: { id: 'u9', username: 'marta' },
            renter: ANA.user,
            canOpenIncident: false,
          }),
        ],
      ),
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', REGION);
    expect(screen.queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  it('en la tarjeta suelta, sin canOpenIncident en la respuesta, tampoco sale', () => {
    localStorage.setItem('rentit.session', JSON.stringify(ANA));
    const { canOpenIncident: _omitted, ...withoutFlag } = reservation();
    render(
      <MemoryRouter>
        <ReservationCard reservation={withoutFlag} role="received" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });
});

describe('Formulario de la incidencia', () => {
  it('enseña los tres tipos, la descripción con su ayuda y «Cancelar» lo cierra', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);

    expect(within(detail).getByRole('radio', { name: 'Daño' })).not.toBeChecked();
    expect(within(detail).getByRole('radio', { name: 'Retraso en la devolución' })).toBeVisible();
    expect(within(detail).getByRole('radio', { name: 'No devolución' })).toBeVisible();
    expect(within(detail).getByLabelText('Descripción')).toHaveAccessibleDescription(
      'De 1 a 2000 caracteres.',
    );
    expect(screen.getByRole('heading', { name: 'Abrir incidencia' })).toHaveFocus();

    await user.click(within(detail).getByRole('button', { name: 'Cancelar' }));

    expect(within(detail).queryByRole('radio', { name: 'Daño' })).toBeNull();
    expect(within(detail).getByRole('button', { name: 'Abrir incidencia' })).toHaveFocus();
  });

  it('sin tipo ni descripción enseña los dos errores y no abre la ventana', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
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
    expect(within(detail).getByLabelText('Descripción')).toBeInvalid();
    expect(within(detail).getByRole('radio', { name: 'Daño' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('una descripción de solo espacios o de más de 2000 caracteres es incorrecta', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('radio', { name: 'Daño' }));
    const description = within(detail).getByLabelText('Descripción');
    const submit = within(detail).getByRole('button', { name: 'Abrir incidencia' });
    const message = 'El campo "descripción" no es correcto, revísalo.';

    await user.type(description, '   ');
    await user.click(submit);
    expect(within(detail).getByText(message)).toBeInTheDocument();
    expect(within(detail).queryByText('Elige el tipo de incidencia.')).toBeNull();

    await user.clear(description);
    await user.click(description);
    await user.paste('a'.repeat(2001));
    await user.click(submit);
    expect(within(detail).getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('el error del tipo desaparece al elegirlo', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));
    await user.click(within(detail).getByRole('radio', { name: 'No devolución' }));

    expect(within(detail).queryByText('Elige el tipo de incidencia.')).toBeNull();
  });
});

describe('Confirmar y abrir (criterios 3 y 6)', () => {
  async function fillAndConfirm(user: ReturnType<typeof userEvent.setup>) {
    const detail = await openForm(user);
    await user.click(within(detail).getByRole('radio', { name: 'Daño' }));
    await user.type(within(detail).getByLabelText('Descripción'), '  El portabrocas llegó roto.  ');
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));
    return screen.getByRole('dialog', { name: '¿Abrir una incidencia?' });
  }

  it('enseña la ventana con el resumen sin enviar nada hasta confirmar, y «Volver» conserva lo escrito', async () => {
    wideScreen();
    const fetchMock = mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);

    expect(within(dialog).getByText(/Taladro percutor Bosch/)).toBeInTheDocument();
    expect(within(dialog).getByText('Daño')).toBeInTheDocument();
    expect(within(dialog).getByText('«El portabrocas llegó roto.»')).toBeInTheDocument();
    expect(within(dialog).getByText(/la fianza de bruno seguirá retenida/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Descripción')).toHaveValue('  El portabrocas llegó roto.  ');
  });

  it('al confirmar envía el tipo y la descripción, y el alquiler pasa a «Incidencia abierta» con la fianza «Retenida»', async () => {
    wideScreen();
    const fetchMock = mockApi({
      'GET /usuarios/me/reservas': [list([reservation()]), list([OPENED])],
      'POST /reservas/r1/incidencia': Response.json(INCIDENT, { status: 201 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    const detail = screen.getByRole('region', REGION);
    const notice = await within(detail).findByText(/Incidencia abierta · Daño/);
    expect(await within(detail).findByText(/Fianza: Retenida/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
    expect(within(detail).queryByLabelText('Descripción')).toBeNull();
    await waitFor(() => expect(notice.closest('p')).toHaveFocus());

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(String(post?.[0])).toBe('http://localhost:3000/api/reservas/r1/incidencia');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      type: 'damage',
      description: 'El portabrocas llegó roto.',
    });
    expect(new Headers(post?.[1]?.headers).get('Authorization')).toBe('Bearer token-de-ana');
  });

  it('si falla la nueva petición de la lista, la incidencia y «Fianza: Retenida» se quedan', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': [
        list([reservation()]),
        Response.json({ error: 'Error interno.' }, { status: 500 }),
      ],
      'POST /reservas/r1/incidencia': Response.json(INCIDENT, { status: 201 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    const detail = screen.getByRole('region', REGION);
    expect(await within(detail).findByText(/Incidencia abierta · Daño/)).toBeInTheDocument();
    expect(await within(detail).findByText(/Fianza: Retenida/)).toBeInTheDocument();
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();
  });

  it('al abrirla desaparece también «Ha vuelto en buen estado» (US-09.05), aunque falle la lista', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': [
        list([reservation({ canMarkGoodCondition: true })]),
        Response.json({ error: 'Error interno.' }, { status: 500 }),
      ],
      'POST /reservas/r1/incidencia': Response.json(INCIDENT, { status: 201 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    expect(
      await screen.findByRole('button', { name: 'Ha vuelto en buen estado' }),
    ).toBeInTheDocument();
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    const detail = screen.getByRole('region', REGION);
    expect(await within(detail).findByText(/Incidencia abierta · Daño/)).toBeInTheDocument();
    expect(within(detail).queryByRole('button', { name: 'Ha vuelto en buen estado' })).toBeNull();
  });

  it('con un 409 enseña el mensaje de la API en la ventana, no deja confirmar y al cerrar actualiza la lista', async () => {
    wideScreen();
    const fetchMock = mockApi({
      'GET /usuarios/me/reservas': [list([reservation()]), list([OPENED])],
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
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'GET')).toHaveLength(2);
  });

  it('con un error del servidor enseña un aviso y deja reintentar', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': [list([reservation()]), list([OPENED])],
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

    expect(await screen.findByText(/Incidencia abierta · Daño/)).toBeInTheDocument();
  });

  it('con un 400 de la API pone el mensaje junto al campo y cierra la ventana', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/incidencia': Response.json(
        { error: 'El campo "descripción" no es correcto, revísalo.', field: 'description' },
        { status: 400 },
      ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByLabelText('Descripción')).toBeInvalid();
    expect(
      screen.getByText('El campo "descripción" no es correcto, revísalo.'),
    ).toBeInTheDocument();
  });

  it('con un 401 cierra la sesión', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/incidencia': Response.json({ error: 'Sesión caducada.' }, { status: 401 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await fillAndConfirm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir incidencia' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});

describe('La incidencia abierta en la tarjeta', () => {
  // Cambia con la US-09.04 (#449): el arrendatario también ve «Incidencia abierta», sin la fianza.
  it('enseña «Incidencia abierta · <tipo>» y la fianza al propietario; al arrendatario, sin la fianza', () => {
    const opened = reservation({
      canOpenIncident: false,
      incident: { id: 'i1', type: 'late_return', status: 'open', createdAt: INCIDENT.createdAt },
      depositStatus: 'held',
    });
    const { rerender } = render(
      <MemoryRouter>
        <ReservationCard reservation={opened} role="received" view="detail" />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Incidencia abierta · Retraso en la devolución/)).toHaveTextContent(
      'Fianza: Retenida',
    );

    rerender(
      <MemoryRouter>
        <ReservationCard reservation={opened} role="sent" view="detail" />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Incidencia abierta · Retraso en la devolución/)).not.toHaveTextContent(
      'Fianza',
    );
  });

  it('la etiqueta «Incidencia abierta» sale a los dos solo mientras la incidencia está abierta', () => {
    const incident = { id: 'i1', type: 'damage', createdAt: INCIDENT.createdAt } as const;
    const open = reservation({ canOpenIncident: false, incident: { ...incident, status: 'open' } });
    const resolved = reservation({
      canOpenIncident: false,
      incident: { ...incident, status: 'resolved' },
    });
    for (const role of ['received', 'sent'] as const) {
      const { unmount } = render(
        <MemoryRouter>
          <ReservationCard reservation={open} role={role} view="detail" />
        </MemoryRouter>,
      );
      expect(screen.getAllByText(/^Incidencia abierta/)[0]).toBeVisible();
      unmount();
      const { unmount: unmountResolved } = render(
        <MemoryRouter>
          <ReservationCard reservation={resolved} role={role} view="detail" />
        </MemoryRouter>,
      );
      expect(screen.queryByText('Incidencia abierta')).toBeNull();
      unmountResolved();
    }
  });

  it('una fianza cobrada (alquiler largo) también se enseña como «Retenida»', () => {
    render(
      <MemoryRouter>
        <ReservationCard
          reservation={reservation({
            canOpenIncident: false,
            incident: { id: 'i1', type: 'damage', status: 'open', createdAt: INCIDENT.createdAt },
            depositStatus: 'collected',
          })}
          role="received"
          view="detail"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Incidencia abierta · Daño/)).toHaveTextContent('Fianza: Retenida');
  });

  it('sin depositStatus solo dice la incidencia', () => {
    render(
      <MemoryRouter>
        <ReservationCard
          reservation={reservation({
            canOpenIncident: false,
            incident: {
              id: 'i1',
              type: 'no_return',
              status: 'open',
              createdAt: INCIDENT.createdAt,
            },
            depositStatus: null,
          })}
          role="received"
          view="detail"
        />
      </MemoryRouter>,
    );
    const notice = screen.getByText(/Incidencia abierta · No devolución/);
    expect(notice).not.toHaveTextContent('Fianza');
  });
});
