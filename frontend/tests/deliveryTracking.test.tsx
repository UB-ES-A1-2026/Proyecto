// Generado con asistencia de IA (Claude)
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryTracking } from '../src/services/deliveryTrackingService';
import { renderRoute } from './renderRoute';
import {
  apiTracking,
  ASSIGNED_RETURN_TRIP,
  pickupTracking,
  returnTrip,
  riderReturnTracking,
  sseResponse,
  tracking,
} from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

type Reply = () => Response | Promise<Response>;

const NO_PHOTOS = { photos: [], confirmedAt: null, canEdit: false };

// Simula la API: el GET del seguimiento, las acciones y el canal de tiempo real.
function mockApi({
  get,
  patch,
  post,
  renew,
  requestReturn,
  cancelReturn,
  advanceReturn,
  renewReturn,
  stream = () => sseResponse().response,
}: {
  get: Reply;
  patch?: Reply;
  post?: Reply;
  renew?: Reply;
  // Devolución con rider (US-05.10, tarea #771): POST y DELETE de «/vuelta».
  requestReturn?: Reply;
  cancelReturn?: Reply;
  // Tarea #776 (US-10.05): «/vuelta/estado» (el rider) y «/vuelta/codigo» (el propietario).
  advanceReturn?: Reply;
  renewReturn?: Reply;
  stream?: Reply;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/eventos/stream')) return stream();
    // Las fotos del estado (US-09.02) se prueban en deliveryPhotos.test.tsx: aquí, ninguna.
    if (url.includes('/fotos')) return Response.json({ delivery: NO_PHOTOS });
    if (init?.method === 'POST' && url.endsWith('/vuelta/estado') && advanceReturn) {
      return advanceReturn();
    }
    if (init?.method === 'POST' && url.endsWith('/vuelta/codigo') && renewReturn) {
      return renewReturn();
    }
    // Las acciones de la API de T13 (#288): el rider con «/estado», el arrendatario con «/recibida»
    // (las dos cambian la entrega) y «/devuelta».
    if (init?.method === 'POST' && /\/(estado|recibida)$/.test(url) && patch) return patch();
    if (init?.method === 'POST' && url.endsWith('/devuelta') && post) return post();
    if (init?.method === 'POST' && url.endsWith('/codigo') && renew) return renew();
    if (init?.method === 'POST' && url.endsWith('/vuelta') && requestReturn) return requestReturn();
    if (init?.method === 'DELETE' && url.endsWith('/vuelta') && cancelReturn) return cancelReturn();
    return get();
  });
}

// GET: las lecturas del seguimiento. CAMBIO: «/estado» y «/recibida». DEVUELTA: «/devuelta».
// VUELTA: «/vuelta» (pedir o cancelar el rider de la devolución, US-05.10).
function calls(
  fetchMock: ReturnType<typeof mockApi>,
  kind: 'GET' | 'CAMBIO' | 'DEVUELTA' | 'VUELTA',
) {
  return fetchMock.mock.calls.filter(([url, init]) => {
    const path = String(url);
    if (path.endsWith('/eventos/stream') || path.includes('/fotos')) return false;
    if (kind === 'GET') return (init?.method ?? 'GET') === 'GET';
    if (kind === 'CAMBIO') return /\/(estado|recibida)$/.test(path);
    if (kind === 'VUELTA') return path.endsWith('/vuelta');
    return path.endsWith('/devuelta');
  });
}

