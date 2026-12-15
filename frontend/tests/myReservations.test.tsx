// Mejora #758: «No tienes solicitudes.». Generado con asistencia de IA – revisado por Max, 14/12/2026
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReservationCard } from '../src/components/ReservationCard';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';
import { sseResponse, withIdleStream } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2026-11-08',
    endDate: '2026-11-10',
    totalPrice: '15.00',
    status: 'pending',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-10-31T12:00:00.000Z',
    myRating: null,
    receivedRating: null,
    ...overrides,
  };
}

// Lo que devuelve el POST de aceptar/rechazar (`toReservationDetail`): la solicitud sin lo que solo
// trae la lista «Mis solicitudes» (valoraciones, incidencia, fianza, «otra entrega»…). Bug #747.
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
function detailOf(full: Reservation) {
  const { id, item, startDate, endDate, totalPrice, status, renter, owner, createdAt } = full;
  return {
    id,
    item,
    startDate,
    endDate,
    totalPrice,
    status,
    renter,
    owner,
    createdAt,
    delivery: full.delivery,
    expiresAt: full.expiresAt,
  };
}

function mockReservations(data: { sent: Reservation[]; received: Reservation[] }) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(withIdleStream(() => Response.json(data)));
}

afterEach(() => localStorage.clear());

describe('Mis solicitudes (US-04.02, #124)', () => {
  it('muestra las solicitudes enviadas y recibidas con sus estados', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [reservation({ id: 'sent', item: { id: 'i1', title: 'Bicicleta de paseo' } })],
      received: [
        reservation({ id: 'pending' }),
        reservation({
          id: 'accepted',
          item: { id: 'i2', title: 'Tienda de campaña' },
          status: 'accepted',
        }),
        reservation({
          id: 'rejected',
          item: { id: 'i3', title: 'Escalera plegable' },
          status: 'rejected',
        }),
      ],
    });

    renderRoute('/mis-solicitudes');

    await screen.findByRole('button', { name: /Bicicleta de paseo/ });
    const sentSection = screen.getByRole('region', { name: 'Enviadas' });
    const receivedSection = screen.getByRole('region', { name: 'Recibidas' });
    expect(
      await within(sentSection).findByRole('button', { name: /Bicicleta de paseo/ }),
    ).toBeVisible();
    expect(
      within(receivedSection).getByRole('button', { name: /Taladro percutor Bosch/ }),
    ).toBeVisible();
    expect(
      within(receivedSection).getByRole('button', { name: /Tienda de campaña.*Aceptada/ }),
    ).toBeVisible();
    expect(
      within(receivedSection).getByRole('button', { name: /Escalera plegable.*Rechazada/ }),
    ).toBeVisible();
    expect(
      within(receivedSection).getByRole('button', { name: /Taladro percutor Bosch.*Pendiente/ }),
    ).toBeVisible();
  });

  it.each([
    ['un solo día', '2026-11-08', '2026-11-08', '8 nov. 2026'],
    [
      'un solo día, con hora',
      '2026-11-08T00:00:00.000Z',
      '2026-11-08T00:00:00.000Z',
      '8 nov. 2026',
    ],
    ['varios días del mismo mes', '2026-11-08', '2026-11-10', '8–10 nov. 2026'],
    ['días de meses distintos', '2026-11-30', '2026-12-02', '30 nov. 2026–2 dic. 2026'],
  ])('el botón termina en su estado y resume las fechas de %s', async (_, start, end, dates) => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [],
      received: [reservation({ startDate: start, endDate: end, status: 'accepted' })],
    });

    renderRoute('/mis-solicitudes');

    expect(
      await screen.findByRole('button', { name: /Taladro percutor Bosch/ }),
    ).toHaveAccessibleName(`Taladro percutor Bosch · ${dates} · Aceptada`);
  });

  it('despliega el detalle, formatos de fechas e importe y enlaza al objeto', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: [reservation()] });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    const toggle = await screen.findByRole('button', { name: /Taladro percutor Bosch/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Sin entrega con tarifa, el desglose es alquiler y total (US-05.01).
    expect(screen.getByText(/^Alquiler: 15,00\s*€ · Total: 15,00\s*€$/u)).toBeVisible();
    expect(
      screen.getByText('Fechas: Del 8 de noviembre de 2026 al 10 de noviembre de 2026'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Taladro percutor Bosch' })).toHaveAttribute(
      'href',
      '/objetos/item-1',
    );
    expect(screen.getByText('Solicitada por: bruno')).toBeVisible();
    expect(screen.getByText('Enviada el 31 de octubre de 2026')).toBeVisible();
  });

  it('formatea fechas sin desplazamiento de zona horaria', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [],
      received: [reservation({ startDate: '2026-11-01', endDate: '2026-11-02' })],
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(
      screen.getByText('Fechas: Del 1 de noviembre de 2026 al 2 de noviembre de 2026'),
    ).toBeVisible();
    expect(screen.queryByText(/31 de octubre de 2026 al/)).not.toBeInTheDocument();
  });

  it('formatea fechas recibidas con hora', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [],
      received: [
        reservation({
          startDate: '2026-11-01T00:00:00.000Z',
          endDate: '2026-11-03T00:00:00.000Z',
        }),
      ],
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(
      screen.getByText('Fechas: Del 1 de noviembre de 2026 al 3 de noviembre de 2026'),
    ).toBeVisible();
  });

  it('muestra el propietario en las solicitudes enviadas', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [reservation({ owner: { id: 'u3', username: 'carla' } })],
      received: [],
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(screen.getByText('Propietario: carla')).toBeVisible();
  });

  it('muestra los dos mensajes cuando no hay solicitudes', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: [] });

    renderRoute('/mis-solicitudes');

    expect(await screen.findByText('No tienes solicitudes.')).toBeVisible();
    expect(screen.getByText('Todavía no has recibido solicitudes.')).toBeVisible();
  });

  it('limpia la sesión y redirige al login si el servidor responde 401', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'Sesión no válida.' }, { status: 401 }),
    );
    const { router } = renderRoute('/mis-solicitudes');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });

  it('muestra el mensaje de conexión y un mensaje genérico para otros errores', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const { unmount } = renderRoute('/mis-solicitudes');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor. Inténtalo más tarde.',
    );
    unmount();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'error inesperado' }, { status: 500 }),
    );
    renderRoute('/mis-solicitudes');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus solicitudes. Inténtalo de nuevo más tarde.',
    );
  });
});

