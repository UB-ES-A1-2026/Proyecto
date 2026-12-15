import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_MODE_MESSAGE, NO_POINT_MESSAGE } from '../src/components/DeliveryChoice';
import type { Reservation } from '../src/services/reservationService';
import { getDeliveryChoiceState } from '../src/utils/deliveryChoice';
import { renderRoute } from './renderRoute';
import { withIdleStream } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const POINTS = [
  {
    id: 'p1',
    name: 'Biblioteca Jaume Fuster',
    address: 'Pl. Lesseps',
    neighborhood: 'Gràcia',
    distanceKm: 1.1,
  },
  {
    id: 'p2',
    name: 'Mercat de Sant Antoni',
    address: 'C. Comte Borrell',
    neighborhood: 'Eixample',
    distanceKm: 2.3,
  },
  {
    id: 'p3',
    name: 'Centre Cívic Cotxeres',
    address: 'C. Casanova',
    neighborhood: 'Eixample',
    distanceKm: 3.3,
  },
  {
    id: 'p4',
    name: 'Ateneu Barcelonès',
    address: 'C. Canuda',
    neighborhood: 'Ciutat Vella',
    distanceKm: null,
  },
  {
    id: 'p5',
    name: 'Casal de Barri',
    address: 'C. Mallorca',
    neighborhood: 'Eixample',
    distanceKm: 4.4,
  },
];

const ALREADY_CHOSEN = 'Esta reserva no tiene otra entrega pendiente de elegir.';
const REFUND_FAILED = 'No se ha podido devolver la entrega por rider. Inténtalo de nuevo.';

function sent(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2099-12-08',
    endDate: '2099-12-10',
    totalPrice: '18.00',
    deposit: '30.00',
    deliveryAmount: '5.00',
    status: 'paid',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-12-01T10:00:00.000Z',
    myRating: null,
    receivedRating: null,
    delivery: {
      mode: 'rider',
      slot: 'asap',
      pickupPoint: null,
      fee: '5.00',
      deliveryNeighborhood: 'Gràcia',
      deliveryAddress: null,
      ownerAddress: null,
    },
    deliveryOffer: { modes: ['home', 'pickup_point'], offeredAt: '2026-12-04T10:00:00.000Z' },
    canChooseDelivery: true,
    ...overrides,
  };
}

// La solicitud que devuelve la API tras elegir «Punto de recogida» (la tarifa ya no está).
const chosenPoint = (overrides: Partial<Reservation> = {}): Reservation =>
  sent({
    canChooseDelivery: false,
    deliveryAmount: '0.00',
    deliveryOffer: {
      modes: ['home', 'pickup_point'],
      offeredAt: '2026-12-04T10:00:00.000Z',
      refundedDeliveryAmount: '5.00',
    },
    delivery: {
      mode: 'pickup_point',
      slot: null,
      pickupPoint: POINTS[0],
      fee: null,
      deliveryNeighborhood: null,
      deliveryAddress: null,
      ownerAddress: null,
    },
    ...overrides,
  });

type Post = () => Response | Promise<Response>;

// GET /usuarios/me/reservas devuelve cada lista por orden (la última se repite); GET de puntos
// responde con `points`; el POST de elegir, con `post`.
function mockApi(
  lists: Reservation[][],
  { post, points = POINTS }: { post?: Post; points?: Post | typeof POINTS } = {},
) {
  let reads = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    withIdleStream((url, init) => {
      if (init?.method === 'POST') return post ? post() : Response.json({});
      // El objeto no tiene activado «Punto de recogida»: GET /objetos/:id/entrega no devuelve
      // ninguno, y solo el endpoint de la oferta los da.
      if (String(url).includes('/entrega?')) {
        return Response.json({
          modes: { home: true, rider: true, pickupPoint: false },
          pickupPoints: [],
          slots: [],
        });
      }
      if (String(url).endsWith('/reservas/r1/otra-entrega/puntos')) {
        if (typeof points === 'function') return points();
        return Response.json({ pickupPoints: points });
      }
      const list = lists[Math.min(reads, lists.length - 1)];
      reads += 1;
      return Response.json({ sent: list, received: [] });
    }),
  );
}

const postCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