function json(data: DeliveryTracking) {
  return () => Response.json(apiTracking(data));
}

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('Seguimiento de la entrega (US-05.02, #67)', () => {
  it('el arrendatario ve los estados con su hora y su código de entrega', async () => {
    mockApi({ get: json(tracking()) });

    renderRoute('/entregas/r1');

    expect(
      await screen.findByRole('heading', { name: 'Entrega de Taladro percutor Bosch' }),
    ).toBeVisible();
    expect(
      screen.getByText('18–20 nov. 2026 · Entrega por rider · Lo antes posible · Alquiler: Pagada'),
    ).toBeVisible();
    const steps = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringMatching(/^✔Asignada \(hecho\) · 18\/11\/2026, \d{2}:02$/),
      expect.stringMatching(/^✔Recogida \(hecho\) · 18\/11\/2026, \d{2}:30$/),
      expect.stringMatching(/^●En camino \(estado actual\) · 18\/11\/2026, \d{2}:41$/),
      '○Entregada (pendiente)',
    ]);
    expect(steps[2]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('482 193')).toBeVisible();
    expect(screen.getByText(/Enséñaselo al rider cuando te dé el objeto/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Volver a Mis solicitudes' })).toHaveAttribute(
      'href',
      '/mis-solicitudes',
    );
    expect(await screen.findByText('● Actualizado al momento')).toBeVisible();
    // Su único botón es pedir otro código si el rider lo bloquea; los pasos los marca el rider.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Generar un código nuevo',
    ]);
  });

  it('si el código se bloquea, el arrendatario genera uno nuevo y deja de ver el anterior', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(tracking()),
      renew: json(tracking({ deliveryCode: '905117' })),
    });

    renderRoute('/entregas/r1');
    expect(await screen.findByText('482 193')).toBeVisible();
    expect(screen.getByText('¿El rider te dice que el código se ha bloqueado?')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Generar un código nuevo' }));

    expect(await screen.findByText('905 117')).toBeVisible();
    expect(screen.queryByText('482 193')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Hemos generado un código nuevo. El anterior ya no vale.',
    );
    const renewCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/codigo'));
    expect(renewCalls).toHaveLength(1);
    expect(String(renewCalls[0][0])).toBe('http://localhost:3000/api/entregas/r1/codigo');
    expect(renewCalls[0][1]?.method).toBe('POST');
  });

  it('sin rider no se ofrece generar un código nuevo', async () => {
    mockApi({ get: json(pickupTracking()) });

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('button', { name: 'Ya tengo el objeto' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Generar un código nuevo' }),
    ).not.toBeInTheDocument();
  });

  it('el propietario ve los mismos estados, pero sin código ni botones', async () => {
    mockApi({ get: json(tracking({ role: 'owner', deliveryCode: null })) });

    renderRoute('/entregas/r1');

    expect(await screen.findByText(/Arrendatario: bruno · Alquiler: Pagada/)).toBeVisible();
    expect(screen.queryByText(/Tu código de entrega/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // US-04.05 (#406): si se cancela con el rider ya asignado, nadie puede seguir con la entrega.
  it('una reserva cancelada dice que se ha cancelado, sin pasos ni botones', async () => {
    mockApi({
      get: json(
        tracking({
          role: 'rider',
          reservationStatus: 'cancelled',
          deliveryStatus: 'assigned',
          deliveryCode: null,
        }),
      ),
    });

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(
        'Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.',
      ),
    ).toBeVisible();
    expect(screen.getByText(/Alquiler: Cancelada/)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Asignada')).not.toBeInTheDocument();
  });

  it('el rider solo puede marcar el estado siguiente', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(tracking({ role: 'rider', deliveryStatus: 'assigned', deliveryCode: null })),
      patch: json(tracking({ role: 'rider', deliveryStatus: 'picked_up', deliveryCode: null })),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Marcar como Recogida' }));

    expect(await screen.findByRole('button', { name: 'Marcar como En camino' })).toBeVisible();
    const [[url, init]] = calls(fetchMock, 'CAMBIO');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/estado');
    expect(JSON.parse(String(init?.body))).toEqual({ status: 'picked_up' });
    // El rider llega desde sus trabajos, no desde «Mis solicitudes».
    expect(
      screen.queryByRole('link', { name: 'Volver a Mis solicitudes' }),
    ).not.toBeInTheDocument();
  });

  it('si el código se bloquea tras 5 intentos, lo dice en el campo y no recarga', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(tracking({ role: 'rider', deliveryCode: null })),
      // El backend de T13 (#288) responde 409 con field "code" cuando el código está bloqueado.
      patch: () =>
        Response.json(
          { error: 'El código se ha bloqueado tras 5 intentos fallidos.', field: 'code' },
          { status: 409 },
        ),
    });

    renderRoute('/entregas/r1');
    await user.type(await screen.findByLabelText('Código de entrega'), '111111');
    await user.click(screen.getByRole('button', { name: 'Marcar como Entregada' }));

    expect(
      await screen.findByText('El código se ha bloqueado tras 5 intentos fallidos.'),
    ).toBeVisible();
    expect(screen.getByLabelText('Código de entrega')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Este paso ya no está disponible/)).not.toBeInTheDocument();
    expect(calls(fetchMock, 'GET')).toHaveLength(1);
  });

  it('para marcar «Entregada» el rider tiene que escribir el código correcto', async () => {
    const user = userEvent.setup();
    const riderTracking = tracking({ role: 'rider', deliveryCode: null });
    let attempts = 0;
    const fetchMock = mockApi({
      get: json(riderTracking),
      patch: () => {
        attempts += 1;
        return attempts === 1
          ? Response.json(
              {
                error: 'El código no es correcto. Te quedan 4 intentos.',
                field: 'code',
              },
              { status: 400 },
            )
          : Response.json(
              apiTracking({
                ...riderTracking,
                deliveryStatus: 'delivered',
                reservationStatus: 'in_progress',
              }),
            );
      },
    });

    renderRoute('/entregas/r1');
    const button = await screen.findByRole('button', { name: 'Marcar como Entregada' });
    const input = screen.getByLabelText('Código de entrega');

    await user.click(button);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escribe las 6 cifras del código de entrega.',
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(calls(fetchMock, 'CAMBIO')).toHaveLength(0);

    await user.type(input, '111 111');
    await user.click(button);
    expect(
      await screen.findByText('El código no es correcto. Te quedan 4 intentos.'),
    ).toBeVisible();
    expect(screen.getByText(/En camino/).closest('li')).toHaveAttribute('aria-current', 'step');

    await user.clear(input);
    await user.type(input, '482193');
    await user.click(button);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Marcar como/ })).not.toBeInTheDocument(),
    );
    expect(JSON.parse(String(calls(fetchMock, 'CAMBIO')[1][1]?.body))).toEqual({
      status: 'delivered',
      code: '482193',
    });
    // Confirmación clara para el rider, con un botón al menú de sus trabajos (mejora #712).
    expect(
      await screen.findByRole('heading', { name: /Objeto entregado correctamente/ }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Volver a mis trabajos' })).toHaveAttribute(
      'href',
      '/trabajos',
    );
  });

  it('sin rider, «Ya tengo el objeto» pide confirmación y pasa el alquiler a «En curso»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(pickupTracking()),
      patch: json(
        pickupTracking({
          deliveryStatus: 'delivered',
          reservationStatus: 'in_progress',
          history: [
            { status: 'delivered', at: '2026-11-25T08:15:00.000Z' },
            { status: 'in_progress', at: '2026-11-25T08:15:00.000Z' },
          ],
        }),
      ),
    });

    renderRoute('/entregas/r1');
    expect(await screen.findByText('Recógela en: Carrer del Sol, 8, 2.º 1.ª')).toBeVisible();
    expect(screen.getByText(/Recoger en casa del propietario/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Ya tengo el objeto' }));
    let dialog = screen.getByRole('dialog', { name: 'Ya tengo el objeto' });
    expect(within(dialog).getByText('¿Ya tienes el objeto? No se puede deshacer')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'CAMBIO')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Ya tengo el objeto' }));
    dialog = screen.getByRole('dialog', { name: 'Ya tengo el objeto' });
    expect(
      within(dialog).getByText('El alquiler de «Bicicleta de paseo» pasará a «En curso».'),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, ya lo tengo' }));

    expect(await screen.findByRole('button', { name: 'He devuelto el objeto' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [[url, init]] = calls(fetchMock, 'CAMBIO');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/recibida');
    expect(init?.body).toBeUndefined();
    expect(screen.queryByText(/Recógela en/)).not.toBeInTheDocument();
  });

  it('«He devuelto el objeto» finaliza el alquiler, sin «Valorar» por ahora', async () => {
    const user = userEvent.setup();
    const inProgress = pickupTracking({
      deliveryStatus: 'delivered',
      reservationStatus: 'in_progress',
      history: [
        { status: 'delivered', at: '2026-11-25T08:15:00.000Z' },
        { status: 'in_progress', at: '2026-11-25T08:15:00.000Z' },
      ],
    });
    const fetchMock = mockApi({
      get: json(inProgress),
      post: json({
        ...inProgress,
        reservationStatus: 'finished',
        history: [...inProgress.history, { status: 'finished', at: '2026-11-26T18:40:00.000Z' }],
      }),
    });

    renderRoute('/entregas/r1');
    expect(
      await screen.findByText('Cuando se lo hayas devuelto al propietario, márcalo aquí.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'He devuelto el objeto' }));
    const dialog = screen.getByRole('dialog', { name: 'He devuelto el objeto' });
    expect(within(dialog).getByText('¿Has devuelto el objeto? No se puede deshacer')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, lo he devuelto' }));

    expect(await screen.findByText('Alquiler finalizado.')).toBeVisible();
    const [[url]] = calls(fetchMock, 'DEVUELTA');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/devuelta');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/Valorar/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Actualizado al momento/)).not.toBeInTheDocument();
  });

  it('si el estado ya ha cambiado (409), lo explica y enseña el actual', async () => {
    const user = userEvent.setup();
    let current = pickupTracking();
    const fetchMock = mockApi({
      get: () => Response.json(apiTracking(current)),
      patch: () => {
        current = pickupTracking({ deliveryStatus: 'delivered', reservationStatus: 'in_progress' });
        return Response.json(
          { error: 'Este paso ya no está disponible: el estado ha cambiado.' },
          { status: 409 },
        );
      },
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya tengo el objeto' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este paso ya no está disponible: el estado ha cambiado. Te enseñamos el actual.',
    );
    expect(await screen.findByRole('button', { name: 'He devuelto el objeto' })).toBeVisible();
    expect(calls(fetchMock, 'GET')).toHaveLength(2);
  });

  it('otros errores de la acción se enseñan con el mensaje de la API', async () => {
    const user = userEvent.setup();
    mockApi({
      get: json(pickupTracking()),
      patch: () => Response.json({ error: 'No puedes cambiar esta entrega.' }, { status: 403 }),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya tengo el objeto' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No puedes cambiar esta entrega.');
  });

  it.each([404, 403])('con un %s dice que no ha encontrado la entrega', async (status) => {
    mockApi({ get: () => Response.json({ error: 'No encontrada.' }, { status }) });

    renderRoute('/entregas/otra');

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos encontrado esta entrega.');
    expect(screen.getByRole('link', { name: 'Volver a Mis solicitudes' })).toBeVisible();
  });

  // Bug #735: sin pagar, la API responde 409 y no manda la entrega. Generado con asistencia de IA –
  // revisado por Alex, 14/12/2026
  it('con la reserva sin pagar enseña el motivo de la API', async () => {
    mockApi({
      get: () =>
        Response.json(
          { error: 'La entrega empieza cuando la reserva está pagada.' },
          { status: 409 },
        ),
    });

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La entrega empieza cuando la reserva está pagada.',
    );
    expect(screen.getByRole('link', { name: 'Volver a Mis solicitudes' })).toBeVisible();
  });

  it('si la API falla, lo dice', async () => {
    mockApi({ get: () => Response.json({ error: 'Error interno.' }, { status: 500 }) });

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar la entrega. Inténtalo de nuevo más tarde.',
    );
  });

  it('con la sesión caducada vuelve al login', async () => {
    mockApi({ get: () => Response.json({ error: 'Sesión no válida.' }, { status: 401 }) });

    const { router } = renderRoute('/entregas/r1');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('se actualiza solo cuando llega un cambio de esta reserva por el canal', async () => {
    const stream = sseResponse();
    let current = tracking();
    const fetchMock = mockApi({
      get: () => Response.json(apiTracking(current)),
      stream: () => stream.response,
    });

    renderRoute('/entregas/r1');
    await screen.findByText('● Actualizado al momento');

    stream.send('id: b-1\nevent: entrega.estado\ndata: {"reservationId":"otra"}\n\n');
    current = tracking({ deliveryStatus: 'delivered', reservationStatus: 'in_progress' });
    stream.send('id: b-2\nevent: entrega.estado\ndata: {"reservationId":"r1"}\n\n');

    await waitFor(() =>
      expect(screen.getByText('En curso').closest('li')).toHaveAttribute('aria-current', 'step'),
    );
    expect(calls(fetchMock, 'GET')).toHaveLength(2);
    expect(screen.queryByText(/Tu código de entrega/)).not.toBeInTheDocument();

    stream.send('event: resync\ndata: {}\n\n');
    await waitFor(() => expect(calls(fetchMock, 'GET')).toHaveLength(3));
  });

  it('si el canal falla 3 veces seguidas, consulta cada 5 s y lo dice', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = mockApi({
      get: json(tracking()),
      stream: () => new Response(null, { status: 503 }),
    });

    renderRoute('/entregas/r1');
    await screen.findByRole('heading', { name: 'Entrega de Taladro percutor Bosch' });
    await vi.advanceTimersByTimeAsync(3500);

    expect(
      await screen.findByText('○ Sin conexión en tiempo real: se actualiza cada 5 s'),
    ).toBeVisible();
    const before = calls(fetchMock, 'GET').length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls(fetchMock, 'GET').length).toBeGreaterThan(before);
  });
});

// Devolución con rider (US-05.10, #733), según el wireframe aprobado el 14/12. Tarea #771. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
describe('Devolver el objeto con un rider (US-05.10, #733)', () => {
  const PENDING = riderReturnTracking({ returnRequest: null, returnTrip: returnTrip() });
  const ASSIGNED = riderReturnTracking({ returnRequest: null, returnTrip: ASSIGNED_RETURN_TRIP });

  function returnBlock(name: string) {
    return within(screen.getByRole('region', { name }));
  }

  function conflict(error: string): Reply {
    return () => Response.json({ error }, { status: 409 });
  }

  it('el arrendatario ve «Devolver con un rider» con la dirección y la tarifa', async () => {
    mockApi({ get: json(riderReturnTracking()) });

    renderRoute('/entregas/r1');

    const block = within(await screen.findByRole('region', { name: 'Devolver con un rider' }));
    expect(
      block.getByText(
        'Un rider recoge el objeto en Carrer de Verdi, 32, 1.º 2.ª y se lo lleva a ana.',
      ),
    ).toBeVisible();
    expect(
      block.getByText(/Se cobra con la tarjeta del alquiler cuando el rider lo entregue\./),
    ).toHaveTextContent(/^Tarifa: 5,00\s€\./);
    expect(block.getByRole('button', { name: 'Pedir un rider' })).toHaveClass('button-primary');
    // «He devuelto el objeto» sigue debajo, pero como secundario.
    expect(screen.getByRole('button', { name: 'He devuelto el objeto' })).toHaveClass(
      'button-secondary',
    );
  });

  it('sin returnRequest (propietario, otro modo…) no sale el bloque', async () => {
    mockApi({ get: json(riderReturnTracking({ role: 'owner', returnRequest: null })) });

    renderRoute('/entregas/r1');

    expect(await screen.findByText(/Arrendatario: bruno/)).toBeVisible();
    expect(screen.queryByText('Devolver con un rider')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('«Pedir un rider» pide confirmación y pasa a «Buscando rider»', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(riderReturnTracking()),
      requestReturn: () => Response.json(apiTracking(PENDING), { status: 201 }),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Pedir un rider' }));
    let dialog = screen.getByRole('dialog', { name: 'Pedir un rider para devolverlo' });
    expect(within(dialog).getByText('¿Pedimos un rider?')).toBeVisible();
    expect(
      within(dialog).getByText(
        /^Un rider recogerá Máquina de raclette para 6 en Carrer de Verdi, 32, 1\.º 2\.ª y se lo llevará a ana\. Tarifa: 5,00\s€\.$/,
      ),
    ).toBeVisible();
    // «Cancelar» la cierra sin llamar a la API.
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'VUELTA')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Pedir un rider' }));
    dialog = screen.getByRole('dialog', { name: 'Pedir un rider para devolverlo' });
    await user.click(within(dialog).getByRole('button', { name: 'Sí, pedir un rider' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Hemos pedido un rider. Te avisaremos cuando lo acepte.',
    );
    expect(screen.getByRole('status')).toHaveFocus();
    const [[url, init]] = calls(fetchMock, 'VUELTA');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/vuelta');
    expect(init?.method).toBe('POST');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Devolver con un rider')).not.toBeInTheDocument();
    const block = returnBlock('Devolución con rider');
    expect(block.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      '●Buscando rider (estado actual)',
      '○Asignada (pendiente)',
      '○Recogida (pendiente)',
      '○En camino (pendiente)',
      '○Devuelta (pendiente)',
    ]);
    expect(
      block.getByText('Si nadie lo acepta, puedes devolverlo tú y marcar «He devuelto el objeto».'),
    ).toBeVisible();
    expect(block.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Ya no necesito rider',
      'He devuelto el objeto',
    ]);
    // «He devuelto el objeto» ya solo está dentro del bloque.
    expect(screen.getAllByRole('button', { name: 'He devuelto el objeto' })).toHaveLength(1);
    expect(
      screen.queryByText('Cuando se lo hayas devuelto al propietario, márcalo aquí.'),
    ).not.toBeInTheDocument();
  });

  it('«Ya no necesito rider» pide confirmación, la cancela y vuelve el bloque inicial', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(PENDING),
      cancelReturn: json(riderReturnTracking()),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya no necesito rider' }));
    let dialog = screen.getByRole('dialog', { name: '¿Ya no necesitas rider?' });
    expect(within(dialog).getByText('¿Cancelamos el rider?')).toBeVisible();
    expect(
      within(dialog).getByText('El trabajo dejará de estar disponible para los riders.'),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'VUELTA')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Ya no necesito rider' }));
    dialog = screen.getByRole('dialog', { name: '¿Ya no necesitas rider?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sí, cancelar el rider' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Hemos cancelado el rider de la devolución.',
    );
    const [[url, init]] = calls(fetchMock, 'VUELTA');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/vuelta');
    expect(init?.method).toBe('DELETE');
    expect(screen.getByRole('button', { name: 'Pedir un rider' })).toBeVisible();
    expect(screen.queryByText('Devolución con rider')).not.toBeInTheDocument();
  });

  it('«He devuelto el objeto» con la petición pendiente avisa de que la cancela y finaliza', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(PENDING),
      post: json({
        ...PENDING,
        reservationStatus: 'finished',
        returnTrip: null,
        history: [...PENDING.history, { status: 'finished', at: '2026-12-13T18:00:00.000Z' }],
      }),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'He devuelto el objeto' }));
    const dialog = screen.getByRole('dialog', { name: 'He devuelto el objeto' });
    expect(
      within(dialog).getByText(
        'El alquiler de «Máquina de raclette para 6» pasará a «Finalizada». Cancelaremos el rider que habías pedido.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, lo he devuelto' }));

    expect(await screen.findByText('Alquiler finalizado.')).toBeVisible();
    expect(calls(fetchMock, 'DEVUELTA')).toHaveLength(1);
    expect(calls(fetchMock, 'VUELTA')).toHaveLength(0);
  });

  it('sin petición, la ventana de «He devuelto el objeto» no habla del rider', async () => {
    const user = userEvent.setup();
    mockApi({ get: json(riderReturnTracking()) });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'He devuelto el objeto' }));

    expect(
      within(screen.getByRole('dialog', { name: 'He devuelto el objeto' })).getByText(
        'El alquiler de «Máquina de raclette para 6» pasará a «Finalizada».',
      ),
    ).toBeVisible();
  });

  it('con un rider asignado, el arrendatario solo mira: pasos con hora y quién es el rider', async () => {
    mockApi({ get: json(ASSIGNED) });

    renderRoute('/entregas/r1');

    const block = within(await screen.findByRole('region', { name: 'Devolución con rider' }));
    expect(block.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      expect.stringMatching(/^●Asignada \(estado actual\) · 13\/12\/2026, \d{2}:02$/),
      '○Recogida (pendiente)',
      '○En camino (pendiente)',
      '○Devuelta (pendiente)',
    ]);
    expect(block.getByText('Rider:')).toHaveTextContent('Rider: oscar');
    expect(block.getByText('oscar recogerá el objeto en tu dirección.')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('el propietario ve los mismos pasos, sin botones', async () => {
    mockApi({ get: json({ ...PENDING, role: 'owner' }) });

    renderRoute('/entregas/r1');

    const block = within(await screen.findByRole('region', { name: 'Devolución con rider' }));
    expect(block.getAllByRole('listitem')[0]).toHaveTextContent('●Buscando rider (estado actual)');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('el propietario, con rider asignado, ve que lo recogerá en la dirección del arrendatario', async () => {
    mockApi({ get: json({ ...ASSIGNED, role: 'owner' }) });

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText('oscar recogerá el objeto en la dirección de bruno.'),
    ).toBeVisible();
  });

  it('un rider que no es el de la vuelta (el de la ida) no ve el bloque de la devolución', async () => {
    mockApi({
      get: json({
        ...ASSIGNED,
        role: 'rider',
        returnTrip: { ...ASSIGNED_RETURN_TRIP, mine: false },
      }),
    });

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: /Entrega de/ })).toBeVisible();
    expect(screen.queryByText('Devolución con rider')).not.toBeInTheDocument();
  });

  it.each([
    [
      'pedir con una petición ya hecha',
      'Pedir un rider',
      'Sí, pedir un rider',
      riderReturnTracking(),
      'requestReturn',
      'Ya has pedido un rider para devolver el objeto.',
      PENDING,
    ],
    [
      'pedir con el alquiler ya finalizado',
      'Pedir un rider',
      'Sí, pedir un rider',
      riderReturnTracking(),
      'requestReturn',
      'Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider.',
      riderReturnTracking({ reservationStatus: 'finished', returnRequest: null }),
    ],
    [
      'cancelar cuando un rider ya la ha aceptado',
      'Ya no necesito rider',
      'Sí, cancelar el rider',
      PENDING,
      'cancelReturn',
      'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.',
      ASSIGNED,
    ],
    [
      '«He devuelto el objeto» cuando un rider ya la ha aceptado',
      'He devuelto el objeto',
      'Sí, lo he devuelto',
      PENDING,
      'post',
      'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.',
      ASSIGNED,
    ],
    [
      'cancelar una petición que ya no existe',
      'Ya no necesito rider',
      'Sí, cancelar el rider',
      PENDING,
      'cancelReturn',
      'No has pedido ningún rider para devolver el objeto.',
      riderReturnTracking(),
    ],
  ] as const)(
    '409 al %s: enseña el mensaje de la API y recarga',
    async (_, open, confirm, initial, reply, error, after) => {
      const user = userEvent.setup();
      let current: DeliveryTracking = initial;
      const fetchMock = mockApi({
        get: () => Response.json(apiTracking(current)),
        [reply]: () => {
          current = after;
          return conflict(error)();
        },
      });

      renderRoute('/entregas/r1');
      await user.click(await screen.findByRole('button', { name: open }));
      await user.click(screen.getByRole('button', { name: confirm }));

      expect(await screen.findByRole('alert')).toHaveTextContent(error);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(calls(fetchMock, 'GET')).toHaveLength(2));
      expect(screen.queryByText(/Este paso ya no está disponible/)).not.toBeInTheDocument();
    },
  );

  it('con un 403 al pedir, enseña el mensaje de la API', async () => {
    const user = userEvent.setup();
    mockApi({
      get: json(riderReturnTracking()),
      requestReturn: () =>
        Response.json({ error: 'Solo el arrendatario puede marcar este paso.' }, { status: 403 }),
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Pedir un rider' }));
    await user.click(screen.getByRole('button', { name: 'Sí, pedir un rider' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo el arrendatario puede marcar este paso.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('con el 409 de «Un rider ya ha aceptado…», recarga y enseña la vuelta asignada sin botones', async () => {
    const user = userEvent.setup();
    let current = PENDING;
    mockApi({
      get: () => Response.json(apiTracking(current)),
      cancelReturn: () => {
        current = ASSIGNED;
        return conflict(
          'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.',
        )();
      },
    });

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya no necesito rider' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar el rider' }));

    expect(await screen.findByText('Rider:')).toHaveTextContent('Rider: oscar');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

// Tarea #776 (US-10.05, #734): el rider de la vuelta y el código del propietario. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
describe('Devolución con rider: rider y propietario (US-10.05, #734)', () => {
  const STEPS = (done: number) =>
    (['pending', 'assigned', 'picked_up', 'on_the_way', 'delivered'] as const).map(
      (status, index) => ({
        status,
        at: index <= done ? `2026-12-13T17:0${index}:00.000Z` : null,
      }),
    );
  const riderView = (status: 'assigned' | 'picked_up' | 'on_the_way' | 'delivered', done: number) =>
    riderReturnTracking({
      role: 'rider',
      returnTrip: returnTrip({
        status,
        steps: STEPS(done),
        rider: { id: 'u2', username: 'oscar' },
        mine: true,
      }),
    });
  const body = (fetchMock: ReturnType<typeof mockApi>) =>
    JSON.parse(
      String(
        fetchMock.mock.calls.find(([url]) => String(url).endsWith('/vuelta/estado'))?.[1]?.body,
      ),
    );

  it('el rider ve solo los pasos de la devolución y marca «Recogida» sin código', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      get: json(riderView('assigned', 1)),
      advanceReturn: json(riderView('picked_up', 2)),
    });

    renderRoute('/entregas/r1');

    const block = within(await screen.findByRole('region', { name: 'Devolución con rider' }));
    expect(block.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getAllByRole('list')).toHaveLength(1);
    expect(screen.getByText(/Propietario: ana/)).toBeVisible();
    expect(screen.queryByLabelText('Código de devolución')).not.toBeInTheDocument();
    await user.click(block.getByRole('button', { name: 'Marcar como Recogida' }));

    expect(await block.findByRole('button', { name: 'Marcar como En camino' })).toBeVisible();
    expect(body(fetchMock)).toEqual({ status: 'picked_up' });
  });

  it('para «Devuelta» pide el código: 6 cifras, error de la API y confirmación al acertar', async () => {
    const user = userEvent.setup();
    const replies = [
      () =>
        Response.json(
          { error: 'El código no es correcto. Te quedan 3 intentos.', field: 'code' },
          { status: 400 },
        ),
      json({
        ...riderView('delivered', 4),
        reservationStatus: 'finished',
      }),
    ];
    const fetchMock = mockApi({
      get: json(riderView('on_the_way', 3)),
      advanceReturn: () => replies.shift()!(),
    });

    renderRoute('/entregas/r1');
    const input = await screen.findByLabelText('Código de devolución');
    expect(screen.getByText('Pídeselo al propietario (ana).')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Marcar como Devuelta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Escribe las 6 cifras del código de devolución.',
    );
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/vuelta/estado'))).toBe(
      false,
    );

    await user.type(input, '111 111');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Marcar como Devuelta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El código no es correcto. Te quedan 3 intentos.',
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(body(fetchMock)).toEqual({ status: 'delivered', code: '111111' });

    await user.clear(input);
    await user.type(input, '482193');
    await user.click(screen.getByRole('button', { name: 'Marcar como Devuelta' }));

    expect(
      await screen.findByRole('heading', { name: /Objeto devuelto correctamente/ }),
    ).toBeVisible();
    expect(screen.getByText('Máquina de raclette para 6 · devuelto a ana')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Volver a mis trabajos' })).toHaveAttribute(
      'href',
      '/trabajos',
    );
  });

  it('con el código bloqueado (409 del código) el aviso sale en su campo', async () => {
    const user = userEvent.setup();
    mockApi({
      get: json(riderView('on_the_way', 3)),
      advanceReturn: () =>
        Response.json(
          { error: 'El código está bloqueado. Pide uno nuevo al propietario.', field: 'code' },
          { status: 409 },
        ),
    });

    renderRoute('/entregas/r1');
    await user.type(await screen.findByLabelText('Código de devolución'), '123456');
    await user.click(screen.getByRole('button', { name: 'Marcar como Devuelta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El código está bloqueado');
    expect(screen.queryByText(/Este paso ya no está disponible/)).not.toBeInTheDocument();
  });

  it('el propietario ve su código y genera uno nuevo', async () => {
    const user = userEvent.setup();
    const ownerView = (code: string) =>
      riderReturnTracking({
        role: 'owner',
        returnTrip: returnTrip({
          status: 'picked_up',
          steps: STEPS(2),
          rider: { id: 'u5', username: 'oscar' },
          code,
        }),
      });
    const fetchMock = mockApi({
      get: json(ownerView('482193')),
      renewReturn: json(ownerView('730584')),
    });

    renderRoute('/entregas/r1');

    expect(await screen.findByText('482 193')).toBeVisible();
    expect(screen.getByText(/Dáselo al rider cuando te traiga el objeto/)).toBeVisible();
    expect(screen.getByText('¿El rider te dice que el código se ha bloqueado?')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Generar un código nuevo' }));

    expect(await screen.findByText('730 584')).toBeVisible();
    expect(screen.queryByText('482 193')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Hemos generado un código nuevo. El anterior ya no vale.',
    );
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/vuelta/codigo')),
    ).toHaveLength(1);
  });

  it('el arrendatario no ve el código de devolución', async () => {
    mockApi({
      get: json(
        riderReturnTracking({
          returnRequest: null,
          returnTrip: returnTrip({ status: 'assigned', steps: STEPS(1), code: null }),
        }),
      ),
    });

    renderRoute('/entregas/r1');

    await screen.findByRole('region', { name: 'Devolución con rider' });
    expect(screen.queryByText(/Tu código de devolución/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Generar un código nuevo' }),
    ).not.toBeInTheDocument();
  });
});
