// Tarea #779: «Pedir más días» en «Enviadas» (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Criterios de #65 contra el contrato de la API (#778), con la API simulada. Wireframe:
// docs/wireframes/US-04.06-pedir-mas-dias.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';

const BRUNO = {
  token: 'token-de-bruno',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const TITLE = 'Patinete eléctrico plegable';

// Los datos del seed (y del wireframe): hoy es el 13 de diciembre y bruno tiene el patinete de ana
// del 12 al 14, a 10 €/día.
function rental(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: TITLE, dailyPrice: '10.00' },
    startDate: '2026-12-12',
    endDate: '2026-12-14',
    totalPrice: '30.00',
    status: 'in_progress',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-12-10T12:00:00.000Z',
    myRating: null,
    receivedRating: null,
    extension: null,
    canRequestExtension: true,
    ...overrides,
  };
}

const PENDING = {
  id: 'e1',
  previousEndDate: '2026-12-14',
  newEndDate: '2026-12-16',
  extraDays: 2,
  amount: '20.00',
  status: 'pending' as const,
  expiresAt: '2026-12-15T09:30:00.000Z',
  createdAt: '2026-12-13T09:30:00.000Z',
  respondedAt: null,
};

const REQUESTED = rental({ extension: PENDING, canRequestExtension: false });

// Diciembre: los días del propio alquiler salen reservados (la API no los distingue); el 17 y el 18
// son de otra reserva. El 15 tiene una solicitud pendiente.
const DECEMBER = {
  days: [{ date: '2026-12-15', pendingRequests: 1 }],
  pendingRequests: 1,
  bookedDays: ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-17', '2026-12-18'],
};

type Reply = Response | (() => Response | Promise<Response>);

function mockApi({
  list = { sent: [rental()], received: [] },
  demand = () => Response.json(DECEMBER),
  post = () => Response.json(REQUESTED, { status: 201 }),
}: {
  list?: { sent: Reservation[]; received: Reservation[] } | (() => Response);
  demand?: Reply;
  post?: Reply;
} = {}) {
  const reply = (value: Reply) => (typeof value === 'function' ? value() : value.clone());
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.endsWith('/usuarios/me/reservas')) {
      return typeof list === 'function' ? list() : Response.json(list);
    }
    if (method === 'GET' && url.includes('/objetos/item-1/demanda')) return reply(demand);
    if (method === 'POST' && url.endsWith('/reservas/r1/ampliacion')) return reply(post);
    throw new Error(`Petición inesperada: ${method} ${url}`);
  });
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
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 13, 12, 0));
  localStorage.setItem('rentit.session', JSON.stringify(BRUNO));
  wideScreen();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const REGION = { name: 'Solicitud elegida' };
const OPEN = { name: `Pedir más días de ${TITLE}` };
const DIALOG = { name: 'Pedir más días' };
const CONFIRM = { name: 'Confirmar y pagar' };

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  const detail = await screen.findByRole('region', REGION);
  await user.click(within(detail).getByRole('button', OPEN));
  const dialog = screen.getByRole('dialog', DIALOG);
  // Espera a la demanda del mes: la leyenda sale cuando ha llegado.
  await within(dialog).findByRole('list', { name: 'Leyenda de la demanda' });
  return dialog;
}

// El botón de un día de diciembre por el principio de su nombre («16 de diciembre de 2026…»).
function day(dialog: HTMLElement, number: number) {
  return within(within(dialog).getByRole('grid')).getByRole('button', {
    name: (name) => name.startsWith(`${number} de diciembre de 2026`),
  });
}

function posts(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
}