async function openDetail(title = /Taladro percutor Bosch/) {
  const user = userEvent.setup();
  renderRoute('/mis-solicitudes');
  await user.click(await screen.findByRole('button', { name: title }));
  return user;
}

async function openForm() {
  const user = await openDetail();
  await user.click(screen.getByRole('button', { name: 'Elegir otra entrega' }));
  return user;
}

const radio = (name: string | RegExp) => screen.getByRole('radio', { name });

afterEach(() => localStorage.clear());

describe('getDeliveryChoiceState', () => {
  it.each([
    ['elegir', sent(), 'choose'],
    ['elegida', chosenPoint(), 'chosen'],
    ['elegida con la reserva aceptada', chosenPoint({ status: 'accepted' }), 'chosen'],
    [
      'cancelada sola',
      sent({
        status: 'cancelled',
        canChooseDelivery: false,
        cancellationReason: 'delivery_not_chosen',
      }),
      'not_chosen',
    ],
    [
      'cancelada por otra causa',
      sent({ status: 'cancelled', canChooseDelivery: false, cancellationReason: 'item_withdrawn' }),
      null,
    ],
    ['sin oferta', sent({ deliveryOffer: null, canChooseDelivery: false }), null],
    ['rider normal con oferta ya cerrada', sent({ canChooseDelivery: false }), null],
    ['estado que no cuenta', chosenPoint({ status: 'in_progress' }), null],
    [
      'modo que no se ofreció',
      chosenPoint({ deliveryOffer: { modes: ['home'], offeredAt: '2026-12-04T10:00:00.000Z' } }),
      null,
    ],
    ['sin entrega', chosenPoint({ delivery: null }), null],
  ] as const)('%s', (_name, reservation, expected) => {
    expect(getDeliveryChoiceState(reservation)).toBe(expected);
  });
});

describe('Elegir otra entrega (US-05.05, #510): aviso', () => {
  it('marca la solicitud en la lista y enseña la línea de tiempo y el panel', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]]);

    await openDetail();

    expect(
      screen.getByRole('button', { name: /Taladro percutor Bosch.*Pagada.*Elige otra entrega/ }),
    ).toBeVisible();
    const timeline = screen.getByRole('list', { name: 'Estado de la entrega' });
    expect(within(timeline).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      /Otra entrega/,
    );
    expect(
      screen.getByText(
        'Ningún rider ha aceptado tu entrega. ana te ofrece otra forma de recibir el objeto.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Elegir otra entrega' })).toBeVisible();
    // La entrega por rider sigue como estaba y «Ver entrega» sigue siendo el de siempre.
    expect(screen.getByText(/Entrega por rider/)).toBeVisible();
  });

  it('no enseña nada en una solicitud normal', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent({ canChooseDelivery: false, deliveryOffer: null })]]);

    await openDetail();

    expect(screen.queryByRole('list', { name: 'Estado de la entrega' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Elegir otra entrega' })).not.toBeInTheDocument();
    expect(screen.queryByText('Elige otra entrega')).not.toBeInTheDocument();
  });

  it('no enseña el panel en «Recibidas»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream(() => Response.json({ sent: [], received: [sent()] })),
    );

    await openDetail();

    expect(screen.queryByRole('button', { name: 'Elegir otra entrega' })).not.toBeInTheDocument();
  });
});

