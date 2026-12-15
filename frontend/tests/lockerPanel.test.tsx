// Armario del punto de recogida en «Entrega de {objeto}» (US-05.03, #641; wireframe validado por Kai
// el 13/12 y contrato de #68). Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryTracking } from '../src/services/deliveryTrackingService';
import { renderRoute } from './renderRoute';
import {
  apiTracking,
  DEPOSITED_LOCKER,
  LOCKER,
  lockerTracking,
  RETURN_LOCKER,
  RETURNED_LOCKER,
  returnTracking,
  returnedTracking,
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
// `stream`: el canal de tiempo real, para mandar eventos. `get`: si devuelve algo, es la respuesta
// de ese GET del seguimiento (para retrasarla o cambiarla).
type Extra = {
  stream?: ReturnType<typeof sseResponse>;
  get?: () => Promise<Response> | Response | undefined;
};

function mockApi(
  initial: DeliveryTracking,
  actions: Partial<Record<Action, Reply>> = {},
  extra: Extra = {},
) {
  let current = initial;
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/eventos/stream')) return (extra.stream ?? sseResponse()).response;
    if (url.includes('/fotos')) {
      return Response.json({
        delivery: { photos: [], confirmedAt: null, canEdit: false },
        return: { photos: [], confirmedAt: null, canEdit: false, editableUntil: null },
      });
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
    const custom = extra.get?.();
    if (custom) return custom;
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

// La hora de la prueba: la taquilla de los datos (de 10:40 a 12:40 en Barcelona) sigue guardada.
const NOW = new Date('2026-12-14T10:00:00.000Z');

beforeEach(() => {
  localStorage.setItem('rentit.session', JSON.stringify(SESSION));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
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
        'Si no quieres quedar con bruno, deja el objeto en una taquilla del punto de recogida para que lo recoja cuando quiera.',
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
      section.getByText('Te la guardamos hasta las 12:40. Si no la usas, se libera sola.'),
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

  it('quien alquila no ve el bloque del propietario; con el objeto dentro ve el mismo paso «En el armario · taquilla 3»', async () => {
    mockApi(
      lockerTracking({
        role: 'renter',
        pickupAddress: 'Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22',
        locker: DEPOSITED_LOCKER,
        history: [{ status: 'in_locker', at: DEPOSITED_LOCKER.depositedAt as string }],
      }),
    );

    renderRoute('/entregas/r1');

    expect(await screen.findByText('En el armario · taquilla 3')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Armario del punto de recogida' }),
    ).not.toBeInTheDocument();
    // Desde US-05.07 (#591, tarea #660), lo saca con el código: «Recoger del armario» sustituye a «Ya
    // tengo el objeto». Generado con asistencia de IA – revisado por Max, 14/12/2026
    expect(screen.getByRole('region', { name: 'Recoger del armario' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ya tengo el objeto' })).not.toBeInTheDocument();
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

// Lo que encontró la revisión independiente del 13/12: foco, doble clic, token, respuestas que llegan
// tarde, tiempo real y la taquilla que caduca con la pantalla abierta.
describe('Armario: foco, doble clic, token y tiempo real (US-05.03, #641)', () => {
  function deferred() {
    let resolve: (response: Response) => void = () => {};
    const promise = new Promise<Response>((done) => (resolve = done));
    return { promise, resolve };
  }

  it('al pedir la taquilla, el foco va al título del bloque y la taquilla se anuncia', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking(), { request: json(lockerTracking({ locker: LOCKER })) });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));

    expect(await section.findByRole('status')).toHaveTextContent(
      'Deja Bicicleta de montaña talla M en la taquilla 3 de Biblioteca Jaume Fuster.',
    );
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement).toBe(
      section.getByRole('heading', { name: 'Armario del punto de recogida' }),
    );
  });

  it.each([
    {
      name: '«Ya lo he dejado»',
      initial: lockerTracking({ locker: LOCKER }),
      clicks: ['Ya lo he dejado', 'Sí, ya lo he dejado'],
      action: 'deposit' as const,
      after: lockerTracking({ locker: DEPOSITED_LOCKER }),
      message: 'Listo. Hemos avisado a bruno para que lo recoja.',
    },
    {
      name: '«Ya no lo dejaré en el armario»',
      initial: lockerTracking({ locker: LOCKER }),
      clicks: ['Ya no lo dejaré en el armario'],
      action: 'release' as const,
      after: lockerTracking(),
      message: 'Hemos liberado la taquilla 3.',
    },
    {
      name: '«Ya lo he recogido»',
      initial: lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }),
      clicks: ['Ya lo he recogido', 'Sí, ya lo he recogido'],
      action: 'collect' as const,
      after: lockerTracking({ reservationStatus: 'cancelled' }),
      message: 'Listo. La taquilla 3 ya está libre.',
    },
  ])(
    'tras $name, el foco va al aviso de éxito',
    async ({ initial, clicks, action, after, message }) => {
      const user = userEvent.setup();
      mockApi(initial, { [action]: json(after) });

      renderRoute('/entregas/r1');
      await screen.findByRole('region', { name: /armario/i });
      for (const name of clicks) await user.click(screen.getByRole('button', { name }));

      const notice = await screen.findByText(message);
      await waitFor(() => expect(document.activeElement).toBe(notice));
    },
  );

  it.each([
    {
      action: 'request',
      initial: lockerTracking(),
      clicks: ['Dejar en el armario'],
      method: 'POST',
      path: '/entregas/r1/taquilla',
    },
    {
      action: 'deposit',
      initial: lockerTracking({ locker: LOCKER }),
      clicks: ['Ya lo he dejado', 'Sí, ya lo he dejado'],
      method: 'POST',
      path: '/entregas/r1/taquilla/depositada',
    },
    {
      action: 'release',
      initial: lockerTracking({ locker: LOCKER }),
      clicks: ['Ya no lo dejaré en el armario'],
      method: 'DELETE',
      path: '/entregas/r1/taquilla',
    },
    {
      action: 'collect',
      initial: lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }),
      clicks: ['Ya lo he recogido', 'Sí, ya lo he recogido'],
      method: 'POST',
      path: '/entregas/r1/taquilla/recogida',
    },
  ] as const)(
    '$action manda el token de la sesión ($method $path)',
    async ({ action, initial, clicks, method, path }) => {
      const user = userEvent.setup();
      const fetchMock = mockApi(initial, { [action]: json(initial) });

      renderRoute('/entregas/r1');
      await screen.findByRole('region', { name: /armario/i });
      for (const name of clicks) await user.click(screen.getByRole('button', { name }));

      await waitFor(() => expect(calls(fetchMock, method, path)).toHaveLength(1));
      const [, init] = calls(fetchMock, method, path)[0];
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    },
  );

  // Dos clics en el mismo instante, antes de que React desactive el botón: solo frena el `useRef`.
  it('dos clics en el mismo instante en «Dejar en el armario»: un solo POST', async () => {
    const pending = deferred();
    const fetchMock = mockApi(lockerTracking(), { request: () => pending.promise });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    const button = section.getByRole('button', { name: 'Dejar en el armario' });
    act(() => {
      button.click();
      button.click();
    });

    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);
    pending.resolve(Response.json(apiTracking(lockerTracking({ locker: LOCKER }))));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();
    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);
  });

  it('doble clic en «Sí, ya lo he dejado»: «Guardando…», sin poder cerrar y un solo POST', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      deposit: () => pending.promise,
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    await user.dblClick(screen.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Ya lo he dejado' }));
    expect(dialog.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Cerrar ventana' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(calls(fetchMock, 'POST', '/taquilla/depositada')).toHaveLength(1);

    pending.resolve(Response.json(apiTracking(lockerTracking({ locker: DEPOSITED_LOCKER }))));
    expect(
      await screen.findByText('Listo. Hemos avisado a bruno para que lo recoja.'),
    ).toBeVisible();
    expect(calls(fetchMock, 'POST', '/taquilla/depositada')).toHaveLength(1);
  });

  it('doble clic en «Ya no lo dejaré en el armario»: «Liberando…» y un solo DELETE', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const fetchMock = mockApi(lockerTracking({ locker: LOCKER }), {
      release: () => pending.promise,
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.dblClick(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }));

    expect(section.getByRole('button', { name: 'Liberando…' })).toBeDisabled();
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toBeDisabled();
    expect(calls(fetchMock, 'DELETE', '/taquilla')).toHaveLength(1);

    pending.resolve(Response.json(apiTracking(lockerTracking())));
    expect(await screen.findByText('Hemos liberado la taquilla 3.')).toBeVisible();
    expect(calls(fetchMock, 'DELETE', '/taquilla')).toHaveLength(1);
  });

  it('una recarga que llega tarde no pisa la taquilla que acaba de devolver la acción', async () => {
    const user = userEvent.setup();
    const stream = sseResponse();
    const late = deferred();
    let holdNextGet = false;
    let heldGet = false;
    mockApi(
      lockerTracking(),
      { request: json(lockerTracking({ locker: LOCKER })) },
      {
        stream,
        get: () => {
          if (!holdNextGet) return undefined;
          holdNextGet = false;
          heldGet = true;
          return late.promise;
        },
      },
    );

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    holdNextGet = true;
    stream.send('id: e-1\nevent: entrega.estado\ndata: {"reservationId":"r1"}\n\n');
    await waitFor(() => expect(heldGet).toBe(true));

    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();

    // La recarga de antes de pedirla llega ahora, todavía sin taquilla: se ignora.
    // Tarea #759: se espera a que el panel lea la recarga tardía, no un tiempo fijo.
    // Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
    const lateResponse = Response.json(apiTracking(lockerTracking()));
    const lateRead = new Promise<void>((done) => {
      const read = lateResponse.json.bind(lateResponse);
      lateResponse.json = () => read().finally(done);
    });
    await act(async () => {
      late.resolve(lateResponse);
      await lateRead;
    });
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();
    expect(section.queryByRole('button', { name: 'Dejar en el armario' })).not.toBeInTheDocument();
  });

  it('al empezar otra acción se quita el aviso de la anterior', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    mockApi(lockerTracking({ locker: LOCKER }), {
      release: json(lockerTracking()),
      request: () => pending.promise,
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }));
    expect(await screen.findByText('Hemos liberado la taquilla 3.')).toBeVisible();

    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));
    expect(section.getByRole('button', { name: 'Buscando taquilla…' })).toBeDisabled();
    expect(screen.queryByText('Hemos liberado la taquilla 3.')).not.toBeInTheDocument();

    pending.resolve(Response.json(apiTracking(lockerTracking({ locker: LOCKER }))));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();
  });

  it('si el estado cambia por tiempo real, el error de antes desaparece', async () => {
    const user = userEvent.setup();
    const stream = sseResponse();
    let fromOtherTab = false;
    mockApi(
      lockerTracking(),
      { request: error(409, NO_LOCKERS) },
      {
        stream,
        get: () =>
          fromOtherTab ? Response.json(apiTracking(lockerTracking({ locker: LOCKER }))) : undefined,
      },
    );

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Dejar en el armario' }));
    expect(await section.findByRole('alert')).toHaveTextContent(NO_LOCKERS);

    // La ha pedido desde otra pestaña cuando ha quedado una libre.
    fromOtherTab = true;
    stream.send('id: e-1\nevent: entrega.estado\ndata: {"reservationId":"r1"}\n\n');

    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();
    expect(section.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      section.getByRole('button', { name: 'Ya lo he dejado' }),
    ).not.toHaveAccessibleDescription();
  });

  it('un error queda enlazado a los botones del bloque, también a los que abren las ventanas', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking({ locker: LOCKER }), {
      deposit: error(500, 'Error interno del servidor.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    expect(await section.findByRole('alert')).toHaveTextContent('Error interno del servidor.');
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toHaveAccessibleDescription(
      'Error interno del servidor.',
    );
    expect(
      section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }),
    ).toHaveAccessibleDescription('Error interno del servidor.');
  });

  it('«Ya lo he recogido» también enlaza su error', async () => {
    const user = userEvent.setup();
    mockApi(lockerTracking({ reservationStatus: 'cancelled', locker: DEPOSITED_LOCKER }), {
      collect: error(500, 'Error interno del servidor.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    expect(await section.findByRole('alert')).toHaveTextContent('Error interno del servidor.');
    expect(section.getByRole('button', { name: 'Ya lo he recogido' })).toHaveAccessibleDescription(
      'Error interno del servidor.',
    );
  });

  it('si al abrir ya ha pasado su hora, la taquilla sale caducada y se puede pedir otra', async () => {
    vi.setSystemTime(Date.parse(LOCKER.expiresAt) + 60_000);
    mockApi(lockerTracking({ locker: LOCKER }), {
      request: json(lockerTracking({ locker: LOCKER })),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();

    const button = section.getByRole('button', { name: 'Dejar en el armario' });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription(EXPIRED);
    expect(section.queryByRole('button', { name: 'Ya lo he dejado' })).not.toBeInTheDocument();
  });

  it('con la pantalla abierta, a su hora la taquilla pasa a caducada sin pulsar nada', async () => {
    const expiresAt = Date.parse(LOCKER.expiresAt);
    vi.setSystemTime(expiresAt - 100);
    mockApi(lockerTracking({ locker: LOCKER }));

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();

    vi.setSystemTime(expiresAt + 1000);
    expect(await section.findByText(EXPIRED)).toBeVisible();
    expect(section.getByRole('button', { name: 'Dejar en el armario' })).toBeEnabled();
  });
});

// La vuelta (US-05.08, #647; wireframe validado por Kai el 13/12 y contrato en #592). Generado con
// asistencia de IA (Claude) – pendiente de revisar por Kai.
const RETURN_IN_LOCKER = 'En un punto de recogida, el objeto se devuelve en el armario.';

function stepTexts() {
  return within(screen.getByRole('list'))
    .getAllByRole('listitem')
    .map((step) => step.textContent);
}

describe('Devolver el objeto en el armario (US-05.08, #647)', () => {
  it('quien alquila ve «Devolver en el armario» en lugar de «He devuelto el objeto» y pide una taquilla', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(returnTracking(), {
      request: json(returnTracking({ locker: RETURN_LOCKER })),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    expect(
      section.getByText(
        'Devuelve el objeto en una taquilla del punto de recogida y ana lo recogerá cuando quiera.',
      ),
    ).toBeVisible();
    expect(section.getByText('Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'He devuelto el objeto' })).not.toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Devolver en el armario' }));

    expect(await section.findByRole('status')).toHaveTextContent(
      'Deja Bicicleta de montaña talla M en la taquilla 2 de Biblioteca Jaume Fuster.',
    );
    expect(
      section.getByText('Te la guardamos hasta las 19:00. Si no la usas, se libera sola.'),
    ).toBeVisible();
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();
    expect(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' })).toBeEnabled();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'He devuelto el objeto' })).not.toBeInTheDocument();
  });

  it('la vuelta no pide las fotos del estado', async () => {
    mockApi(returnTracking({ deliveryPhotosConfirmed: false }));

    renderRoute('/entregas/r1');
    const section = await lockerSection();

    expect(section.getByRole('button', { name: 'Devolver en el armario' })).toBeEnabled();
    expect(section.queryByText(PHOTOS)).not.toBeInTheDocument();
  });

  // Bug #738: dejarlo finaliza el alquiler. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('«Ya lo he dejado» pide confirmación, finaliza el alquiler y deja «Devuelto en el armario · esperando a ana»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(returnTracking({ locker: RETURN_LOCKER }), {
      deposit: json(returnedTracking()),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya lo he dejado' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Ya lo he dejado' }));
    expect(
      dialog.getByText('¿Has dejado el objeto en la taquilla 2? No se puede deshacer'),
    ).toBeVisible();
    expect(
      dialog.getByText(
        'ana recibirá un aviso para recogerlo en Biblioteca Jaume Fuster. Al dejarlo, el alquiler pasa a «Finalizada».',
      ),
    ).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Sí, ya lo he dejado' }));

    expect(await screen.findByText('Listo. Hemos avisado a ana para que lo recoja.')).toBeVisible();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla/depositada')).toHaveLength(1);
    expect(stepTexts()).toEqual([
      expect.stringMatching(/^✔Entregada \(hecho\)/),
      expect.stringMatching(/^✔En curso \(hecho\)/),
      expect.stringMatching(
        /^✔Devuelto en el armario · esperando a ana \(hecho\) · 17\/12\/2026, \d{2}:05$/,
      ),
      expect.stringMatching(/^✔Finalizada \(hecho\) · 17\/12\/2026, \d{2}:05$/),
    ]);
    expect(screen.getByText('Alquiler finalizado.')).toBeVisible();
    expect(
      screen.getByText('Taquilla 2 de Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22'),
    ).toBeVisible();
    // Ya no queda ningún botón: lo saca el propietario.
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'He devuelto el objeto' })).not.toBeInTheDocument();
  });

  it('«Ya no lo dejaré en el armario» suelta la taquilla y vuelve a «Devolver en el armario»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(returnTracking({ locker: RETURN_LOCKER }), {
      release: json(returnTracking()),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }));

    expect(await screen.findByText('Hemos liberado la taquilla 2.')).toBeVisible();
    expect(section.getByRole('button', { name: 'Devolver en el armario' })).toBeEnabled();
    expect(calls(fetchMock, 'DELETE', '/entregas/r1/taquilla')).toHaveLength(1);
  });

  it('sin taquillas libres sale el aviso, enlazado al botón, y no cambia nada', async () => {
    const user = userEvent.setup();
    mockApi(returnTracking(), { request: error(409, NO_LOCKERS) });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Devolver en el armario' }));

    expect(await section.findByRole('alert')).toHaveTextContent(NO_LOCKERS);
    const button = section.getByRole('button', { name: 'Devolver en el armario' });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription(NO_LOCKERS);
  });

  it('si han pasado las 2 horas, lo dice y deja pedir otra', async () => {
    vi.setSystemTime(Date.parse(RETURN_LOCKER.expiresAt) + 60_000);
    mockApi(returnTracking({ locker: RETURN_LOCKER }));

    renderRoute('/entregas/r1');
    const section = await lockerSection();

    const button = section.getByRole('button', { name: 'Devolver en el armario' });
    expect(button).toHaveAccessibleDescription(EXPIRED);
    expect(section.queryByRole('button', { name: 'Ya lo he dejado' })).not.toBeInTheDocument();
  });

  it('el propietario no ve nada hasta que está dentro, ni «He devuelto el objeto»', async () => {
    mockApi(returnTracking({ role: 'owner', pickupAddress: null }));

    renderRoute('/entregas/r1');

    expect(await screen.findByText(/Alquiler: En curso/)).toBeVisible();
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'He devuelto el objeto' })).not.toBeInTheDocument();
  });

  // Bug #738: el alquiler ya acabó al dejarlo; recogerlo solo deja la taquilla libre.
  it('el propietario, con el alquiler ya finalizado, lo saca con «Ya lo he recogido» y la taquilla queda libre', async () => {
    const user = userEvent.setup();
    const owner = returnedTracking({ role: 'owner', pickupAddress: null });
    const fetchMock = mockApi(owner, {
      collect: json(
        returnTracking({ role: 'owner', pickupAddress: null, reservationStatus: 'finished' }),
      ),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    expect(stepTexts()[2]).toMatch(/^✔Devuelto en el armario · taquilla 2 \(hecho\)/);
    expect(screen.getByText(/Alquiler: Finalizada/)).toBeVisible();
    expect(
      section.getByText(
        'Bicicleta de montaña talla M está en la taquilla 2 de Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Ya lo he recogido' }));
    expect(
      dialog.getByText('¿Has recogido el objeto de la taquilla 2? No se puede deshacer'),
    ).toBeVisible();
    expect(
      dialog.getByText(
        'El alquiler de «Bicicleta de montaña talla M» ya está finalizado desde que bruno lo dejó, y las 48 h para revisar cómo ha vuelto cuentan desde entonces. La taquilla quedará libre.',
      ),
    ).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    expect(await screen.findByText('Listo. La taquilla 2 ya está libre.')).toBeVisible();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla/recogida')).toHaveLength(1);
    expect(screen.getByText('Alquiler finalizado.')).toBeVisible();
    expect(screen.getByText(/Alquiler: Finalizada/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
  });

  it('tras «Ya lo he recogido», con la respuesta de la API salen «Finalizada» y las fotos de la devolución sin recargar', async () => {
    const user = userEvent.setup();
    const returnedAt = '2026-12-14T09:58:00.000Z';
    const owner = returnTracking({ role: 'owner', pickupAddress: null, locker: RETURNED_LOCKER });
    const finished = returnTracking({
      role: 'owner',
      pickupAddress: null,
      reservationStatus: 'finished',
      history: [...owner.history, { status: 'finished', at: returnedAt }],
    });
    const fetchMock = mockApi(owner, { collect: json(finished) });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    expect(
      screen.queryByRole('region', { name: 'Fotos de la devolución' }),
    ).not.toBeInTheDocument();
    const gets = trackingGets(fetchMock).length;
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    // Las fotos simuladas no se pueden subir (`canEdit: false`): basta con que salga la región.
    expect(await screen.findByRole('region', { name: 'Fotos de la devolución' })).toBeVisible();
    expect(stepTexts()).toEqual([
      expect.stringMatching(/^✔Entregada \(hecho\)/),
      expect.stringMatching(/^✔En curso \(hecho\)/),
      expect.stringMatching(/^✔Finalizada \(hecho\) · 14\/12\/2026, \d{2}:58$/),
    ]);
    expect(trackingGets(fetchMock)).toHaveLength(gets);
  });

  it('si ya lo había recogido en otra pestaña, avisa y recarga', async () => {
    const user = userEvent.setup();
    const owner = returnTracking({ role: 'owner', pickupAddress: null, locker: RETURNED_LOCKER });
    const fetchMock = mockApi(owner, {
      collect: error(409, 'La entrega no puede pasar a ese estado: los estados van en orden.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    const gets = trackingGets(fetchMock).length;
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    expect(await screen.findByText(OUTDATED)).toBeVisible();
    await waitFor(() => expect(trackingGets(fetchMock).length).toBeGreaterThan(gets));
  });

  it.each([
    ['en casa del propietario', { mode: 'home', pickupAddress: 'Carrer del Sol, 8' }],
    ['con rider', { mode: 'rider', pickupAddress: null }],
  ] as const)('%s, sigue «He devuelto el objeto» y no hay armario', async (_, overrides) => {
    mockApi(returnTracking(overrides));

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('button', { name: 'He devuelto el objeto' })).toBeEnabled();
    expect(screen.queryByRole('region', { name: /armario/i })).not.toBeInTheDocument();
  });

  // Defensivo: la API solo lo manda en punto de recogida, donde el botón ya no sale. Puede llegar si
  // el modo de la entrega cambia entre la carga y el clic; por eso se simula con una vista de casa.
  it('por si llega: si «He devuelto el objeto» responde que se devuelve en el armario, lo dice y recarga', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(returnTracking({ mode: 'home', pickupAddress: 'Carrer del Sol, 8' }));
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === 'POST' && String(input).endsWith('/devuelta')) {
        return Response.json({ error: RETURN_IN_LOCKER }, { status: 409 });
      }
      return original!(input, init);
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'He devuelto el objeto' }));
    const gets = trackingGets(fetchMock).length;
    await user.click(screen.getByRole('button', { name: 'Sí, lo he devuelto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(RETURN_IN_LOCKER);
    expect(screen.queryByText(OUTDATED)).not.toBeInTheDocument();
    await waitFor(() => expect(trackingGets(fetchMock).length).toBeGreaterThan(gets));
  });
});

describe('Devolver en el armario: foco, doble clic y token (US-05.08, #647)', () => {
  function deferred() {
    let resolve: (response: Response) => void = () => {};
    const promise = new Promise<Response>((done) => (resolve = done));
    return { promise, resolve };
  }

  const ownerReturned = () => returnedTracking({ role: 'owner', pickupAddress: null });

  it('al pedir la taquilla, el foco va al título del bloque', async () => {
    const user = userEvent.setup();
    mockApi(returnTracking(), { request: json(returnTracking({ locker: RETURN_LOCKER })) });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Devolver en el armario' }));

    await section.findByRole('status');
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement).toBe(
      section.getByRole('heading', { name: 'Armario del punto de recogida' }),
    );
  });

  it.each([
    {
      name: '«Ya lo he dejado»',
      initial: () => returnTracking({ locker: RETURN_LOCKER }),
      clicks: ['Ya lo he dejado', 'Sí, ya lo he dejado'],
      action: 'deposit' as const,
      after: () => returnedTracking(),
      message: 'Listo. Hemos avisado a ana para que lo recoja.',
    },
    {
      name: '«Ya no lo dejaré en el armario»',
      initial: () => returnTracking({ locker: RETURN_LOCKER }),
      clicks: ['Ya no lo dejaré en el armario'],
      action: 'release' as const,
      after: () => returnTracking(),
      message: 'Hemos liberado la taquilla 2.',
    },
    {
      name: '«Ya lo he recogido»',
      initial: ownerReturned,
      clicks: ['Ya lo he recogido', 'Sí, ya lo he recogido'],
      action: 'collect' as const,
      after: () =>
        returnTracking({ role: 'owner', pickupAddress: null, reservationStatus: 'finished' }),
      message: 'Listo. La taquilla 2 ya está libre.',
    },
  ])(
    'tras $name, el foco va al aviso de éxito (role=status)',
    async ({ initial, clicks, action, after, message }) => {
      const user = userEvent.setup();
      mockApi(initial(), { [action]: json(after()) });

      renderRoute('/entregas/r1');
      await screen.findByRole('region', { name: /armario/i });
      for (const name of clicks) await user.click(screen.getByRole('button', { name }));

      const notice = await screen.findByText(message);
      expect(notice.closest('[role="status"]')).not.toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(notice.closest('[role="status"]')));
    },
  );

  it.each([
    {
      action: 'request',
      initial: () => returnTracking(),
      clicks: ['Devolver en el armario'],
      method: 'POST',
      path: '/entregas/r1/taquilla',
    },
    {
      action: 'deposit',
      initial: () => returnTracking({ locker: RETURN_LOCKER }),
      clicks: ['Ya lo he dejado', 'Sí, ya lo he dejado'],
      method: 'POST',
      path: '/entregas/r1/taquilla/depositada',
    },
    {
      action: 'release',
      initial: () => returnTracking({ locker: RETURN_LOCKER }),
      clicks: ['Ya no lo dejaré en el armario'],
      method: 'DELETE',
      path: '/entregas/r1/taquilla',
    },
    {
      action: 'collect',
      initial: ownerReturned,
      clicks: ['Ya lo he recogido', 'Sí, ya lo he recogido'],
      method: 'POST',
      path: '/entregas/r1/taquilla/recogida',
    },
  ] as const)(
    '$action en la vuelta manda el token ($method $path)',
    async ({ action, initial, clicks, method, path }) => {
      const user = userEvent.setup();
      const view = initial();
      const fetchMock = mockApi(view, { [action]: json(view) });

      renderRoute('/entregas/r1');
      await screen.findByRole('region', { name: /armario/i });
      for (const name of clicks) await user.click(screen.getByRole('button', { name }));

      await waitFor(() => expect(calls(fetchMock, method, path)).toHaveLength(1));
      const [, init] = calls(fetchMock, method, path)[0];
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    },
  );

  it('doble clic en «Devolver en el armario»: «Buscando taquilla…» y un solo POST', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const fetchMock = mockApi(returnTracking(), { request: () => pending.promise });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.dblClick(section.getByRole('button', { name: 'Devolver en el armario' }));

    expect(section.getByRole('button', { name: 'Buscando taquilla…' })).toBeDisabled();
    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);

    pending.resolve(Response.json(apiTracking(returnTracking({ locker: RETURN_LOCKER }))));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();
    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);
  });

  // Dos clics en el mismo instante, antes de que React desactive el botón: solo frena el `useRef`.
  it('dos clics en el mismo instante en «Devolver en el armario»: un solo POST', async () => {
    const pending = deferred();
    const fetchMock = mockApi(returnTracking(), { request: () => pending.promise });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    const button = section.getByRole('button', { name: 'Devolver en el armario' });
    act(() => {
      button.click();
      button.click();
    });

    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);
    pending.resolve(Response.json(apiTracking(returnTracking({ locker: RETURN_LOCKER }))));
    expect(await section.findByRole('button', { name: 'Ya lo he dejado' })).toBeEnabled();
    expect(calls(fetchMock, 'POST', '/taquilla')).toHaveLength(1);
  });

  it('doble clic en «Sí, ya lo he recogido»: «Guardando…», sin poder cerrar y un solo POST', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const fetchMock = mockApi(ownerReturned(), { collect: () => pending.promise });

    renderRoute('/entregas/r1');
    const section = await lockerSection('Recoger del armario');
    await user.click(section.getByRole('button', { name: 'Ya lo he recogido' }));
    await user.dblClick(screen.getByRole('button', { name: 'Sí, ya lo he recogido' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Ya lo he recogido' }));
    expect(dialog.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Cerrar ventana' })).toBeDisabled();
    expect(calls(fetchMock, 'POST', '/taquilla/recogida')).toHaveLength(1);

    pending.resolve(
      Response.json(
        apiTracking(
          returnTracking({ role: 'owner', pickupAddress: null, reservationStatus: 'finished' }),
        ),
      ),
    );
    expect(await screen.findByText('Listo. La taquilla 2 ya está libre.')).toBeVisible();
    expect(calls(fetchMock, 'POST', '/taquilla/recogida')).toHaveLength(1);
  });

  it('un error de la vuelta queda enlazado a los botones del bloque', async () => {
    const user = userEvent.setup();
    mockApi(returnTracking({ locker: RETURN_LOCKER }), {
      release: error(403, 'Solo el arrendatario puede devolver el objeto en el armario.'),
    });

    renderRoute('/entregas/r1');
    const section = await lockerSection();
    await user.click(section.getByRole('button', { name: 'Ya no lo dejaré en el armario' }));

    const message = 'Solo el arrendatario puede devolver el objeto en el armario.';
    expect(await section.findByRole('alert')).toHaveTextContent(message);
    expect(section.getByRole('button', { name: 'Ya lo he dejado' })).toHaveAccessibleDescription(
      message,
    );
  });
});
