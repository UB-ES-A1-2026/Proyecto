import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { ReservationCard } from '../src/components/ReservationCard';
import { NO_ADDRESS_HINT } from '../src/components/DeliveryOffer';
import type { Reservation } from '../src/services/reservationService';
import { getDeliveryOfferState } from '../src/utils/deliveryOffer';
import { renderRoute } from './renderRoute';
import { withIdleStream } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const RIDER_ACCEPTED = 'Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.';
const PICKUP_POINT = {
  id: 'p1',
  name: 'Biblioteca Jaume Fuster',
  address: 'Pl. Lesseps',
  neighborhood: 'Gràcia',
};

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2099-12-08',
    endDate: '2099-12-10',
    totalPrice: '18.00',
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
    noRider: true,
    canOfferDelivery: true,
    canOfferHome: true,
    deliveryOffer: null,
    ...overrides,
  };
}

const offered = (
  modes: ('home' | 'pickup_point')[],
  overrides: Partial<Reservation> = {},
): Partial<Reservation> => ({
  noRider: false,
  canOfferDelivery: false,
  deliveryOffer: { modes, offeredAt: '2026-12-04T10:00:00.000Z' },
  ...overrides,
});

// Responde a GET /usuarios/me/reservas con cada lista por orden (la última se repite) y a la
// petición de ofrecer con `post`.
function mockApi(lists: Reservation[][], post?: () => Response | Promise<Response>) {
  let reads = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    withIdleStream((_url, init) => {
      if (init?.method === 'POST') return post ? post() : Response.json({});
      const received = lists[Math.min(reads, lists.length - 1)];
      reads += 1;
      return Response.json({ sent: [], received });
    }),
  );
}

const postCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

async function openDetail() {
  const user = userEvent.setup();
  renderRoute('/mis-solicitudes');
  await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
  return user;
}

async function openForm() {
  const user = await openDetail();
  await user.click(screen.getByRole('button', { name: 'Ofrecer otra entrega' }));
  return user;
}

afterEach(() => localStorage.clear());

describe('getDeliveryOfferState', () => {
  it.each([
    ['sin nada que ofrecer', {}, null],
    ['aviso', {}, 'notice'],
    ['esperando', offered(['home']), 'waiting'],
    [
      'elegida',
      offered(['pickup_point'], {
        delivery: { ...reservation().delivery!, mode: 'pickup_point', pickupPoint: PICKUP_POINT },
      }),
      'chosen',
    ],
    [
      'cancelada sola',
      { status: 'cancelled', cancellationReason: 'delivery_not_chosen' },
      'not_chosen',
    ],
    [
      'cancelada por otra causa',
      { status: 'cancelled', cancellationReason: 'item_withdrawn' },
      null,
    ],
    ['estado que no cuenta', { status: 'pending' }, null],
    [
      'oferta con un modo que no se ofreció',
      offered(['home'], { delivery: { ...reservation().delivery!, mode: 'pickup_point' } }),
      null,
    ],
  ] as const)('%s', (name, overrides, expected) => {
    const base = name === 'sin nada que ofrecer' ? { canOfferDelivery: false, noRider: false } : {};
    expect(getDeliveryOfferState(reservation({ ...base, ...overrides }))).toBe(expected);
  });

  it('una reserva de rider normal no tiene nada que enseñar', () => {
    expect(
      getDeliveryOfferState(reservation({ noRider: false, canOfferDelivery: false })),
    ).toBeNull();
    expect(
      getDeliveryOfferState(reservation({ delivery: null, canOfferDelivery: false })),
    ).toBeNull();
  });
});

