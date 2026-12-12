// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const ITEM = {
  id: 'i1',
  title: 'Taladro percutor Bosch',
  description: 'Taladro con función percutora.',
  dailyPrice: '5.00',
  deposit: '20.00',
  neighborhood: 'Gràcia',
  status: 'published',
  category: { id: 'herramientas', name: 'Herramientas y bricolaje' },
  photos: [],
  homeDelivery: true,
  riderDelivery: false,
  pickupPointDelivery: false,
  owner: { id: 'u1', username: 'ana', photo: null },
  createdAt: '2026-10-30T12:00:00.000Z',
};

const RESERVATION = {
  id: 'r1',
  item: { id: 'i1', title: 'Taladro percutor Bosch' },
  startDate: '2026-12-08',
  endDate: '2026-12-10',
  totalPrice: '18.00',
  status: 'accepted',
  renter: { id: 'u2', username: 'bruno' },
  owner: { id: 'u1', username: 'ana' },
  createdAt: '2026-12-01T10:00:00.000Z',
  myRating: null,
  receivedRating: null,
};

function mockApi({
  item = ITEM,
  open = () => Response.json({ id: 'c1' }),
}: {
  item?: typeof ITEM;
  open?: () => Response | Promise<Response>;
} = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === 'POST' && url.endsWith('/conversaciones')) return open();
    if (url.endsWith('/usuarios/me/reservas')) {
      return Response.json({ sent: [RESERVATION], received: [] });
    }
    if (url.includes('/objetos/')) return Response.json(item);
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
}

function openCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => init?.method === 'POST' && String(url).endsWith('/conversaciones'),
  );
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('«Enviar mensaje» en la ficha del objeto (US-06.01, #525)', () => {
  it('abre la conversación con el objeto y va a ella', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi();
    const { router } = renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/mensajes/c1'));
    expect(JSON.parse(String(openCalls(fetchMock)[0][1]?.body))).toEqual({ itemId: 'i1' });
    expect(openCalls(fetchMock)[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer token-de-prueba',
    });
  });

  it('mientras se abre, el botón dice «Abriendo…» y no se puede pulsar dos veces', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let finish: (response: Response) => void = () => undefined;
    const fetchMock = mockApi({
      open: () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    const button = screen.getByRole('button', { name: 'Enviar mensaje a ana' });
    expect(button).toHaveTextContent('Abriendo…');
    expect(button).toBeDisabled();
    expect(openCalls(fetchMock)).toHaveLength(1);
    finish(Response.json({ id: 'c1' }));
  });

  it('sin sesión lleva al login y vuelve a la ficha', async () => {
    const fetchMock = mockApi();
    const { router } = renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/objetos/i1' });
    expect(openCalls(fetchMock)).toHaveLength(0);
  });

  it('el propietario no lo ve en su propio objeto', async () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, id: 'u1', username: 'ana' } }),
    );
    mockApi();
    renderRoute('/objetos/i1');

    await screen.findByRole('region', { name: 'Propietario' });

    expect(screen.queryByRole('button', { name: /Enviar mensaje/ })).not.toBeInTheDocument();
  });

  it('una cuenta de rider no lo ve', async () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({
        ...SESSION,
        user: { ...SESSION.user, isRider: true, riderStatus: 'approved' },
      }),
    );
    mockApi();
    const { router } = renderRoute('/objetos/i1');

    // Un rider ni siquiera llega a la ficha (US-10.03): lo devuelven al inicio.
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/objetos/i1'));
    expect(screen.queryByRole('button', { name: /Enviar mensaje/ })).not.toBeInTheDocument();
  });

  it('no sale si el objeto ya no está publicado', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi({ item: { ...ITEM, status: 'paused' } });
    renderRoute('/objetos/i1');

    await screen.findByRole('region', { name: 'Propietario' });

    expect(screen.queryByRole('button', { name: /Enviar mensaje/ })).not.toBeInTheDocument();
  });

  it('si la API lo rechaza, enseña su texto y se puede volver a intentar', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi({
      open: () =>
        Response.json({ error: 'No puedes enviarte mensajes a ti mismo.' }, { status: 403 }),
    });
    renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No puedes enviarte mensajes a ti mismo.',
    );
    expect(screen.getByRole('button', { name: 'Enviar mensaje a ana' })).toBeEnabled();
  });

  it('un fallo inesperado dice que no se ha podido abrir', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi({ open: () => Response.json({ error: 'Error.' }, { status: 500 }) });
    renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido abrir la conversación. Inténtalo de nuevo.',
    );
  });

  it('un 401 cierra la sesión', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi({ open: () => Response.json({ error: 'Sesión no válida.' }, { status: 401 }) });
    renderRoute('/objetos/i1');

    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    // La ficha es pública: sigue ahí, pero ya sin sesión.
    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});

describe('«Enviar mensaje» en Mis solicitudes (US-06.01, #525)', () => {
  it('abre la conversación con la otra persona de la reserva y va a ella', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi();
    const { router } = renderRoute('/mis-solicitudes');

    // En la tarjeta desplegable de la lista estrecha el detalle está oculto hasta abrirla.
    await userEvent.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar mensaje a ana' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/mensajes/c1'));
    expect(JSON.parse(String(openCalls(fetchMock)[0][1]?.body))).toEqual({ reservationId: 'r1' });
  });

  it('el propietario también puede, y escribe al interesado', async () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, id: 'u1', username: 'ana' } }),
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/usuarios/me/reservas')) {
        return Response.json({ sent: [], received: [RESERVATION] });
      }
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });
    renderRoute('/mis-solicitudes');

    await userEvent.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(
      await screen.findByRole('button', { name: 'Enviar mensaje a bruno' }),
    ).toBeInTheDocument();
  });
});

describe('«Ver solicitud» desde la conversación (US-06.01, #525)', () => {
  it('«Mis solicitudes» enseña la reserva que lleva el enlace', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const other = {
      ...RESERVATION,
      id: 'r0',
      item: { id: 'i9', title: 'Bicicleta de paseo' },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/usuarios/me/reservas')) {
        return Response.json({ sent: [other, RESERVATION], received: [] });
      }
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });

    renderRoute({ pathname: '/mis-solicitudes', state: { reservationId: 'r1' } });

    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    expect(within(detail).getAllByText(/Taladro percutor Bosch/).length).toBeGreaterThan(0);
    expect(within(detail).queryByText(/Bicicleta de paseo/)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('en la lista estrecha, «Mis solicitudes» despliega la reserva del enlace', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const other = { ...RESERVATION, id: 'r0', item: { id: 'i9', title: 'Bicicleta de paseo' } };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/usuarios/me/reservas')) {
        return Response.json({ sent: [other, RESERVATION], received: [] });
      }
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });

    renderRoute({ pathname: '/mis-solicitudes', state: { reservationId: 'r1' } });

    const linked = await screen.findByRole('button', { name: /Taladro percutor Bosch/ });
    expect(linked).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