describe('ReservationCard', () => {
  it('una solicitud de un solo día muestra una fecha, no un rango', async () => {
    const user = userEvent.setup();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [reservation({ startDate: '2026-11-09', endDate: '2026-11-09' })],
      received: [],
    });

    renderRoute('/mis-solicitudes');
    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));

    expect(screen.getByText('Fecha: 9 de noviembre de 2026')).toBeVisible();
    expect(screen.queryByText(/^Fechas: Del/)).not.toBeInTheDocument();
  });

  it('si otra sesión ya respondió, la tarjeta se actualiza y se mantiene el aviso', async () => {
    const user = userEvent.setup();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let responded = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') {
        responded = true;
        return Response.json({ error: 'Esta solicitud ya no está pendiente.' }, { status: 409 });
      }
      return Response.json({
        sent: [],
        received: [reservation({ status: responded ? 'accepted' : 'pending' })],
      });
    });

    renderRoute('/mis-solicitudes');
    const toggle = await screen.findByRole('button', { name: /Pendiente$/ });
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Aceptar' }));

    expect(await screen.findByRole('button', { name: /Aceptada$/ })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Esta solicitud ya no está pendiente.');
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument();
  });

  it('muestra children dentro del detalle desplegable', async () => {
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter>
        <ReservationCard reservation={reservation()} role="received">
          <p>Acciones futuras</p>
        </ReservationCard>
      </MemoryRouter>,
    );
    const button = within(container).getByRole('button', { name: /Taladro percutor Bosch/ });

    expect(within(container).getByText('Acciones futuras')).not.toBeVisible();
    await user.click(button);
    expect(within(container).getByText('Acciones futuras')).toBeVisible();
  });
});