describe('Ofrecer otra entrega (US-05.04, #509)', () => {
  it('no enseña nada en una solicitud normal', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation({ noRider: false, canOfferDelivery: false })]]);

    await openDetail();

    expect(screen.queryByRole('list', { name: 'Estado de la entrega' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();
  });

  it('no enseña nada en las enviadas', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream(() => Response.json({ sent: [reservation()], received: [] })),
    );

    await openDetail();

    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();
  });

  it('enseña la línea de tiempo y el aviso con el botón', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]]);

    await openDetail();

    const steps = within(screen.getByRole('list', { name: 'Estado de la entrega' })).getAllByRole(
      'listitem',
    );
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(steps[1]).toHaveTextContent(/Sin rider · \d+ h/);
    expect(screen.getByText('Ningún rider ha aceptado la entrega')).toBeVisible();
    expect(
      screen.getByText(/Faltan menos de 24 h y ningún rider la ha aceptado\. Ofrece a bruno/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ofrecer otra entrega' })).toBeVisible();
  });

  it('abre el formulario con una fila por modo, marcadas las dos y el foco en la primera', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]]);

    await openForm();

    const group = screen.getByRole('group', { name: 'Ofrece a bruno otra forma de entrega' });
    expect(
      within(group).getByText('Marca una o las dos. bruno elegirá entre ellas.'),
    ).toBeVisible();
    const home = screen.getByRole('checkbox', { name: 'Recoger en casa del propietario' });
    const pickup = screen.getByRole('checkbox', { name: 'Punto de recogida' });
    expect(home).toBeChecked();
    expect(pickup).toBeChecked();
    expect(home).toHaveFocus();
    expect(home).toHaveAccessibleDescription('bruno pasa a buscarlo por tu dirección.');
    expect(pickup).toHaveAccessibleDescription('Lo dejas en un punto cercano y bruno lo recoge.');
    expect(screen.getByRole('button', { name: 'Enviar a bruno' })).toBeVisible();
    expect(screen.queryByText('Entrega por rider', { selector: '.offer-row-name' })).toBeNull();
    // La línea de tiempo sigue en «Sin rider».
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Sin rider');
  });

  it('desactiva «Recoger en casa» sin dirección, con su ayuda, y enfoca el otro modo', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation({ canOfferHome: false })]]);

    await openForm();

    const home = screen.getByRole('checkbox', { name: 'Recoger en casa del propietario' });
    expect(home).toBeDisabled();
    expect(home).not.toBeChecked();
    expect(home).toHaveAccessibleDescription(expect.stringContaining(NO_ADDRESS_HINT));
    expect(screen.getByRole('checkbox', { name: 'Punto de recogida' })).toHaveFocus();
  });

  it('«Cancelar» vuelve al aviso sin enviar nada y devuelve el foco al botón', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[reservation()]]);
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    const button = await screen.findByRole('button', { name: 'Ofrecer otra entrega' });
    await waitFor(() => expect(button).toHaveFocus());
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it('sin ningún modo marcado muestra el error junto a las casillas, enfoca la primera y no envía', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[reservation()]]);
    const user = await openForm();
    const home = screen.getByRole('checkbox', { name: 'Recoger en casa del propietario' });
    const pickup = screen.getByRole('checkbox', { name: 'Punto de recogida' });
    await user.click(home);
    await user.click(pickup);

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    const error = screen.getByText('Elige al menos un modo de entrega.');
    expect(error).toBeVisible();
    expect(home).toHaveAttribute('aria-invalid', 'true');
    expect(pickup).toHaveAttribute('aria-invalid', 'true');
    expect(pickup).toHaveAccessibleDescription(expect.stringContaining('Elige al menos un modo'));
    expect(home).toHaveFocus();
    expect(postCalls(fetchMock)).toHaveLength(0);

    // Marcar una quita el error.
    await user.click(pickup);
    expect(screen.queryByText('Elige al menos un modo de entrega.')).not.toBeInTheDocument();
    expect(pickup).not.toHaveAttribute('aria-invalid');
  });

  it('con «Recoger en casa» desactivado, el error enfoca «Punto de recogida»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation({ canOfferHome: false })]]);
    const user = await openForm();
    await user.click(screen.getByRole('checkbox', { name: 'Punto de recogida' }));

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(screen.getByText('Elige al menos un modo de entrega.')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Punto de recogida' })).toHaveFocus();
  });

  it('envía los modos marcados con el token y pasa a «Esperando…» con los modos en etiquetas', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const updated = reservation(offered(['pickup_point']));
    const fetchMock = mockApi([[reservation()]], () => Response.json(updated));
    const user = await openForm();
    await user.click(screen.getByRole('checkbox', { name: 'Recoger en casa del propietario' }));

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Esperando a que bruno elija la entrega.');
    expect(status).toHaveTextContent('Le has ofrecido:');
    expect(within(status).getByRole('listitem')).toHaveTextContent('Punto de recogida');
    await waitFor(() => expect(status).toHaveFocus());
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Otra entrega');
    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();

    const [url, init] = postCalls(fetchMock)[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/otra-entrega/ofrecer');
    expect(init?.body).toBe(JSON.stringify({ modes: ['pickup_point'] }));
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('manda los dos modos y los enseña los dos', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi([[reservation()]], () =>
      Response.json(reservation(offered(['home', 'pickup_point']))),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    const status = await screen.findByRole('status');
    expect(
      within(status)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Recoger en casa del propietario', 'Punto de recogida']);
    expect(postCalls(fetchMock)[0][1]?.body).toBe(
      JSON.stringify({ modes: ['home', 'pickup_point'] }),
    );
  });

  it('deshabilita el envío mientras se envía', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let finish: (response: Response) => void = () => undefined;
    mockApi([[reservation()]], () => new Promise<Response>((resolve) => (finish = resolve)));
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    finish(Response.json(reservation(offered(['home']))));
    await screen.findByText('Esperando a que bruno elija la entrega.');
  });

  it('409: enseña el aviso del rider, vuelve a pedir la solicitud y la línea de tiempo desaparece', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi(
      [[reservation()], [reservation({ noRider: false, canOfferDelivery: false })]],
      () => Response.json({ error: RIDER_ACCEPTED }, { status: 409 }),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(RIDER_ACCEPTED);
    await waitFor(() =>
      expect(screen.queryByRole('list', { name: 'Estado de la entrega' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(RIDER_ACCEPTED);
    // Sin contar el canal de tiempo real (mejora #754).
    expect(
      fetchMock.mock.calls.filter(
        ([url, init]) => init?.method !== 'POST' && !String(url).endsWith('/eventos/stream'),
      ),
    ).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [403, 'Solo el propietario puede ofrecer otra entrega.'],
    [404, 'No hemos encontrado esta reserva.'],
    [409, 'Esta solicitud ya no necesita otra entrega.'],
  ])('%s: enseña el mensaje de la API y cierra el formulario', async (status, message) => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]], () => Response.json({ error: message }, { status }));
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('400 del campo «modes»: error junto a las casillas y el formulario sigue abierto', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const message = 'Añade tu dirección en "Editar" para ofrecer este modo.';
    mockApi([[reservation()]], () =>
      Response.json({ error: message, field: 'modes' }, { status: 400 }),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(await screen.findByText(message, { selector: '.field-error' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Punto de recogida' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('checkbox', { name: 'Recoger en casa del propietario' })).toHaveFocus();
  });

  it.each([
    ['un fallo de red', () => Promise.reject(new TypeError('network'))],
    [
      'un 500',
      () => Promise.resolve(Response.json({ error: 'Error del servidor.' }, { status: 500 })),
    ],
  ])('%s: enseña el aviso, mantiene el formulario abierto y deja reintentar', async (_, fail) => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let calls = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream((_url, init) => {
        if (init?.method !== 'POST') return Response.json({ sent: [], received: [reservation()] });
        calls += 1;
        return calls === 1 ? fail() : Response.json(reservation(offered(['home', 'pickup_point'])));
      }),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/No se puede conectar|Error del servidor/);
    expect(alert).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: 'Punto de recogida' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    await screen.findByText('Esperando a que bruno elija la entrega.');
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2);
  });

  it('con 403 el foco va al aviso, porque el formulario se cierra', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]], () =>
      Response.json({ error: 'Solo el propietario puede ofrecer otra entrega.' }, { status: 403 }),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('si el alquiler empieza hoy, el aviso no dice «Faltan menos de 24 h»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
    mockApi([[reservation({ startDate: today, endDate: today })]]);

    await openDetail();

    expect(
      screen.getByText(
        /El alquiler empieza hoy y ningún rider ha aceptado la entrega\. Ofrece a bruno/,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Faltan menos de 24 h/)).not.toBeInTheDocument();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent(
      /Sin rider: paso actual$/,
    );
    expect(screen.getByRole('listitem', { current: 'step' })).not.toHaveTextContent(/\d+ h/);
  });

  it('la cabecera del detalle no repite la etiqueta de la fila', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ReservationCard reservation={reservation()} role="received" view="row" />
      </MemoryRouter>,
    );
    expect(screen.getByText('Sin rider')).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ReservationCard reservation={reservation()} role="received" view="detail" />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Sin rider', { selector: '.delivery-chip' })).not.toBeInTheDocument();
  });

  it('401: cierra la sesión', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]], () =>
      Response.json({ error: 'Sesión no válida.' }, { status: 401 }),
    );
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });

  it('un doble envío en el mismo instante manda una sola petición', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let finish: (response: Response) => void = () => undefined;
    const fetchMock = mockApi(
      [[reservation()]],
      () => new Promise<Response>((resolve) => (finish = resolve)),
    );
    await openForm();
    const form = screen.getByRole('button', { name: 'Enviar a bruno' }).closest('form')!;

    fireEvent.submit(form);
    fireEvent.submit(form);

    await screen.findByRole('button', { name: 'Enviando…' });
    expect(postCalls(fetchMock)).toHaveLength(1);
    finish(Response.json(reservation(offered(['home', 'pickup_point']))));
    await screen.findByText('Esperando a que bruno elija la entrega.');
  });

  it('tras un fallo se puede volver a enviar', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let calls = 0;
    const fetchMock = mockApi([[reservation()]], () => {
      calls += 1;
      return calls === 1
        ? Response.json({ error: 'No se pudo.', field: 'modes' }, { status: 400 })
        : Response.json(reservation(offered(['home', 'pickup_point'])));
    });
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));
    await screen.findByText('No se pudo.', { selector: '.field-error' });
    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));

    await screen.findByText('Esperando a que bruno elija la entrega.');
    expect(postCalls(fetchMock)).toHaveLength(2);
  });

  it('al cerrar el aviso de error el foco vuelve al botón «Ofrecer otra entrega»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()]], () =>
      Response.json({ error: 'Solo el propietario puede ofrecer otra entrega.' }, { status: 403 }),
    );
    const user = await openForm();
    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ofrecer otra entrega' })).toHaveFocus(),
    );
  });

  it('al cerrar el aviso del 409, sin botón, el foco va a la tarjeta', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation()], [reservation({ noRider: false, canOfferDelivery: false })]], () =>
      Response.json({ error: RIDER_ACCEPTED }, { status: 409 }),
    );
    const user = await openForm();
    await user.click(screen.getByRole('button', { name: 'Enviar a bruno' }));
    await screen.findByRole('alert');
    await waitFor(() =>
      expect(screen.queryByRole('list', { name: 'Estado de la entrega' })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));

    await waitFor(() => expect(document.querySelector('article')).toHaveFocus());
  });

  it('en la tarjeta plegada, «Sin rider» y «Esperando elección» avisan de que hay algo que hacer', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [
        reservation(),
        reservation(offered(['home'], { id: 'r2', item: { id: 'i2', title: 'Escalera' } })),
        reservation({
          id: 'r3',
          item: { id: 'i3', title: 'Bici' },
          noRider: false,
          canOfferDelivery: false,
        }),
      ],
    ]);

    renderRoute('/mis-solicitudes');

    const notice = await screen.findByRole('button', { name: /Taladro percutor Bosch/ });
    expect(notice).toHaveAccessibleName(/Pagada · Sin rider$/);
    expect(within(notice).getByText('Sin rider')).toHaveClass('is-accent');
    const waiting = screen.getByRole('button', { name: /Escalera/ });
    expect(waiting).toHaveAccessibleName(/Pagada · Esperando elección$/);
    expect(
      within(screen.getByRole('button', { name: /Bici/ })).queryByText(/Sin rider|Esperando/),
    ).toBeNull();
  });

  it('las enviadas no llevan la etiqueta', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream(() => Response.json({ sent: [reservation()], received: [] })),
    );

    renderRoute('/mis-solicitudes');

    const toggle = await screen.findByRole('button', { name: /Taladro percutor Bosch/ });
    expect(within(toggle).queryByText('Sin rider')).toBeNull();
  });

  it('muestra la espera al volver a entrar con la oferta ya enviada', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([[reservation(offered(['home', 'pickup_point']))]]);

    await openDetail();

    expect(screen.getByRole('status')).toHaveTextContent('Esperando a que bruno elija la entrega.');
    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();
  });

  it('cuando bruno elige un punto de recogida: panel verde y línea de tiempo en «Elegida»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [
        reservation(
          offered(['pickup_point'], {
            delivery: {
              ...reservation().delivery!,
              mode: 'pickup_point',
              pickupPoint: PICKUP_POINT,
            },
          }),
        ),
      ],
    ]);

    await openDetail();

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('bruno ha elegido Punto de recogida');
    expect(status).toHaveTextContent('Biblioteca Jaume Fuster · Pl. Lesseps');
    expect(status).toHaveClass('is-chosen');
    const steps = within(screen.getByRole('list', { name: 'Estado de la entrega' })).getAllByRole(
      'listitem',
    );
    expect(steps[3]).toHaveClass('is-final');
    expect(steps[3]).toHaveTextContent('Elegida');
  });

  it('cuando bruno elige recoger en casa no enseña punto de recogida', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [reservation(offered(['home'], { delivery: { ...reservation().delivery!, mode: 'home' } }))],
    ]);

    await openDetail();

    expect(screen.getByRole('status')).toHaveTextContent(
      'bruno ha elegido Recoger en casa del propietario',
    );
  });

  it('cancelada sola: paso fallido «Sin elegir» y el texto de la cancelación', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi([
      [
        reservation({
          status: 'cancelled',
          cancellationReason: 'delivery_not_chosen',
          noRider: false,
          canOfferDelivery: false,
        }),
      ],
    ]);

    await openDetail();

    const steps = within(screen.getByRole('list', { name: 'Estado de la entrega' })).getAllByRole(
      'listitem',
    );
    expect(steps).toHaveLength(3);
    expect(steps[2]).toHaveClass('is-failed');
    expect(steps[2]).toHaveTextContent('Sin elegir');
    expect(
      screen.getByText('Se ha cancelado porque bruno no eligió ninguna entrega antes del inicio.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ofrecer otra entrega' })).not.toBeInTheDocument();
  });
});
