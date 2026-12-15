// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 03/11/2026
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RentalRequest, type RentalItem } from '../src/components/RentalRequest';
import { RentalFlow } from './rentalFlow';
import { AuthContext } from '../src/context/authContextValue';
import { requestRental } from '../src/services/rentalService';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const ITEM: RentalItem = { id: 'item-1', title: 'Taladro percutor Bosch', pricePerDay: 5 };

// Respuesta 201 de POST /api/reservas según el contrato de #120.
const RENTAL = {
  id: 'reserva-1',
  item: { id: 'item-1', title: 'Taladro percutor Bosch' },
  startDate: '2026-11-04',
  endDate: '2026-11-06',
  totalPrice: '15.00',
  status: 'pending' as const,
  renter: { id: 'u1', username: 'ana' },
  owner: { id: 'u2', username: 'bruno' },
  createdAt: '2026-11-01T12:00:00.000Z',
};

type Handler = () => Response | Promise<Response>;

// Opciones de entrega del objeto (GET /objetos/:id/entrega, US-05.01): ofrece los tres modos.
const DELIVERY_OPTIONS = {
  modes: { home: true, rider: true, pickupPoint: true },
  pickupPoints: [],
  slots: ['09:00-11:00'],
};

// Sin demanda en el calendario (US-04.07, #312).
const NO_DEMAND = { days: [], pendingRequests: 0, bookedDays: [] };

// GET /reservas/disponibilidad (#204) lo responde `onAvailability` (por defecto, libre); las
// opciones de entrega (US-05.01), DELIVERY_OPTIONS, y la demanda del calendario sale vacía; el resto,
// que es el POST /reservas, `handler`. Así ni la demanda ni la entrega gastan las respuestas del POST.
function mockFetch(
  handler: Handler = () => Response.json(RENTAL, { status: 201 }),
  onAvailability: Handler = () => Response.json({ available: true }),
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/reservas/disponibilidad')) return onAvailability();
    if (url.includes('/entrega?')) return Response.json(DELIVERY_OPTIONS);
    if (url.includes('/demanda')) return Response.json(NO_DEMAND);
    return handler();
  });
}

// Las llamadas a la API sin las de la demanda del calendario (US-04.07, #312).
function withoutDemand(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(([url]) => !String(url).includes('/demanda'));
}

// Las llamadas a POST /reservas, sin las consultas de disponibilidad.
function postCalls(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
}

function renderRentalRequest() {
  const onRequested = vi.fn();
  const onSessionExpired = vi.fn();
  const clearSession = vi.fn();
  render(
    <AuthContext.Provider value={{ session: SESSION, saveSession: vi.fn(), clearSession }}>
      <RentalFlow item={ITEM} onRequested={onRequested} onSessionExpired={onSessionExpired} />
    </AuthContext.Provider>,
  );
  return { onRequested, onSessionExpired, clearSession };
}

// Escribe la tarjeta de prueba que se acepta (pago al solicitar, US-07.01 #286).
function fillCard() {
  fireEvent.change(screen.getByLabelText('Número de tarjeta'), {
    target: { value: '4242 4242 4242 4242' },
  });
  fireEvent.change(screen.getByLabelText('Caducidad'), { target: { value: '12/30' } });
  fireEvent.change(screen.getByLabelText('CVC'), { target: { value: '123' } });
}

// En el paso «Entrega» (US-05.01) elige «Recoger en casa del propietario» y pasa al resumen.
async function chooseHomeDelivery(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('radio', { name: 'Recoger en casa del propietario' }));
  await user.click(screen.getByRole('button', { name: 'Continuar' }));
}

// Elige fechas válidas, elige la entrega, escribe la tarjeta y pulsa «Confirmar y enviar solicitud».
async function confirmRequest(user: ReturnType<typeof userEvent.setup>) {
  await chooseAvailableDates('04/11/2026', '06/11/2026');
  await user.click(requestButton());
  await chooseHomeDelivery(user);
  fillCard();
  await user.click(screen.getByRole('button', { name: 'Confirmar y enviar solicitud' }));
}

function chooseDates(startDate: string, endDate: string) {
  fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: startDate } });
  fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: endDate } });
}

// Elige las fechas y espera a que la API diga que están libres.
async function chooseAvailableDates(startDate: string, endDate: string) {
  chooseDates(startDate, endDate);
  await waitFor(() => expect(requestButton()).toBeEnabled());
}