describe('Elegir otra entrega (US-05.05, #510): formulario', () => {
  it('abre el formulario con las filas ofrecidas, el aviso del reembolso y el foco en la primera', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]]);

    await openForm();

    expect(
      screen.getByRole('group', { name: 'Elige cómo recibir Taladro percutor Bosch' }),
    ).toBeVisible();
    expect(screen.getByText(/ana te ofrece estas opciones\./)).toHaveTextContent(
      /Te devolvemos los 5,00 € del rider\./,
    );
    expect(radio(/Recoger en casa del propietario/)).not.toBeChecked();
    expect(radio(/Punto de recogida/)).not.toBeChecked();
    expect(screen.queryByRole('radio', { name: /Entrega por rider/ })).not.toBeInTheDocument();
    expect(radio(/Recoger en casa del propietario/)).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Elegir otra entrega' })).not.toBeInTheDocument();
  });

  it('con un solo modo ofrecido, solo sale ese y ya viene marcado', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [sent({ deliveryOffer: { modes: ['pickup_point'], offeredAt: '2026-12-04T10:00:00.000Z' } })],
    ]);

    await openForm();

    expect(screen.queryByRole('radio', { name: /Recoger en casa/ })).not.toBeInTheDocument();
    expect(radio(/Punto de recogida/)).toBeChecked();
    expect(await screen.findByRole('radio', { name: /Biblioteca Jaume Fuster/ })).toBeVisible();
  });

  it('sin tarifa que devolver, no habla del reembolso', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent({ deliveryAmount: '0.00' })]]);

    await openForm();

    expect(screen.getByText(/ana te ofrece estas opciones\./)).not.toHaveTextContent(/devolvemos/);
  });

  it('«Cancelar» cierra el formulario, devuelve el foco al botón y no llama a la API', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]]);
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    const button = screen.getByRole('button', { name: 'Elegir otra entrega' });
    await waitFor(() => expect(button).toHaveFocus());
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it('los puntos salen bajo su fila, de más cerca a más lejos, con la distancia', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]]);
    const user = await openForm();

    expect(screen.queryByRole('group', { name: 'Puntos cercanos' })).not.toBeInTheDocument();
    await user.click(radio(/Punto de recogida/));

    const group = await screen.findByRole('group', { name: 'Puntos cercanos' });
    await within(group).findByRole('radio', { name: /Biblioteca Jaume Fuster/ });
    const names = within(group)
      .getAllByRole('radio')
      .map((point) => point.closest('label')?.textContent);
    expect(names).toEqual([
      'Biblioteca Jaume Fuster · Pl. Lesseps1,1 km',
      'Mercat de Sant Antoni · C. Comte Borrell2,3 km',
      'Centre Cívic Cotxeres · C. Casanova3,3 km',
    ]);
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).endsWith('/reservas/r1/otra-entrega/puntos'),
      ),
    ).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/objetos/'))).toBe(false);

    await user.click(
      within(group).getByRole('button', { name: 'Y 2 más, de más cerca a más lejos' }),
    );
    expect(within(group).getAllByRole('radio')).toHaveLength(5);
    expect(within(group).getByRole('radio', { name: /Ateneu Barcelonès/ })).toBeVisible();
    expect(within(group).queryByText(/de más cerca a más lejos/)).not.toBeInTheDocument();
  });

  it('con «Recoger en casa» no hay lista de puntos', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]]);
    const user = await openForm();

    await user.click(radio(/Recoger en casa del propietario/));

    expect(screen.queryByRole('group', { name: 'Puntos cercanos' })).not.toBeInTheDocument();
  });

  it('si no hay puntos de recogida, lo dice', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], { points: [] });
    const user = await openForm();

    await user.click(radio(/Punto de recogida/));

    expect(
      await screen.findByText('Ahora mismo no hay puntos de recogida disponibles.'),
    ).toBeVisible();
  });

  it('si no se cargan los puntos, avisa y deja reintentar', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let attempts = 0;
    mockApi([[sent()]], {
      points: () => {
        attempts += 1;
        return attempts === 1
          ? Response.json({ error: 'Error' }, { status: 500 })
          : Response.json({ pickupPoints: POINTS });
      },
    });
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar los puntos de recogida.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('radio', { name: /Biblioteca Jaume Fuster/ })).toBeVisible();
    expect(
      screen.queryByText('No hemos podido cargar los puntos de recogida.'),
    ).not.toBeInTheDocument();
  });
});

