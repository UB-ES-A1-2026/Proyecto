import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const SESSION_KEY = 'rentit.session';
const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'user-bruno', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const ITEM = {
  id: 'taladro-1',
  title: 'Taladro percutor Bosch',
  description: 'Taladro con función percutora.',
  dailyPrice: '5.00',
  deposit: '20.00',
  neighborhood: 'Gràcia',
  status: 'published',
  category: { id: 'herramientas', name: 'Herramientas y bricolaje' },
  photos: [
    { id: 'foto-1', url: 'https://ejemplo.test/foto-1.jpg' },
    { id: 'foto-2', url: 'https://ejemplo.test/foto-2.jpg' },
  ],
  homeDelivery: true,
  riderDelivery: true,
  pickupPointDelivery: true,
  owner: { id: 'user-ana', username: 'ana', photo: null, email: 'ana@rentit.test' },
  createdAt: '2026-10-30T12:00:00.000Z',
};

const RESERVATION = {
  id: 'reserva-1',
  item: { id: ITEM.id, title: ITEM.title },
  startDate: '2026-11-10',
  endDate: '2026-11-12',
  totalPrice: '15.00',
  status: 'pending',
  renter: { id: 'user-bruno', username: 'bruno' },
  owner: { id: 'user-ana', username: 'ana' },
  createdAt: '2026-11-03T12:00:00.000Z',
};

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => handler(String(input), init));
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('pantalla de detalle del objeto (US-03.03, #58)', () => {
  it('muestra los campos públicos, formatea los importes y no muestra el correo del propietario', async () => {
    mockFetch(() => Response.json(ITEM));

    const { container } = renderRoute('/objetos/taladro-1');

    expect(await screen.findByRole('heading', { level: 1, name: ITEM.title })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Foto 1 de Taladro percutor Bosch' })).toHaveAttribute(
      'src',
      ITEM.photos[0].url,
    );
    expect(container.querySelector('.rental-panel-price')).toHaveTextContent(/5,00\s*€ \/ día/);
    expect(screen.getByText(/Fianza: 20,00\s*€/)).toBeInTheDocument();
    expect(screen.getByText('Disponible')).toBeInTheDocument();
    expect(screen.getByText(ITEM.description)).toBeInTheDocument();
    expect(screen.getByText('Herramientas y bricolaje')).toBeInTheDocument();
    expect(screen.getByText('Gràcia')).toBeInTheDocument();
    expect(screen.getByText('Recoger en casa del propietario')).toBeInTheDocument();
    expect(screen.getByText('Entrega por rider: de 09:00 a 21:00')).toBeInTheDocument();
    expect(screen.getByText('Punto de recogida')).toBeInTheDocument();
    // El nombre del propietario enlaza a su perfil público (US-01.4).
    expect(screen.getByRole('link', { name: 'ana' })).toHaveAttribute('href', '/usuarios/user-ana');
    expect(screen.getByRole('region', { name: 'Propietario' })).toHaveTextContent(
      /^APublicado por anaEnviar mensaje$/,
    );
    expect(screen.queryByText('ana@rentit.test')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('ana@rentit.test');
  });

  // Tarea #768: insignia «Verificado» (US-11.06). Va después del enlace, así el texto sigue
  // empezando por «Publicado por ana». Generado con asistencia de IA – revisado por Max, 14/12/2026
  it('«Publicado por» lleva «Verificado» después del nombre solo si el propietario lo está', async () => {
    mockFetch(() => Response.json({ ...ITEM, owner: { ...ITEM.owner, verified: true } }));
    const { unmount } = renderRoute('/objetos/taladro-1');
    const owner = await screen.findByRole('region', { name: 'Propietario' });
    expect(owner).toHaveTextContent(/^APublicado por ana · VerificadoEnviar mensaje$/);
    unmount();

    mockFetch(() => Response.json({ ...ITEM, owner: { ...ITEM.owner, verified: false } }));
    renderRoute('/objetos/taladro-1');
    expect(await screen.findByRole('region', { name: 'Propietario' })).not.toHaveTextContent(
      'Verificado',
    );
  });

  // La foto de perfil de quien publica, junto a su nombre (US-03.05, wireframe pantalla 2).
  // Generado con asistencia de IA (Claude), pendiente de revisión.
  it('enseña la foto de perfil de quien publica en lugar de su inicial', async () => {
    mockFetch(() =>
      Response.json({ ...ITEM, owner: { ...ITEM.owner, photo: 'https://ejemplo.test/ana.jpg' } }),
    );

    const { container } = renderRoute('/objetos/taladro-1');

    const owner = await screen.findByRole('region', { name: 'Propietario' });
    // Es decorativa: el nombre, que enlaza a su perfil, ya dice quién es.
    expect(container.querySelector('.item-owner .user-avatar img')).toHaveAttribute(
      'src',
      'https://ejemplo.test/ana.jpg',
    );
    expect(container.querySelector('.item-owner .user-avatar img')).toHaveAttribute('alt', '');
    expect(owner).toHaveTextContent(/^Publicado por anaEnviar mensaje$/);
    expect(within(owner).getByRole('link', { name: 'ana' })).toHaveAttribute(
      'href',
      '/usuarios/user-ana',
    );
  });

  // Criterio de US-03.05: si la foto no carga (por ejemplo, porque su URL ha caducado), sale la
  // inicial y nunca una imagen rota. Generado con asistencia de IA (Claude), pendiente de revisión.
  it('si la foto de quien publica no carga, enseña su inicial', async () => {
    mockFetch(() =>
      Response.json({
        ...ITEM,
        owner: { ...ITEM.owner, photo: 'https://ejemplo.test/caducada.jpg' },
      }),
    );

    const { container } = renderRoute('/objetos/taladro-1');

    const owner = await screen.findByRole('region', { name: 'Propietario' });
    const photo = container.querySelector('.item-owner .user-avatar img');
    expect(photo).toBeInTheDocument();
    fireEvent.error(photo as Element);

    expect(container.querySelector('.item-owner img')).not.toBeInTheDocument();
    expect(owner).toHaveTextContent(/^APublicado por anaEnviar mensaje$/);
  });

  it('sin foto de perfil, enseña la inicial de quien publica', async () => {
    mockFetch(() => Response.json(ITEM));

    const { container } = renderRoute('/objetos/taladro-1');

    const owner = await screen.findByRole('region', { name: 'Propietario' });
    expect(owner).toHaveTextContent(/^APublicado por anaEnviar mensaje$/);
    expect(container.querySelector('.item-owner img')).not.toBeInTheDocument();
  });

  it('las miniaturas cambian la foto principal', async () => {
    mockFetch(() => Response.json(ITEM));
    const user = userEvent.setup();

    renderRoute('/objetos/taladro-1');

    const secondThumb = await screen.findByRole('button', { name: 'Ver foto 2' });
    expect(secondThumb).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Ver foto 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(secondThumb);

    expect(secondThumb).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Foto 2 de Taladro percutor Bosch' })).toHaveAttribute(
      'src',
      ITEM.photos[1].url,
    );
    expect(
      screen.queryByRole('img', { name: 'Foto 1 de Taladro percutor Bosch' }),
    ).not.toBeInTheDocument();
  });

  it('con una sola foto no muestra miniaturas', async () => {
    mockFetch(() => Response.json({ ...ITEM, photos: [ITEM.photos[0]] }));

    renderRoute('/objetos/taladro-1');

    expect(
      await screen.findByRole('img', { name: 'Foto 1 de Taladro percutor Bosch' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver foto 1' })).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras espera la respuesta', async () => {
    let resolveResponse: (response: Response) => void = () => {};
    mockFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve;
        }),
    );

    const { container } = renderRoute('/objetos/taladro-1');

    expect(screen.getByRole('status')).toHaveTextContent('Cargando el objeto…');
    expect(container.querySelector('.skeleton')).toBeInTheDocument();
    await act(async () => resolveResponse(Response.json(ITEM)));
    expect(await screen.findByRole('heading', { name: ITEM.title })).toBeInTheDocument();
    expect(container.querySelector('.skeleton')).not.toBeInTheDocument();
  });

  it('muestra sin fianza, el mensaje de fotos vacías y entrega a convenir', async () => {
    mockFetch(() =>
      Response.json({
        ...ITEM,
        deposit: '0.00',
        photos: [],
        homeDelivery: false,
        riderDelivery: false,
        pickupPointDelivery: false,
      }),
    );

    renderRoute('/objetos/taladro-1');

    expect(await screen.findByText('Sin fianza')).toBeInTheDocument();
    expect(screen.getByText('Este objeto no tiene fotos.')).toBeInTheDocument();
    expect(screen.getByText('A convenir con el propietario')).toBeInTheDocument();
  });

  it('muestra la disponibilidad de anuncios pausados y retirados', async () => {
    mockFetch(() => Response.json({ ...ITEM, status: 'paused' }));
    const { unmount } = renderRoute('/objetos/taladro-1');

    expect(await screen.findByText('Pausado: no aparece en las búsquedas')).toBeInTheDocument();
    unmount();

    mockFetch(() => Response.json({ ...ITEM, status: 'withdrawn' }));
    renderRoute('/objetos/taladro-1');

    expect(await screen.findByText('Retirado')).toBeInTheDocument();
  });

  it('sin sesión lleva al login y después de iniciar sesión vuelve a la ficha con las fechas', async () => {
    const fetchMock = mockFetch((url) =>
      url.endsWith('/auth/login') ? Response.json(SESSION) : Response.json(ITEM),
    );
    const user = userEvent.setup();
    const { router } = renderRoute('/objetos/taladro-1');

    await user.click(await screen.findByRole('button', { name: 'Alquilar' }));
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/objetos/taladro-1' });

    await user.type(screen.getByLabelText('Correo electrónico'), 'bruno@rentit.test');
    await user.type(screen.getByLabelText('Contraseña'), 'Rentit2026');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/objetos/taladro-1'));
    expect(await screen.findByRole('heading', { name: ITEM.title })).toBeInTheDocument();
    expect(screen.getByLabelText('Fecha de inicio')).toBeInTheDocument();
    const detailRequests = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/objetos/taladro-1'),
    );
    const detailRequest = detailRequests[detailRequests.length - 1];
    expect(new Headers(detailRequest?.[1]?.headers).get('Authorization')).toBe(
      'Bearer token-de-prueba',
    );
  });

  it('sin sesión no enseña las fechas', async () => {
    mockFetch(() => Response.json(ITEM));

    renderRoute('/objetos/taladro-1');

    expect(await screen.findByRole('button', { name: 'Alquilar' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Fecha de inicio')).not.toBeInTheDocument();
  });

  it('con sesión de otro usuario muestra las fechas en el panel, sin cambiar de pantalla', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
    mockFetch(() => Response.json(ITEM));
    const { router } = renderRoute('/objetos/taladro-1');

    const panel = await screen.findByRole('complementary', { name: 'Alquiler de este objeto' });
    expect(within(panel).getByLabelText('Fecha de inicio')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Fecha de fin')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Solicitar alquiler' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Alquilar' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
  });

  it('si la sesión es del propietario, muestra el aviso y no se puede solicitar', async () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...SESSION,
        user: { ...SESSION.user, id: 'user-ana', username: 'ana' },
      }),
    );
    mockFetch(() => Response.json(ITEM));

    renderRoute('/objetos/taladro-1');

    expect(await screen.findByText('Este anuncio es tuyo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alquilar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Solicitar alquiler' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Fecha de inicio')).not.toBeInTheDocument();
  });

  it.each([
    ['sin sesión', false],
    ['con sesión', true],
  ])('un objeto que no está publicado no se puede solicitar %s', async (_name, withSession) => {
    if (withSession) localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
    mockFetch(() => Response.json({ ...ITEM, status: 'paused' }));

    renderRoute('/objetos/taladro-1');

    expect(await screen.findByText('Este objeto no se puede alquilar ahora.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alquilar' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Fecha de inicio')).not.toBeInTheDocument();
  });

  it('muestra la pantalla de objeto no encontrado para un 404', async () => {
    mockFetch(() => Response.json({ error: 'No hemos encontrado este objeto.' }, { status: 404 }));

    const { container } = renderRoute('/objetos/inexistente');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'No hemos encontrado este objeto',
      }),
    ).toBeInTheDocument();
    expect(container.querySelector('.empty-state')).toBeInTheDocument();
    expect(
      screen.getByText('Puede que se haya retirado o que el enlace no sea correcto.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });

  it('muestra el error de conexión y un mensaje genérico para otros errores', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const firstRender = renderRoute('/objetos/taladro-1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor. Inténtalo más tarde.',
    );
    firstRender.unmount();

    mockFetch(() => Response.json({ error: 'Error interno.' }, { status: 500 }));
    renderRoute('/objetos/taladro-1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar el objeto. Inténtalo de nuevo más tarde.',
    );
  });
});

describe('alquiler en el panel de la ficha (US-04.01, #121)', () => {
  beforeEach(() => {
    // Solo se finge la fecha: «hoy» es el 3 de noviembre de 2026.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 3, 12, 0));
    localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
  });

  afterEach(() => vi.useRealTimers());

  function mockApi(available = true) {
    return mockFetch((url) => {
      if (url.includes('/reservas/disponibilidad')) return Response.json({ available });
      if (url.endsWith('/reservas')) return Response.json(RESERVATION, { status: 201 });
      if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
      // Paso «Entrega» de US-05.01: el objeto solo ofrece recogerlo en casa del propietario.
      if (url.includes('/entrega?')) {
        return Response.json({
          modes: { home: true, rider: false, pickupPoint: false },
          pickupPoints: [],
          slots: [],
        });
      }
      return Response.json(ITEM);
    });
  }

  // Entre las fechas y el resumen está el paso «Entrega» (US-05.01, #282).
  async function chooseHomeDelivery(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('radio', { name: 'Recoger en casa del propietario' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
  }

  async function chooseDates(startDate: string, endDate: string) {
    fireEvent.change(await screen.findByLabelText('Fecha de inicio'), {
      target: { value: startDate },
    });
    fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: endDate } });
  }

  function requestButton() {
    return screen.getByRole('button', { name: 'Solicitar alquiler' });
  }

  it('calcula el precio del periodo y consulta la disponibilidad del objeto con el token', async () => {
    const fetchMock = mockApi();
    renderRoute('/objetos/taladro-1');

    await chooseDates('10/11/2026', '12/11/2026');

    expect(screen.getByText(/3 días × 5,00 € =/)).toHaveTextContent('15,00 €');
    await waitFor(() => expect(requestButton()).toBeEnabled());
    const check = fetchMock.mock.calls.find(([url]) => String(url).includes('/disponibilidad'));
    expect(String(check?.[0])).toMatch(/itemId=taladro-1&startDate=2026-11-10&endDate=2026-11-12$/);
    expect(check?.[1]?.headers).toMatchObject({ Authorization: 'Bearer token-de-prueba' });
  });

  it('con fechas ocupadas avisa y no deja seguir', async () => {
    mockApi(false);
    renderRoute('/objetos/taladro-1');

    await chooseDates('10/11/2026', '12/11/2026');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
    expect(requestButton()).toBeDisabled();
  });

  it('«Solicitar alquiler» abre «Confirmar y pagar» y «Atrás» vuelve a la ficha con las fechas', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router, container } = renderRoute('/objetos/taladro-1');

    await chooseDates('10/11/2026', '12/11/2026');
    await waitFor(() => expect(requestButton()).toBeEnabled());
    await user.click(requestButton());
    await chooseHomeDelivery(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confirmar y pagar' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/objetos/taladro-1/solicitar');
    expect(router.state.location.search).toBe('?inicio=2026-11-10&fin=2026-11-12');
    const summary = within(screen.getByRole('region', { name: 'Tu solicitud' }));
    expect(summary.getByText(ITEM.title)).toBeInTheDocument();
    expect(summary.getByText('martes, 10 de noviembre de 2026')).toBeInTheDocument();
    expect(summary.getByText(/jueves, 12 de noviembre de 2026/)).toBeInTheDocument();
    expect(summary.getByText('Importe del alquiler (3 días)').nextElementSibling).toHaveTextContent(
      '15,00 €',
    );
    // Pago al solicitar (US-07.01, #286): lo destacado es el total sin fianza; la fianza va aparte.
    expect(container.querySelector('.rental-total')).toHaveTextContent('15,00 €');
    expect(container.querySelector('.checkout-deposit')).toHaveTextContent(
      /Total con fianza\s*35,00\s€/,
    );
    expect(summary.getByText('Recoger en casa del propietario')).toBeInTheDocument();
    // La foto es decorativa (alt=""), así que no tiene rol «img»: se busca por su clase.
    expect(container.querySelector('.rental-item-photo')).toHaveAttribute(
      'src',
      ITEM.photos[0].url,
    );
    expect(screen.getByRole('link', { name: `Volver a ${ITEM.title}` })).toHaveAttribute(
      'href',
      '/objetos/taladro-1?inicio=2026-11-10&fin=2026-11-12',
    );
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    await act(() => router.navigate(-1));

    expect(await screen.findByLabelText('Fecha de inicio')).toHaveValue('10/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('12/11/2026');
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
    await waitFor(() => expect(requestButton()).toBeEnabled());
  });

  it('al enviar crea la solicitud con la tarjeta y lleva a «Mis solicitudes»', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/objetos/taladro-1');

    await chooseDates('10/11/2026', '12/11/2026');
    await waitFor(() => expect(requestButton()).toBeEnabled());
    await user.click(requestButton());
    await chooseHomeDelivery(user);
    // Pago al solicitar (US-07.01, #286): «Confirmar y pagar» pide la tarjeta.
    await user.type(await screen.findByLabelText('Número de tarjeta'), '4242424242424242');
    await user.type(screen.getByLabelText('Caducidad'), '1230');
    await user.type(screen.getByLabelText('CVC'), '123');
    await user.click(await screen.findByRole('button', { name: 'Confirmar y enviar solicitud' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/mis-solicitudes'));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      itemId: ITEM.id,
      startDate: '2026-11-10',
      endDate: '2026-11-12',
      confirmationTokenId: 'ctoken_simulado',
      deliveryMode: 'home',
    });
  });

  it('con la sesión caducada lleva al login y después vuelve a la ficha', async () => {
    mockFetch((url) =>
      url.includes('/reservas/disponibilidad')
        ? Response.json({ error: 'Sesión no válida' }, { status: 401 })
        : Response.json(ITEM),
    );
    const { router } = renderRoute('/objetos/taladro-1');

    await chooseDates('10/11/2026', '12/11/2026');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/objetos/taladro-1' });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('página «Confirmar y pagar» (/objetos/:id/solicitar, US-07.01)', () => {
  beforeEach(() => {
    // Solo se finge la fecha: «hoy» es el 3 de noviembre de 2026.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 3, 12, 0));
  });

  afterEach(() => vi.useRealTimers());

  const PAGE = '/objetos/taladro-1/solicitar?inicio=2026-11-10&fin=2026-11-12';

  it('sin sesión pide el login y después vuelve a la página con las fechas', async () => {
    mockFetch(() => Response.json(ITEM));

    const { router } = renderRoute(PAGE);

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: PAGE });
  });

  it('sin fechas en la dirección vuelve a la ficha para elegirlas', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
    mockFetch(() => Response.json(ITEM));

    const { router } = renderRoute('/objetos/taladro-1/solicitar');

    expect(await screen.findByLabelText('Fecha de inicio')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
  });

  it('con fechas que ya han pasado vuelve a la ficha', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
    mockFetch(() => Response.json(ITEM));

    const { router } = renderRoute('/objetos/taladro-1/solicitar?inicio=2026-11-01&fin=2026-11-02');

    expect(await screen.findByLabelText('Fecha de inicio')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
  });

  it('con un objeto propio vuelve a la ficha, que explica que es tuyo', async () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, id: 'user-ana', username: 'ana' } }),
    );
    mockFetch(() => Response.json(ITEM));

    const { router } = renderRoute(PAGE);

    expect(await screen.findByText('Este anuncio es tuyo.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
  });
});

