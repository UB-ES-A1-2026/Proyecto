// Recoger el objeto del armario con el código QR en «Entrega de {objeto}» (US-05.07, #591; tarea
// #660), según el wireframe aprobado el 14/12 y el contrato de #591. Generado con asistencia de IA –
// revisado por Max, 14/12/2026
// Tarea #661 (US-05.09, #593): lo mismo en la vuelta, para el propietario. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryTracking } from '../src/services/deliveryTrackingService';
import { renderRoute } from './renderRoute';
import {
  apiTracking,
  DEPOSITED_LOCKER,
  lockerTracking,
  returnedTracking,
  returnTracking,
  RETURNED_LOCKER,
  sseResponse,
} from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

// La hora de la prueba (11:20 en Barcelona): el código vale hasta las 11:50.
const NOW = new Date('2026-12-14T10:20:00.000Z');

const IN_LOCKER = lockerTracking({
  role: 'renter',
  pickupAddress: 'Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22',
  locker: DEPOSITED_LOCKER,
});

function codeResponse(code: string, expiresAt = '2026-12-14T10:50:00.000Z') {
  return Response.json({
    code,
    expiresAt,
    locker: {
      number: 3,
      pickupPoint: {
        id: 'pp-fuster',
        name: 'Biblioteca Jaume Fuster',
        address: 'Plaça de Lesseps, 20-22',
      },
    },
  });
}

type Reply = () => Response | Promise<Response>;

// Simula la API: el seguimiento (`views` en orden; el último se repite), el código, las fotos, la
// campana y el canal de tiempo real.
function mockApi(views: DeliveryTracking[], codeReplies: Reply[] = [], stream = sseResponse()) {
  let getIndex = 0;
  let codeIndex = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/eventos/stream')) return stream.response;
    if (url.includes('/fotos')) {
      return Response.json({
        delivery: { photos: [], confirmedAt: null, canEdit: false },
        return: { photos: [], confirmedAt: null, canEdit: false, editableUntil: null },
      });
    }
    if (url.includes('/notificaciones'))
      return Response.json({ unreadCount: 0, notifications: [] });
    if (method === 'POST' && url.endsWith('/entregas/r1/taquilla/codigo')) {
      const reply = codeReplies[Math.min(codeIndex, codeReplies.length - 1)];
      codeIndex += 1;
      if (!reply) throw new Error('código sin respuesta');
      return reply();
    }
    const view = views[Math.min(getIndex, views.length - 1)];
    getIndex += 1;
    return Response.json(apiTracking(view));
  });
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, suffix: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).endsWith(suffix),
  );
}

async function codeSection() {
  return within(await screen.findByRole('region', { name: 'Recoger del armario' }));
}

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