describe('Elegir otra entrega (US-05.05, #510): validación', () => {
  it('sin modo: error junto al campo, filas marcadas, foco en la primera y sin llamar a la API', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]]);
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    const error = screen.getByText(NO_MODE_MESSAGE);
    expect(NO_MODE_MESSAGE).toBe('Elige un modo de entrega.');
    for (const name of [/Recoger en casa/, /Punto de recogida/]) {
      expect(radio(name)).toHaveAttribute('aria-invalid', 'true');
      expect(radio(name).getAttribute('aria-describedby')).toContain(error.id);
    }
    expect(radio(/Recoger en casa/)).toHaveFocus();
    expect(postCalls(fetchMock)).toHaveLength(0);

    await user.click(radio(/Recoger en casa/));
    expect(screen.queryByText(NO_MODE_MESSAGE)).not.toBeInTheDocument();
    expect(radio(/Recoger en casa/)).not.toHaveAttribute('aria-invalid');
  });

  it('con «Punto de recogida» y sin punto: error junto a la lista y foco en el primer punto', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]]);
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));
    await screen.findByRole('radio', { name: /Biblioteca Jaume Fuster/ });

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    const error = screen.getByText(NO_POINT_MESSAGE);
    expect(NO_POINT_MESSAGE).toBe('Elige un punto de recogida.');
    const first = screen.getByRole('radio', { name: /Biblioteca Jaume Fuster/ });
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(first.getAttribute('aria-describedby')).toContain(error.id);
    expect(first).toHaveFocus();
    expect(postCalls(fetchMock)).toHaveLength(0);

    await user.click(first);
    expect(screen.queryByText(NO_POINT_MESSAGE)).not.toBeInTheDocument();
  });

  it('el error del servidor sobre el modo (400, field mode) sale junto al campo', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], {
      post: () =>
        Response.json(
          { error: 'Ese modo no es uno de los que te ha ofrecido el propietario.', field: 'mode' },
          { status: 400 },
        ),
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(
      await screen.findByText('Ese modo no es uno de los que te ha ofrecido el propietario.'),
    ).toBeVisible();
    expect(radio(/Recoger en casa/)).toHaveAttribute('aria-invalid', 'true');
    expect(radio(/Recoger en casa/)).toHaveFocus();
  });

  it('el error del servidor sobre el punto (400, field pickupPointId) sale junto a la lista', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], {
      post: () =>
        Response.json(
          { error: 'Elige un punto de recogida.', field: 'pickupPointId' },
          { status: 400 },
        ),
    });
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));
    await user.click(await screen.findByRole('radio', { name: /Mercat de Sant Antoni/ }));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByText('Elige un punto de recogida.')).toBeVisible();
    expect(screen.getByRole('radio', { name: /Biblioteca Jaume Fuster/ })).toHaveFocus();
  });
});