describe('franjas de «Entrega por rider» en la ficha (US-02.05, #613)', () => {
  it('muestra las franjas que acepta el propietario, juntando las seguidas', async () => {
    mockFetch(() =>
      Response.json({ ...ITEM, riderSlots: ['09:00-11:00', '17:00-19:00', '19:00-21:00'] }),
    );

    renderRoute('/objetos/taladro-1');

    expect(
      await screen.findByText('Entrega por rider: de 09:00 a 11:00 y de 17:00 a 21:00'),
    ).toBeInTheDocument();
  });
});

// US-05.06 (#587): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
// Wireframe: docs/wireframes/US-05.06-franjas-arrendatario (pantallas 5 a 7).
describe('hora de entrega rechazada al confirmar (US-05.06, #587)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 3, 12, 0));
    localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION));
  });

  afterEach(() => vi.useRealTimers());

  const SLOT_UNAVAILABLE = 'Esa hora de entrega no está disponible.';

  // La primera vez el propietario acepta 17:00-19:00; al volver, ya la ha quitado.
  function mockRiderApi() {
    let slots = ['17:00-19:00', '19:00-21:00'];
    let rejectPost = true;
    const fetchMock = mockFetch((url, init) => {
      if (url.includes('/reservas/disponibilidad')) return Response.json({ available: true });
      if (url.includes('/entrega/tarifa')) return Response.json({ distanceKm: 3.2, fee: '5.00' });
      if (url.includes('/entrega?')) {
        return Response.json({
          modes: { home: true, rider: true, pickupPoint: false },
          pickupPoints: [],
          slots,
          asap: false,
        });
      }
      if (url.endsWith('/barrios')) return Response.json(['Gràcia', 'Sants']);
      if (url.endsWith('/reservas') && init?.method === 'POST') {
        if (rejectPost) {
          rejectPost = false;
          slots = ['19:00-21:00'];
          return Response.json({ error: SLOT_UNAVAILABLE, field: 'slot' }, { status: 400 });
        }
        return Response.json(RESERVATION, { status: 201 });
      }
      if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
      return Response.json(ITEM);
    });
    return fetchMock;
  }

  async function payAndSend(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('Número de tarjeta'), '4242424242424242');
    await user.type(screen.getByLabelText('Caducidad'), '1230');
    await user.type(screen.getByLabelText('CVC'), '123');
    await user.click(screen.getByRole('button', { name: 'Confirmar y enviar solicitud' }));
  }

  it('«Cambiar la entrega» abre el paso «Entrega» con el error en la hora y deja elegir otra', async () => {
    const fetchMock = mockRiderApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/objetos/taladro-1');

    fireEvent.change(await screen.findByLabelText('Fecha de inicio'), {
      target: { value: '10/11/2026' },
    });
    fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: '12/11/2026' } });
    const request = screen.getByRole('button', { name: 'Solicitar alquiler' });
    await waitFor(() => expect(request).toBeEnabled());
    await user.click(request);
    await user.click(await screen.findByRole('radio', { name: 'Entrega por rider' }));
    await user.selectOptions(
      screen.getByLabelText('Hora de entrega (10/11/2026)'),
      '17:00 – 19:00',
    );
    await user.type(screen.getByLabelText('Dirección de entrega'), 'Carrer de Sants, 140');
    await waitFor(() => expect(screen.getByLabelText('Barrio de entrega')).toBeEnabled());
    await user.selectOptions(screen.getByLabelText('Barrio de entrega'), 'Sants');
    await screen.findByText('Entrega por rider: 5,00 €');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await payAndSend(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(SLOT_UNAVAILABLE);
    await user.click(within(alert).getByRole('link', { name: 'Cambiar la entrega' }));

    // Vuelve a la ficha, directamente en el paso «Entrega», con lo que había elegido.
    expect(router.state.location.pathname).toBe('/objetos/taladro-1');
    expect(router.state.location.search).toBe('?inicio=2026-11-10&fin=2026-11-12');
    const slot = await screen.findByLabelText('Hora de entrega (10/11/2026)');
    expect(slot).toHaveValue('');
    expect(slot).toHaveAccessibleDescription(SLOT_UNAVAILABLE);
    // Bug #786: DeliveryStep pone el foco desde un useEffect, que React puede ejecutar en una tarea posterior
    // a la que pinta el campo (más a menudo con el CI cargado): se espera en vez de comprobarlo al instante.
    // Generado con asistencia de IA – revisado por Max, 14/12/2026
    await waitFor(() => expect(slot).toHaveFocus());
    expect(
      within(slot)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Elige una hora', '19:00 – 21:00']);
    expect(screen.getByRole('radio', { name: 'Entrega por rider' })).toBeChecked();
    expect(screen.getByLabelText('Dirección de entrega')).toHaveValue('Carrer de Sants, 140');
    await waitFor(() => expect(screen.getByLabelText('Barrio de entrega')).toHaveValue('Sants'));

    // Al elegir otra hora el error desaparece y se vuelve a «Confirmar y pagar».
    await user.selectOptions(slot, '19:00 – 21:00');
    expect(slot).not.toHaveAccessibleDescription();
    await screen.findByText('Entrega por rider: 5,00 €');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));

    const summary = within(await screen.findByRole('region', { name: 'Tu solicitud' }));
    expect(summary.getByText('Entrega por rider · 19:00 – 21:00')).toBeInTheDocument();
    await payAndSend(user);

    await waitFor(() => expect(router.state.location.pathname).toBe('/mis-solicitudes'));
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(posts.at(-1)?.[1]?.body))).toMatchObject({
      deliveryMode: 'rider',
      slot: '19:00-21:00',
      deliveryAddress: 'Carrer de Sants, 140',
      deliveryNeighborhood: 'Sants',
    });
  });

  it('el error solo sale la primera vez: tras «Volver» a las fechas ya no está', async () => {
    mockRiderApi();
    const user = userEvent.setup();
    renderRoute({
      pathname: '/objetos/taladro-1',
      search: '?inicio=2026-11-10&fin=2026-11-12',
      state: {
        deliveryDraft: {
          mode: 'rider',
          slot: '',
          address: 'Carrer de Sants, 140',
          neighborhood: 'Sants',
          pickupPointId: '',
        },
        deliveryErrors: { slot: SLOT_UNAVAILABLE },
      },
    });

    const slot = await screen.findByLabelText('Hora de entrega (10/11/2026)');
    expect(slot).toHaveAccessibleDescription(SLOT_UNAVAILABLE);

    await user.click(screen.getByRole('button', { name: 'Volver' }));
    const request = await screen.findByRole('button', { name: 'Solicitar alquiler' });
    await waitFor(() => expect(request).toBeEnabled());
    await user.click(request);

    expect(
      await screen.findByLabelText('Hora de entrega (10/11/2026)'),
    ).not.toHaveAccessibleDescription();
  });

  it('con fechas que ya han pasado no abre el paso «Entrega»', async () => {
    mockRiderApi();
    renderRoute({
      pathname: '/objetos/taladro-1',
      search: '?inicio=2026-11-01&fin=2026-11-02',
      state: { deliveryErrors: { slot: SLOT_UNAVAILABLE } },
    });

    expect(await screen.findByRole('heading', { name: 'Elige las fechas' })).toBeInTheDocument();
    expect(screen.queryByText(SLOT_UNAVAILABLE)).not.toBeInTheDocument();
  });
});