describe('Aceptar y rechazar desde Mis solicitudes (US-04.03 y US-04.04, #126)', () => {
  // Tras responder, la lista se vuelve a pedir (bug #747): ya trae la solicitud respondida.
  function mockApi(data: { sent: Reservation[]; received: Reservation[] }) {
    let current = data;
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method !== 'POST') return Response.json(current);
      const status = url.endsWith('/aceptar') ? 'accepted' : 'rejected';
      const decided = reservation({ id: 'r1', status });
      current = {
        ...current,
        received: current.received.map((entry) => (entry.id === 'r1' ? decided : entry)),
      };
      return Response.json(detailOf(decided));
    });
  }

  it('solo ofrece los botones en las recibidas pendientes', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi({
      sent: [reservation({ id: 'sent', item: { id: 'i1', title: 'Bicicleta de paseo' } })],
      received: [
        reservation({ id: 'r1' }),
        reservation({
          id: 'r2',
          item: { id: 'i2', title: 'Tienda de campaña' },
          status: 'accepted',
        }),
      ],
    });

    renderRoute('/mis-solicitudes');

    const received = await screen.findByRole('region', { name: 'Recibidas' });
    const sent = screen.getByRole('region', { name: 'Enviadas' });
    expect(within(received).getAllByRole('button', { name: 'Aceptar', hidden: true })).toHaveLength(
      1,
    );
    expect(
      within(received).getAllByRole('button', { name: 'Rechazar', hidden: true }),
    ).toHaveLength(1);
    expect(within(sent).queryByRole('button', { name: 'Aceptar', hidden: true })).toBeNull();
  });

  it.each([
    ['Aceptar', '/reservas/r1/aceptar', 'Has aceptado la solicitud.', /Aceptada/],
    [
      'Rechazar',
      '/reservas/r1/rechazar',
      'Has rechazado la solicitud. Se ha liberado el importe bloqueado.',
      /Rechazada/,
    ],
  ])('«%s» llama a la API y la tarjeta cambia de estado', async (name, path, message, state) => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const fetchMock = mockApi({ sent: [], received: [reservation({ id: 'r1' })] });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    await user.click(await screen.findByRole('button', { name: /Taladro percutor Bosch/ }));
    await user.click(screen.getByRole('button', { name }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Taladro percutor Bosch/ })).toHaveAccessibleName(
      state,
    );
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(String(post?.[0])).toMatch(new RegExp(`${path}$`));
  });
});

// Bug #747: al aceptar o rechazar, la solicitud se actualiza entera con la respuesta de la API y la
// lista se vuelve a pedir (al aceptar, la API rechaza sola las que se solapan).
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
describe('tras aceptar o rechazar se actualiza toda la solicitud (bug #747)', () => {
  const RIDER_DELIVERY = {
    mode: 'rider' as const,
    slot: null,
    pickupPoint: null,
    fee: '5.00',
    deliveryNeighborhood: 'Sants',
    deliveryAddress: null,
    ownerAddress: null,
  };
  const OVERLAPPING = reservation({
    id: 'r2',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    renter: { id: 'u3', username: 'carla' },
  });

  it('al aceptar se completa con la lista y las solapadas pasan a «Rechazada»', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const pending = reservation({
      id: 'r1',
      delivery: RIDER_DELIVERY,
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    // El POST devuelve solo el detalle (`detailOf`); la segunda lista, sin rider a menos de 24 h, ya
    // trae `canOfferDelivery`.
    const accepted = reservation({ id: 'r1', status: 'paid', delivery: RIDER_DELIVERY });
    const acceptedInList = { ...accepted, canOfferDelivery: true };
    const lists = [
      { sent: [], received: [pending, OVERLAPPING] },
      { sent: [], received: [acceptedInList, { ...OVERLAPPING, status: 'rejected' as const }] },
    ];
    let gets = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (init?.method === 'POST') return Response.json(detailOf(accepted));
      if (String(input).endsWith('/usuarios/me/reservas')) {
        return Response.json(lists[Math.min(gets++, lists.length - 1)]);
      }
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');
    // Las dos son del mismo objeto y las mismas fechas: la primera es la de bruno (r1).
    const [first] = await screen.findAllByRole('button', { name: /Taladro percutor Bosch/ });
    await user.click(first);
    await user.click(screen.getByRole('button', { name: 'Aceptar' }));

    expect(await screen.findByRole('button', { name: 'Ofrecer otra entrega' })).toBeVisible();
    // La de carla, que se solapaba, ya sale «Rechazada» sin recargar la página.
    expect(
      await screen.findByRole('button', { name: /Taladro percutor Bosch.*Rechazada/ }),
    ).toBeInTheDocument();
    expect(gets).toBe(2);
  });
});

// Entrega de la solicitud en «Mis solicitudes» (US-05.01, #282): pantalla 9 del wireframe.
describe('entrega en Mis solicitudes (US-05.01, #282)', () => {
  const RIDER = {
    mode: 'rider' as const,
    slot: null,
    pickupPoint: null,
    fee: '5.00',
    deliveryNeighborhood: 'Sants',
    deliveryAddress: 'Carrer de Sants, 140',
    ownerAddress: null,
  };

  async function openCard(item: Reservation, role: 'sent' | 'received') {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ReservationCard reservation={item} role={role} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: /Taladro percutor Bosch/ }));
  }

  it('con rider: desglose con la entrega, hora, tarifa y dirección para el arrendatario', async () => {
    await openCard(reservation({ delivery: RIDER }), 'sent');

    expect(
      screen.getByText(/^Alquiler: 15,00\s*€ · Entrega: 5,00\s*€ · Total: 20,00\s*€$/u),
    ).toBeVisible();
    expect(screen.getByText(/^Entrega por rider · Lo antes posible · 5,00\s*€$/u)).toBeVisible();
    expect(screen.getByText('A: Carrer de Sants, 140 (Sants)')).toBeVisible();
  });

  it('el propietario ve la hora y el barrio, nunca la dirección de entrega', async () => {
    await openCard(
      reservation({ delivery: { ...RIDER, slot: '09:00-11:00', deliveryAddress: null } }),
      'received',
    );

    expect(screen.getByText(/^Entrega por rider · 09:00 – 11:00 · 5,00\s*€$/u)).toBeVisible();
    expect(screen.getByText('Barrio de entrega: Sants')).toBeVisible();
    expect(screen.queryByText(/Carrer de Sants/)).not.toBeInTheDocument();
  });

  it('recoger en casa: aviso mientras está pendiente y la dirección al aceptarla', async () => {
    const home = { ...RIDER, mode: 'home' as const, fee: null, deliveryNeighborhood: null };

    await openCard(reservation({ delivery: { ...home, deliveryAddress: null } }), 'sent');
    expect(
      screen.getByText(
        'Recoger en casa del propietario · La dirección se mostrará cuando acepten la solicitud.',
      ),
    ).toBeVisible();
  });

  it('recoger en casa aceptada enseña la dirección del propietario', async () => {
    await openCard(
      reservation({
        status: 'accepted',
        delivery: {
          ...RIDER,
          mode: 'home',
          fee: null,
          deliveryNeighborhood: null,
          deliveryAddress: null,
          ownerAddress: 'Carrer del Sol, 8',
        },
      }),
      'sent',
    );

    expect(screen.getByText('Recoger en casa del propietario · Carrer del Sol, 8')).toBeVisible();
  });

  it('punto de recogida: el punto elegido', async () => {
    await openCard(
      reservation({
        delivery: {
          ...RIDER,
          mode: 'pickup_point',
          fee: null,
          deliveryNeighborhood: null,
          deliveryAddress: null,
          pickupPoint: {
            id: 'p1',
            name: 'Biblioteca Jaume Fuster',
            address: 'Plaça de Lesseps, 20-22',
            neighborhood: 'Gràcia',
          },
        },
      }),
      'received',
    );

    expect(
      screen.getByText('Punto de recogida: Biblioteca Jaume Fuster · Plaça de Lesseps, 20-22'),
    ).toBeVisible();
  });

  it('las solicitudes anteriores a la historia no muestran entrega', async () => {
    await openCard(reservation({ delivery: null }), 'sent');

    expect(screen.queryByText(/Entrega por rider|Recoger en casa|Punto de recogida/)).toBeNull();
  });
});