describe('Elegir otra entrega (US-05.05, #510): confirmar', () => {
  it('envía el punto, enseña el resumen con el reembolso y «Ver entrega» y mueve el foco', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let release: (response: Response) => void = () => undefined;
    const fetchMock = mockApi([[sent()]], {
      post: () => new Promise<Response>((resolve) => (release = resolve)),
    });
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));
    await user.click(await screen.findByRole('radio', { name: /Biblioteca Jaume Fuster/ }));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(screen.getByRole('button', { name: 'Confirmando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    release(Response.json({ ...chosenPoint(), refundedAmount: '5.00' }));

    expect(await screen.findByText('Entrega confirmada')).toBeVisible();
    const panel = screen.getByText('Entrega confirmada').closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(panel).toHaveFocus());
    expect(within(panel).getByText('Entrega:').nextElementSibling).toHaveTextContent(
      'Punto de recogida · Biblioteca Jaume Fuster · Pl. Lesseps',
    );
    expect(within(panel).getByText('Reembolso:').nextElementSibling).toHaveTextContent(
      'Te hemos devuelto 5,00 € de la entrega por rider.',
    );
    expect(within(panel).getByRole('link', { name: 'Ver entrega' })).toHaveAttribute(
      'href',
      '/entregas/r1',
    );
    // Línea de tiempo en «Elegida», sin el panel de aviso ni un segundo «Ver entrega».
    const timeline = screen.getByRole('list', { name: 'Estado de la entrega' });
    expect(within(timeline).queryByRole('listitem', { current: 'step' })).not.toBeInTheDocument();
    expect(within(timeline).getAllByText(/completado/)).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Elegir otra entrega' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Ver entrega' })).toHaveLength(1);
    // La lista ya no la marca y el total pasa a ser solo el alquiler.
    expect(screen.getByRole('button', { name: /Taladro percutor Bosch/ })).not.toHaveTextContent(
      /Elige otra entrega/,
    );
    expect(screen.getByText(/Total: 18,00 €/)).toBeVisible();

    const [url, init] = postCalls(fetchMock)[0];
    expect(String(url)).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/elegir');
    expect(init?.body).toBe(JSON.stringify({ mode: 'pickup_point', pickupPointId: 'p1' }));
  });

  it('con «Recoger en casa» envía solo el modo y no habla de reembolso si no había tarifa', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]], {
      post: () =>
        Response.json({
          ...chosenPoint({
            deliveryOffer: {
              modes: ['home', 'pickup_point'],
              offeredAt: '2026-12-04T10:00:00.000Z',
              refundedDeliveryAmount: null,
            },
            delivery: {
              mode: 'home',
              slot: null,
              pickupPoint: null,
              fee: null,
              deliveryNeighborhood: null,
              deliveryAddress: null,
              ownerAddress: 'C. Verdi 10',
            },
          }),
          refundedAmount: '0.00',
        }),
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    const panel = (await screen.findByText('Entrega confirmada')).closest(
      '[role="status"]',
    ) as HTMLElement;
    expect(within(panel).getByText('Entrega:').nextElementSibling).toHaveTextContent(
      'Recoger en casa del propietario',
    );
    expect(panel).not.toHaveTextContent(/Reembolso/);
    expect(postCalls(fetchMock)[0][1]?.body).toBe(JSON.stringify({ mode: 'home' }));
  });

  it('al recargar, el resumen sigue ahí con el importe exacto que guarda la API', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[chosenPoint()]]);

    await openDetail();

    expect(screen.getByText('Entrega confirmada')).toBeVisible();
    expect(screen.getByText('Reembolso:').nextElementSibling).toHaveTextContent(
      'Te hemos devuelto 5,00 € de la entrega por rider.',
    );
    expect(screen.getAllByRole('link', { name: 'Ver entrega' })).toHaveLength(1);
  });

  it('al recargar, sin importe devuelto (null) no hay línea de reembolso', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [
        chosenPoint({
          deliveryOffer: {
            modes: ['home', 'pickup_point'],
            offeredAt: '2026-12-04T10:00:00.000Z',
            refundedDeliveryAmount: null,
          },
        }),
      ],
    ]);

    await openDetail();

    expect(screen.getByText('Entrega confirmada')).toBeVisible();
    expect(screen.queryByText(/Reembolso/)).not.toBeInTheDocument();
  });

  it('con la reserva solo aceptada no hay «Ver entrega» (aún no se puede seguir)', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[chosenPoint({ status: 'accepted' })]]);

    await openDetail();

    expect(screen.getByText('Entrega confirmada')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Ver entrega' })).not.toBeInTheDocument();
  });

  it('502: avisa, deja el formulario como estaba y permite reintentar', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let attempts = 0;
    const fetchMock = mockApi([[sent()]], {
      post: () => {
        attempts += 1;
        return attempts === 1
          ? Response.json({ error: REFUND_FAILED }, { status: 502 })
          : Response.json({ ...chosenPoint(), refundedAmount: '5.00' });
      },
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(REFUND_FAILED);
    expect(radio(/Recoger en casa del propietario/)).toBeChecked();
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByText('Entrega confirmada')).toBeVisible();
    expect(postCalls(fetchMock)).toHaveLength(2);
  });

  it('409: enseña el mensaje, cierra el formulario y vuelve a pedir la lista', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()], [chosenPoint()]], {
      post: () => Response.json({ error: ALREADY_CHOSEN }, { status: 409 }),
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(ALREADY_CHOSEN);
    expect(await screen.findByText('Entrega confirmada')).toBeVisible();
    const reads = fetchMock.mock.calls.filter(
      ([url, init]) => String(url).endsWith('/usuarios/me/reservas') && init?.method !== 'POST',
    );
    expect(reads).toHaveLength(2);
  });

  it.each([
    [403, 'Solo el arrendatario puede elegir la entrega de esta reserva.'],
    [404, 'No hemos encontrado esta reserva.'],
  ])('%s: enseña el mensaje de la API y se puede cerrar', async (status, error) => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], { post: () => Response.json({ error }, { status }) });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(error);
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un fallo de red enseña el aviso genérico', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], {
      post: () => {
        throw new TypeError('network');
      },
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(await screen.findByRole('alert')).toBeVisible();
  });

  it('401: cierra la sesión', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], {
      post: () => Response.json({ error: 'Sesión caducada' }, { status: 401 }),
    });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });
});

