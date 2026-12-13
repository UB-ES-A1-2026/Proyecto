// Armario del punto de recogida en «Entrega de {objeto}» (US-05.03, #641; wireframe validado por Kai
// el 13/12 y contrato de #68). Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryTracking } from '../src/services/deliveryTrackingService';
import { renderRoute } from './renderRoute';
import {
  apiTracking,
  DEPOSITED_LOCKER,
  LOCKER,
  lockerTracking,
  sseResponse,
} from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const NO_LOCKERS = 'No quedan taquillas libres en Biblioteca Jaume Fuster. Inténtalo más tarde.';
const EXPIRED = 'Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra.';
const PHOTOS = 'Primero sube las fotos del estado del objeto.';
const OUTDATED = 'Este paso ya no está disponible: el estado ha cambiado. Te enseñamos el actual.';

type Reply = () => Response | Promise<Response>;
type Action = 'request' | 'deposit' | 'release' | 'collect';

function json(view: DeliveryTracking): Reply {
  return () => Response.json(apiTracking(view));
}

function error(status: number, message: string): Reply {
  return () => Response.json({ error: message }, { status });
}

// Simula la API: el seguimiento (que cambia tras cada acción que va bien), las cuatro acciones del
// armario, las fotos (ninguna), la campana y el canal de tiempo real.
function mockApi(initial: DeliveryTracking, actions: Partial<Record<Action, Reply>> = {}) {
  let current = initial;
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/eventos/stream')) return sseResponse().response;
    if (url.includes('/fotos')) {
      return Response.json({ delivery: { photos: [], confirmedAt: null, canEdit: false } });
    }
    if (url.includes('/notificaciones'))
      return Response.json({ unreadCount: 0, notifications: [] });
    let action: Action | null = null;
    if (method === 'POST' && url.endsWith('/taquilla')) action = 'request';
    if (method === 'POST' && url.endsWith('/taquilla/depositada')) action = 'deposit';
    if (method === 'DELETE' && url.endsWith('/taquilla')) action = 'release';
    if (method === 'POST' && url.endsWith('/taquilla/recogida')) action = 'collect';
    if (action) {
      const reply = actions[action];
      if (!reply) throw new Error(`acción sin respuesta: ${action}`);
      const response = await reply();
      if (response.ok) {
        const body = (await response.clone().json()) as Record<string, unknown>;
        if ('steps' in body) current = { ...current, ...fromApi(body) };
      }
      return response;
    }
    return Response.json(apiTracking(current));
  });
  return fetchMock;
}

// Lo que cambia en la vista tras una acción: la taquilla y el estado de la reserva.
function fromApi(body: Record<string, unknown>): Partial<DeliveryTracking> {
  return {
    locker: (body.locker ?? null) as DeliveryTracking['locker'],
    reservationStatus: body.reservationStatus as DeliveryTracking['reservationStatus'],
  };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, suffix: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).endsWith(suffix),
  );
}

function trackingGets(fetchMock: ReturnType<typeof mockApi>) {
  return calls(fetchMock, 'GET', '/entregas/r1');
}