describe('Recoger del armario con el código (US-05.07, #591)', () => {
  it('con el objeto en la taquilla, ve dónde está y «Mostrar el código», sin «Ya tengo el objeto»', async () => {
    const fetchMock = mockApi([IN_LOCKER]);

    renderRoute('/entregas/r1');
    const section = await codeSection();

    expect(
      section.getByText(
        'Bicicleta de montaña talla M está en la taquilla 3 de Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    expect(section.getByText('Plaça de Lesseps, 20-22')).toBeVisible();
    expect(
      section.getByText(
        'Para abrirla, enseña el código QR o escribe el código en la pantalla del armario.',
      ),
    ).toBeVisible();
    expect(section.getByRole('button', { name: 'Mostrar el código' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Ya tengo el objeto' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Recógela en/)).not.toBeInTheDocument();
    // No hay código hasta que se pulsa.
    expect(calls(fetchMock, 'POST', '/taquilla/codigo')).toHaveLength(0);
    expect(section.queryByRole('img')).not.toBeInTheDocument();
  });

  it('sin el armario (punto de recogida sin taquilla), sigue «Ya tengo el objeto»', async () => {
    mockApi([lockerTracking({ role: 'renter' })]);

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('button', { name: 'Ya tengo el objeto' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
  });

  it('el propietario ve la taquilla en los pasos, pero nunca el bloque ni el código', async () => {
    mockApi([lockerTracking({ locker: DEPOSITED_LOCKER })]);

    renderRoute('/entregas/r1');

    expect(await screen.findByText('En el armario · taquilla 3')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mostrar el código' })).not.toBeInTheDocument();
  });

  it('«Mostrar el código» (doble clic) lo pide una vez y enseña el QR, el código y hasta qué hora vale', async () => {
    const user = userEvent.setup();
    let resolve: (response: Response) => void = () => {};
    const fetchMock = mockApi(
      [IN_LOCKER],
      [() => new Promise<Response>((done) => (resolve = done))],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.dblClick(section.getByRole('button', { name: 'Mostrar el código' }));

    expect(section.getByRole('button', { name: 'Generando el código…' })).toBeDisabled();
    resolve(codeResponse('K7PM-Q2XD'));

    expect(await section.findByText('K7PM-Q2XD')).toBeVisible();
    expect(calls(fetchMock, 'POST', '/entregas/r1/taquilla/codigo')).toHaveLength(1);
    expect(
      section.getByRole('img', { name: 'Código QR para abrir la taquilla 3' }),
    ).toBeInTheDocument();
    expect(
      section.getByText(
        'Válido hasta las 11:50. Escríbelo en la pantalla del armario o enséñale el QR.',
      ),
    ).toBeVisible();
    expect(section.getByText('Si sales de esta página, tendrás que pedir otro.')).toBeVisible();
    const link = section.getByRole('link', { name: 'Ir a la pantalla del armario' });
    expect(link).toHaveAttribute('href', '/armario/pp-fuster?codigo=K7PMQ2XD');
    expect(link).toHaveAttribute('target', '_blank');
    expect(section.queryByRole('button', { name: 'Mostrar el código' })).not.toBeInTheDocument();
  });

  it('«Pedir otro código» lo sustituye sin pedir confirmación', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      [IN_LOCKER],
      [() => codeResponse('K7PM-Q2XD'), () => codeResponse('AB2C-D3EF')],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));
    await user.click(await section.findByRole('button', { name: 'Pedir otro código' }));

    expect(await section.findByText('AB2C-D3EF')).toBeVisible();
    expect(section.queryByText('K7PM-Q2XD')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(section.getByRole('link', { name: 'Ir a la pantalla del armario' })).toHaveAttribute(
      'href',
      '/armario/pp-fuster?codigo=AB2CD3EF',
    );
    expect(calls(fetchMock, 'POST', '/taquilla/codigo')).toHaveLength(2);
  });

  it('a su hora caduca sin recargar: desaparecen el QR y el código, y se puede pedir otro', async () => {
    const user = userEvent.setup();
    // Caduca un segundo después de pedirlo.
    mockApi(
      [IN_LOCKER],
      [
        () => codeResponse('K7PM-Q2XD', '2026-12-14T10:20:01.000Z'),
        () => codeResponse('AB2C-D3EF'),
      ],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));
    expect(await section.findByText('K7PM-Q2XD')).toBeVisible();
    vi.setSystemTime(new Date('2026-12-14T10:20:02.000Z'));

    expect(
      await section.findByText(
        'El código ha caducado. Pide otro para abrir la taquilla.',
        {},
        { timeout: 3000 },
      ),
    ).toBeVisible();
    expect(section.queryByText('K7PM-Q2XD')).not.toBeInTheDocument();
    expect(section.queryByRole('img')).not.toBeInTheDocument();

    await user.click(section.getByRole('button', { name: 'Pedir otro código' }));
    expect(await section.findByText('AB2C-D3EF')).toBeVisible();
  });

  it('un cambio por tiempo real que no la abre no genera otro código ni lo borra', async () => {
    const user = userEvent.setup();
    const stream = sseResponse();
    const fetchMock = mockApi([IN_LOCKER], [() => codeResponse('K7PM-Q2XD')], stream);

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));
    expect(await section.findByText('K7PM-Q2XD')).toBeVisible();
    const gets = calls(fetchMock, 'GET', '/entregas/r1').length;
    stream.send('id: e-1\nevent: entrega.estado\ndata: {"reservationId":"r1"}\n\n');

    await waitFor(() =>
      expect(calls(fetchMock, 'GET', '/entregas/r1').length).toBeGreaterThan(gets),
    );
    expect(section.getByText('K7PM-Q2XD')).toBeVisible();
    expect(calls(fetchMock, 'POST', '/taquilla/codigo')).toHaveLength(1);
  });

  it('al abrirse la taquilla (tiempo real), el bloque desaparece y la reserva pasa a «En curso»', async () => {
    const user = userEvent.setup();
    const stream = sseResponse();
    const delivered = lockerTracking({
      role: 'renter',
      reservationStatus: 'in_progress',
      deliveryStatus: 'delivered',
      pickupAddress: 'Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22',
      history: [{ status: 'delivered', at: '2026-12-14T10:25:00.000Z' }],
      locker: null,
    });
    mockApi([IN_LOCKER, delivered], [() => codeResponse('K7PM-Q2XD')], stream);

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));
    expect(await section.findByText('K7PM-Q2XD')).toBeVisible();
    stream.send(
      'id: e-1\nevent: entrega.estado\ndata: {"reservationId":"r1","status":"delivered"}\n\n',
    );

    expect(
      await screen.findByText('Ya tienes el objeto. Devuélvelo el 17 dic. 2026.'),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
    expect(screen.queryByText('K7PM-Q2XD')).not.toBeInTheDocument();
    expect(screen.getByText(/Alquiler: En curso/)).toBeVisible();
  });

  it('409: dice que el objeto no está en el armario y recarga el seguimiento', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      [IN_LOCKER],
      [() => Response.json({ error: 'El objeto todavía no está en el armario.' }, { status: 409 })],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    const gets = calls(fetchMock, 'GET', '/entregas/r1').length;
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));

    expect(await section.findByRole('alert')).toHaveTextContent(
      'El objeto todavía no está en el armario.',
    );
    await waitFor(() =>
      expect(calls(fetchMock, 'GET', '/entregas/r1').length).toBeGreaterThan(gets),
    );
    expect(section.getByRole('button', { name: 'Mostrar el código' })).toBeEnabled();
  });

  it('cualquier otro error: «Ha ocurrido un error inesperado.» sin perder el botón', async () => {
    const user = userEvent.setup();
    mockApi([IN_LOCKER], [() => Response.json({ error: 'Fallo' }, { status: 500 })]);

    renderRoute('/entregas/r1');
    const section = await codeSection();
    const button = section.getByRole('button', { name: 'Mostrar el código' });
    await user.click(button);

    expect(await section.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
    expect(section.getByRole('button', { name: 'Mostrar el código' })).toHaveAccessibleDescription(
      'Ha ocurrido un error inesperado.',
    );
  });

  it('si falla al pedir otro, el código de antes sigue a la vista', async () => {
    const user = userEvent.setup();
    mockApi(
      [IN_LOCKER],
      [() => codeResponse('K7PM-Q2XD'), () => Response.json({ error: 'x' }, { status: 500 })],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));
    await user.click(await section.findByRole('button', { name: 'Pedir otro código' }));

    expect(await section.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
    expect(section.getByText('K7PM-Q2XD')).toBeVisible();
  });

  it('401: cierra la sesión y lleva al login', async () => {
    const user = userEvent.setup();
    mockApi([IN_LOCKER], [() => Response.json({ error: 'Sesión caducada' }, { status: 401 })]);

    const { router } = renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });
});

// US-05.09 (#593; tarea #661): el propietario saca el objeto devuelto con el mismo código. Desde el
// bug #738 el alquiler ya está «Finalizada» desde que lo dejaron.
describe('Recuperar mi objeto del armario con el código (US-05.09, #593)', () => {
  const OWNER_RETURNED = returnedTracking({ role: 'owner', pickupAddress: null });

  it('el propietario ve «Mostrar el código», sin «Ya lo he recogido», y pide el código', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi([OWNER_RETURNED], [() => codeResponse('H4RT-9WKM')]);

    renderRoute('/entregas/r1');
    const section = await codeSection();

    expect(
      section.getByText(
        'Bicicleta de montaña talla M está en la taquilla 2 de Biblioteca Jaume Fuster.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ya lo he recogido' })).not.toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));

    expect(await section.findByText('H4RT-9WKM')).toBeVisible();
    expect(
      section.getByText(
        'El alquiler ya está «Finalizada»: las 48 h para revisar cómo ha vuelto cuentan desde que lo dejaron.',
      ),
    ).toBeVisible();
    expect(calls(fetchMock, 'POST', '/taquilla/codigo')).toHaveLength(1);
  });

  it('si se dejó antes del bug #738 (alquiler en curso), avisa de que al abrir pasará a «Finalizada»', async () => {
    const user = userEvent.setup();
    mockApi(
      [returnTracking({ role: 'owner', pickupAddress: null, locker: RETURNED_LOCKER })],
      [() => codeResponse('H4RT-9WKM')],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));

    expect(
      await section.findByText(
        'Cuando abras la taquilla, el alquiler pasará a «Finalizada» y tendrás 48 h para revisar cómo ha vuelto.',
      ),
    ).toBeVisible();
  });

  it('el arrendatario que lo dejó no ve el bloque ni pide código', async () => {
    const fetchMock = mockApi([returnedTracking()]);

    renderRoute('/entregas/r1');

    expect(await screen.findByText(/Devuelto en el armario · esperando a ana/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Recoger del armario' })).not.toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/taquilla/codigo')).toHaveLength(0);
  });

  it('403 para quien no es el propietario: se enseña el mensaje de la API', async () => {
    const user = userEvent.setup();
    mockApi(
      [OWNER_RETURNED],
      [
        () =>
          Response.json(
            { error: 'Solo el propietario puede ver el código del armario.' },
            { status: 403 },
          ),
      ],
    );

    renderRoute('/entregas/r1');
    const section = await codeSection();
    await user.click(section.getByRole('button', { name: 'Mostrar el código' }));

    expect(await section.findByRole('alert')).toBeVisible();
  });
});