describe('Elegir otra entrega (US-05.05, #510): puntos sin lista', () => {
  async function confirmWithPickup(points: Post | typeof POINTS) {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]], { points });
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));
    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    return fetchMock;
  }

  it('mientras cargan: el error se anuncia y el foco va al grupo de puntos', async () => {
    const fetchMock = await confirmWithPickup(() => new Promise<Response>(() => undefined));

    expect(screen.getByRole('alert')).toHaveTextContent(NO_POINT_MESSAGE);
    expect(screen.getByRole('group', { name: 'Puntos cercanos' })).toHaveFocus();
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it('si la carga falló: el foco va al grupo de puntos', async () => {
    await confirmWithPickup(() => Response.json({ error: 'Error' }, { status: 500 }));

    expect(await screen.findByText(NO_POINT_MESSAGE)).toBeVisible();
    expect(screen.getByRole('group', { name: 'Puntos cercanos' })).toHaveFocus();
  });

  it('con la lista vacía: solo el aviso de que no hay puntos, sin error contradictorio', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]], { points: [] });
    const user = await openForm();
    await user.click(radio(/Punto de recogida/));
    await screen.findByText('Ahora mismo no hay puntos de recogida disponibles.');

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));

    expect(screen.queryByText(NO_POINT_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Puntos cercanos' })).toHaveFocus();
  });
});

describe('Elegir otra entrega (US-05.05, #510): envío', () => {
  it('un segundo envío mientras el primero sigue en curso no llama dos veces a la API', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]], { post: () => new Promise<Response>(() => undefined) });
    const user = await openForm();
    await user.click(radio(/Recoger en casa del propietario/));
    const form = screen.getByRole('button', { name: 'Confirmar entrega' }).closest('form')!;

    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(postCalls(fetchMock)).toHaveLength(1);
  });

  it('«Cancelar» y desmontar enseguida no deja un foco pendiente', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[sent()]]);
    const user = userEvent.setup();
    const { unmount } = renderRoute('/mis-solicitudes');
    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    await user.click(screen.getByRole('button', { name: 'Elegir otra entrega' }));
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    clearSpy.mockClear();
    unmount();

    // Tarea #759: sin esperar un tiempo fijo; al desmontar se limpia el temporizador del foco.
    // Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
    await vi.waitFor(() => expect(clearSpy).toHaveBeenCalled());
  });
});

describe('Elegir otra entrega (US-05.05, #510): lista y detalle, más casos', () => {
  afterEach(() => vi.unstubAllGlobals());
  function wide() {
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

  it('el propietario conserva «Ver entrega» en una recibida ya elegida por el arrendatario', async () => {
    wide();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream(() => Response.json({ sent: [], received: [chosenPoint()] })),
    );

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    expect(await within(detail).findByRole('link', { name: 'Ver entrega' })).toHaveAttribute(
      'href',
      '/entregas/r1',
    );
  });

  it('el reembolso sigue ahí al cambiar de solicitud y volver', async () => {
    wide();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const other = sent({ id: 'r2', item: { id: 'item-2', title: 'Escalera de aluminio' } });
    mockApi([[sent(), other]], {
      post: () => Response.json({ ...chosenPoint(), refundedAmount: '5.00' }),
    });
    const user = userEvent.setup();
    renderRoute('/mis-solicitudes');
    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    await user.click(within(detail).getByRole('button', { name: 'Elegir otra entrega' }));
    await user.click(within(detail).getByRole('radio', { name: /Recoger en casa/ }));
    await user.click(within(detail).getByRole('button', { name: 'Confirmar entrega' }));
    await within(detail).findByText('Entrega confirmada');

    await user.click(screen.getByRole('button', { name: /Escalera de aluminio/ }));
    await user.click(screen.getByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(within(detail).getByText('Reembolso:').nextElementSibling).toHaveTextContent(
      'Te hemos devuelto 5,00 € de la entrega por rider.',
    );
  });
});

describe('Elegir otra entrega (US-05.05, #510): puntos de la oferta', () => {
  it('409 al pedir los puntos: enseña el mensaje, cierra el formulario y vuelve a pedir la lista', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const message = 'El propietario no te ofrece un punto de recogida en esta reserva.';
    const fetchMock = mockApi([[sent()], [chosenPoint()]], {
      points: () => Response.json({ error: message }, { status: 409 }),
    });
    const user = await openDetail();

    // Los puntos se piden al abrir el formulario: el 409 lo cierra y enseña el mensaje.
    await user.click(screen.getByRole('button', { name: 'Elegir otra entrega' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('radio', { name: /Punto de recogida/ })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(
          ([url, init]) => String(url).endsWith('/usuarios/me/reservas') && init?.method !== 'POST',
        ),
      ).toHaveLength(2),
    );
  });

  it('un objeto sin modo «punto de recogida» con la oferta incluida: los puntos salen del endpoint de la oferta', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[sent()]]);
    const user = await openForm();

    await user.click(radio(/Punto de recogida/));

    expect(await screen.findByRole('radio', { name: /Biblioteca Jaume Fuster/ })).toBeVisible();
    const [url, init] = fetchMock.mock.calls.find(([address]) =>
      String(address).endsWith('/otra-entrega/puntos'),
    )!;
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
    expect(String(url)).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/puntos');
  });
});