async function lockerSection(name = 'Armario del punto de recogida') {
  return within(await screen.findByRole('region', { name }));
}

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Dejar el objeto en el armario (US-05.03, #641)', () => {
  it('el propietario pide una taquilla y ve cuál es, dónde y hasta qué hora se la guardamos', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking(), {
      request: json(lockerTracking({ locker: LOCKER })),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    expect(
      section.getByText(
        'Si no quieres quedar con bruno, deja el objeto en una taquilla del punto de recogida y lo recogerá cuando quiera.',
      ),
    ).toBeVisible();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(
      await section.findByText(
        'Deja Bicicleta de montaña talla M en la taquilla 3 de Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    expect(section.getByText('Plaça de Lesseps, 20-22')).toBeVisible();
    expect(
      section.getByText(/^Te la guardamos hasta las \d{2}:40\. Si no la usas, se libera sola\.$/),
    ).toBeVisible();
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();
    expect(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' })).toBeEnabled();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla')).toHaveLength(1);
    // Pedirla no cambia los pasos ni avisa de nada.
    expect(
      within(screen.getByRole('list'))
        .getAllByRole('listitem')
        .map((step) => step.textContent),
    ).toEqual(['●Pendiente de entrega (estado actual)', '○Entregada (pendiente)']);
    expect(screen.queryByText(/^Listo/)).not.toBeInTheDocument();
  });

  it('mientras busca la taquilla, el botón dice «Buscando taquilla…» y está desactivado', async () => {
    const user = userEvent.setup();
    let resolve: (response: Response) => void = () => {};
    mockApi(lockerTracking(), {
      request: () => new Promise<Response>((done) => (resolve = done)),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(section.getByRole('button', { name: 'Buscando taquilla…' })).toBeDisabled();
    resolve(Response.json(apiTracking(lockerTracking({ locker: LOCKER }))));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();
  });

  it('sin las fotos del estado confirmadas, el botón está desactivado y dice por qué', async () => {
    const fetchMock = mockApi(lockerTracking({ deliveryPhotosConfirmed: false }));

    renderRoute('/entregas/r1');
    const section = await lockerSection();

    const button = section.getByRole('button', { name: 'Dejar en el armario' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(PHOTOS);
    expect(section.getByText(PHOTOS)).toBeVisible();
    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(0);
  });

  it('«Ya lo he dejado» pide confirmación; al confirmar, avisa y sale «En el armario · taquilla 3»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      deposit: json(lockerTracking({ locker: DEPOSITED_LOCKER })),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));

    let dialog = within(screen.getByRole('dialog', { name: 'Ya lo he dejado' }));
    expect(
      dialog.getByText('¿Has dejado el objeto en la taquilla 3? No se puede deshacer'),
    ).toBeVisible();
    expect(
      dialog.getByText(
        'bruno recibirá un aviso para recoger «Bicicleta de montaña talla M» en Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    // «Cancelar» cierra sin llamar a la API.
    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/taquilla/depositada')).toHaveLength(0);

    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    dialog = within(screen.getByRole('dialog', { name: 'Ya lo he dejado' }));
    await user.click(dialog.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    expect(
      await screen.findByText('Listo. Hemos avisado a bruno para que lo recoja.'),
    ).toBeVisible();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla/depositada')).toHaveLength(1);
    const steps = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      '✔Pendiente de entrega (hecho)',
      expect.stringMatching(
        /^●En el armario · taquilla 3 \(estado actual\) · 14\/12\/2026, \d{2}:05$/,
      ),
      '○Entregada (pendiente)',
    ]);
    // Con el objeto dentro ya no hay bloque: lo dice la lista.
    expect(
      screen.queryByRole('region', { name: 'Armario del punto de recogida' }),
    ).not.toBeInTheDocument();
  });

  it('«Ya lo he dejado» también se cierra con «×» sin llamar a la API', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }));

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar ventana' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/taquilla/depositada')).toHaveLength(0);
  });

  it('«Ya no lo dejaré en el armario» suelta la taquilla y vuelve a «Dejar en el armario»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      release: json(lockerTracking()),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }));

    expect(await screen.findByText('Hemos liberado la taquilla 3.')).toBeVisible();
    expect(section.getByRole('button', { name: 'Dejar en el armario' })).toBeEnabled();
    expect(calls(fetchMock, 'DELETE', '/entregas/r1/taquilla')).toHaveLength(1);
  });

  it('sin taquillas libres sale el aviso de la historia y no cambia nada', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking(), { request: error(409, NO_LOCKERS) });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    const gets = trackingGets(fetchMock).length;
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(await section.findByRole('alert')).toHaveTextContent(NO_LOCKERS);
    const button = section.getByRole('button', { name: 'Dejar en el armario' });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription(NO_LOCKERS);
    expect(trackingGets(fetchMock)).toHaveLength(gets);
    expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument();
  });

  it('si han pasado las 2 horas, lo dice, recarga y deja pedir otra', async () => {
    const user = userEvent.setup();
    let expired = false;
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      deposit: async () => {
        expired = true;
        return error(409, EXPIRED)();
      },
    });
    // Tras el 409, la API ya no manda la taquilla.
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      if (expired && (init?.method ?? 'GET') === 'GET' && String(input).endsWith('/entregas/r1')) {
        return Response.json(apiTracking(lockerTracking()));
      }
      return original!(input, init);
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    expect(await section.findByRole('button', { name: 'Dejar en el armario' })).toBeEnabled();
    expect(section.getByRole('alert')).toHaveTextContent(EXPIRED);
    expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument();
  });

  it('si la API dice que faltan las fotos (pantalla desfasada), sale el texto una sola vez y recarga', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking(), { request: error(409, PHOTOS) });
    const original = fetchMock.getMockImplementation();
    let afterError = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/taquilla')) afterError = true;
      if (afterError && (init?.method ?? 'GET') === 'GET' && url.endsWith('/entregas/r1')) {
        return Response.json(apiTracking(lockerTracking({ deliveryPhotosConfirmed: false })));
      }
      return original!(input, init);
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    await waitFor(() =>
      expect(section.getByRole('button', { name: 'Dejar en el armario' })).toBeDisabled(),
    );
    expect(section.getAllByText(PHOTOS)).toHaveLength(1);
    expect(section.getByRole('alert')).toHaveTextContent(PHOTOS);
  });

  it('otro 409 (ya lo confirmó en otra pestaña) avisa como en el seguimiento y recarga', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      deposit: error(409, 'El objeto ya está en el armario.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    const gets = trackingGets(fetchMock).length;
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    expect(await screen.findByText(OUTDATED)).toBeVisible();
    await waitFor(() => expect(trackingGets(fetchMock).length).toBeGreaterThan(gets));
    expect(section.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un error del servidor se enseña en el bloque', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking(), { request: error(500, 'Error interno del servidor.') });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(await section.findByRole('alert')).toHaveTextContent('Error interno del servidor.');
  });

  it('una respuesta inesperada no rompe la pantalla', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking(), { request: () => Response.json({}) });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(await section.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
  });

  it('con la sesión caducada (401), la cierra', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking(), { request: error(401, 'Tu sesión ha caducado.') });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });

  it('quien alquila no ve el bloque; con el objeto dentro ve «En el armario · taquilla 3 de …»', async () => {
    mockApi(
      lockerTracking({
        role: 'renter',
        pickupAddress: 'Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22',
        locker: DEPOSITED_LOCKER,
        history: [{ status: 'in_locker', at: DEPOSITED_LOCKER.depositedAt as string }],
      }),
    );

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText('En el armario · taquilla 3 de Biblioteca Jaume Fuster'),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
    // Hasta #591, lo recoge con «Ya tengo el objeto».
    expect(screen.getByRole('button', { name: 'Ya tengo el objeto' })).toBeEnabled();
  });

  it('con rider o en casa del propietario no hay armario', async () => {
    mockApi(lockerTracking({ mode: 'home' }));

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Entrega de Bicicleta de montaña talla M',
    );
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
  });
});