describe('«Ver entrega» en Mis solicitudes (US-05.02, #67)', () => {
  it('aparece en las reservas pagadas, en curso y finalizadas, enviadas o recibidas', async () => {
    const user = userEvent.setup();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [
        reservation({ id: 'paid', status: 'paid' }),
        reservation({ id: 'pending', item: { id: 'i2', title: 'Escalera plegable' } }),
      ],
      received: [
        reservation({
          id: 'finished',
          item: { id: 'i3', title: 'Tienda de campaña' },
          status: 'finished',
        }),
        reservation({
          id: 'accepted',
          item: { id: 'i4', title: 'Proyector' },
          status: 'accepted',
        }),
      ],
    });

    renderRoute('/mis-solicitudes');

    for (const title of [
      'Taladro percutor Bosch',
      'Escalera plegable',
      'Tienda de campaña',
      'Proyector',
    ]) {
      await user.click(await screen.findByRole('button', { name: new RegExp(title) }));
    }
    const links = screen.getAllByRole('link', { name: 'Ver entrega' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/entregas/paid',
      '/entregas/finished',
    ]);
  });
});

// US-05.03 (#641): con la reserva cancelada, el propietario puede tener el objeto en el armario.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
describe('«Ver entrega» en canceladas con el objeto en el armario (US-05.03, #641)', () => {
  const delivery = {
    mode: 'pickup_point' as const,
    slot: null,
    pickupPoint: {
      id: 'p1',
      name: 'Biblioteca Jaume Fuster',
      address: 'Plaça de Lesseps, 20-22',
      neighborhood: 'Gràcia',
    },
    fee: null,
    deliveryNeighborhood: null,
    deliveryAddress: null,
    ownerAddress: null,
  };
  const cancelled = (id: string, title: string, overrides: Partial<Reservation> = {}) =>
    reservation({
      id,
      item: { id: `item-${id}`, title },
      status: 'cancelled',
      delivery,
      ...overrides,
    });

  it('solo en «Recibidas» y solo si la API dice que hay algo que recoger (lockerToCollect)', async () => {
    const user = userEvent.setup();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      // En «Enviadas» no lo manda la API, pero aunque llegara no es quien lo recoge.
      sent: [cancelled('sent', 'Escalera plegable', { lockerToCollect: true })],
      received: [
        cancelled('inside', 'Bicicleta de montaña talla M', { lockerToCollect: true }),
        // Cancelada ya pagada y con penalización, pero sin nada en el armario (la tienda del seed).
        cancelled('nothing-inside', 'Tienda de campaña', {
          lockerToCollect: false,
          cancellation: {
            by: { id: 'u2', username: 'bruno' },
            at: '2026-12-13T09:00:00.000Z',
            penaltyPercent: 35,
            penaltyAmount: '7.00',
            refundAmount: '13.00',
          },
        }),
        // Sin el campo (API anterior a #646): tampoco.
        cancelled('no-field', 'Proyector'),
      ],
    });

    renderRoute('/mis-solicitudes');

    for (const title of [
      'Escalera plegable',
      'Bicicleta de montaña talla M',
      'Tienda de campaña',
      'Proyector',
    ]) {
      await user.click(await screen.findByRole('button', { name: new RegExp(title) }));
    }
    const links = screen.getAllByRole('link', { name: 'Ver entrega' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/entregas/inside']);
  });
});

