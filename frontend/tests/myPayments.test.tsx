// «Mis pagos» (US-07.02, #657): criterios de #73, wireframe docs/wireframes/US-07.02-mis-pagos y
// contrato de #73. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentRecord } from '../src/services/paymentHistoryService';
import * as downloadFile from '../src/utils/downloadFile';
import { renderRoute } from './renderRoute';

const SESSION_KEY = 'rentit.session';

const ANA = {
  token: 'token-de-ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const RIDER = {
  token: 'token-de-pau',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: {
    id: 'r1',
    username: 'pau.rider',
    email: 'pau@ejemplo.com',
    role: 'user',
    isRider: true,
    riderStatus: 'approved',
  },
};

function payment(overrides: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    kind: 'rental',
    id: 'p1',
    reservationId: 'res-1',
    item: { id: 'o1', title: 'Taladro percutor Bosch' },
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    paidAt: '2026-12-10T18:32:05.000Z',
    reservationStatus: 'paid',
    rentalAmount: '24.00',
    deliveryAmount: '4.50',
    totalAmount: '28.50',
    deposit: { amount: '50.00', status: 'held' },
    deliveryRefundAmount: null,
    cancellation: null,
    ...overrides,
  };
}

// Ya vienen del más reciente al más antiguo, como los devuelve la API.
const PAYMENTS: PaymentRecord[] = [
  payment(),
  payment({
    id: 'p2',
    reservationId: 'res-2',
    item: { id: 'o2', title: 'Tienda de campaña 4 plazas' },
    startDate: '2026-12-05',
    endDate: '2026-12-08',
    paidAt: '2026-11-28T09:10:00.000Z',
    reservationStatus: 'cancelled',
    rentalAmount: '36.00',
    deliveryAmount: '0.00',
    totalAmount: '36.00',
    deposit: { amount: '30.00', status: 'released' },
    cancellation: { penaltyAmount: '18.00', refundAmount: '18.00' },
  }),
  payment({
    id: 'p3',
    reservationId: 'res-3',
    item: { id: 'o3', title: 'Carro de la compra plegable' },
    startDate: '2026-11-02',
    endDate: '2026-11-03',
    paidAt: '2026-10-30T12:00:00.000Z',
    reservationStatus: 'finished',
    rentalAmount: '4.00',
    deliveryAmount: '0.00',
    totalAmount: '4.00',
    deposit: null,
  }),
];

type Handler = (url: string) => Response | Promise<Response>;

// Lo que no es de esta pantalla responde como una API vacía: la campana, el perfil y «Mis solicitudes».
function mockApi(payments: Handler = () => Response.json(PAYMENTS)) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/usuarios/me/pagos')) return payments(url);
    if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
    if (url.endsWith('/notificaciones')) return Response.json({ notifications: [], unread: 0 });
    if (url.endsWith('/eventos/stream')) return new Response('', { status: 204 });
    if (/\/usuarios\/(u1|r1)$/.test(url)) {
      const isRider = url.endsWith('/r1');
      return Response.json({
        id: isRider ? 'r1' : 'u1',
        username: isRider ? 'pau.rider' : 'ana',
        bio: null,
        photo: null,
        memberSince: '2026-10-18T10:00:00.000Z',
        rating: { average: null, count: 0 },
        items: [],
        isOwnProfile: true,
      });
    }
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
}

function paymentCards() {
  return within(screen.getByRole('list')).getAllByRole('listitem');
}