function requestButton() {
  return screen.getByRole('button', { name: 'Solicitar alquiler' });
}

function dayButton(name: string) {
  return screen.getByRole('button', { name });
}

function pressedDays() {
  return within(screen.getByRole('grid'))
    .getAllByRole('button', { pressed: true })
    .map((day) => day.getAttribute('aria-label'));
}

beforeEach(() => {
  // Solo se finge la fecha: «hoy» es el 1 de noviembre de 2026.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 1, 12, 0));
  mockFetch();
});

afterEach(() => vi.useRealTimers());

describe('solicitar un alquiler (US-04.01, #121)', () => {
  it('sin fechas pide elegirlas y no deja solicitar', () => {
    renderRentalRequest();

    expect(screen.getByRole('heading', { name: 'Elige las fechas' })).toBeInTheDocument();
    expect(screen.getByText('Elige las fechas para ver el precio.')).toBeInTheDocument();
    expect(requestButton()).toBeDisabled();
    // Hoy es el día 1: el mes actual es el primero que se puede ver.
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    expect(dayButton('1 de noviembre de 2026')).toBeEnabled();
  });

  it('muestra el precio del periodo y activa «Solicitar alquiler» si las fechas están libres', async () => {
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    expect(screen.getByText(/3 días × 5,00 € =/)).toBeInTheDocument();
    expect(screen.getByText('15,00 €')).toBeInTheDocument();
    await waitFor(() => expect(requestButton()).toBeEnabled());
    expect(screen.getByRole('status')).toHaveTextContent('Fechas disponibles');
  });

  it('no deja que la fecha de fin sea anterior a la de inicio', () => {
    renderRentalRequest();

    chooseDates('06/11/2026', '04/11/2026');

    expect(screen.getByLabelText('Fecha de fin')).toHaveAccessibleDescription(
      'La fecha de fin no puede ser anterior a la fecha de inicio.',
    );
    expect(screen.getByText('Elige las fechas para ver el precio.')).toBeInTheDocument();
    expect(requestButton()).toBeDisabled();
  });

  it('no deja empezar antes de hoy', () => {
    renderRentalRequest();

    chooseDates('30/10/2026', '02/11/2026');

    expect(screen.getByLabelText('Fecha de inicio')).toHaveAccessibleDescription(
      'La fecha de inicio no puede ser anterior a hoy.',
    );
    expect(requestButton()).toBeDisabled();
  });

  it('con las fechas libres, «Solicitar alquiler» pasa al resumen y al pago sin enviar nada', async () => {
    const fetchMock = mockFetch();
    const user = userEvent.setup();
    renderRentalRequest();

    await chooseAvailableDates('04/11/2026', '06/11/2026');
    await user.click(requestButton());
    await chooseHomeDelivery(user);

    expect(screen.getByRole('heading', { name: 'Tu solicitud' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pago' })).toBeInTheDocument();
    const summary = screen.getByText('Desde').closest('dl');
    expect(summary).not.toBeNull();
    const details = within(summary as HTMLElement);
    expect(details.getByText('miércoles, 4 de noviembre de 2026')).toBeInTheDocument();
    expect(details.getByText(/viernes, 6 de noviembre de 2026/)).toBeInTheDocument();
    expect(details.getByText('Importe del alquiler (3 días)')).toBeInTheDocument();
    // Sin fianza, el total es el alquiler.
    expect(details.getAllByText('15,00 €')).toHaveLength(2);
    expect(screen.getByText('Taladro percutor Bosch')).toBeInTheDocument();
    // «Cambiar» vuelve a la ficha para elegir otras fechas.
    expect(details.getByRole('link', { name: 'Cambiar las fechas' })).toHaveAttribute(
      'href',
      '/objetos/item-1',
    );
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it('el panel empieza con las fechas con las que se vuelve de «Confirmar y pagar»', async () => {
    render(
      <AuthContext.Provider
        value={{ session: SESSION, saveSession: vi.fn(), clearSession: vi.fn() }}
      >
        <RentalRequest
          item={ITEM}
          initialDates={{ startDate: '2026-11-04', endDate: '2026-11-06' }}
          onContinue={vi.fn()}
          onSessionExpired={vi.fn()}
        />
      </AuthContext.Provider>,
    );

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('04/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('06/11/2026');
    await waitFor(() => expect(requestButton()).toBeEnabled());
  });
  it('al confirmar crea la solicitud con el token y avisa a quien la usa', async () => {
    const fetchMock = mockFetch();
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);

    expect(onRequested).toHaveBeenCalledWith(RENTAL);
    const [[url, init]] = postCalls(fetchMock);
    expect(String(url)).toMatch(/\/reservas$/);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token-de-prueba' });
    expect(JSON.parse(String(init?.body))).toEqual({
      itemId: 'item-1',
      startDate: '2026-11-04',
      endDate: '2026-11-06',
      confirmationTokenId: 'ctoken_simulado',
      deliveryMode: 'home',
    });
  });

  it('si las fechas ya no están disponibles lo dice con un enlace para elegir otras', async () => {
    mockFetch(() =>
      Response.json(
        { error: 'El objeto no está disponible en esas fechas.', field: 'startDate' },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('El objeto no está disponible en esas fechas.');
    expect(within(alert).getByRole('link', { name: 'Elegir otras fechas' })).toHaveAttribute(
      'href',
      '/objetos/item-1',
    );
    expect(onRequested).not.toHaveBeenCalled();
  });
  it('si ya hay una solicitud igual pendiente se queda en el resumen con el aviso', async () => {
    mockFetch(() =>
      Response.json(
        { error: 'Ya tienes una solicitud pendiente para estas fechas.' },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya tienes una solicitud pendiente para estas fechas.',
    );
    expect(screen.getByRole('heading', { name: 'Tu solicitud' })).toBeInTheDocument();
    expect(onRequested).not.toHaveBeenCalled();
  });

  it('muestra el error de la API si el objeto es tuyo', async () => {
    mockFetch(() =>
      Response.json({ error: 'No puedes alquilar tu propio objeto.' }, { status: 403 }),
    );
    const user = userEvent.setup();
    renderRentalRequest();

    await confirmRequest(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No puedes alquilar tu propio objeto.',
    );
  });

  it('si la API rechaza una fecha lo dice con el enlace para elegir otras', async () => {
    mockFetch(() =>
      Response.json(
        { error: 'La fecha de inicio no puede ser anterior a hoy.', field: 'startDate' },
        { status: 400 },
      ),
    );
    const user = userEvent.setup();
    renderRentalRequest();

    await confirmRequest(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('La fecha de inicio no puede ser anterior a hoy.');
    expect(within(alert).getByRole('link', { name: 'Elegir otras fechas' })).toBeInTheDocument();
  });

  // Bug #742: Stripe no cobra menos de 0,50 €; antes salía «La pasarela de pago no responde».
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('si el total no llega al mínimo de Stripe lo dice con el enlace para elegir otras fechas', async () => {
    mockFetch(() =>
      Response.json(
        {
          error: 'El importe mínimo que se puede pagar es de 0,50 €: elige más días.',
          field: 'endDate',
        },
        { status: 400 },
      ),
    );
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'El importe mínimo que se puede pagar es de 0,50 €: elige más días.',
    );
    expect(within(alert).getByRole('link', { name: 'Elegir otras fechas' })).toBeInTheDocument();
    expect(onRequested).not.toHaveBeenCalled();
  });
  it('si falla el envío se queda en el resumen para reintentar', async () => {
    mockFetch(() => Response.json({ error: 'Ha ocurrido un error inesperado.' }, { status: 500 }));
    const user = userEvent.setup();
    renderRentalRequest();

    await confirmRequest(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
    expect(screen.getByRole('button', { name: 'Confirmar y enviar solicitud' })).toBeEnabled();
  });

  it('con la sesión caducada la borra y avisa para volver al login', async () => {
    mockFetch(() => Response.json({ error: 'Sesión no válida' }, { status: 401 }));
    const user = userEvent.setup();
    const { clearSession, onRequested, onSessionExpired } = renderRentalRequest();

    await confirmRequest(user);

    await vi.waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(onSessionExpired).toHaveBeenCalled();
    expect(onRequested).not.toHaveBeenCalled();
  });
});

describe('requestRental (#121)', () => {
  it('hace POST /reservas con el token', async () => {
    const fetchMock = mockFetch(() => Response.json(RENTAL, { status: 201 }));

    await expect(
      requestRental(
        'token-de-prueba',
        { itemId: 'item-1', startDate: '2026-11-04', endDate: '2026-11-06', deliveryMode: 'home' },
        'ctoken_simulado',
      ),
    ).resolves.toEqual(RENTAL);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/reservas$/);
    // Pago al solicitar (US-07.01, #286): va el método de pago, nunca el número de la tarjeta.
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      itemId: 'item-1',
      startDate: '2026-11-04',
      endDate: '2026-11-06',
      deliveryMode: 'home',
      confirmationTokenId: 'ctoken_simulado',
    });
  });
});

describe('cambios de la revisión de #203', () => {
  it('desactiva «Confirmar y enviar solicitud» mientras se envía', async () => {
    let respond: (response: Response) => void = () => {};
    mockFetch(() => new Promise<Response>((resolve) => (respond = resolve)));
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);

    expect(screen.getByRole('button', { name: 'Procesando el pago…' })).toBeDisabled();

    respond(Response.json(RENTAL, { status: 201 }));
    await vi.waitFor(() => expect(onRequested).toHaveBeenCalledWith(RENTAL));
  });
  it('al volver a pulsar, el error del envío anterior desaparece', async () => {
    let attempt = 0;
    mockFetch(() =>
      ++attempt === 1
        ? Response.json({ error: 'Tu tarjeta ha sido rechazada.' }, { status: 402 })
        : Response.json(RENTAL, { status: 201 }),
    );
    const user = userEvent.setup();
    const { onRequested } = renderRentalRequest();

    await confirmRequest(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu tarjeta ha sido rechazada.');

    await user.click(screen.getByRole('button', { name: 'Confirmar y enviar solicitud' }));

    await vi.waitFor(() => expect(onRequested).toHaveBeenCalledWith(RENTAL));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('con la sesión caducada reactiva el botón aunque siga en pantalla', async () => {
    mockFetch(() => Response.json({ error: 'Sesión no válida' }, { status: 401 }));
    const user = userEvent.setup();
    const { clearSession } = renderRentalRequest();

    await confirmRequest(user);

    await vi.waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Confirmar y enviar solicitud' })).toBeEnabled();
  });
});

describe('consulta de disponibilidad (criterio 3 de US-04.01, #204)', () => {
  it('con las dos fechas válidas pregunta a la API y espera la respuesta', async () => {
    let respond: (response: Response) => void = () => {};
    const fetchMock = mockFetch(
      undefined,
      () => new Promise<Response>((resolve) => (respond = resolve)),
    );
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    expect(screen.getByText('Comprobando disponibilidad…')).toBeInTheDocument();
    expect(requestButton()).toBeDisabled();
    const [url, init] = withoutDemand(fetchMock)[0];
    expect(String(url)).toMatch(
      /\/reservas\/disponibilidad\?itemId=item-1&startDate=2026-11-04&endDate=2026-11-06$/,
    );
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token-de-prueba' });

    respond(Response.json({ available: true }));
    await waitFor(() => expect(requestButton()).toBeEnabled());
    expect(screen.queryByText('Comprobando disponibilidad…')).not.toBeInTheDocument();
  });

  it('no pregunta mientras las fechas no son válidas', () => {
    const fetchMock = mockFetch();
    renderRentalRequest();

    chooseDates('06/11/2026', '04/11/2026');

    expect(withoutDemand(fetchMock)).toHaveLength(0);
  });

  it('si las fechas están ocupadas lo avisa y no deja solicitar', async () => {
    mockFetch(undefined, () => Response.json({ available: false }));
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
    expect(requestButton()).toBeDisabled();
  });

  it('ignora la respuesta de unas fechas anteriores si el usuario las cambia', async () => {
    const pending: ((response: Response) => void)[] = [];
    mockFetch(undefined, () => new Promise<Response>((resolve) => pending.push(resolve)));
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');
    fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: '08/11/2026' } });
    await waitFor(() => expect(pending).toHaveLength(2));

    // Llega primero la respuesta nueva (libre) y después la antigua (ocupada).
    pending[1](Response.json({ available: true }));
    await waitFor(() => expect(requestButton()).toBeEnabled());
    // Tarea #759: se espera a que el componente lea la respuesta antigua, no un tiempo fijo.
    // Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
    const stale = Response.json({ available: false });
    const staleRead = new Promise<void>((done) => {
      const read = stale.json.bind(stale);
      stale.json = () => read().finally(done);
    });
    await act(async () => {
      pending[0](stale);
      await staleRead;
    });

    expect(requestButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la API rechaza una fecha al consultar, la marca en su campo', async () => {
    mockFetch(undefined, () =>
      Response.json(
        { error: 'La fecha de inicio no puede ser anterior a hoy.', field: 'startDate' },
        { status: 400 },
      ),
    );
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    await waitFor(() =>
      expect(screen.getByLabelText('Fecha de inicio')).toHaveAccessibleDescription(
        'La fecha de inicio no puede ser anterior a hoy.',
      ),
    );
    expect(requestButton()).toBeDisabled();
  });

  it('si el objeto ya no está publicado muestra el error de la API', async () => {
    mockFetch(undefined, () =>
      Response.json({ error: 'No hemos encontrado este objeto.' }, { status: 404 }),
    );
    renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos encontrado este objeto.');
    expect(requestButton()).toBeDisabled();
  });

  it('con la sesión caducada al consultar borra la sesión', async () => {
    mockFetch(undefined, () => Response.json({ error: 'Sesión no válida' }, { status: 401 }));
    const { clearSession, onSessionExpired } = renderRentalRequest();

    chooseDates('04/11/2026', '06/11/2026');

    await waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(onSessionExpired).toHaveBeenCalled();
  });
});

describe('calendario de fechas', () => {
  it('el primer clic pone el inicio y el segundo el fin, y calcula el precio', async () => {
    const fetchMock = mockFetch();
    const user = userEvent.setup();
    renderRentalRequest();

    await user.click(dayButton('4 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('04/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('');
    expect(dayButton('4 de noviembre de 2026')).toHaveAttribute('aria-pressed', 'true');
    expect(withoutDemand(fetchMock)).toHaveLength(0);

    await user.click(dayButton('6 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('06/11/2026');
    expect(pressedDays()).toEqual([
      '4 de noviembre de 2026',
      '5 de noviembre de 2026',
      '6 de noviembre de 2026',
    ]);
    expect(screen.getByText(/3 días × 5,00 € =/)).toHaveTextContent('15,00 €');
    await waitFor(() => expect(requestButton()).toBeEnabled());
    expect(String(withoutDemand(fetchMock)[0][0])).toMatch(
      /startDate=2026-11-04&endDate=2026-11-06$/,
    );
  });

  it('un clic anterior al inicio mientras se elige el fin empieza de nuevo con esa fecha', async () => {
    const user = userEvent.setup();
    renderRentalRequest();

    await user.click(dayButton('10 de noviembre de 2026'));
    await user.click(dayButton('4 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('04/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('');
    expect(pressedDays()).toEqual(['4 de noviembre de 2026']);
  });

  it('con el rango completo, otro clic empieza un rango nuevo', async () => {
    const user = userEvent.setup();
    renderRentalRequest();

    await user.click(dayButton('4 de noviembre de 2026'));
    await user.click(dayButton('6 de noviembre de 2026'));
    await user.click(dayButton('20 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('20/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('');
    expect(pressedDays()).toEqual(['20 de noviembre de 2026']);
    expect(screen.getByText('Elige las fechas para ver el precio.')).toBeInTheDocument();
  });

  it('dos clics en el mismo día son un alquiler de un día', async () => {
    const user = userEvent.setup();
    renderRentalRequest();

    await user.click(dayButton('4 de noviembre de 2026'));
    await user.click(dayButton('4 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('04/11/2026');
    expect(screen.getByText(/1 día × 5,00 € =/)).toHaveTextContent('5,00 €');
    await waitFor(() => expect(requestButton()).toBeEnabled());
  });

  it('los días pasados están desactivados y hoy está marcado', async () => {
    vi.setSystemTime(new Date(2026, 10, 10, 12, 0));
    const user = userEvent.setup();
    renderRentalRequest();

    expect(dayButton('9 de noviembre de 2026')).toBeDisabled();
    expect(dayButton('10 de noviembre de 2026')).toBeEnabled();
    expect(dayButton('10 de noviembre de 2026')).toHaveAttribute('aria-current', 'date');

    await user.click(dayButton('9 de noviembre de 2026'));
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('');
  });

  it('cambia de mes con las flechas, anuncia el mes y conserva el rango entre meses', async () => {
    const user = userEvent.setup();
    renderRentalRequest();
    const previous = screen.getByRole('button', { name: 'Mes anterior' });
    const next = screen.getByRole('button', { name: 'Mes siguiente' });
    expect(screen.getByText('noviembre de 2026')).toHaveAttribute('aria-live', 'polite');

    await user.click(dayButton('28 de noviembre de 2026'));
    await user.click(next);

    expect(screen.getByText('diciembre de 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '28 de noviembre de 2026' })).toBeNull();
    expect(previous).toBeEnabled();

    await user.click(dayButton('2 de diciembre de 2026'));

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('28/11/2026');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('02/12/2026');
    expect(pressedDays()).toEqual(['1 de diciembre de 2026', '2 de diciembre de 2026']);

    previous.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByText('noviembre de 2026')).toBeInTheDocument();
    expect(previous).toBeDisabled();
    // El botón pulsado se ha desactivado: el foco no se pierde.
    expect(next).toHaveFocus();
  });

  it('la semana empieza en lunes, con las iniciales en español', () => {
    renderRentalRequest();

    const headers = within(screen.getByRole('grid')).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual([
      'L',
      'M',
      'X',
      'J',
      'V',
      'S',
      'D',
    ]);
    expect(headers[0]).toHaveAccessibleName('lunes');
    // El 1 de noviembre de 2026 es domingo: último hueco de la primera semana.
    const firstWeek = within(screen.getByRole('grid')).getAllByRole('row')[1];
    expect(firstWeek.lastElementChild).toHaveTextContent('1');
    expect(firstWeek.firstElementChild).toBeEmptyDOMElement();
  });

  it('una fecha escrita se enseña en el calendario', () => {
    renderRentalRequest();

    fireEvent.change(screen.getByLabelText('Fecha de inicio'), {
      target: { value: '10/03/2030' },
    });

    expect(screen.getByText('marzo de 2030')).toBeInTheDocument();
    expect(dayButton('10 de marzo de 2030')).toHaveAttribute('aria-pressed', 'true');
  });

  it('solo valida la fecha cuando está completa', () => {
    renderRentalRequest();
    const start = screen.getByLabelText('Fecha de inicio');

    fireEvent.change(start, { target: { value: '31/02' } });
    expect(start).not.toHaveAttribute('aria-invalid');

    fireEvent.change(start, { target: { value: '31/02/2030' } });
    expect(start).toHaveAttribute('aria-invalid', 'true');
    expect(start).toHaveAccessibleDescription('Esa fecha no existe.');
    expect(requestButton()).toBeDisabled();
  });

  it('pone las barras al escribir y completa la fecha al salir del campo', async () => {
    const user = userEvent.setup();
    renderRentalRequest();
    const start = screen.getByLabelText('Fecha de inicio');

    await user.type(start, '10032030');
    expect(start).toHaveValue('10/03/2030');

    await user.clear(start);
    await user.type(start, '1/3/2030');
    expect(start).toHaveValue('1/3/2030');
    await user.tab();
    expect(start).toHaveValue('01/03/2030');
  });

  it('con una fecha de inicio pasada escrita, el clic empieza de nuevo', async () => {
    const user = userEvent.setup();
    renderRentalRequest();

    fireEvent.change(screen.getByLabelText('Fecha de inicio'), {
      target: { value: '30/10/2026' },
    });
    await user.click(dayButton('4 de noviembre de 2026'));

    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('04/11/2026');
    expect(screen.getByLabelText('Fecha de inicio')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('');
  });

  it('se navega con las flechas, cruzando de mes, y nunca hasta un día pasado', async () => {
    vi.setSystemTime(new Date(2026, 10, 25, 12, 0));
    const user = userEvent.setup();
    renderRentalRequest();
    const today = dayButton('25 de noviembre de 2026');

    // Un solo día entra en el orden de tabulación.
    expect(today).toHaveAttribute('tabindex', '0');
    expect(dayButton('26 de noviembre de 2026')).toHaveAttribute('tabindex', '-1');

    today.focus();
    await user.keyboard('{ArrowLeft}');
    expect(today).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(dayButton('26 de noviembre de 2026')).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByText('diciembre de 2026')).toBeInTheDocument();
    expect(dayButton('3 de diciembre de 2026')).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('03/12/2026');

    await user.keyboard('{PageUp}');
    expect(screen.getByText('noviembre de 2026')).toBeInTheDocument();
    expect(dayButton('25 de noviembre de 2026')).toHaveFocus();
  });
});