describe('botón «Pedir más días»', () => {
  it('sale en el alquiler en curso con canRequestExtension y no en una reserva pagada', async () => {
    const paid = rental({
      id: 'r2',
      item: { id: 'item-2', title: 'Taladro percutor Bosch', dailyPrice: '6.00' },
      status: 'paid',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      canRequestExtension: false,
    });
    mockApi({ list: { sent: [rental(), paid], received: [] } });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByRole('button', OPEN)).toHaveTextContent('Pedir más días');

    await user.click(screen.getByRole('button', { name: /Taladro percutor Bosch/ }));
    expect(
      within(screen.getByRole('region', REGION)).queryByRole('button', { name: /Pedir más días/ }),
    ).not.toBeInTheDocument();
  });

  it('no sale en «Recibidas» aunque llegue canRequestExtension', async () => {
    mockApi({ list: { sent: [], received: [rental()] } });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByText(/Solicitada por/)).toBeInTheDocument();
    expect(
      within(detail).queryByRole('button', { name: /Pedir más días/ }),
    ).not.toBeInTheDocument();
  });

  it('también sale en la tarjeta desplegable de las pantallas estrechas', async () => {
    vi.unstubAllGlobals();
    mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    await user.click(await screen.findByRole('button', { name: new RegExp(TITLE) }));
    expect(screen.getByRole('button', OPEN)).toBeVisible();
  });
});