beforeEach(() => localStorage.setItem(SESSION_KEY, JSON.stringify(ANA)));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('«Mis pagos» (US-07.02, #657)', () => {
  // Criterio 1
  // Tarea #782 (US-04.10, #590): generado con asistencia de IA – revisado por Max, 14/12/2026.
  it('una ampliación cobrada sale con el chip «Ampliación», «Días de más» y sin entrega ni fianza', async () => {
    mockApi(() =>
      Response.json([
        payment({
          kind: 'extension',
          id: 'e1',
          startDate: '2026-12-15',
          endDate: '2026-12-16',
          reservationStatus: 'in_progress',
          rentalAmount: '24.00',
          deliveryAmount: '0.00',
          totalAmount: '24.00',
          deposit: null,
        }),
      ]),
    );
    renderRoute('/mis-pagos');

    const [card] = await screen.findAllByRole('listitem');
    expect(within(card).getByText('Ampliación')).toBeInTheDocument();
    expect(within(card).getByText('Días de más')).toBeInTheDocument();
    expect(within(card).getByText('Total')).toBeInTheDocument();
    expect(within(card).getAllByText(/24,00/)).toHaveLength(2);
    expect(within(card).queryByText('Entrega')).not.toBeInTheDocument();
    expect(within(card).queryByText('Alquiler')).not.toBeInTheDocument();
    expect(within(card).queryByText(/fianza/i)).not.toBeInTheDocument();
    expect(within(card).queryByText(/recibo/i)).not.toBeInTheDocument();
  });

  it('el pago del alquiler no lleva el chip «Ampliación»', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    const cards = await screen.findAllByRole('listitem');
    expect(within(cards[0]).queryByText('Ampliación')).not.toBeInTheDocument();
    expect(within(cards[0]).getByText('Entrega')).toBeInTheDocument();
  });

  it('desde «Mi perfil», «Mis pagos» lleva a la lista de pagos', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/usuarios/u1');

    await user.click(await screen.findByRole('link', { name: 'Mis pagos' }));

    expect(router.state.location.pathname).toBe('/mis-pagos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis pagos' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Taladro percutor Bosch' })).toBeInTheDocument();
  });

  it('un rider no ve «Mis pagos» en su perfil, porque no alquila', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(RIDER));
    mockApi();
    renderRoute('/usuarios/r1');

    expect(await screen.findByRole('button', { name: 'Editar perfil' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mis pagos' })).not.toBeInTheDocument();
  });

  it('el perfil de otra persona no tiene «Mis pagos»', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/usuarios/u2')) {
        return Response.json({
          id: 'u2',
          username: 'bruno',
          bio: null,
          photo: null,
          memberSince: '2026-10-18T10:00:00.000Z',
          rating: { average: null, count: 0 },
          items: [],
          isOwnProfile: false,
        });
      }
      return Response.json({ notifications: [], unread: 0 });
    });
    renderRoute('/usuarios/u2');

    expect(await screen.findByRole('heading', { level: 1, name: 'bruno' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mis pagos' })).not.toBeInTheDocument();
  });

  it('sin sesión, /mis-pagos lleva a «Iniciar sesión»', async () => {
    localStorage.clear();
    const fetchMock = mockApi();
    const { router } = renderRoute('/mis-pagos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/usuarios/me/pagos'))).toBe(
      false,
    );
  });

  it('pide los pagos con el token de la sesión', async () => {
    const fetchMock = mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/usuarios/me/pagos'));
    expect(call?.[1]).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer token-de-ana' },
    });
  });

  it('enseña los pagos en el orden de la API, del más reciente al más antiguo', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      'Taladro percutor Bosch',
      'Tienda de campaña 4 plazas',
      'Carro de la compra plegable',
    ]);
  });

  // Criterio 2
  it('cada pago muestra el objeto, las fechas, el alquiler, la entrega, el total y la fianza', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    const card = within(paymentCards()[0]);
    expect(card.getByText('20–22 dic. 2026')).toBeInTheDocument();
    expect(card.getByText(/Pagado el/)).toHaveTextContent('Pagado el 10 dic. 2026');
    expect(card.getByText('Pagada')).toBeInTheDocument();
    expect(card.getByText('Alquiler').nextElementSibling).toHaveTextContent('24,00 €');
    expect(card.getByText('Entrega').nextElementSibling).toHaveTextContent('4,50 €');
    expect(card.getByText('Total').nextElementSibling).toHaveTextContent('28,50 €');
    expect(card.getByText(/Fianza:/)).toHaveTextContent('Fianza: 50,00 € · Retenida');
    // Sin cancelar no hay penalización ni reembolso.
    expect(card.queryByText('Penalización')).not.toBeInTheDocument();
    expect(card.queryByText('Reembolso')).not.toBeInTheDocument();
  });

  it('sin fianza dice «Sin fianza»', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Carro de la compra plegable' });
    const card = within(paymentCards()[2]);
    expect(card.getByText('Sin fianza')).toBeInTheDocument();
    expect(card.getByText('Finalizada')).toBeInTheDocument();
  });

  it('la fianza cobrada de un alquiler largo sale como «Retenida», como en «Mis solicitudes»', async () => {
    mockApi(() => Response.json([payment({ deposit: { amount: '80.00', status: 'collected' } })]));
    renderRoute('/mis-pagos');

    expect(await screen.findByText(/Fianza:/)).toHaveTextContent('Fianza: 80,00 € · Retenida');
  });

  // Criterio 3
  it('en las reservas canceladas se ven la penalización y el reembolso', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Tienda de campaña 4 plazas' });
    const card = within(paymentCards()[1]);
    expect(card.getByText('Cancelada')).toBeInTheDocument();
    expect(card.getByText('Penalización').nextElementSibling).toHaveTextContent('18,00 €');
    expect(card.getByText('Reembolso').nextElementSibling).toHaveTextContent('18,00 €');
    expect(card.getByText(/Fianza:/)).toHaveTextContent('Fianza: 30,00 € · Liberada');
  });

  it('si se devolvió la tarifa del rider al elegir otra entrega, lo dice', async () => {
    mockApi(() => Response.json([payment({ deliveryRefundAmount: '4.50' })]));
    renderRoute('/mis-pagos');

    expect(
      await screen.findByText('Te devolvimos 4,50 € de la entrega por rider.'),
    ).toBeInTheDocument();
  });

  // Criterio 4
  it('sin pagos se muestra «Todavía no has hecho ningún pago.»', async () => {
    mockApi(() => Response.json([]));
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-pagos');

    expect(await screen.findByText('Todavía no has hecho ningún pago.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Buscar objetos' }));
    expect(router.state.location.pathname).toBe('/buscar');
  });

  it('pulsar un pago abre su solicitud en «Enviadas» de «Mis solicitudes»', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-pagos');

    await user.click(await screen.findByRole('link', { name: 'Tienda de campaña 4 plazas' }));

    expect(router.state.location.pathname).toBe('/mis-solicitudes');
    expect(router.state.location.search).toBe('?pestana=enviadas&solicitud=res-2');
  });

  it('mientras carga, lo anuncia al lector de pantalla', async () => {
    let answer: (response: Response) => void = () => {};
    mockApi(() => new Promise<Response>((resolve) => (answer = resolve)));
    renderRoute('/mis-pagos');

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando tus pagos…');
    answer(Response.json(PAYMENTS));
    expect(await screen.findByRole('link', { name: 'Taladro percutor Bosch' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus pagos…')).not.toBeInTheDocument();
  });

  it('si falla, avisa y «Reintentar» vuelve a pedirlos', async () => {
    let fail = true;
    mockApi(() =>
      fail ? Response.json({ error: 'Error interno.' }, { status: 500 }) : Response.json(PAYMENTS),
    );
    const user = userEvent.setup();
    renderRoute('/mis-pagos');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus pagos. Inténtalo de nuevo más tarde.',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: 'Taladro percutor Bosch' })).toBeInTheDocument();
  });

  it('sin conexión, dice que no se puede conectar', async () => {
    mockApi(() => {
      throw new TypeError('Failed to fetch');
    });
    renderRoute('/mis-pagos');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede conectar con el servidor. Inténtalo más tarde.',
    );
  });

  it('con la sesión caducada (401), cierra la sesión y lleva a «Iniciar sesión»', async () => {
    mockApi(() => Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 }));
    const { router } = renderRoute('/mis-pagos');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('«Mi perfil» vuelve al perfil', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-pagos');

    await user.click(await screen.findByRole('link', { name: 'Volver a Mi perfil' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/usuarios/u1'));
  });
});

// Tarea #762 (US-07.03, #594): «Descargar recibo». Generado con asistencia de IA – revisado por Max, 14/12/2026
describe('«Descargar recibo» (US-07.03, #594)', () => {
  const RECEIPT_ERROR = 'No se ha podido generar el recibo. Inténtalo de nuevo.';

  // Responde a /pagos/<id>/recibo con el handler y deja el resto como la API vacía.
  function mockWithReceipt(receipt: Handler) {
    const base = mockApi();
    base.mockImplementation(async (input) => {
      const url = String(input);
      if (/\/pagos\/[^/]+\/recibo$/.test(url)) return receipt(url);
      if (url.endsWith('/usuarios/me/pagos')) return Response.json(PAYMENTS);
      if (url.endsWith('/usuarios/me/reservas')) return Response.json({ sent: [], received: [] });
      if (url.endsWith('/notificaciones')) return Response.json({ notifications: [], unread: 0 });
      if (url.endsWith('/eventos/stream')) return new Response('', { status: 204 });
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });
    return base;
  }

  const pdf = () => new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } });

  it('cada tarjeta tiene su botón «Descargar recibo»', async () => {
    mockApi();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    for (const card of paymentCards()) {
      expect(within(card).getByRole('button', { name: 'Descargar recibo' })).toBeEnabled();
    }
  });

  it('pide el recibo de ese pago y lo guarda como recibo-rentit-<REF>.pdf', async () => {
    const fetchMock = mockWithReceipt(pdf);
    const save = vi.spyOn(downloadFile, 'downloadBlob').mockImplementation(() => {});
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Tienda de campaña 4 plazas' });
    await user.click(within(paymentCards()[1]).getByRole('button', { name: 'Descargar recibo' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/pagos/p2/recibo'));
    expect(call?.[1]).toMatchObject({ headers: { Authorization: 'Bearer token-de-ana' } });
    expect(save.mock.calls[0][1]).toBe('recibo-rentit-P2.pdf');
    expect(await save.mock.calls[0][0].text()).toBe('%PDF-1.4');
    // Pulsar el botón no abre «Mis solicitudes»: el enlace que cubre la tarjeta no se lleva el clic.
    expect(router.state.location.pathname).toBe('/mis-pagos');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('la referencia son los 8 primeros caracteres del id en mayúsculas', async () => {
    const fetchMock = mockWithReceipt(pdf);
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/usuarios/me/pagos')) {
        return Response.json([payment({ id: '1b2c3d4e-0000-4000-8000-000000000001' })]);
      }
      if (url.endsWith('/recibo')) return pdf();
      return Response.json({ notifications: [], unread: 0 });
    });
    const save = vi.spyOn(downloadFile, 'downloadBlob').mockImplementation(() => {});
    const user = userEvent.setup();
    renderRoute('/mis-pagos');

    await user.click(await screen.findByRole('button', { name: 'Descargar recibo' }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][1]).toBe('recibo-rentit-1B2C3D4E.pdf');
  });

  it('mientras descarga, solo esa tarjeta pasa a «Descargando…», desactivado', async () => {
    let answer: (response: Response) => void = () => {};
    mockWithReceipt(() => new Promise<Response>((resolve) => (answer = resolve)));
    const save = vi.spyOn(downloadFile, 'downloadBlob').mockImplementation(() => {});
    const user = userEvent.setup();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    await user.click(within(paymentCards()[0]).getByRole('button', { name: 'Descargar recibo' }));

    const busy = within(paymentCards()[0]).getByRole('button', { name: 'Descargando…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(
      within(paymentCards()[1]).getByRole('button', { name: 'Descargar recibo' }),
    ).toBeEnabled();

    answer(pdf());
    expect(
      await within(paymentCards()[0]).findByRole('button', { name: 'Descargar recibo' }),
    ).toBeEnabled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('si falla, el mensaje sale solo en esa tarjeta y se puede reintentar', async () => {
    let fail = true;
    mockWithReceipt(() =>
      fail ? Response.json({ error: 'Error interno.' }, { status: 500 }) : pdf(),
    );
    const save = vi.spyOn(downloadFile, 'downloadBlob').mockImplementation(() => {});
    const user = userEvent.setup();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    await user.click(within(paymentCards()[0]).getByRole('button', { name: 'Descargar recibo' }));

    expect(await within(paymentCards()[0]).findByRole('alert')).toHaveTextContent(RECEIPT_ERROR);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(within(paymentCards()[1]).queryByRole('alert')).not.toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    const retry = within(paymentCards()[0]).getByRole('button', { name: 'Descargar recibo' });
    expect(retry).toBeEnabled();

    fail = false;
    await user.click(retry);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sin conexión también enseña el mensaje del recibo', async () => {
    mockWithReceipt(() => {
      throw new TypeError('Failed to fetch');
    });
    const user = userEvent.setup();
    renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    await user.click(within(paymentCards()[0]).getByRole('button', { name: 'Descargar recibo' }));

    expect(await within(paymentCards()[0]).findByRole('alert')).toHaveTextContent(RECEIPT_ERROR);
  });

  it('con la sesión caducada (401) cierra la sesión y lleva a «Iniciar sesión»', async () => {
    mockWithReceipt(() => Response.json({ error: 'Tu sesión ha caducado.' }, { status: 401 }));
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-pagos');

    await screen.findByRole('link', { name: 'Taladro percutor Bosch' });
    await user.click(within(paymentCards()[0]).getByRole('button', { name: 'Descargar recibo' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});
