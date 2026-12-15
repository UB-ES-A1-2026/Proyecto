// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReservationCard } from '../src/components/ReservationCard';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';

// US-09.05 «Ha vuelto en buen estado», frontend (#469): criterios de la historia (#460). El backend
// (S3-T13) aún no está: se prueba contra el contrato con la API simulada.

const ANA = {
  token: 'token-de-ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2026-11-26',
    endDate: '2026-11-28',
    totalPrice: '18.00',
    status: 'finished',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-11-20T12:00:00.000Z',
    myRating: null,
    receivedRating: null,
    incident: null,
    canOpenIncident: true,
    canMarkGoodCondition: true,
    depositStatus: 'held',
    ...overrides,
  };
}

const RELEASED = reservation({
  canOpenIncident: false,
  canMarkGoodCondition: false,
  depositStatus: 'released',
});

type Reply = Response | (() => Response | Promise<Response>);

// Responde según el método y el final de la URL.
function mockApi(routes: Record<string, Reply>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const key = Object.keys(routes).find((candidate) => {
      const [routeMethod, path] = candidate.split(' ');
      return routeMethod === method && url.endsWith(path);
    });
    if (!key) throw new Error(`Petición inesperada: ${method} ${url}`);
    const reply = routes[key];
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
const DIALOG = { name: '¿Ha vuelto en buen estado?' };
const BUTTON = { name: 'Ha vuelto en buen estado' };

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  const detail = await screen.findByRole('region', REGION);
  await user.click(within(detail).getByRole('button', BUTTON));
  return screen.getByRole('dialog', DIALOG);
}

function posts(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
}

describe('«Ha vuelto en buen estado» en Recibidas', () => {
  it('sale en el detalle junto a «Abrir incidencia» con canMarkGoodCondition, y enseña la fianza «Retenida»', async () => {
    wideScreen();
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByRole('button', BUTTON)).toBeInTheDocument();
    expect(within(detail).getByRole('button', { name: 'Abrir incidencia' })).toBeInTheDocument();
    expect(within(detail).getByText(/Fianza:/)).toHaveTextContent('Fianza: Retenida');
  });

  it('también sale en la tarjeta desplegable de las pantallas estrechas', async () => {
    mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    expect(screen.getByRole('button', BUTTON)).toBeInTheDocument();
  });

  it('no sale sin canMarkGoodCondition (con incidencia, pasadas las 48 h o fianza liberada)', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation({ canMarkGoodCondition: false })]),
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', REGION);
    expect(screen.queryByRole('button', BUTTON)).toBeNull();
  });

  it('no sale en las enviadas, aunque la API lo dijera, porque solo es del propietario', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list(
        [],
        [reservation({ owner: { id: 'u9', username: 'marta' }, renter: ANA.user })],
      ),
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', REGION);
    expect(screen.queryByRole('button', BUTTON)).toBeNull();
  });

  it('en la tarjeta suelta, sin canMarkGoodCondition en la respuesta, tampoco sale', () => {
    const { canMarkGoodCondition: _omitted, ...withoutFlag } = reservation();
    render(
      <MemoryRouter>
        <ReservationCard reservation={withoutFlag} role="received" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', BUTTON)).toBeNull();
  });
});