describe('Reserva cancelada con el objeto en el armario (US-05.03, #641)', () => {
  it('el propietario lo recoge con «Ya lo he recogido» y confirmación; después la taquilla queda libre', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }),
      { collect: json(lockerTracking({ reservationStatus: 'cancelled', locker: null })) },
    );

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    expect(
      screen.getByText('Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.'),
    ).toBeVisible();
    expect(
      section.getByText(
        'Bicicleta de montaña talla M sigue en la taquilla 3 de Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    expect(section.getByText('Plaça de Lesseps, 20-22')).toBeVisible();

    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Ya lo he recogido' }));
    expect(
      dialog.getByText('¿Has recogido el objeto de la taquilla 3? No se puede deshacer'),
    ).toBeVisible();
    expect(dialog.getByText('La taquilla quedará libre para otra persona.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    expect(await screen.findByText('Listo. La taquilla 3 ya está libre.')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla/recogida')).toHaveLength(1);
  });

  it('las dos ventanas se cierran con «×» o «Cancelar» sin llamar a la API', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }),
    );

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar ventana' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/taquilla/recogida')).toHaveLength(0);
  });

  it('si ya lo había recogido en otra pestaña, avisa y recarga', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }), {
      collect: error(409, 'La entrega no puede pasar a ese estado: los estados van en orden.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    expect(await screen.findByText(OUTDATED)).toBeVisible();
  });

  it('sin nada en el armario, la cancelada no enseña el bloque', async () => {
    mockApi(lockerTracking({ reservationStatus: 'cancelled' }));

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(
        'Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
  });
});