describe('Elegir otra entrega (US-05.05, #510): etiqueta en la lista', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('en la vista ancha, «Elige otra entrega» sale en la fila y no se repite en la cabecera del detalle', async () => {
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
    mockApi([[sent()]]);

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    const row = screen.getByRole('button', { name: /Taladro percutor Bosch/ });
    expect(row).toHaveTextContent('Elige otra entrega');
    expect(detail.querySelectorAll('.delivery-chip')).toHaveLength(0);
    expect(document.querySelectorAll('.delivery-chip')).toHaveLength(1);
  });
});

describe('Elegir otra entrega (US-05.05, #510): cancelada sola', () => {
  const cancelled = (overrides: Partial<Reservation> = {}) =>
    sent({
      status: 'cancelled',
      canChooseDelivery: false,
      cancellationReason: 'delivery_not_chosen',
      ...overrides,
    });

  it('la línea de tiempo acaba en «Sin elegir» y detalla lo devuelto sin penalización', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[cancelled()]]);

    await openDetail();

    const timeline = screen.getByRole('list', { name: 'Estado de la entrega' });
    expect(within(timeline).getByText('Sin elegir')).toBeVisible();
    expect(within(timeline).getByText(/no se eligió ninguna entrega/)).toBeInTheDocument();
    const panel = screen.getByText('Cancelada', { selector: 'p' }).closest('[role="status"]');
    expect(panel).toHaveTextContent(
      'Se ha cancelado porque no se eligió ninguna entrega antes del inicio',
    );
    expect(panel).toHaveTextContent('Te devolvemos lo pagado, sin penalización:');
    const items = within(panel as HTMLElement)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/\u00a0/g, ' '));
    expect(items).toEqual([
      'Alquiler 18,00 €',
      'Entrega por rider 5,00 €',
      'La fianza no se cobra',
    ]);
    expect(screen.queryByRole('button', { name: 'Elegir otra entrega' })).not.toBeInTheDocument();
  });

  it('sin tarifa del rider ni fianza, solo detalla el alquiler', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[cancelled({ deliveryAmount: '0.00', deposit: '0.00' })]]);

    await openDetail();

    const panel = screen.getByText('Cancelada', { selector: 'p' }).closest('[role="status"]');
    const items = within(panel as HTMLElement)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/\u00a0/g, ' '));
    expect(items).toEqual(['Alquiler 18,00 €']);
  });

  it('otra cancelación no enseña nada de esto', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[cancelled({ cancellationReason: 'item_withdrawn' })]]);

    await openDetail();

    expect(screen.queryByRole('list', { name: 'Estado de la entrega' })).not.toBeInTheDocument();
  });
});

describe('Elegir otra entrega (US-05.05, #510): lista y detalle (pantallas anchas)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('elige la primera solicitud, enseña el panel en el detalle y pasa al resumen al confirmar', async () => {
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
    mockApi([[sent()]], {
      post: () => Response.json({ ...chosenPoint(), refundedAmount: '5.00' }),
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    await user.click(within(detail).getByRole('button', { name: 'Elegir otra entrega' }));
    await user.click(within(detail).getByRole('radio', { name: /Recoger en casa/ }));
    await user.click(within(detail).getByRole('button', { name: 'Confirmar entrega' }));

    expect(await within(detail).findByText('Entrega confirmada')).toBeVisible();
    expect(within(detail).getAllByRole('link', { name: 'Ver entrega' })).toHaveLength(1);
  });
});