describe('Confirmar', () => {
  it('«Volver» y «×» cierran la ventana sin llamar a la API', async () => {
    wideScreen();
    const fetchMock = mockApi({ 'GET /usuarios/me/reservas': list([reservation()]) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);

    expect(
      within(dialog).getByText(
        '¿Ha vuelto en buen estado? Se liberará la fianza y ya no podrás abrir una incidencia.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Taladro percutor Bosch/)).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await openDialog(user);
    await user.click(screen.getByRole('button', { name: /Cerrar|×/ }));
    expect(screen.queryByRole('dialog')).toBeNull();

    expect(posts(fetchMock)).toHaveLength(0);
    const detail = screen.getByRole('region', REGION);
    expect(within(detail).getByText(/Fianza:/)).toHaveTextContent('Fianza: Retenida');
    expect(within(detail).getByRole('button', BUTTON)).toBeInTheDocument();
  });

  it('al confirmar llama a la API, la fianza pasa a «Liberada» y desaparecen los dos botones', async () => {
    wideScreen();
    const fetchMock = mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/buen-estado': Response.json(RELEASED),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    const detail = screen.getByRole('region', REGION);
    await waitFor(() =>
      expect(within(detail).getByText(/Fianza:/)).toHaveTextContent('Fianza: Liberada'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(detail).queryByRole('button', BUTTON)).toBeNull();
    expect(within(detail).queryByRole('button', { name: 'Abrir incidencia' })).toBeNull();

    const sent = posts(fetchMock);
    expect(sent).toHaveLength(1);
    expect(String(sent[0][0])).toBe('http://localhost:3000/api/reservas/r1/buen-estado');
    expect(sent[0][1]?.body).toBeUndefined();
  });

  it('si la fianza se había cobrado, la API la devuelve y sale «Devuelta»', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation({ depositStatus: 'collected' })]),
      'POST /reservas/r1/buen-estado': Response.json({ ...RELEASED, depositStatus: 'returned' }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    const detail = screen.getByRole('region', REGION);
    await waitFor(() =>
      expect(within(detail).getByText(/Fianza:/)).toHaveTextContent('Fianza: Devuelta'),
    );
  });

  it('si falla Stripe enseña el aviso, no cambia nada y deja reintentar', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/buen-estado': Response.json(
        { error: 'No se ha podido liberar la fianza. Inténtalo de nuevo.' },
        { status: 502 },
      ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No se ha podido liberar la fianza. Inténtalo de nuevo.',
    );
    expect(within(dialog).getByRole('button', BUTTON)).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Volver' })).toBeEnabled();
    const detail = screen.getByRole('region', REGION);
    expect(within(detail).getByText(/Fianza:/)).toHaveTextContent('Fianza: Retenida');
  });

  it('con un 409 enseña el mensaje de la API, no deja confirmar y al cerrar actualiza la lista', async () => {
    wideScreen();
    let lists = 0;
    mockApi({
      'GET /usuarios/me/reservas': () => {
        lists += 1;
        return lists === 1
          ? list([reservation()])
          : list([reservation({ canMarkGoodCondition: false, canOpenIncident: false })]);
      },
      'POST /reservas/r1/buen-estado': Response.json(
        { error: 'Ya han pasado las 48 horas desde la devolución.' },
        { status: 409 },
      ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Ya han pasado las 48 horas desde la devolución.',
    );
    expect(within(dialog).queryByRole('button', BUTTON)).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    const detail = screen.getByRole('region', REGION);
    await waitFor(() => expect(within(detail).queryByRole('button', BUTTON)).toBeNull());
    expect(lists).toBe(2);
  });

  it('sin conexión enseña el aviso de red y deja reintentar', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/buen-estado': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', BUTTON)).toBeEnabled();
  });

  it('con un 401 cierra la sesión', async () => {
    wideScreen();
    mockApi({
      'GET /usuarios/me/reservas': list([reservation()]),
      'POST /reservas/r1/buen-estado': Response.json({ error: 'Sesión caducada' }, { status: 401 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', BUTTON));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});

describe('La fianza en la tarjeta', () => {
  it('se enseña en un alquiler finalizado sin incidencia, también al arrendatario', () => {
    render(
      <MemoryRouter>
        <ReservationCard
          reservation={reservation({ depositStatus: 'released' })}
          role="sent"
          view="detail"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Fianza:/)).toHaveTextContent('Fianza: Liberada');
  });

  it('no se enseña en un alquiler que no ha finalizado ni sin depositStatus', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ReservationCard
          reservation={reservation({ status: 'in_progress' })}
          role="received"
          view="detail"
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Fianza:/)).toBeNull();

    rerender(
      <MemoryRouter>
        <ReservationCard
          reservation={reservation({ depositStatus: null })}
          role="received"
          view="detail"
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Fianza:/)).toBeNull();
  });
});