// Lista y detalle en pantallas anchas (decisión de Kai, 20/11). Generado con asistencia de IA (Claude).
describe('Mis solicitudes con lista y detalle (pantallas anchas)', () => {
  function wideScreen(matches = true) {
    const listeners = new Set<() => void>();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches,
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      })),
    );
  }

  afterEach(() => vi.unstubAllGlobals());

  it('elige la primera y enseña su detalle a la derecha; al pulsar otra, cambia', async () => {
    wideScreen();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [reservation({ id: 'sent', item: { id: 'i1', title: 'Bicicleta de paseo' } })],
      received: [reservation({ id: 'received' })],
    });
    const user = userEvent.setup();

    renderRoute('/mis-solicitudes');

    const bici = await screen.findByRole('button', { name: /Bicicleta de paseo/ });
    expect(bici).toHaveAttribute('aria-pressed', 'true');
    const detail = screen.getByRole('region', { name: 'Solicitud elegida' });
    expect(within(detail).getByText('Propietario: ana')).toBeInTheDocument();
    expect(within(detail).queryByRole('button', { name: /Bicicleta de paseo/ })).toBeNull();

    const taladro = screen.getByRole('button', { name: /Taladro percutor Bosch/ });
    await user.click(taladro);

    expect(taladro).toHaveAttribute('aria-pressed', 'true');
    expect(bici).toHaveAttribute('aria-pressed', 'false');
    expect(within(detail).getByText('Solicitada por: bruno')).toBeInTheDocument();
    // Una recibida pendiente se acepta o rechaza desde el detalle.
    expect(within(detail).getByRole('button', { name: 'Aceptar' })).toBeInTheDocument();
  });

  it('sin solicitudes enseña los dos mensajes y ningún detalle', async () => {
    wideScreen();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: [] });

    renderRoute('/mis-solicitudes');

    expect(await screen.findByText('No tienes solicitudes.')).toBeInTheDocument();
    expect(screen.getByText('Todavía no has recibido solicitudes.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Solicitud elegida' })).toBeNull();
  });

  it('en pantallas estrechas sigue con el detalle desplegable', async () => {
    wideScreen(false);
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: [reservation()] });

    renderRoute('/mis-solicitudes');

    expect(await screen.findByRole('button', { name: /Taladro percutor Bosch/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('region', { name: 'Solicitud elegida' })).toBeNull();
  });

  // Desde un aviso de la campana (US-06.03, #481): «?solicitud=<id>» abre esa solicitud.
  // Generado con asistencia de IA (Claude) – pendiente de revisión
  const FROM_BELL = {
    sent: [reservation({ id: 'sent', item: { id: 'i1', title: 'Bicicleta de paseo' } })],
    received: [
      reservation({ id: 'received' }),
      reservation({
        id: 'rejected',
        item: { id: 'i2', title: 'Escalera plegable' },
        status: 'rejected',
      }),
    ],
  };

  function mockFresh(data: () => { sent: Reservation[]; received: Reservation[] }) {
    return vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(withIdleStream(() => Response.json(data())));
  }

  it('con «?solicitud» elige esa, y al llegar a otra la cambia y vuelve a pedir la lista', async () => {
    wideScreen();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    let data = { ...FROM_BELL };
    const fetchMock = mockFresh(() => data);

    const { router } = renderRoute('/mis-solicitudes?pestana=recibidas&solicitud=rejected');

    expect(await screen.findByRole('button', { name: /Escalera plegable/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Una que aún no estaba en la lista: acaba de llegar.
    data = {
      ...FROM_BELL,
      received: [
        reservation({ id: 'nueva', item: { id: 'i9', title: 'Proyector Full HD' } }),
        ...FROM_BELL.received,
      ],
    };
    await act(() => router.navigate('/mis-solicitudes?pestana=recibidas&solicitud=nueva'));

    expect(await screen.findByRole('button', { name: /Proyector Full HD/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // La lista, dos veces; el canal de tiempo real (mejora #754) abre su propia petición.
    expect(
      fetchMock.mock.calls.filter(([url]) => !String(url).endsWith('/eventos/stream')),
    ).toHaveLength(2);
  });

  it('si la solicitud del aviso ya no está, elige la primera, como siempre', async () => {
    wideScreen();
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockFresh(() => FROM_BELL);

    renderRoute('/mis-solicitudes?solicitud=no-existe');

    expect(await screen.findByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('en pantallas estrechas sale desplegada y a la vista, aunque se hubiera plegado', async () => {
    wideScreen(false);
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockFresh(() => FROM_BELL);
    const scrolled: (string | null)[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      scrolled.push(this.textContent);
    };
    const user = userEvent.setup();

    const { router } = renderRoute('/mis-solicitudes?solicitud=rejected');

    const card = () => screen.getByRole('button', { name: /Escalera plegable/ });
    expect(await screen.findByRole('button', { name: /Escalera plegable/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    // Bug #652: el scroll va en un useEffect, que React puede ejecutar en una tarea posterior a la
    // que pinta la tarjeta (en el CI lento, después de que findByRole ya haya terminado): se espera.
    // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/12/2026
    await waitFor(() => expect(scrolled).toEqual([expect.stringContaining('Escalera plegable')]));

    await user.click(card());
    expect(card()).toHaveAttribute('aria-expanded', 'false');
    await act(() => router.navigate('/mis-solicitudes?solicitud=rejected'));
    expect(card()).toHaveAttribute('aria-expanded', 'true');

    // jsdom no lo tiene: se deja como estaba.
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });
});

describe('Recibidas: pendientes primero (US-04.08, #539)', () => {
  const titles = (region: HTMLElement) =>
    within(region)
      .getAllByRole('button')
      .map((button) => button.textContent ?? '');

  function received() {
    return [
      reservation({
        id: 'fin',
        item: { id: 'i1', title: 'Objeto terminado' },
        status: 'finished',
        createdAt: '2026-12-06T10:00:00Z',
      }),
      reservation({
        id: 'late',
        item: { id: 'i2', title: 'Pendiente tardia' },
        expiresAt: '2099-01-03T10:00:00Z',
      }),
      reservation({
        id: 'paid',
        item: { id: 'i3', title: 'Objeto pagado' },
        status: 'paid',
      }),
      reservation({
        id: 'soon',
        item: { id: 'i4', title: 'Pendiente urgente' },
        expiresAt: '2099-01-02T10:00:00Z',
      }),
    ];
  }

  it('ordena Recibidas y muestra el aviso en plural', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: received() });
    renderRoute('/mis-solicitudes');

    const region = await screen.findByRole('region', { name: 'Recibidas' });
    const order = titles(region).map((text) =>
      ['Pendiente urgente', 'Pendiente tardia', 'Objeto pagado', 'Objeto terminado'].findIndex(
        (title) => text.includes(title),
      ),
    );
    expect(order).toEqual([0, 1, 2, 3]);
    expect(within(region).getByText('Tienes 2 solicitudes por responder.')).toBeInTheDocument();
  });

  it('con una pendiente, el aviso va en singular', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({ sent: [], received: received().filter((item) => item.id !== 'late') });
    renderRoute('/mis-solicitudes');

    expect(await screen.findByText('Tienes 1 solicitud por responder.')).toBeInTheDocument();
  });

  it('sin pendientes no sale el aviso y Enviadas no lo lleva', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockReservations({
      sent: [reservation({ id: 's', item: { id: 'x', title: 'Enviada pendiente' } })],
      received: received().filter((item) => item.status !== 'pending'),
    });
    renderRoute('/mis-solicitudes');

    await screen.findByRole('region', { name: 'Recibidas' });
    expect(screen.queryByText(/por responder/)).not.toBeInTheDocument();
  });

  // Kai, PR #543: en pantalla ancha, al responder la primera el detalle no salta a la siguiente.
  describe('en pantallas anchas', () => {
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

    afterEach(() => vi.unstubAllGlobals());

    it('ordena Recibidas y muestra el aviso', async () => {
      wide();
      localStorage.setItem('rentit.session', JSON.stringify(SESSION));
      mockReservations({ sent: [], received: received() });
      renderRoute('/mis-solicitudes');

      const region = await screen.findByRole('region', { name: 'Recibidas' });
      const texts = titles(region);
      expect(texts[0]).toContain('Pendiente urgente');
      expect(texts[1]).toContain('Pendiente tardia');
      expect(texts[2]).toContain('Objeto pagado');
      expect(texts[3]).toContain('Objeto terminado');
      expect(within(region).getByText('Tienes 2 solicitudes por responder.')).toBeInTheDocument();
    });

    it('al aceptar la primera pendiente, el detalle sigue en ella y no salta a la siguiente', async () => {
      wide();
      localStorage.setItem('rentit.session', JSON.stringify(SESSION));
      const data = { sent: [], received: received().filter((item) => item.status === 'pending') };
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
        init?.method === 'POST'
          ? Response.json(reservation({ id: 'soon', status: 'accepted' }))
          : Response.json(data),
      );
      const user = userEvent.setup();
      renderRoute('/mis-solicitudes');

      const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
      expect(within(detail).getAllByText(/Pendiente urgente/).length).toBeGreaterThan(0);
      await user.click(within(detail).getByRole('button', { name: 'Aceptar' }));

      expect(await within(detail).findByText('Has aceptado la solicitud.')).toBeInTheDocument();
      expect(within(detail).getAllByText(/Pendiente urgente/).length).toBeGreaterThan(0);
      expect(within(detail).queryByText(/Pendiente tardia/)).toBeNull();
      expect(within(detail).queryByRole('button', { name: 'Aceptar' })).toBeNull();
    });

    it('«Enviadas» no se reordena', async () => {
      wide();
      localStorage.setItem('rentit.session', JSON.stringify(SESSION));
      mockReservations({
        sent: [
          reservation({
            id: 's1',
            item: { id: 'a', title: 'Enviada terminada' },
            status: 'finished',
          }),
          reservation({ id: 's2', item: { id: 'b', title: 'Enviada pendiente' } }),
        ],
        received: [],
      });
      renderRoute('/mis-solicitudes');

      const region = await screen.findByRole('region', { name: 'Enviadas' });
      const texts = titles(region);
      expect(texts[0]).toContain('Enviada terminada');
      expect(texts[1]).toContain('Enviada pendiente');
    });
  });
});

// Mejora #754: «Mis solicitudes» se actualiza sola con el canal de tiempo real. Generado con asistencia
// de IA – revisado por Max, 14/12/2026.
describe('Actualización en vivo (mejora #754)', () => {
  const NUEVA = reservation({
    id: 'nueva',
    item: { id: 'i9', title: 'Proyector Full HD' },
    renter: { id: 'u3', username: 'carla' },
  });
  const VIEJA = reservation({ id: 'vieja', item: { id: 'i1', title: 'Bicicleta de paseo' } });

  // Cada lista que devuelve la API, en orden; la última se repite. El canal lo lleva el test.
  function mockLive(lists: { sent: Reservation[]; received: Reservation[] }[]) {
    const stream = sseResponse();
    let gets = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/eventos/stream')) return stream.response;
      const list = lists[Math.min(gets, lists.length - 1)];
      gets += 1;
      return list instanceof Response ? list : Response.json(list);
    });
    return { stream, fetchMock };
  }

  const reservationGets = (fetchMock: ReturnType<typeof mockLive>['fetchMock']) =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/usuarios/me/reservas')).length;

  it('una solicitud nueva aparece en «Recibidas» sin recargar y sin volver al esqueleto', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { stream } = mockLive([
      { sent: [], received: [VIEJA] },
      { sent: [], received: [NUEVA, VIEJA] },
    ]);
    renderRoute('/mis-solicitudes');
    expect((await screen.findAllByText('Bicicleta de paseo'))[0]).toBeVisible();

    stream.send('id: 1\nevent: notificacion.nueva\ndata: {"unreadCount":1}\n\n');

    expect((await screen.findAllByText('Proyector Full HD'))[0]).toBeVisible();
    expect(screen.getAllByText('Bicicleta de paseo')[0]).toBeVisible();
    expect(screen.queryByText('Cargando tus solicitudes…')).not.toBeInTheDocument();
  });

  it('un cambio de estado de una reserva se ve en la lista', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { stream } = mockLive([
      { sent: [reservation({ id: 's1', status: 'pending' })], received: [] },
      { sent: [reservation({ id: 's1', status: 'rejected' })], received: [] },
    ]);
    renderRoute('/mis-solicitudes');
    await screen.findAllByText('Taladro percutor Bosch');
    expect(screen.queryByText('Rechazada')).toBeNull();

    stream.send('id: 1\nevent: entrega.estado\ndata: {"reservationId":"s1"}\n\n');

    expect(await screen.findAllByText('Rechazada')).not.toHaveLength(0);
  });

  it('un evento que no afecta a la lista no la vuelve a pedir', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { stream, fetchMock } = mockLive([{ sent: [], received: [VIEJA] }]);
    renderRoute('/mis-solicitudes');
    await screen.findAllByText('Bicicleta de paseo');
    const initial = reservationGets(fetchMock);

    stream.send('id: 1\nevent: mensaje.nuevo\ndata: {}\n\n');
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));

    expect(reservationGets(fetchMock)).toBe(initial);
  });

  it('si la actualización falla se queda la lista y no sale ningún error', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { stream, fetchMock } = mockLive([
      { sent: [], received: [VIEJA] },
      Response.json({ error: 'Error interno.' }, { status: 500 }) as never,
    ]);
    renderRoute('/mis-solicitudes');
    await screen.findAllByText('Bicicleta de paseo');

    stream.send('id: 1\nevent: notificacion.nueva\ndata: {}\n\n');
    await waitFor(() => expect(reservationGets(fetchMock)).toBe(2));

    expect(screen.getAllByText('Bicicleta de paseo')[0]).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('en la vista ancha conserva la solicitud elegida aunque llegue una nueva por delante', async () => {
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
    const { stream } = mockLive([
      { sent: [], received: [VIEJA] },
      { sent: [], received: [NUEVA, VIEJA] },
    ]);
    renderRoute('/mis-solicitudes');
    expect(await screen.findByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    stream.send('id: 1\nevent: notificacion.nueva\ndata: {}\n\n');

    expect(await screen.findByRole('button', { name: /Proyector Full HD/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /Bicicleta de paseo/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    vi.unstubAllGlobals();
  });
  // La tarjeta desplegada, el formulario abierto y lo escrito no se pierden al llegar un evento:
  // las tarjetas no se vuelven a montar. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  const ACTIVE = reservation({
    id: 'curso',
    status: 'in_progress',
    canOpenIncident: true,
    item: { id: 'i5', title: 'Escalera plegable' },
  });

  async function openIncidentForm(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /Escalera plegable/ }));
    await user.click(screen.getByRole('button', { name: 'Abrir incidencia' }));
    await user.type(screen.getByLabelText('Descripción'), 'El rider no ha venido');
  }

  it('con la tarjeta desplegada y el formulario abierto, un evento no los cierra ni borra lo escrito', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { stream, fetchMock } = mockLive([
      { sent: [ACTIVE], received: [VIEJA] },
      { sent: [ACTIVE], received: [NUEVA, VIEJA] },
    ]);
    const user = userEvent.setup();
    renderRoute('/mis-solicitudes');
    await openIncidentForm(user);

    stream.send('id: 1\nevent: notificacion.nueva\ndata: {}\n\n');
    await waitFor(() => expect(reservationGets(fetchMock)).toBe(2));
    expect((await screen.findAllByText('Proyector Full HD'))[0]).toBeVisible();

    expect(screen.getByLabelText('Descripción')).toHaveValue('El rider no ha venido');
    expect(screen.getByRole('button', { name: /Escalera plegable/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('en la vista ancha, el formulario del detalle abierto sobrevive a un evento', async () => {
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
    const { stream, fetchMock } = mockLive([
      { sent: [ACTIVE], received: [VIEJA] },
      { sent: [ACTIVE], received: [NUEVA, VIEJA] },
    ]);
    const user = userEvent.setup();
    renderRoute('/mis-solicitudes');
    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    await user.click(within(detail).getByRole('button', { name: 'Abrir incidencia' }));
    await user.type(within(detail).getByLabelText('Descripción'), 'Llegó roto');

    stream.send('id: 1\nevent: notificacion.nueva\ndata: {}\n\n');
    await waitFor(() => expect(reservationGets(fetchMock)).toBe(2));
    await screen.findByRole('button', { name: /Proyector Full HD/ });

    expect(within(detail).getByLabelText('Descripción')).toHaveValue('Llegó roto');
    vi.unstubAllGlobals();
  });
});