describe('ventana «Pedir más días»', () => {
  it('dice hasta cuándo lo tiene, marca el fin actual y deja elegir los días del propio alquiler', async () => {
    mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);

    expect(dialog).toHaveTextContent(
      'Ahora lo tienes hasta el 14 de diciembre de 2026. Elige la nueva fecha de fin.',
    );
    expect(dialog).toHaveTextContent('Nueva fecha de fin: Elige una fecha en el calendario');
    expect(within(dialog).getByRole('button', CONFIRM)).toBeDisabled();
    // Los días de este alquiler no salen como reservados; los de otra reserva, sí.
    expect(day(dialog, 14)).toBeEnabled();
    expect(day(dialog, 14)).toHaveAccessibleName('14 de diciembre de 2026, fin actual');
    expect(day(dialog, 13)).not.toHaveAccessibleName(/Reservado/);
    expect(day(dialog, 17)).toBeDisabled();
    expect(day(dialog, 17)).toHaveAccessibleName(/Reservado/);
    expect(within(dialog).getByRole('list', { name: 'Leyenda de la demanda' })).toHaveTextContent(
      'Fin actual',
    );
  });

  it('pide la demanda del mes de la fecha de fin', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    await openDialog(user);

    const demandCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/demanda'));
    expect(String(demandCall?.[0])).toContain('from=2026-12-01&to=2026-12-31');
    expect(new Headers(demandCall?.[1]?.headers).get('Authorization')).toBe(
      'Bearer token-de-bruno',
    );
  });

  it('con una fecha posterior enseña los días de más, el importe y lo que se bloquea', async () => {
    mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);

    await user.click(day(dialog, 16));
    expect(dialog).toHaveTextContent('Nueva fecha de fin: 16 de diciembre de 2026');
    expect(dialog).toHaveTextContent('2 días más × 10,00 € = 20,00 €');
    expect(dialog).toHaveTextContent(
      'Bloquearemos 20,00 € en la tarjeta con la que pagaste el alquiler. Se cobran si ana acepta; si no, se liberan.',
    );
    expect(within(dialog).getByRole('button', CONFIRM)).toBeEnabled();

    await user.click(day(dialog, 15));
    expect(dialog).toHaveTextContent('1 día más × 10,00 € = 10,00 €');
  });

  it('con la fecha de fin actual o una anterior avisa y no deja confirmar', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);

    for (const date of [14, 13]) {
      await user.click(day(dialog, date));
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'La nueva fecha de fin tiene que ser posterior a la actual.',
      );
      expect(within(dialog).getByRole('group', { name: 'Calendario' })).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(dialog).not.toHaveTextContent('días más');
      expect(within(dialog).getByRole('button', CONFIRM)).toBeDisabled();
    }
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('con un día reservado entre el fin actual y la fecha elegida avisa y no deja confirmar', async () => {
    mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);

    await user.click(day(dialog, 19));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
    expect(within(dialog).getByRole('button', CONFIRM)).toBeDisabled();

    // Se corrige eligiendo otro día.
    await user.click(day(dialog, 16));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('recuerda los días reservados de los meses ya vistos', async () => {
    mockApi({
      demand: () => Response.json({ days: [], pendingRequests: 0, bookedDays: ['2026-12-20'] }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Mes siguiente' }));
    await user.click(
      await within(dialog).findByRole('button', {
        name: (name) => name.startsWith('5 de enero de 2027'),
      }),
    );

    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
  });

  it('si la demanda no carga, sigue sin colores y lo dice', async () => {
    mockApi({ demand: () => Response.json({ error: 'Error' }, { status: 500 }) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await screen.findByRole('region', REGION);
    await user.click(within(detail).getByRole('button', OPEN));
    const dialog = screen.getByRole('dialog', DIALOG);

    expect(
      await within(dialog).findByText('No se ha podido cargar la demanda de las fechas.'),
    ).toBeInTheDocument();
    await user.click(day(dialog, 16));
    expect(within(dialog).getByRole('button', CONFIRM)).toBeEnabled();
  });

  it('«Cancelar» cierra sin enviar nada', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog', DIALOG)).not.toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);
  });
});

describe('«Confirmar y pagar»', () => {
  it('envía la fecha, cierra la ventana y la tarjeta enseña la ampliación pendiente', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    await waitFor(() => expect(screen.queryByRole('dialog', DIALOG)).not.toBeInTheDocument());
    const [[, init]] = posts(fetchMock);
    expect(init?.body).toBe(JSON.stringify({ endDate: '2026-12-16' }));

    const detail = screen.getByRole('region', REGION);
    const note = within(detail)
      .getByText(/Ampliación pendiente hasta el/)
      .closest('p');
    expect(note).toHaveTextContent(
      'Ampliación pendiente hasta el 16 de diciembre de 2026. Hemos bloqueado 20,00 € en tu tarjeta. Se cobran si ana acepta; si no, se liberan. Tiene hasta el 15 de diciembre a las',
    );
    expect(note).toHaveFocus();
    expect(within(detail).getAllByText('Ampliación pendiente').length).toBeGreaterThan(0);
    expect(within(detail).queryByRole('button', OPEN)).not.toBeInTheDocument();
  });

  it('mientras envía dice «Bloqueando…» y desactiva los botones', async () => {
    let answer: (response: Response) => void = () => undefined;
    mockApi({ post: () => new Promise<Response>((resolve) => (answer = resolve)) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    expect(within(dialog).getByRole('button', { name: 'Bloqueando…' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    answer(Response.json(REQUESTED, { status: 201 }));
    await waitFor(() => expect(screen.queryByRole('dialog', DIALOG)).not.toBeInTheDocument());
  });

  it.each([402, 502])(
    'con un %s enseña que no se ha podido bloquear y la ventana sigue abierta',
    async (status) => {
      const fetchMock = mockApi({
        post: () =>
          Response.json(
            { error: 'No se ha podido bloquear el importe. Inténtalo de nuevo.' },
            { status },
          ),
      });
      const user = userEvent.setup();

      renderRoute('/mis-solicitudes');
      const dialog = await openDialog(user);
      await user.click(day(dialog, 16));
      await user.click(within(dialog).getByRole('button', CONFIRM));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'No se ha podido bloquear el importe. Inténtalo de nuevo.',
      );
      expect(dialog).toHaveTextContent('2 días más × 10,00 € = 20,00 €');
      expect(within(dialog).getByRole('button', CONFIRM)).toBeEnabled();
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument();

      // Se puede reintentar.
      await user.click(within(dialog).getByRole('button', CONFIRM));
      await waitFor(() => expect(posts(fetchMock)).toHaveLength(2));
    },
  );

  it('con un 400 de la fecha enseña el mensaje de la API', async () => {
    mockApi({
      post: () =>
        Response.json(
          { error: 'El periodo es demasiado largo: revisa la fecha de fin.', field: 'endDate' },
          { status: 400 },
        ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'El periodo es demasiado largo: revisa la fecha de fin.',
    );
    expect(within(dialog).getByRole('group', { name: 'Calendario' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(within(dialog).getByRole('button', CONFIRM)).toBeDisabled();

    // Al elegir otra fecha, el error de la API desaparece.
    await user.click(day(dialog, 15));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con un 409 de fechas ocupadas lo dice en el calendario', async () => {
    mockApi({
      post: () =>
        Response.json(
          { error: 'El objeto no está disponible en esas fechas.', field: 'endDate' },
          { status: 409 },
        ),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
  });

  it('con un 409 sin campo enseña el mensaje y, al cerrar, vuelve a pedir la lista', async () => {
    let listCalls = 0;
    const fetchMock = mockApi({
      list: () => {
        listCalls += 1;
        return Response.json({ sent: [listCalls === 1 ? rental() : REQUESTED], received: [] });
      },
      post: () =>
        Response.json({ error: 'Ya has pedido más días para este alquiler.' }, { status: 409 }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Ya has pedido más días para este alquiler.',
    );
    expect(within(dialog).queryByRole('button', CONFIRM)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    await waitFor(() => expect(listCalls).toBe(2));
    expect(
      await within(screen.getByRole('region', REGION)).findByText(/Ampliación pendiente hasta el/),
    ).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(1);
  });

  it('sin conexión enseña el aviso de siempre y deja reintentar', async () => {
    mockApi({ post: () => Promise.reject(new TypeError('Failed to fetch')) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', CONFIRM)).toBeEnabled();
  });

  it('con un 401 cierra la sesión', async () => {
    mockApi({ post: () => Response.json({ error: 'Sesión caducada' }, { status: 401 }) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const dialog = await openDialog(user);
    await user.click(day(dialog, 16));
    await user.click(within(dialog).getByRole('button', CONFIRM));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });

  it('con un 401 al pedir la demanda cierra la sesión', async () => {
    mockApi({ demand: () => Response.json({ error: 'Sesión caducada' }, { status: 401 }) });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const detail = await screen.findByRole('region', REGION);
    await user.click(within(detail).getByRole('button', OPEN));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});

describe('la ampliación en la tarjeta del alquiler', () => {
  it('«Ampliación pendiente» sale también en la fila de la lista y en «Recibidas», sin la nota del arrendatario', async () => {
    mockApi({ list: { sent: [], received: [REQUESTED] } });

    renderRoute('/mis-solicitudes');

    const received = await screen.findByRole('region', { name: 'Recibidas' });
    expect(within(received).getByText('Ampliación pendiente')).toBeInTheDocument();
    const detail = screen.getByRole('region', REGION);
    expect(within(detail).getByText('Ampliación pendiente')).toBeInTheDocument();
    expect(within(detail).queryByText(/Hemos bloqueado/)).not.toBeInTheDocument();
  });

  it.each([
    [
      'accepted',
      rental({ endDate: '2026-12-16', totalPrice: '50.00' }),
      'ana ha aceptado la ampliación: lo tienes hasta el 16 de diciembre de 2026.',
    ],
    [
      'rejected',
      rental(),
      'ana no ha aceptado la ampliación hasta el 16 de diciembre de 2026. Hemos liberado el importe.',
    ],
    [
      'expired',
      rental(),
      'ana no respondió a tiempo a la ampliación hasta el 16 de diciembre de 2026. Hemos liberado el importe.',
    ],
  ] as const)('con la ampliación %s, la nota de la respuesta', async (status, base, text) => {
    const answered = {
      ...base,
      extension: { ...PENDING, status, expiresAt: null, respondedAt: '2026-12-14T10:00:00.000Z' },
    };
    mockApi({ list: { sent: [answered], received: [] } });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByText(text)).toBeInTheDocument();
    expect(within(detail).queryByText('Ampliación pendiente')).not.toBeInTheDocument();
    // Se puede volver a pedir.
    expect(within(detail).getByRole('button', OPEN)).toBeInTheDocument();
  });

  it('con el alquiler ya finalizado no enseña la nota de la respuesta', async () => {
    const finished = rental({
      status: 'finished',
      canRequestExtension: false,
      extension: { ...PENDING, status: 'rejected', expiresAt: null },
    });
    mockApi({ list: { sent: [finished], received: [] } });

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', REGION);
    expect(within(detail).getByText(/Estado: Finalizada/)).toBeInTheDocument();
    expect(within(detail).queryByText(/ampliación/)).not.toBeInTheDocument();
  });
});
